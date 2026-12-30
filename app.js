import {
    API,
    MAX_ACTIVE_RULES,
    MAX_DAYS,
    MAX_RULE,
    MODEL,
    RESIDENTS,
    SUGGESTIONS,
    addRule,
    buildDayMessages,
    clampLine,
    clampRule,
    ending,
    errorText,
    moodAverage,
    parseDay,
    removeRule,
    shareText,
} from "./town.js";
import { EXAMPLE } from "./example.js";

const $ = (id) => document.getElementById(id);
const widget = document.querySelector("polli-connect");
const key = () => (widget && widget.apiKey ? widget.apiKey : null);

const state = {
    mode: "live", // live | example
    rules: [],
    history: [], // { day, headline, residents, sideEffect, mood }
    busy: false,
    error: "",
};

function startFresh() {
    state.mode = "live";
    state.rules = [];
    state.history = [];
    state.busy = false;
    state.error = "";
}

function startExample() {
    state.mode = "example";
    state.rules = [...EXAMPLE.rules];
    state.history = EXAMPLE.days.map((d, i) => ({ ...d, day: i + 1 }));
    state.busy = false;
    state.error = "";
}

const finished = () => state.history.length >= MAX_DAYS;

// ---------- the narrator ----------

async function askNarrator(day) {
    const response = await fetch(API, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            authorization: `Bearer ${key()}`,
        },
        body: JSON.stringify({
            model: MODEL,
            temperature: 0.7,
            max_tokens: 520,
            messages: buildDayMessages({
                day,
                rules: state.rules,
                history: state.history,
            }),
        }),
    });
    if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.status = response.status;
        throw error;
    }
    const data = await response.json();
    return parseDay(data?.choices?.[0]?.message?.content ?? "");
}

async function liveDay() {
    if (state.busy || state.mode === "example" || !key()) return;
    if (finished()) return;
    if (state.rules.length === 0) {
        state.error = "Post a rule first. Cobblewick needs something to live with.";
        render();
        return;
    }

    state.busy = true;
    state.error = "";
    render();

    const day = state.history.length + 1;
    try {
        const result = await askNarrator(day);
        if (!result.ok) {
            state.error = "The narrator wrote a reply we could not read. Try again.";
            return;
        }
        state.history.push({
            day,
            headline: result.headline,
            residents: result.residents,
            sideEffect: result.sideEffect,
            mood: result.mood,
        });
    } catch (error) {
        state.error = errorText(error);
    } finally {
        state.busy = false;
        render();
    }
}

// ---------- rendering ----------

function renderHead() {
    const lived = state.history.length;
    const next = Math.min(MAX_DAYS, lived + 1);
    const latest = lived > 0 ? state.history[lived - 1] : null;
    const avg = moodAverage(state.history);

    $("day-tag").textContent = finished() ? `Day ${MAX_DAYS} of ${MAX_DAYS}` : `Day ${next} of ${MAX_DAYS}`;
    $("day-sub").textContent =
        state.mode === "example"
            ? `Recorded example · ${lived} of ${MAX_DAYS} days`
            : finished()
              ? "Five days lived. See the record below."
              : lived === 0
                ? "Post a rule to begin."
                : `${lived} of ${MAX_DAYS} days lived.`;

    $("mood-number").textContent = latest ? String(latest.mood) : "—";
    $("mood-fill").style.width = latest ? `${latest.mood}%` : "0%";
    const bar = $("mood-fill").parentElement;
    bar.setAttribute(
        "aria-label",
        latest ? `Town mood: ${latest.mood} of 100` : "Town mood: no day lived yet",
    );
    void avg;
}

