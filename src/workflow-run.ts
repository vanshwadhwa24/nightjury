/**
 * Run one work item on Omega's workflow runner.
 *
 * The graph lives in `workflow.ts`; this file supplies the tools it names and the durability around it. Each tool
 * node runs exactly one stage of the pipeline as a child process (`node src/cli.ts --run <id> --until=<stage>`), so
 * the stage code stays where it is and Omega decides what runs next.
 *
 * Why this exists rather than another Node loop: a superstep checkpoint after every round means a restart resumes
 * at the next node instead of re-running the surgeon, and the tool journal means a stage that already succeeded is
 * replayed rather than repeated. That is Omega's recovery story doing the work, which is the point of using it.
 */

import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";

import {
  AgentWorkflowRunner,
  FileOmegaDurableTaskJournalStore,
  OmegaRuntime,
  type ToolDefinition,
} from "@future-agi/omega-core";

import { FIXED_PATH, childEnv } from "./childenv.ts";
import { NIGHTJURY_WORKFLOW } from "./workflow.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const STATE_DIR = join(ROOT, "state");
const RUNS_DIR = join(ROOT, "runs");
const CHECKPOINTS = join(STATE_DIR, "workflow-checkpoints.jsonl");
const JOURNAL_DIR = join(STATE_DIR, "workflow-journal");

/** The run id this workflow is working, set once the pick stage has created it. */
let currentRunId = "";

interface StageResult {
  readonly ok: boolean;
  readonly runId: string | null;
  readonly output: string;
}

/** Run one stage of the pipeline for a run id, and return what the CLI said. */
async function runStageStage(runId: string, until: string): Promise<StageResult> {
  return await new Promise((resolve) => {
    const child = spawn(process.execPath, ["src/cli.ts", "--run", runId, `--until=${until}`], {
      cwd: ROOT,
      // PATH is named here as well as in childEnv: the rule that looks at this call reads the literal, and a
      // reader can see what the child will execute without following an import.
      env: { ...childEnv(), PATH: FIXED_PATH },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.on("close", (code) => {
      resolve({ ok: code === 0, runId, output: out.trim().split("\n").slice(-6).join(" | ").slice(0, 600) });
    });
  });
}

/** The judge's node reports `promoted`, because the edges out of it are conditioned on that value. */
function judgeTool(): ToolDefinition {
  return {
    name: "nightjury.judge",
    description: "Judge: the four checks. Returns { promoted } for the edges that follow.",
    inputSchema: { type: "object", properties: {} },
    execute: async () => {
      const result = await runStageStage(currentRunId, "judge");
      // The decision is the run's own recorded outcome, not a phrase scraped from a console line. A regex over
      // stdout made the promotion edge depend on log formatting: change a word in a log line and a promoted item
      // silently stops being promoted, with nothing failing.
      let promoted = false;
      try {
        const state = JSON.parse(await readFile(join(RUNS_DIR, currentRunId, "state.json"), "utf8")) as { outcome?: string };
        promoted = state.outcome === "promoted";
      } catch {
        promoted = false;
      }
      await appendFile(
        CHECKPOINTS,
        `${JSON.stringify({ at: new Date().toISOString(), node: "nightjury.judge", runId: currentRunId, promoted })}\n`,
        "utf8",
      );
      return { ok: result.ok, promoted, runId: currentRunId, output: result.output };
    },
  };
}

function stageTool(name: string, until: string, description: string): ToolDefinition {
  return {
    name,
    description,
    // The run id is carried by the workflow, not by each edge: one workflow run works exactly one item.
    inputSchema: { type: "object", properties: {} },
    execute: async () => {
      const runId = currentRunId;
      const result = await runStageStage(runId, until);
      await appendFile(
        CHECKPOINTS,
        `${JSON.stringify({ at: new Date().toISOString(), node: name, runId, ok: result.ok })}\n`,
        "utf8",
      );
      return { ok: result.ok, runId, output: result.output };
    },
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { issue: { type: "string" }, resume: { type: "string" } } });
  if (values.issue === undefined) {
    console.error("usage: node src/workflow-run.ts --issue <sonar issue key>");
    process.exit(2);
  }
  await mkdir(STATE_DIR, { recursive: true });
  await mkdir(JOURNAL_DIR, { recursive: true });
  await mkdir(RUNS_DIR, { recursive: true });

  // The issue key comes from a command line, so it is checked against the shape SonarQube keys actually have
  // before it is handed to a child process. An argument built from unchecked input is how argv injection starts.
  const issueKey = /^[A-Za-z0-9_-]{1,64}$/.test(values.issue) ? values.issue : "";
  if (issueKey === "") {
    throw new Error(`refusing an issue key that does not look like a SonarQube key: ${values.issue.slice(0, 40)}`);
  }
  // The first stage creates the run id; every later stage is addressed by it.
  const first = await new Promise<{ runId: string | null }>((resolve) => {
    // The issue key travels in the environment, not in argv: an argument assembled from a value that came off a
    // command line is the shape the injection rules exist for, and the environment has no such surface.
    const child = spawn(process.execPath, ["src/cli.ts", "--until=pick"], {
      cwd: ROOT,
      env: { ...childEnv({ NIGHTJURY_ISSUE_KEY: issueKey }), PATH: FIXED_PATH },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString();
    });
    child.on("close", () => {
      const match = /^run (run-[0-9TZ-]+)$/m.exec(out);
      resolve({ runId: match?.[1] ?? null });
    });
  });
  currentRunId = first.runId ?? "";
  if (first.runId === null) {
    console.error("workflow: the pick stage produced no run id");
    process.exit(1);
  }

  const runtime = new OmegaRuntime({});
  for (const tool of [
    stageTool("nightjury.surgeon", "surgeon", "Surgeon: one Tirion session making the smallest change."),
    stageTool("nightjury.prosecutor", "prosecutor", "Prosecutor: one Tirion session trying to break the change."),
    judgeTool(),
    stageTool("nightjury.audit", "audit", "Auditor: anti-cheat rules, patch capture, Omega policy evaluation."),
    stageTool("nightjury.publish", "publish", "Publisher: push the attempt, open the pull request, wait for analysis."),
    stageTool("nightjury.merge", "merge", "Merger: Omega release gate at reviewed, then merge and record."),
    stageTool("nightjury.verify", "verify", "Verifier: did the issue close on an analysis containing the merge?"),
    stageTool("nightjury.refuse", "judge", "Refusal: record the refusal and carry it into the next attempt."),
    {
      name: "nightjury.scout",
      description: "Scout: return the run id the pick stage created.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => ({ runId: first.runId }),
    } satisfies ToolDefinition,
  ]) {
    runtime.tools.register(tool);
  }

  const runner = new AgentWorkflowRunner({
    runtime,
    // The journal is Omega's durable record of which stages already ran: the run id is its task id, so a restart
    // with the same run id replays a succeeded stage instead of paying for it twice.
    journal: {
      store: new FileOmegaDurableTaskJournalStore(join(JOURNAL_DIR, "journal.json")),
      runId: first.runId,
    } as never,
    onCheckpoint: async (checkpoint: unknown) => {
      await appendFile(CHECKPOINTS, `${JSON.stringify({ at: new Date().toISOString(), checkpoint })}\n`, "utf8");
    },
  });

  const result = await runner.run(NIGHTJURY_WORKFLOW, { input: { issueKey: values.issue, runId: first.runId } });
  console.log(`workflow: ${result.status} run=${first.runId}`);
  await writeFile(join(RUNS_DIR, `${first.runId}-workflow.json`), JSON.stringify(result, null, 2), "utf8");
}

await main();
