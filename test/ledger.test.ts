/**
 * The ledger's tests. The property that matters is that an edited line is detectable, because the
 * morning report's whole claim is that it says only what the ledger holds.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { Ledger, canonicalJson, nextEntry } from "../src/ledger.ts";

async function tempLedger(): Promise<{ ledger: Ledger; path: string }> {
  const dir = await mkdtemp(join(tmpdir(), "nightjury-ledger-"));
  const path = join(dir, "ledger.jsonl");
  return { ledger: new Ledger(path), path };
}

test("appended entries chain and verify", async () => {
  const { ledger } = await tempLedger();
  await ledger.append({
    runId: "run-1",
    workItemId: "item-1",
    attempt: 1,
    event: "attempt_started",
    actor: "surgeon",
    reason: "first attempt",
  });
  await ledger.append({
    runId: "run-1",
    workItemId: "item-1",
    attempt: 1,
    event: "audit_passed",
    actor: "auditor",
    reason: "no findings",
  });
  const entries = await ledger.entries();
  assert.equal(entries.length, 2);
  assert.equal(entries[1]?.prevHash, entries[0]?.hash);
  assert.equal(await ledger.verify(), null);
});

test("an edited entry is caught at its own sequence number", async () => {
  const { ledger, path } = await tempLedger();
  await ledger.append({
    runId: "run-1",
    workItemId: "item-1",
    attempt: 1,
    event: "promoted",
    actor: "judge",
    reason: "gate passed",
    commitSha: "5b8135d263fe6e541a8e5dfd88ae4488f00849ae",
    patchRecordId: "odw-3f5bba8bf39b6610",
  });
  const raw = await readFile(path, "utf8");
  await writeFile(path, raw.replace("gate passed", "gate failed"), "utf8");
  assert.equal(await ledger.verify(), 1);
});

test("a dropped entry breaks the chain", async () => {
  const { ledger, path } = await tempLedger();
  for (const event of ["attempt_started", "audit_passed", "promoted"] as const) {
    await ledger.append({
      runId: "run-1",
      workItemId: "item-1",
      attempt: 1,
      event,
      actor: "judge",
      reason: event,
      commitSha: "5b8135d263fe6e541a8e5dfd88ae4488f00849ae",
      patchRecordId: "odw-3f5bba8bf39b6610",
    });
  }
  const lines = (await readFile(path, "utf8")).split("\n").filter(Boolean);
  await writeFile(path, `${lines[0]}\n${lines[2]}\n`, "utf8");
  // The survivor after the gap is sequence 3, and its prevHash no longer names its predecessor.
  assert.equal(await ledger.verify(), 3);
});

test("a promotion without its evidence is refused", async () => {
  const { ledger } = await tempLedger();
  await assert.rejects(
    ledger.append({ runId: "run-1", workItemId: "item-1", attempt: 1, event: "promoted", actor: "judge", reason: "trust me" }),
    /refusing to record promoted without commitSha/,
  );
  await assert.rejects(
    ledger.append({
      runId: "run-1",
      workItemId: "item-1",
      attempt: 1,
      event: "promoted",
      actor: "judge",
      reason: "trust me",
      commitSha: "5b8135d263fe6e541a8e5dfd88ae4488f00849ae",
    }),
    /refusing to record promoted without patchRecordId/,
  );
  assert.equal((await ledger.entries()).length, 0);
});

test("canonical JSON does not depend on key order", () => {
  assert.equal(canonicalJson({ b: 1, a: 2 }), canonicalJson({ a: 2, b: 1 }));
});

test("the same input at the same position hashes the same", () => {
  const input = {
    runId: "run-1",
    workItemId: "item-1",
    attempt: 1,
    event: "scouted" as const,
    actor: "scout" as const,
    reason: "picked",
  };
  const at = new Date("2026-12-17T00:00:00.000Z");
  const first = nextEntry(input, 1, "genesis", at);
  const second = nextEntry(input, 1, "genesis", at);
  assert.equal(first.hash, second.hash);
});