function renderRules(connected) {
    const editable = state.mode !== "example" && !finished();
    const list = $("rule-list");
    list.textContent = "";
    state.rules.forEach((rule, i) => {
        const li = document.createElement("li");
        const text = document.createElement("p");
        text.className = "rule-text";
        text.textContent = rule;
        li.append(text);
        if (editable) {
            const repeal = document.createElement("button");
            repeal.type = "button";
            repeal.className = "ghost small";
            repeal.textContent = "Repeal";
            repeal.disabled = state.busy;
            repeal.addEventListener("click", () => {
                state.rules = removeRule(state.rules, i);
                state.error = "";
                render();
            });
            li.append(repeal);
        }
        list.append(li);
    });

    $("rule-count").textContent = `${state.rules.length} of ${MAX_ACTIVE_RULES} active`;
    $("rule-empty").hidden = state.rules.length > 0;

    const form = $("rule-form");
    const disabled = !editable || state.busy;
    $("rule-input").disabled = disabled;
    $("post-rule").disabled = disabled;
    form.hidden = !editable;
    $("chips").hidden = !editable;

    $("rule-note").textContent =
        state.mode === "example"
            ? "This is a recorded example. Start a new town to make your own rules."
            : finished()
              ? "The five days are over. Start a new town to play again."
              : connected
                ? "Up to two rules at once. A third rule replaces the oldest one."
                : "Connect with Pollinations above to play live. You can still write rules now.";

    if (editable) {
        $("post-rule").disabled = state.busy || !connected || !clampRule($("rule-input").value);
    }
}

function renderChips(connected) {
    const box = $("chips");
    if (box.childElementCount === 0) {
        for (const text of SUGGESTIONS) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "chip";
            btn.textContent = `“${text}”`;
            btn.addEventListener("click", () => postRule(text));
            box.append(btn);
        }
    }
    for (const btn of box.children) {
        btn.disabled = state.busy || state.mode === "example" || finished() || !connected;
    }
}

function renderLive(connected) {
    const lived = state.history.length;
    const editable = state.mode !== "example" && !finished();
    $("live-day").hidden = !editable;
    $("live-day").disabled = state.busy || !connected || state.rules.length === 0;
    $("live-day").textContent = state.busy
        ? "Cobblewick is living the day…"
        : `Live day ${Math.min(MAX_DAYS, lived + 1)}`;

    const note = $("live-note");
    if (!editable) {
        note.textContent = "";
    } else if (!connected) {
        note.textContent = "Connect with Pollinations above to start a live town. Your own balance pays.";
    } else if (state.rules.length === 0) {
        note.textContent = "Post a rule first.";
    } else if (lived === 0) {
        note.textContent = "One model call narrates the whole town for one day. Paid from your own balance.";
    } else {
        note.textContent = `${MAX_DAYS - lived} ${MAX_DAYS - lived === 1 ? "day" : "days"} left. One model call per day.`;
    }
}

function renderReport() {
    const latest = state.history.length > 0 ? state.history[state.history.length - 1] : null;
    $("report").hidden = !latest;
    if (!latest) return;

    $("report-day").textContent = `Day ${latest.day} · town mood ${latest.mood} of 100`;
    $("report-headline").textContent = latest.headline;

    const box = $("report-residents");
    box.textContent = "";
    for (const r of latest.residents) {
        const card = document.createElement("article");
        card.className = "resident-card";
        const top = document.createElement("div");
        top.className = "resident-top";
        const name = document.createElement("span");
        name.className = "resident-name";
        name.textContent = r.name;
        const mood = document.createElement("span");
        mood.className = `resident-mood mood-${r.mood}`;
        mood.textContent = r.mood;
        top.append(name, mood);
        const did = document.createElement("p");
        did.className = "resident-did";
        did.textContent = r.did;
        card.append(top, did);
        box.append(card);
    }

    $("side-effect-box").hidden = !latest.sideEffect;
    $("side-effect").textContent = latest.sideEffect;
}

