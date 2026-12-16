# Target repository measurement, 16 Dec 2026

Cloned shallow into /tmp/targets, installed and tested on the build box (Node 22.24, npm 10.9.9). Times are wall clock on this box and will differ elsewhere.

| repo | licence | src LOC | src files | test files | install | test | result | network in tests |
|---|---|---|---|---|---|---|---|---|
| **markedjs/marked** | MIT | 7,848 | 16 | 7 | 15 s | `test:unit` 7 s, `test:specs` 29 s | both exit 0, all green | 0 files |
| expressjs/express | MIT | 2,776 | 6 | mocha suite in `test/` | 13 s (`npm install`; **`npm ci` fails, no lockfile**) | 3 s | 1,290 passing, exit 0 | 0 files |
| iamkun/dayjs | MIT | 10,282 | — | 94 | 25 s | jest 8.7 s | **1 of 93 suites fails on a clean checkout** (TZ-dependent), 793/794 tests pass | 0 files |
| colinhacks/zod | none at root (monorepo) | 50,235 | — | 204 | not run | not run | needs the repo's own `nub` runner and a workspace build | — |

Proxy signals for "there is real work here" (counts of patterns Sonar flags, not Sonar counts):

| repo | `==`/`!=` | `var` | nested ternaries on one line | empty-ish catch |
|---|---|---|---|---|
| marked | 14 | 14 | 139 | 6 try blocks |
| express | 3 | 214 | 0 | 2 try blocks |

## Decision

**Primary target: markedjs/marked.** MIT, 7,848 lines of real parser code, no network in its tests, and a
verification loop of 7 seconds for the fast check and 36 seconds for the full check, both green on a clean
checkout. That loop speed is what makes a six-hour run produce many attempts rather than three.

**Secondary target: expressjs/express.** Fastest loop on the box (16 s total), 1,290 passing tests, but only
2,776 lines, so it will supply far fewer issues and is a better second lane than a main target. Note it needs
`npm install`, not `npm ci`.

**Rejected: dayjs.** Fast (8.7 s) but its suite is TZ-dependent and **one suite already fails on a clean
checkout here**. An unattended crew needs a green baseline to tell its own breakage from the repo's, and a
pre-existing failure makes every receipt ambiguous.

**Rejected: zod.** 50,000 lines is attractive, but it is a monorepo with a custom `nub` runner, no root licence
field, and a workspace build before tests. Tooling risk in the first hours of a hackathon is not worth it.

## The number I could not measure before 00:01

Open SonarQube issue count needs a SonarQube Cloud project, and the hackathon rules (and the plan) say that
project is created after the start. The public badge API answered for guessed project keys with an error SVG,
and `api/components/search` needs an organization, so there was no honest way to read a real count today.

Decision rule for 00:01, in order, applied to the imported project:

1. Import marked into SonarQube Cloud, run the first analysis on main, then read
   `/api/issues/search?componentKeys=<key>&resolved=false&ps=1` and take `total`.
2. If `total` >= 60 with at least 10 of type BUG or VULNERABILITY, marked is the target.
3. If `total` < 60, import express as the second lane and let the crew work both (marked for volume, express
   for a fast, small, fully visible demo lane).
4. If marked somehow has fewer than 20 issues, swap in dayjs and baseline its known failing suite explicitly in
   the receipts (record the failing test ids at the base commit so "no new failures" is still checkable).

Nothing above assumes a number I did not measure. The LOC, loop times and green/red baselines are measured; the
issue count is the one thing that has to wait for the project to exist.
