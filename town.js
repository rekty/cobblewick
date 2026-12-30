// Pure helpers for Cobblewick. No DOM, no network: shared by app.js, the
// record script and the tests.

export const MODEL = "openai/gpt-5.4-nano";
export const API = "https://gen.pollinations.ai/v1/chat/completions";
export const MAX_RULE = 100;
export const MAX_ACTIVE_RULES = 2;
export const MAX_DAYS = 5;
export const MAX_RESPONSE = 700;

export const TOWN = {
    name: "Cobblewick",
    blurb: "A small hill town with one bakery, one ferry, one school and a lot of opinions.",
};

export const RESIDENTS = [
    { name: "Maren", role: "Baker", note: "Runs the bakery on Mill Lane. Practical and warm." },
    { name: "Odo", role: "Ferryman", note: "Rows the river crossing. Grumpy and set in his ways." },
    { name: "Pell", role: "Schoolteacher", note: "Teaches every child in town. Curious and tidy." },
    { name: "Sable", role: "Lamplighter", note: "Lights the lamps at dusk. Quiet and watchful." },
];

export const SUGGESTIONS = [
    "Every shop closes on rainy afternoons.",
    "No one may walk faster than a snail on Sundays.",
    "Every new arrival gets a free loaf of bread.",
    "All lamps stay lit from dusk until noon.",
];

export const MOODS = ["happy", "calm", "worried", "angry", "amused"];

export function residentNames() {
    return RESIDENTS.map((r) => r.name);
}

/** Collapse spaces and cut at `max` characters. */
export function clampLine(text, max) {
    const s = String(text ?? "")
        .replace(/\s+/g, " ")
        .trim();
    return s.length > max ? s.slice(0, max) : s;
}

export function clampRule(text) {
    return clampLine(text, MAX_RULE);
}

/**
 * Post a rule. Returns a new list. Keeps at most MAX_ACTIVE_RULES rules: the
 * oldest one is dropped when the list is full. A repeated rule is ignored.
 */
export function addRule(rules, text) {
    const clean = clampRule(text);
    const list = Array.isArray(rules) ? [...rules] : [];
    if (!clean) return list;
    if (list.some((r) => r.toLowerCase() === clean.toLowerCase())) return list;
    list.push(clean);
    while (list.length > MAX_ACTIVE_RULES) list.shift();
    return list;
}

/** Repeal the rule at `index`. Returns a new list. */
export function removeRule(rules, index) {
    const list = Array.isArray(rules) ? [...rules] : [];
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return list;
    list.splice(index, 1);
    return list;
}

// ---------- the narrator ----------

export const NARRATOR_RULES = [
    'You narrate "Cobblewick", a small fictional hill town and a game about what happens when one person makes the rules.',
    "The four residents are:",
    "- Maren, the baker: practical and warm.",
    "- Odo, the ferryman: grumpy and set in his ways.",
    "- Pell, the schoolteacher: curious and tidy.",
    "- Sable, the lamplighter: quiet and watchful.",
    "",
    "Each day the Rulekeeper sets rules. Show how the residents live with them.",
    "Some rules work well. Some have side effects nobody expected, small and believable, never cruel or dangerous.",
    "Residents may obey a rule, stretch it, ignore it or find a loophole. Keep the tone warm, plain and a little wry.",
    "Never mention that you are an AI or a model. Do not repeat the rule text word for word in every line.",
    "Write short, clear sentences. No markdown and no lists inside the text.",
    "",
    "Reply with ONLY one JSON object on one line, with exactly these keys:",
    '{"headline": "...", "residents": [{"name": "Maren", "mood": "happy", "did": "..."}, ...], "side_effect": "...", "mood": 0 to 100}',
    "",
    "Rules:",
    "- headline: one short line, 8 words or fewer, that sums up the day.",
    "- residents: exactly four entries, one per resident, with the names Maren, Odo, Pell, Sable in that order.",
    "- mood for each resident: one word from happy, calm, worried, angry, amused.",
    "- did: one sentence, 20 words or fewer, about what that resident did today because of the rules.",
    "- side_effect: one sentence, 25 words or fewer, about one unexpected result of a rule.",
    "- mood: your number from 0 to 100 for the town's overall mood today.",
    "- No markdown, no code fence, no text outside the JSON object.",
].join("\n");

export function buildDayMessages({ day, rules, history }) {
    const active = Array.isArray(rules) && rules.length > 0 ? rules : [];
    const ruleLines =
        active.length > 0
            ? active.map((r, i) => `${i + 1}. ${clampRule(r)}`).join("\n")
            : "No rules yet. The town lives as it always has.";
    const past = Array.isArray(history) ? history : [];
    const pastLines =
        past.length > 0
            ? past.map((d) => `- Day ${d.day}: ${clampLine(d.headline, 80)}`).join("\n")
            : "None yet. This is the first day.";
    const n = Math.min(MAX_DAYS, Math.max(1, Math.round(Number(day) || 1)));
    return [
        { role: "system", content: NARRATOR_RULES },
        {
            role: "user",
            content: `Day ${n} of ${MAX_DAYS}\n\nActive rules for Cobblewick:\n${ruleLines}\n\nEarlier days:\n${pastLines}\n\nWrite Day ${n} of Cobblewick. Reply with the JSON object only.`,
        },
    ];
}

