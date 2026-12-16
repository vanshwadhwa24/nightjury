# WINNING_CHECKLIST.md

Every mandatory requirement, with its current state and the evidence that will settle it.
Status values: `TODO` / `IN PROGRESS` / `DONE`. Nothing is marked DONE without a link or a command output.

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Public GitHub repo, started during the hackathon | DONE | https://github.com/vanshwadhwa24/nightjury, first commit e9244d1 at 00:05 IST on 17 Dec |
| 2 | MIT (or other OSI) licence committed | DONE | LICENSE in the repo, chosen at creation |
| 3 | README explains what the agents do and how to run them | TODO | `README.md` |
| 4 | Built with Tirion as the primary coding tool | TODO | `runs/build/*.json` (Tirion result-json per change), session ids and costs in EXECUTION_LOG.md |
| 5 | Repo connected to SonarQube Cloud, quality gate passing on main | IN PROGRESS | https://sonarcloud.io/project/overview?id=vanshwadhwa24_nightjury imported; gate status still NONE until a real analysis of code runs |
| 6 | SonarQube issues found and fixed visibly | TODO | issue keys closed per promoted change, before/after counts |
| 7 | Agents run on Omega | TODO | `omega.agent.json`, workflow file, `runs/*/ledger.jsonl`, run store |
| 8 | Clear agent roles handing work to each other | TODO | ARCHITECTURE.md roles table, ledger `actor` field |
| 9 | Progress saved, no finished work repeated after a restart | TODO | checkpoint files, journal, two runs with the same item proving no double promote |
| 10 | At least 6 hours unattended, with a log | TODO | `runs/night-shift.log` with >=6h span, first and last timestamps |
| 11 | Pull-the-plug test: stop mid-job, restart, resume | TODO | screen recording + log lines `crash` then `resumed`, same run id |
| 12 | Nothing merged without the SonarQube gate passing | TODO | ledger `gate_passed` before every `promoted`; gate API output |
| 13 | Demo video <= 3 minutes showing Tirion+SonarQube, agents at work, the plug test | TODO | video URL |
| 14 | Feedback form on Tirion and Omega submitted | TODO | confirmation |
| 15 | Star Omega on GitHub (bonus draw) | TODO | star visible on the repo |
| 16 | Social posts on X and LinkedIn, tagging Sonar, Future AGI, WeMakeDevs (bonus) | TODO | post URLs, requires his approval of the words |

## Quality bar for our own repository

| Check | Status |
|---|---|
| `npm ci && npm test` green on a clean clone | TODO |
| SonarQube gate green on main, on real code (not a skeleton) | TODO |
| No `// NOSONAR` or suppression anywhere in our own code | TODO |
| Ledger chain verifies on a fresh clone | TODO |
| One documented command starts a night (`npm run night`) | TODO |