function renderDiary() {
    const older = state.history.slice(0, -1);
    $("diary").hidden = older.length === 0;
    const list = $("diary-list");
    list.textContent = "";
    for (const d of older) {
        const li = document.createElement("li");
        const no = document.createElement("span");
        no.className = "diary-no";
        no.textContent = `Day ${d.day}`;
        const text = document.createElement("span");
        text.className = "diary-text";
        const side = d.sideEffect ? ` — ${clampLine(d.sideEffect, 120)}` : "";
        text.textContent = `${d.headline}${side}`;
        const mood = document.createElement("span");
        mood.className = "diary-mood";
        mood.textContent = `${d.mood}/100`;
        li.append(no, text, mood);
        list.append(li);
    }
}

function renderSummary() {
    $("summary").hidden = !finished();
    if (!finished()) return;
    const avg = moodAverage(state.history);
    const end = ending(avg);
    $("summary-mood").textContent = String(avg);
    $("summary-title").textContent = end.title;
    $("summary-note").textContent = end.note;
    $("copy-note").textContent = "";
}

function renderStatus() {
    const status = $("status");
    status.textContent = "";
    status.classList.remove("is-error");

    if (state.busy) {
        status.textContent = "Cobblewick is waking up and living the day…";
        return;
    }
    if (!state.error) return;

    status.classList.add("is-error");
    const span = document.createElement("span");
    span.textContent = state.error + " ";
    status.append(span);
    if (state.mode !== "example" && !finished() && state.rules.length > 0 && key()) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "ghost small";
        retry.textContent = "Try again";
        retry.addEventListener("click", () => liveDay());
        status.append(retry);
    }
}

function renderBanner() {
    const banner = $("banner");
    if (state.mode === "example") {
        banner.hidden = false;
        banner.textContent =
            "Recorded example: the rules and resident lines come from a real run of the live model. Start a new town to play your own.";
    } else {
        banner.hidden = true;
    }
}

function renderRoster() {
    const list = $("roster");
    if (list.childElementCount > 0) return;
    for (const r of RESIDENTS) {
        const li = document.createElement("li");
        const head = document.createElement("div");
        const name = document.createElement("span");
        name.className = "roster-name";
        name.textContent = r.name;
        const role = document.createElement("span");
        role.className = "roster-role";
        role.textContent = r.role;
        head.append(name, role);
        const note = document.createElement("p");
        note.className = "roster-note";
        note.textContent = r.note;
        li.append(head, note);
        list.append(li);
    }
}

function render() {
    const connected = Boolean(key());
    renderBanner();
    renderHead();
    renderRules(connected);
    renderChips(connected);
    renderLive(connected);
    renderReport();
    renderDiary();
    renderSummary();
    renderStatus();
}

// ---------- events ----------

function postRule(text) {
    if (state.busy || state.mode === "example" || finished()) return;
    const clean = clampRule(text);
    if (!clean) {
        state.error = "Write a rule first.";
        render();
        return;
    }
    state.rules = addRule(state.rules, clean);
    state.error = "";
    render();
}

$("rule-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("rule-input").disabled) return;
    postRule($("rule-input").value);
    $("rule-input").value = "";
    render();
});

$("rule-input").addEventListener("input", () => {
    if (state.mode === "example" || finished()) return;
    $("post-rule").disabled = state.busy || !key() || !clampRule($("rule-input").value);
});

$("live-day").addEventListener("click", () => {
    liveDay();
});

$("new-town").addEventListener("click", () => {
    startFresh();
    $("rule-input").value = "";
    render();
});

$("example-btn").addEventListener("click", () => {
    startExample();
    $("rule-input").value = "";
    render();
    $("report").scrollIntoView({ block: "nearest" });
});

$("copy").addEventListener("click", async () => {
    const text = shareText({ rules: state.rules, history: state.history });
    try {
        await navigator.clipboard.writeText(text);
        $("copy-note").textContent = "Town record copied to the clipboard.";
    } catch {
        $("copy-note").textContent = "The browser blocked the clipboard. Select the days above to copy them.";
    }
});

// The connect widget fires "change" each time its sign-in key changes.
widget.addEventListener("change", render);

// ---------- boot ----------

renderRoster();
if (new URLSearchParams(location.search).has("example")) {
    startExample();
} else {
    startFresh();
}
render();

void MAX_RULE;
