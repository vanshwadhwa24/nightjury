# AGENTS.md — NightJury's constitution (draft, to be committed at 00:01 IST on 17 Dec)

This file is read by Tirion at the start of every session in this repository. It is the standing law for every agent that edits code here, whether it is the Surgeon, the Prosecutor or a human.

## What this repository is

NightJury is a night shift for code repair. A crew of agents picks real defects from SonarQube Cloud, changes the code with Tirion, and refuses its own work until the evidence holds: an anti-cheat audit, an adversarial prosecutor, a reproduction test, and the SonarQube quality gate. Every verdict, refusals included, goes into a hash-chained ledger, and the morning report is generated from that ledger.

## Non-negotiable rules for any code change

1. **One defect, one change.** The smallest diff that removes the reported defect. No drive-by refactors, no reformatting, no renames the defect does not need.
2. **Never silence the checker.** No `// NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, `@SuppressWarnings`, `# noqa`, `istanbul ignore`, `c8 ignore`, `biome-ignore`, `prettier-ignore`. If a rule cannot be satisfied honestly, the change is parked for a human.
3. **Never touch the bar.** Tests, fixtures, snapshots, coverage thresholds, lint config, Sonar properties, `tsconfig`, CI workflows, `package.json` and lockfiles are out of bounds for a repair. A change that needs one of them needs a person.
4. **Never weaken a test.** No `.skip`, `.only`, `xit`, `xdescribe`, `test.todo`, deleted assertions, or widened matchers.
5. **Prove it.** Run the repository's own checks for the files you touched, and report the exact command and exit code. A command you did not run is reported as `not_run`, never as passing.
6. **No new dependencies.** If the fix seems to need one, stop and park the item.
7. **Behaviour changes are allowed only when the defect is a wrong behaviour**, and then they are stated in one sentence in the report and covered by a test that fails before the change and passes after.
8. **Stop when the honest answer is "a person has to decide this".** A parked item with a clear reason is a good outcome. A change that games the check is the worst outcome this project can produce.

## How to run the checks

- Install: `npm ci`
- Fast loop: `npm run test:unit`
- Full verification: `npm run test:specs && npm run test:unit`
- Lint (report only, do not auto-fix): `npm run test:lint`
- Types: `npm run test:types`

## What the ledger records

Every attempt records: the work item, the base commit, the diff fingerprint, the Tirion session id, the anti-cheat verdict, the prosecutor's verdict, the reproduction result, the SonarQube gate status, the commit sha and the cost. Nothing is merged on an agent's word. If you are asked to change code here, that record is the audience.
