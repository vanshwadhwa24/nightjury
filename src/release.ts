/**
 * Omega's release gate, written rather than bypassed.
 *
 * Omega models a patch's release as a small state machine - captured, reviewed, merged, consolidated - and its
 * `patch-release-gate --check` is the authority on whether a patch may ship. The crew used to run that check and
 * then merge anyway, which made the gate decorative. This module is what lets the gate actually pass: it opens the
 * gate for the patch, records the review (the Judge's receipt), records the merge once the pull request lands, and
 * records the consolidation, then hands the record to Omega's own store so `--check` reads it.
 */

import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  enqueueCodeWorkerPatchMerge,
  openCodeWorkerPatchReleaseGate,
  recordCodeWorkerPatchConsolidation,
  recordCodeWorkerPatchMerge,
  recordCodeWorkerPatchReviewOutcome,
  type OmegaCodeWorkerPatchReleaseGate,
} from "@future-agi/omega-core";

import { sh } from "./git.ts";

/** The reference Omega's own gate used for this patch, so the CLI and this module agree on what is being gated. */
export function patchRefFor(patchRecordId: string): string {
  return `omega://worker-patch-captures/worker-patch-${patchRecordId.replace(/^odw-/, "")}`;
}

export function openGate(patchRecordId: string, workItemId: string): OmegaCodeWorkerPatchReleaseGate {
  return openCodeWorkerPatchReleaseGate({
    patchRef: patchRefFor(patchRecordId),
    policy: { reviewRequired: true, mergeRequired: true, restCycleRequired: true },
    workItemId,
  });
}

/** Record the Judge's review. This is the step that lets a merge be requested at all. */
export function recordReview(
  gate: OmegaCodeWorkerPatchReleaseGate,
  receiptRef: string,
  actorRef: string,
): OmegaCodeWorkerPatchReleaseGate {
  return recordCodeWorkerPatchReviewOutcome(gate, { approved: true, receiptRef, actorRef, note: "judge receipt" });
}

export function recordMerge(
  gate: OmegaCodeWorkerPatchReleaseGate,
  mergeSha: string,
  actorRef: string,
): OmegaCodeWorkerPatchReleaseGate {
  const pending = enqueueCodeWorkerPatchMerge(gate, { actorRef });
  return recordCodeWorkerPatchMerge(pending, { receiptRef: mergeSha, actorRef, note: `merged as ${mergeSha}` });
}

export function recordConsolidation(
  gate: OmegaCodeWorkerPatchReleaseGate,
  ledgerRef: string,
  actorRef: string,
): OmegaCodeWorkerPatchReleaseGate {
  return recordCodeWorkerPatchConsolidation(gate, { receiptRef: ledgerRef, actorRef, note: "ledger written" });
}

/**
 * Read back the newest gate record for this patch from Omega's store.
 *
 * `omega delegated-work patch-release-gate <patch> --check` opens a fresh gate from the patch record instead of
 * reading one that already exists, so it can only ever answer `captured`. The authority for this crew is the gate
 * record itself - Omega's own state machine, persisted in Omega's own store - and this reads it.
 */
export async function readGate(
  worktree: string,
  patchRecordId: string,
): Promise<{ stage: string; gateId: string } | null> {
  try {
    const raw = await readFile(join(worktree, ".omega", "delegated-work.json"), "utf8");
    const parsed = JSON.parse(raw) as { records?: { kind?: string; summary?: { patchRef?: string; stage?: string }; gateId?: string }[] } | unknown[];
    const records = Array.isArray(parsed) ? parsed : (parsed.records ?? []);
    const wanted = patchRefFor(patchRecordId);
    const gates = records.filter(
      (record) => (record as { kind?: string }).kind === "code_worker_patch_release_gate" && (record as { summary?: { patchRef?: string } }).summary?.patchRef === wanted,
    );
    // Omega's CLI `--check` opens a fresh `captured` gate every time it runs, so "the newest record" is usually
    // that one. The record that matters is the furthest along the state machine, so pick by stage rank.
    const rank: Record<string, number> = { captured: 0, review_pending: 1, reviewed: 2, merge_pending: 3, merged: 4, consolidated: 5, rejected: 5 };
    const latest = gates.sort(
      (a, b) => (rank[(a as { summary?: { stage?: string } }).summary?.stage ?? "captured"] ?? 0) - (rank[(b as { summary?: { stage?: string } }).summary?.stage ?? "captured"] ?? 0),
    ).at(-1) as { summary?: { stage?: string }; gateId?: string } | undefined;
    if (latest?.summary?.stage === undefined) {
      return null;
    }
    return { stage: latest.summary.stage, gateId: latest.gateId ?? "unknown" };
  } catch {
    return null;
  }
}

/** Hand the gate record to Omega's store. Returns Omega's own record id. */
export async function persistGate(gate: OmegaCodeWorkerPatchReleaseGate, worktree: string): Promise<string | null> {
  const file = join(tmpdir(), `nightjury-release-gate-${gate.gateId}.json`);
  await writeFile(file, JSON.stringify(gate, null, 2), "utf8");
  const saved = await sh("omega", ["delegated-work", "save", file, "--store", ".omega/delegated-work.json", "--json"], worktree);
  if (saved.exitCode !== 0) {
    return null;
  }
  try {
    const body = JSON.parse(saved.stdout) as { record?: { id?: string }; id?: string };
    return body.record?.id ?? body.id ?? null;
  } catch {
    return null;
  }
}