// ---------- reading the reply ----------

function clampMoodNumber(value) {
    const s = String(value ?? "").replace(/[%\s]/g, "");
    const n = Number(s);
    if (!s || !Number.isFinite(n)) return null;
    return Math.min(100, Math.max(0, Math.round(n)));
}

export function normalizeMood(value) {
    const s = String(value ?? "")
        .trim()
        .toLowerCase();
    if (s.startsWith("happ")) return "happy";
    if (s.startsWith("amus")) return "amused";
    if (s.startsWith("worr") || s.startsWith("sad") || s.startsWith("anx")) return "worried";
    if (s.startsWith("ang") || s.startsWith("annoy") || s.startsWith("mad")) return "angry";
    return "calm";
}

function failed() {
    return { ok: false };
}

/**
 * Read the narrator reply. Tolerant of code fences and extra text around the
 * JSON. Every named resident gets an entry, in order; a missing resident is
 * filled with a calm, routine line. Fails safely when the reply is unusable.
 */
export function parseDay(raw, names = residentNames()) {
    const text = String(raw ?? "").replace(/```(?:json)?/gi, "");
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end <= start) return failed();
    let obj;
    try {
        obj = JSON.parse(text.slice(start, end + 1));
    } catch {
        return failed();
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return failed();

    const headline = clampLine(obj.headline, 80);
    const mood = clampMoodNumber(obj.mood);
    if (!headline || mood === null) return failed();
    if (!Array.isArray(obj.residents)) return failed();

    const list = obj.residents.filter((r) => r && typeof r === "object");
    const residents = names.map((name) => {
        const hit = list.find(
            (r) => String(r.name ?? "").trim().toLowerCase() === name.toLowerCase(),
        );
        if (!hit) return { name, mood: "calm", did: "Kept to the usual routine." };
        return {
            name,
            mood: normalizeMood(hit.mood),
            did: clampLine(hit.did, 160) || "Kept to the usual routine.",
        };
    });

    return {
        ok: true,
        headline,
        residents,
        sideEffect: clampLine(obj.side_effect ?? obj.sideEffect ?? "", 220),
        mood,
    };
}

// ---------- the town's verdict ----------

/** Average town mood over all lived days, 0..100. 0 when no day is lived. */
export function moodAverage(history) {
    const days = (history || []).filter((d) => d && Number.isFinite(d.mood));
    if (days.length === 0) return 0;
    const sum = days.reduce((total, d) => total + d.mood, 0);
    return Math.round(sum / days.length);
}

/** Closing title and note for an average town mood. */
export function ending(mood) {
    const n = Number(mood);
    if (!Number.isFinite(n)) {
        return { title: "The town goes on", note: "Cobblewick keeps living, with or without you." };
    }
    if (n >= 75) {
        return {
            title: "Beloved rulekeeper",
            note: "Cobblewick is thriving. Residents tell visitors about your rules.",
        };
    }
    if (n >= 55) {
        return {
            title: "Steady hand",
            note: "Most residents are content. A few still grumble at the ferry.",
        };
    }
    if (n >= 35) {
        return {
            title: "Mixed legacy",
            note: "Cobblewick got by. Some of your rules are still argued about.",
        };
    }
    return {
        title: "The town remembers",
        note: "Cobblewick endured your rules. It would rather not repeat them.",
    };
}

/** Plain-text record of the run, to copy and share. */
export function shareText({ rules, history }) {
    const list = Array.isArray(rules) ? rules : [];
    const days = Array.isArray(history) ? history : [];
    const lines = ["Cobblewick — my days as Rulekeeper", ""];
    if (list.length > 0) {
        lines.push("Rules:");
        for (const r of list) lines.push(`- ${clampRule(r)}`);
        lines.push("");
    }
    for (const d of days) {
        lines.push(`Day ${d.day} — ${clampLine(d.headline, 80)} (town mood ${d.mood} of 100)`);
        if (d.sideEffect) lines.push(`  Side effect: ${clampLine(d.sideEffect, 220)}`);
    }
    if (days.length > 0) {
        const avg = moodAverage(days);
        lines.push("", `Average town mood: ${avg} of 100 — ${ending(avg).title}`);
    }
    return lines.join("\n");
}

/** Turn an error into a short, plain message. */
export function errorText(error) {
    const status = error && error.status;
    if (!status) return "Could not reach Pollinations. Check your connection, then try again.";
    if (status === 400) return "Pollinations did not accept that request (HTTP 400). Try a shorter rule.";
    if (status === 401) return "Pollinations did not accept the sign-in (HTTP 401). Connect again, then try again.";
    if (status === 402 || status === 403)
        return `Your Pollen balance or key limit is too low (HTTP ${status}). Check your account at enter.pollinations.ai.`;
    if (status === 429) return "Cobblewick is busy (HTTP 429). Wait a moment, then try again.";
    if (status >= 500) return `Pollinations had a server error (HTTP ${status}). Try again in a moment.`;
    return `The narrator failed (HTTP ${status}). Try again.`;
}
