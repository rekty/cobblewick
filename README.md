[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

# Cobblewick

Make a rule for a small hill town and watch four AI residents live with it, day by day. Some rules work. Some have side effects nobody expected. You can post up to two active rules, repeal one, and add a new rule as the town goes on.

Built for [Pollinations quest #24033](https://github.com/pollinations/pollinations/issues/24033).

## Live

https://rekty.github.io/cobblewick/ · recorded example: https://rekty.github.io/cobblewick/?example

## How it works

- **You are the Rulekeeper:** write a rule up to 100 characters, or pick one of the suggestions. Up to two rules are active at once; a third replaces the oldest one. Repeal a rule before the next day starts.
- **The residents:** Maren the baker, Odo the ferryman, Pell the schoolteacher and Sable the lamplighter each react in their own way. The narrator can show them obeying a rule, stretching it, ignoring it or finding a loophole.
- **One day, one call:** each day sends one `POST https://gen.pollinations.ai/v1/chat/completions` request to `openai/gpt-5.4-nano` (`paid_only: false`, so quest credit works). The system prompt asks for one JSON object: `headline`, four `residents` entries (name, mood, one line about what they did), one `side_effect` sentence and a town `mood` from 0 to 100. `parseDay()` reads the reply defensively; bad replies can be retried without losing the day.
- **Five days:** after each day the report card, diary and town mood bar update. After five days the average mood gives an ending title and note, and the whole record can be copied as plain text.
- **Sign in and pay from your own balance:** the official Pollinations Connect drop-in (`@pollinations/ui` `connect.js`, `<polli-connect models="text" budget="5" expiry="7" permissions="profile,usage">`). The app reads `apiKey` from the widget and never asks for, shows or stores a key. There is no App Key.
- **No storage:** rules, days and the report live in page memory only. Reloading clears the town. Nothing is sent anywhere except Pollinations.
- **Recorded example:** `?example` (or the "See a recorded example" button) replays five days recorded from the live model with `scripts/record-example.mjs`. The rules and sample town are labelled as an example and cost nothing.
- **Errors:** 400, 401, 402, 403, 429 and 5xx replies become short plain messages that say what to do next.

## Tests

```bash
node --test
```

Covers `town.js`: rule clamping and the two-rule limit, repealing, narrator message building, parsing normal and broken replies, missing-resident fill, mood normalisation, average mood, ending titles, share text and error messages.

## Run locally

Static files. No build step. Serve the folder:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/` and connect with Pollinations, or `http://localhost:8080/?example` for the recorded example.

## Files

```
index.html                 layout
app.js                     page flow, Pollinations call, rendering
town.js                    pure helpers: rules, prompt, reply parser, mood, share text
example.js                 recorded five-day example
style.css                  responsive visual design
scripts/record-example.mjs dev script that recorded example.js from the live model
test/town.test.mjs         unit tests
```
