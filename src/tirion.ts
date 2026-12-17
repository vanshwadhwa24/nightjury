/**
 * Tirion, run headlessly as a worker. The crew never edits code itself: every change comes from one of
 * these runs, and each run leaves a session id and a cost behind so the ledger can point at it later.
 *
 * Two things here are load-bearing and easy to get wrong:
 * - the model must be a free-tier lite model, because the default has no free quota at all;
 * - the run must be capped with --max-model-requests, because an agent that keeps trying is a bill.
 */

import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sh } from "./git.ts";

export interface TirionRunOptions {
  readonly workdir: string;
  readonly prompt: string;
  readonly schemaPath?: string;
  readonly maxModelRequests?: number;
  readonly timeoutSeconds?: number;
  readonly access?: "manual" | "workspace" | "auto" | "full";
  readonly sessionId?: string;
  readonly model?: string;
}

export interface TirionResult {
  readonly outcome: "completed" | "incomplete" | "failed" | "cancelled" | "rate_limited" | "unknown";
  readonly finalText: string;
  readonly structuredOutput: unknown;
  readonly sessionId: string | null;
  readonly costUsd: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly exitCode: number;
  readonly error: string | null;
  /**
   * True when the provider refused the call because the quota is spent, not because the work failed.
   *
   * These two look identical in an exit code and they are not the same event: a 429 has a reset time and no
   * bearing on the change under review, while a model failure is evidence about the item. A ledger that records
   * "surgeon failed" when the truth is "we ran out of quota" is misleading evidence, so the distinction travels.
   */
  readonly rateLimited: boolean;
  readonly retryAfterSeconds: number | null;
}

interface ResultJson {
  readonly outcome?: { status?: string };
  readonly final_text?: string;
  readonly structured_output?: unknown;
  readonly session_id?: string;
  readonly usage?: {
    readonly session?: { readonly input_tokens?: number; readonly output_tokens?: number; readonly estimated_usd_micros?: number };
  };
  readonly error?: string;
}

/** "Please retry in 8h45m19.1s" is the only place the reset time is stated; read it rather than guess. */
function retryAfter(text: string): number | null {
  const match = /retry in (?:([0-9]+)h)?(?:([0-9]+)m)?([0-9.]+)s/i.exec(text);
  if (match === null) {
    return null;
  }
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return Math.round(hours * 3600 + minutes * 60 + seconds);
}

function asOutcome(status: string | undefined): TirionResult["outcome"] {
  switch (status) {
    case "completed":
    case "incomplete":
    case "failed":
    case "cancelled":
      return status;
    default:
      return "unknown";
  }
}

/** Run one prompt. Returns the parsed result whether it succeeded or not; the caller decides. */
export async function runTirion(options: TirionRunOptions): Promise<TirionResult> {
  const scratch = await mkdtemp(join(tmpdir(), "nightjury-tirion-"));
  const promptPath = join(scratch, "prompt.md");
  await writeFile(promptPath, options.prompt, "utf8");

  const args = [
    "--prompt",
    `@${promptPath}`,
    "--mode",
    "build",
    "--format",
    "result-json",
    "--prompt-permission-mode",
    "fail-on-ask",
    "--access",
    options.access ?? "auto",
    "--max-model-requests",
    String(options.maxModelRequests ?? 14),
    "--timeout",
    String(options.timeoutSeconds ?? 420),
    "--build-base-model",
    options.model ?? process.env.TIRION_MODEL ?? "gemini-3.1-flash-lite",
  ];
  if (options.schemaPath !== undefined) {
    args.push("--output-schema", `@${options.schemaPath}`);
  }
  if (options.sessionId !== undefined) {
    args.push("--resume", options.sessionId);
  }

  const result = await sh("tirion", args, options.workdir);
  const parsed = parseResultJson(result.stdout);

  const errorText = `${parsed?.error ?? ""} ${result.stderr ?? ""}`;
  const rateLimited = /RESOURCE_EXHAUSTED|quota exceeded|exceeded your current quota|too many requests|\b429\b/i.test(errorText);
  return {
    outcome: rateLimited ? "rate_limited" : asOutcome(parsed?.outcome?.status),
    finalText: parsed?.final_text ?? "",
    structuredOutput: parsed?.structured_output ?? null,
    sessionId: parsed?.session_id ?? null,
    costUsd: (parsed?.usage?.session?.estimated_usd_micros ?? 0) / 1_000_000,
    inputTokens: parsed?.usage?.session?.input_tokens ?? 0,
    outputTokens: parsed?.usage?.session?.output_tokens ?? 0,
    exitCode: result.exitCode,
    error: parsed?.error ?? (result.exitCode === 0 ? null : result.stderr.slice(-600)),
    rateLimited,
    retryAfterSeconds: rateLimited ? retryAfter(errorText) : null,
  };
}

/** result-json prints one object; anything else on stdout is noise and is not treated as an answer. */
export function parseResultJson(stdout: string): ResultJson | null {
  const trimmed = stdout.trim();
  if (trimmed === "") {
    return null;
  }
  try {
    return JSON.parse(trimmed) as ResultJson;
  } catch {
    const lastLine = trimmed.split("\n").at(-1) ?? "";
    try {
      return JSON.parse(lastLine) as ResultJson;
    } catch {
      return null;
    }
  }
}
