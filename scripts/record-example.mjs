// Records example.js from the live narrator model.
// Dev script only: the app never calls it.
//
// Usage:
//   node scripts/record-example.mjs
//
// It reads the Pollinations key from POLLINATIONS_API_KEY, or from
// ~/.pollinations/credentials.json (the file the polli CLI writes).
// The key is never printed and never written into the repository.
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
    API,
    MAX_DAYS,
    MODEL,
    buildDayMessages,
    ending,
    moodAverage,
    parseDay,
} from "../town.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const RULES = [
    "Every new arrival gets a free loaf of bread.",
    "No one may walk faster than a snail on Sundays.",
];

async function readKey() {
    if (process.env.POLLINATIONS_API_KEY) return process.env.POLLINATIONS_API_KEY.trim();
    const file = join(homedir(), ".pollinations", "credentials.json");
    const data = JSON.parse(await readFile(file, "utf8"));
    const key = String(data.apiKey || "").trim();
    if (!key) throw new Error("No Pollinations key found.");
    return key;
}

async function narrate(key, day, history) {
    for (let attempt = 1; attempt <= 3; attempt++) {
        const response = await fetch(API, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                authorization: `Bearer ${key}`,
            },
            body: JSON.stringify({
                model: MODEL,
                temperature: 0.7,
                max_tokens: 520,
                messages: buildDayMessages({ day, rules: RULES, history }),
            }),
        });
        const text = await response.text();
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
        }
        let json;
        try {
            json = JSON.parse(text);
        } catch {
            throw new Error(`Reply was not JSON: ${text.slice(0, 300)}`);
        }
        const result = parseDay(json?.choices?.[0]?.message?.content ?? "");
        if (result.ok) {
            return {
                headline: result.headline,
                residents: result.residents,
                sideEffect: result.sideEffect,
                mood: result.mood,
            };
        }
        console.log(`day ${day} attempt ${attempt}: reply could not be read, retrying…`);
    }
    throw new Error(`Could not read the narrator reply for day ${day}.`);
}

const key = await readKey();
const history = [];
for (let day = 1; day <= MAX_DAYS; day++) {
    console.log(`recording day ${day}…`);
    const entry = { day, ...(await narrate(key, day, history)) };
    history.push(entry);
    console.log(`  ${entry.headline} (mood ${entry.mood})`);
}

const days = history.map(({ day, ...rest }) => rest);
const avg = moodAverage(history);
const body = `// Example town recorded from the live ${MODEL} narrator by scripts/record-example.mjs.
// The rules are written by hand; every resident line, side effect and mood is a
// real model reply. The app shows it clearly as an example.
export const EXAMPLE = ${JSON.stringify({ rules: RULES, days }, null, 4)};
`;
await writeFile(join(ROOT, "example.js"), body);
console.log(`wrote example.js (average mood ${avg}, ${ending(avg).title})`);
