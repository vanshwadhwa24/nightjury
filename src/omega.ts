/**
 * Omega's own primitives, called as the crew calls them. Nothing here reimplements what the framework
 * already does: the patch record, the policy evaluation, the release gate and the proof store are the
 * framework's, so a reviewer can check our evidence with the framework's own tools.
 */

import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { sh } from "./git.ts";

export interface PatchCapture {
  readonly recordId: string;
  readonly filesChanged: number;
  readonly insertions: number;
  readonly deletions: number;
  readonly diff: string;
}

interface CaptureResponse {
  readonly record?: { readonly id?: string };
  readonly capture?: {
    readonly artifact?: {
      readonly files?: readonly unknown[];
      readonly stats?: { readonly insertions?: number; readonly deletions?: number };
      readonly diff?: string;
    };
  };
}

function parseJson<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    const lastLine = text.trim().split("\n").at(-1) ?? "";
    try {
      return JSON.parse(lastLine) as T;
    } catch {
      return null;
    }
  }
}

/** Capture the working-tree diff as an Omega patch record, which the policy eval and gate then read. */
export async function capturePatch(workspace: string, baseSha: string): Promise<PatchCapture> {
  const result = await sh(
    "omega",
    ["delegated-work", "patch-capture", "--workspace", workspace, "--patch-base", baseSha, "--json"],
    workspace,
  );
  const body = parseJson<CaptureResponse>(result.stdout);
  const recordId = body?.record?.id ?? "";
  if (result.exitCode !== 0 || recordId === "") {
    throw new Error(`patch-capture failed: ${(result.stderr || result.stdout).slice(0, 400)}`);
  }
  const artifact = body?.capture?.artifact;
  return {
    recordId,
    filesChanged: artifact?.files?.length ?? 0,
    insertions: artifact?.stats?.insertions ?? 0,
    deletions: artifact?.stats?.deletions ?? 0,
    diff: artifact?.diff ?? "",
  };
}

export interface PolicyEvaluation {
  readonly status: "passed" | "blocked";
  readonly riskLevel: string;
  readonly findings: readonly string[];
  readonly exitCode: number;
}

/** Omega's own patch policy: file count, insertion count and protected paths. Our rules run beside it. */
export async function evaluatePatchPolicy(
  patchRecordId: string,
  options: { maxFiles: number; maxInsertions: number; protectedPaths: readonly string[]; cwd: string },
): Promise<PolicyEvaluation> {
  const args = [
    "delegated-work",
    "patch-policy-eval",
    patchRecordId,
    "--max-files",
    String(options.maxFiles),
    "--max-insertions",
    String(options.maxInsertions),
  ];
  for (const path of options.protectedPaths) {
    args.push("--protected-path", path);
  }
  args.push("--check", "--json");
  const result = await sh("omega", args, options.cwd);
  const body = parseJson<{ policyEval?: { status?: string; riskLevel?: string; findings?: readonly { rule?: string }[] } }>(
    result.stdout,
  );
  const status = body?.policyEval?.status === "passed" ? "passed" : "blocked";
  return {
    status,
    riskLevel: body?.policyEval?.riskLevel ?? "unknown",
    findings: (body?.policyEval?.findings ?? []).map((finding) => finding.rule ?? "finding"),
    exitCode: result.exitCode,
  };
}

export interface GateVerdict {
  readonly status: string;
  readonly passed: boolean;
  readonly exitCode: number;
  readonly detail: string;
}

/** Omega's release gate. It refuses until review, merge and rest records exist, which is the point. */
export async function releaseGate(patchRecordId: string, cwd: string): Promise<GateVerdict> {
  const result = await sh("omega", ["delegated-work", "patch-release-gate", patchRecordId, "--check", "--json"], cwd);
  const body = parseJson<{ releaseGate?: { status?: string; reason?: string } }>(result.stdout);
  const status = body?.releaseGate?.status ?? (result.exitCode === 0 ? "passed" : "blocked");
  return {
    status,
    passed: result.exitCode === 0 && status === "passed",
    exitCode: result.exitCode,
    detail: body?.releaseGate?.reason ?? result.stderr.slice(0, 300),
  };
}

export interface ProofCheck {
  readonly id: string;
  readonly status: "passed" | "failed" | "warning" | "skipped";
  readonly assertions: readonly string[];
}

export interface ProofReceipt {
  readonly protocol: "omega-evidence-proof/v0";
  readonly status: "passed" | "failed" | "warning" | "skipped";
  readonly generatedAt: string;
  readonly surface: string;
  readonly subject: { readonly kind: string; readonly id: string; readonly ref: string };
  readonly checks: readonly ProofCheck[];
  readonly metrics: Record<string, number>;
}

/** A receipt is only passed when every check passed. Derived, never asserted by the caller. */
export function buildReceipt(input: {
  surface: string;
  subjectKind: string;
  subjectId: string;
  subjectRef: string;
  checks: readonly ProofCheck[];
  metrics?: Record<string, number>;
  now?: Date;
}): ProofReceipt {
  const failed = input.checks.some((check) => check.status === "failed");
  const warned = input.checks.some((check) => check.status === "warning");
  return {
    protocol: "omega-evidence-proof/v0",
    status: failed ? "failed" : warned ? "warning" : "passed",
    generatedAt: (input.now ?? new Date()).toISOString(),
    surface: input.surface,
    subject: { kind: input.subjectKind, id: input.subjectId, ref: input.subjectRef },
    checks: input.checks,
    metrics: input.metrics ?? {},
  };
}

export interface ProofResult {
  readonly ok: boolean;
  readonly issues: readonly string[];
}

/** Validate through Omega's own validator, so the receipt means the same thing to it as to us. */
export async function validateReceipt(receipt: ProofReceipt, cwd: string): Promise<ProofResult> {
  const dir = await mkdtemp(join(tmpdir(), "nightjury-proof-"));
  const path = join(dir, "receipt.json");
  await writeFile(path, JSON.stringify(receipt, null, 2), "utf8");
  const result = await sh("omega", ["proof", "validate", path, "--require-passed", "--json"], cwd);
  const body = parseJson<{ ok?: boolean; validation?: { issues?: readonly { path?: string; message?: string }[] } }>(
    result.stdout,
  );
  return {
    ok: body?.ok === true && result.exitCode === 0,
    issues: (body?.validation?.issues ?? []).map((issue) => `${issue.path ?? "?"}: ${issue.message ?? "invalid"}`),
  };
}
