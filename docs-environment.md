# Environment check — 16 Dec 2026, before the 00:01 start

Everything below was run and observed on the Linux box the build will use. Nothing here is from documentation alone.

## Toolchain present

| Thing | Version / state | Evidence |
|---|---|---|
| Node | v22.24.0 | `node -v` (Omega needs >=22.18) |
| npm | 10.9.9 | `npm -v` |
| git | 2.34.1 | `git --version`; **Tirion's doctor warns** it wants 2.42 for checkpoint integrity |
| Tirion | 0.5.0.983, installed to `~/.local/bin` | `tirion doctor --json` → `ok: true`, 4 warnings, 0 failures |
| Omega CLI | 1.4.1 | `omega --version` |
| Omega packages | `@future-agi/omega-core` 1.4.1, `-sdk` 1.4.1, `-memory` 1.4.1 (Apache-2.0, `engines.node >=22.18`) | `npm view`, installed and imported |

## Tirion: what actually works here

- `tirion doctor --json` passes. Warnings: provider not configured; no cron/user manager (automations only run while Tirion is open, which does not matter to us); `idle_sleep` failed (`systemd-inhibit` exits 1, so this box cannot block sleep — irrelevant on a cloud box, fatal on a laptop with the lid closed); git older than 2.42.
- Headless run without a credential fails cleanly and informatively:
  `tirion --prompt "..." --format result-json` → exit code 1, and the JSON carries
  `{"outcome":{"status":"failed"},"exit_code":1,"exit_classification":"failure","tools":{...},"permissions":{"mode":"allow-and-record"},"usage":{},"model_steps":0,"sandbox_degraded":false,"approval_bypass":false,"error":"Choose primary credentials in this Provider profile's Authentication settings"}`.
  That is the exact shape the ledger will store: `outcome.status`, `usage`, `model_steps`, `permissions`, `error`.
- Sign-in can be done without a browser window on someone's screen: `tirion auth login --device` (ChatGPT device code), `--manual` (paste the address the browser ends on), `--no-browser` (print the URL). So a headless ChatGPT sign-in is possible if a signed-in ChatGPT session exists in the cloud browser.
- Flags confirmed to exist exactly as the plan uses them: `-p/--prompt`, `-C/--cd`, `--access {manual,workspace,auto,full}`, `--shell-sandbox {required,best-effort,off,external}`, `--allow-tool`, `--deny-tool`, `--max-model-requests`, `--no-subagents`, `--session-id`, `--resume`, `--format {text,jsonl,result-json}`, `--prompt-permission-mode`, `--allow-network[=DOMAINS]`, `--output-schema`, `--output-schema-retries`, `--timeout`, `--result-file`, `--ephemeral`, `--instructions-file`, `--extra-instructions`.
- `tirion vortex setup --cloud eu --organization <org> --project <key> < token.txt` and `tirion vortex status --json` both exist, so the Vortex connection can be wired headlessly from a token file instead of a UI.
- `--output-schema` restrictions that shaped our schemas: only `type`, `properties`, `required`, `additionalProperties`, `items`, `enum` and nested `anyOf`. `pattern`, `minimum`, `$ref`, `oneOf` are refused. Also refused on some providers while tools are offered (Groq, Cerebras, Ollama, OpenRouter fallback lists, and others); OpenAI models keep the schema on the wire.

## Omega: the CLI surface that NightJury will sit on

All confirmed by `omega <cmd> --help` on 1.4.1:

- `omega delegated-work run --command <cli> --task "..." [--arg] [--pass-env] [--work-item-id] [--proof-ref] [--store]` — runs a CLI worker, which is how Tirion gets called.
- `omega delegated-work patch-capture --workspace <dir> --patch-base <ref> [--max-files] [--json]` — captured a real diff in a test repo and returned `odw-<id>` with `files`, `insertions`, `deletions`, `baseRef`, `headRef`, `diff`.
- `omega delegated-work patch-policy-eval <recordId> [--max-files] [--max-insertions] [--protected-path] [--check]` — returned `status: blocked, riskLevel: high` with `--max-insertions 0` and **exit code 1**, and `status: passed` with sane limits and **exit 0**. It already treats `package.json` and lockfiles as warning paths and `.env`/secrets/keys as protected. This is the first half of the Auditor, for free.
- `omega delegated-work patch-release-gate <recordId> [--review-record-id] [--merge-record-id] [--rest-record-id] [--check]` — exits 1 until review, merge and rest records exist. This is the Judge's promotion step.
- `omega proof validate <receipt> --require-passed`, `proof save`, `proof list`, `proof summary`.
  The receipt protocol is **`omega-evidence-proof/v0`** and the object requires a top-level `status` (`passed|failed|warning|skipped`), `surface`, `subject{kind,id,ref}`, `checks[{id,status,assertions[]}]`, optional `evidenceRefs`, `metrics`, and an `integrity{algorithm:"sha256",digest}`. A receipt missing `status` is rejected with `$.status: Expected passed, failed, warning, or skipped.` The factory is `createOmegaEvidenceProofReceipt` in `@future-agi/omega-memory`.
- `omega worker [--run-store .omega/runs.sqlite] [--max-runs] [--watch] [--recover-stale-after-ms] [--worker-id] [--provider ...] [--max-turns]`.
- `omega durable-task due-run --spec omega.agent.json --schedule-id ... --task-id ... --cadence daily [--run-store]`.
- `omega agent-mailbox open/send/claim/ack/close`, `omega workers recovery-plan`, `omega workers apply-recovery`, `omega code-worker chat/continue/proof/eval/mailbox-run/daemon`, `omega worker-runtime manifest/run/admit`.
- `omega init` scaffolds a working project (`omega.agent.json`, `omega.workflow.json`, `omega.eval.json`, `AGENTS.md`, `.omega/`, `.env.example`) and reported a first-run readiness score of 91 with the echo model.
- Library symbols confirmed present in the installed packages: `defineWorkflow`, `AgentWorkflowRunner`, `CommandSubagentRunner`, `SubagentSupervisor`, `createShellSubagentProfile`, `LocalSandbox`, `defineHarness`, `runAgent`, `runVerifiedTaskTree`, `runSociety`, `defineTeam`, `createOmegaEvidenceProofReceipt`.

## One discovery that changes the plan for the better

Omega ships an adversarial verification subsystem, protocol `omega-adversarial-verify/v0`, with
`createExecutedAdversarialVerifier`, `createModelAdversarialVerifier`, `buildAdversarialVerifyPrompt`,
`adversarialVerificationRefutedClaim`, `adversarialVerificationExhaustedReason` and
`AdversarialVerificationExhaustedError`.

So the Prosecutor should not be hand-rolled: it should be Omega's executed adversarial verifier, with Tirion
writing the refuting test and running it. That is a first-class Omega feature used for exactly what it is for,
which is also the strongest thing to show a Future AGI judge. The exact signatures still need reading at build
time (the symbols are in `omega-core/dist/`, not in the `contract-verifier.d.ts` I first guessed).

## Not available here

- No model credential yet (see the credential plan). Nothing else is blocked by it: the Omega scaffolding, the
  SonarQube project, the repo, the Auditor and the ledger all work without one.
- No Docker, so no local SonarQube Server: SonarQube Cloud only, which is what the hackathon wants anyway.
- No cron/systemd: the six-hour run is a supervised foreground process under a detached shell, not a system service.
