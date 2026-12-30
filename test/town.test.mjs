import test from "node:test";
import assert from "node:assert/strict";
import {
    API,
    MAX_ACTIVE_RULES,
    MAX_DAYS,
    MAX_RULE,
    MODEL,
    RESIDENTS,
    addRule,
    buildDayMessages,
    clampLine,
    clampRule,
    ending,
    errorText,
    moodAverage,
    normalizeMood,
    parseDay,
    removeRule,
    residentNames,
    shareText,
} from "../town.js";

test("model constants point at a quest-credit text model", () => {
    assert.equal(MODEL, "openai/gpt-5.4-nano");
    assert.equal(API, "https://gen.pollinations.ai/v1/chat/completions");
    assert.equal(MAX_DAYS, 5);
    assert.equal(MAX_RULE, 100);
    assert.equal(MAX_ACTIVE_RULES, 2);
});

test("resident names keep the four residents in order", () => {
    assert.deepEqual(residentNames(), ["Maren", "Odo", "Pell", "Sable"]);
    assert.equal(RESIDENTS.length, 4);
});

test("clampRule collapses spaces and cuts at the limit", () => {
    assert.equal(clampRule("  Every   shop  closes  "), "Every shop closes");
    assert.equal(clampRule("a".repeat(150)).length, MAX_RULE);
    assert.equal(clampLine("  a \n b  ", 20), "a b");
});

test("addRule keeps at most two rules and ignores repeats", () => {
    let rules = [];
    rules = addRule(rules, "First rule");
    rules = addRule(rules, "  first   rule ");
    assert.deepEqual(rules, ["First rule"]);
    rules = addRule(rules, "Second rule");
    rules = addRule(rules, "Third rule");
    assert.deepEqual(rules, ["Second rule", "Third rule"]);
    assert.deepEqual(addRule(rules, "   "), rules);
});

test("removeRule removes one rule and ignores bad indexes", () => {
    const rules = ["One", "Two"];
    assert.deepEqual(removeRule(rules, 0), ["Two"]);
    assert.deepEqual(removeRule(rules, 5), rules);
    assert.deepEqual(removeRule(rules, -1), rules);
    assert.deepEqual(rules, ["One", "Two"]);
});

test("buildDayMessages includes active rules, earlier days and the day number", () => {
    const messages = buildDayMessages({
        day: 3,
        rules: ["Every shop closes on rainy afternoons."],
        history: [
            { day: 1, headline: "Rain catches the bakery" },
            { day: 2, headline: "Odo waits under the awning" },
        ],
    });
    assert.equal(messages.length, 2);
    assert.equal(messages[0].role, "system");
    assert.match(messages[0].content, /Cobblewick/);
    assert.match(messages[0].content, /Maren, the baker/);
    assert.match(messages[1].content, /Day 3 of 5/);
    assert.match(messages[1].content, /Every shop closes on rainy afternoons\./);
    assert.match(messages[1].content, /Day 1: Rain catches the bakery/);
    assert.match(messages[1].content, /Day 2: Odo waits under the awning/);
});

test("buildDayMessages handles no rules and no history", () => {
    const messages = buildDayMessages({ day: 1, rules: [], history: [] });
    assert.match(messages[1].content, /No rules yet/);
    assert.match(messages[1].content, /None yet/);
});

test("parseDay reads one JSON object, including inside a code fence", () => {
    const raw =
        '```json\n{"headline":"Loaves for everyone","residents":[{"name":"Maren","mood":"happy","did":"Baked extra loaves before dawn."},{"name":"Odo","mood":"worried","did":"Rowed more trips than usual."},{"name":"Pell","mood":"amused","did":"Used the bread as a lesson."},{"name":"Sable","mood":"calm","did":"Lit the lamps a little later."}],"side_effect":"The bakery ran out of flour by noon.","mood":72}\n```';
    const result = parseDay(raw);
    assert.equal(result.ok, true);
    assert.equal(result.headline, "Loaves for everyone");
    assert.equal(result.mood, 72);
    assert.equal(result.sideEffect, "The bakery ran out of flour by noon.");
    assert.deepEqual(
        result.residents.map((r) => r.name),
        ["Maren", "Odo", "Pell", "Sable"],
    );
    assert.equal(result.residents[0].mood, "happy");
});

test("parseDay fills a missing resident with a calm routine line", () => {
    const raw =
        '{"headline":"Quiet day","residents":[{"name":"Maren","mood":"happy","did":"Sold out early."}],"side_effect":"","mood":"55"}';
    const result = parseDay(raw);
    assert.equal(result.ok, true);
    assert.equal(result.mood, 55);
    assert.deepEqual(result.residents[1], {
        name: "Odo",
        mood: "calm",
        did: "Kept to the usual routine.",
    });
});

test("parseDay fails safely on unusable replies", () => {
    for (const raw of [
        "",
        "No JSON here.",
        "{not json}",
        "[]",
        '{"headline":"","mood":50,"residents":[]}',
        '{"headline":"Day","mood":50,"residents":"none"}',
        '{"headline":"Day","mood":"very","residents":[]}',
    ]) {
        assert.equal(parseDay(raw).ok, false, JSON.stringify(raw));
    }
});

test("normalizeMood maps words to the five moods", () => {
    assert.equal(normalizeMood("happy"), "happy");
    assert.equal(normalizeMood("amused"), "amused");
    assert.equal(normalizeMood("worried"), "worried");
    assert.equal(normalizeMood("angry"), "angry");
    assert.equal(normalizeMood("confused"), "calm");
});

test("moodAverage rounds the mean and is 0 with no days", () => {
    assert.equal(moodAverage([]), 0);
    assert.equal(moodAverage([{ mood: 50 }, { mood: 70 }]), 60);
    assert.equal(moodAverage([{ mood: 50 }, { mood: 51 }]), 51);
});

test("ending gives a title for each mood band", () => {
    assert.match(ending(80).title, /Beloved/);
    assert.match(ending(60).title, /Steady/);
    assert.match(ending(40).title, /Mixed/);
    assert.match(ending(10).title, /remembers/i);
    assert.match(ending("x").title, /goes on/);
});

test("shareText builds a plain-text town record", () => {
    const text = shareText({
        rules: ["Every new arrival gets a free loaf of bread."],
        history: [
            {
                day: 1,
                headline: "Bread for strangers",
                sideEffect: "The ferry queue grew.",
                mood: 68,
            },
        ],
    });
    assert.match(text, /Cobblewick — my days as Rulekeeper/);
    assert.match(text, /Every new arrival gets a free loaf of bread\./);
    assert.match(text, /Day 1 — Bread for strangers \(town mood 68 of 100\)/);
    assert.match(text, /Side effect: The ferry queue grew\./);
    assert.match(text, /Average town mood: 68 of 100 — Steady hand/);
});

test("errorText explains common HTTP failures", () => {
    assert.match(errorText(null), /Could not reach Pollinations/);
    assert.match(errorText({ status: 401 }), /sign-in/);
    assert.match(errorText({ status: 402 }), /balance/);
    assert.match(errorText({ status: 429 }), /busy/);
    assert.match(errorText({ status: 500 }), /server error/);
});
