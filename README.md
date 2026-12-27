# Last Rites

[![Replay and tests](https://github.com/Gokuljawahar/last-rites/actions/workflows/check.yml/badge.svg)](https://github.com/Gokuljawahar/last-rites/actions/workflows/check.yml)

For the lead of a legacy migration who is afraid to delete old endpoints, Last Rites hunts for proof that each "dead" endpoint is still needed, then opens the removal pull request or refuses.

**[See the evidence](https://gokuljawahar.github.io/last-rites/)** · [See the removal pull request](https://github.com/Gokuljawahar/last-rites-demo-shop/pull/1)

## A blind test written by Gemini, with simulated traffic

Gemini wrote 8 new endpoints for the demo shop, their callers and the answer key: 5 still needed, 3 dead. Last Rites was [tagged](https://github.com/Gokuljawahar/last-rites/tree/blind-test-1) before the files were added. It ran once, and its verdicts were pushed before the key was shared with the Claude Code session that ran it.

| Method | Wrong deletions | Dead but blocked |
| --- | --- | --- |
| Logs only | 5 of 5 | 0 of 3 |
| Logs + text search for the full path | 3 of 5 | 2 of 3 |
| Logs + text search for the last part of the path | 2 of 5 | 3 of 3 |
| **Last Rites** | **0 of 5** | **0 of 3** |

A wrong deletion is an endpoint cleared for removal that is still needed.

**The miss:** Last Rites kept 4 of the 5 needed endpoints. For the fifth, `POST loyalty_sync/record_tap`, it answered Not proven. It found the Nginx rule that sends card terminals there, but no terminal code and nothing saying how often they call. The deletion was blocked, but a person would still have to find the answer.

**What this does not show:** this is 8 endpoints and one run, not an independent human test. Gemini's key names what several cases were meant to test, such as commented-out code and test-only callers, and those are traps the agent instructions already cover. The config was widened to include the new files' folders before the run. Nobody ran the new endpoints. From reading the code, the shop's login check would stop the loyalty calls as written.

The key, verdicts and evidence are in [`evidence/blind-1`](evidence/blind-1). Score them again with `node evidence/blind-1/score.mjs`.

## Our own benchmark

20 endpoints with no traffic in 90 days: 8 still needed, 12 dead.

| Method | Wrong deletions | Dead but blocked |
| --- | --- | --- |
| Logs only | 8 of 8 | 0 of 12 |
| Logs + text search for the full path | 6 of 8 | 4 of 12 |
| Logs + text search for the last part of the path | 3 of 8 | 6 of 12 |
| **Last Rites** | **0 of 8** | **0 of 12** |

Last Rites gave this result in all four runs we made, at 123 to 151 seconds and $2.09 to $2.49 (list price) each. Evidence for the first three is in [`evidence/`](evidence); the fourth was recorded for the demo video.

**Read this score with care.** The same author wrote the endpoints, the answer key and the agent instructions, and the instructions name some of the traps, such as commented-out code. Two of the 20 endpoints were also used while building the tool. The key was committed before the first measured run and has not changed. Expect misses on a codebase we did not write.

One answer is debatable. `giftcards/balanceCard` is marked as needed because a yearly customer message links to it, but the shop would ask those customers to log in. An agent pointed this out during the first run. We left the key as it was.

## Why logs are not enough

A 90-day log misses a job that runs once a year about 75% of the time:

(365 - 90) / 365 = 275 / 365 = 75.3%

This assumes the job's date has nothing to do with when the log was taken.

## Five minutes for judges

Needs Node 20+ and git. No API key and no AI: this replays the stored evidence, checks every citation against the shop's code again, and recomputes every verdict.

```bash
git clone https://github.com/Gokuljawahar/last-rites.git
cd last-rites
npm ci
npm run setup:demo
npm run bench
npm test
```

Then open `.work/bench-replay/index.html`. Each endpoint links to its Irys evidence graph. The [removal pull request](https://github.com/Gokuljawahar/last-rites-demo-shop/pull/1) is real and waits for a person.

To run the agents yourself, sign in to [Claude Code](https://claude.com/claude-code) and use `npm run bench:live`.

## How it decides

Six read-only agents each search one hiding place: schedules, URLs built in code, templates and database content, old clients, docs, and git history. They report findings. They never see or set a verdict.

| Verdict | When |
| --- | --- |
| Retire | Every search finished, no proof of life, log window long enough |
| Keep | At least one confirmed proof of life |
| Not proven | A search failed, a source is missing, a citation is wrong, or the logs are too short |

These rules are plain code with tests:

1. **Log window** (`src/cadence.js`): 90 days of logs cannot clear a yearly job. Cron lines are parsed by code, whatever the agent says.
2. **Verdict** (`src/verdict.js`): a function of stored findings.
3. **Citations** (`src/citations.js`): the quoted text must be on the cited line.
4. **Refusal by default**: errors, timeouts and gaps give Not proven. An agent that did not open the files it was given counts as a failed search.
5. **No automatic merge** (`src/pr.js`): the pull request names who must approve it.

## What Irys does here

Each endpoint gets its own [Irys Blackboard](https://www.npmjs.com/package/@iqidis/blackboard-mcp).

- The six searches are critical open questions. Until each is answered, the Irys convergence gate stays shut and code cannot return Retire.
- "The logs say it is dead" is stored as a claim. A proof of life contradicts it, and Irys marks it disputed.
- The verdict is computed from what is read back from Irys, so it can be replayed later, without AI, by someone who does not trust us.
- `bb_export` produces the evidence graph for each endpoint.

A plain script would give a list of matches. It would not record which questions are still open.

Running the server (`node probes/blackboard-probe.mjs`) showed limits we had to cover ourselves: it accepts made-up sources, an empty board counts as converged, only critical questions hold the gate, and a note saying "search failed" can close a question.

## Use it on your repo

CodeIgniter 4 with auto-routing. Copy `demo/last-rites.json`, point it at your repo and log, then:

```bash
node src/cli.js run --config last-rites.json
node src/cli.js pr "GET customers/faxSheet" --config last-rites.json --dry-run
```

If a source does not exist, say so and sign it: `"clients": { "absent": "we never had a mobile app", "by": "Asha" }`. Otherwise every verdict is Not proven.

Your code is sent to Claude by the agents.

## Simulated in the demo

- The access log, made by `demo/make-log.mjs`
- The 20 endpoints and their callers, added to Open Source Point of Sale by `demo/steps-*.mjs`
- The old mobile client
- The blind test's 8 endpoints, their callers and their access log

## Limits

- It only sees what is in the repo. A partner nobody wrote down is invisible, so a person still approves.
- PHP and CodeIgniter 4 only. Methods inherited from shared controllers and routes with placeholders in the handler are not judged.
- It removes the controller method, not views or models left unused by it.
- Agents can miss things, and text in a repo could try to mislead them.
- The Irys server depends on a `zod` version with a known denial-of-service advisory ([GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)), so `npm ci` reports two high severity entries: `zod` and the Irys server that uses it. There is no compatible fix yet. The server runs locally and receives short lists built by our code, along with text written by the agents. The worst case we know of is a crashed run.

## Closest prior work and tools

- [Boomsma's 2012 TU Delft thesis with Hostnet](https://repository.tudelft.nl/record/uuid:2bee12f5-22da-45fc-9576-c61808562a78) recorded which PHP files were used in production. With that data, two people removed 2,740 files, more than 28% of one application, in about a day. It warns that VAT reports are used only once a year, and leaves it to people to know that. Last Rites is not the first tool to find dead PHP code. It adds the search for evidence that a rare job still needs the code, and the refusal when that evidence cannot be checked.
- [Tombstone](https://github.com/scheb/tombstone) and [ShipMonk's dead code detector](https://github.com/shipmonk-rnd/dead-code-detector) look for evidence that PHP code is dead. Last Rites looks for evidence that it is alive, including outside the PHP, and refuses when it cannot finish looking.

## Licence

MIT. The demo shop is [Open Source Point of Sale](https://github.com/opensourcepos/opensourcepos), under its own licence.
