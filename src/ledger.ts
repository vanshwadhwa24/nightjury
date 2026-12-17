/**
 * The ledger: append-only, hash-chained, and the only source the morning report is allowed to read.
 * Each entry hashes the canonical JSON of its own fields plus the previous entry's hash, so editing
 * any line breaks every line after it. Verification is cheap and runs on every boot and before the
 * report is written.
 */

import { createHash } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";

import type { LedgerEntry, LedgerEntryInput, LedgerEvent } from "./types.ts";

/** Stable stringify: sorted keys, no whitespace, so the hash does not depend on key order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
  return `{${entries.join(",")}}`;
}

export function hashEntry(entry: Omit<LedgerEntry, "hash">): string {
  return createHash("sha256").update(canonicalJson(entry)).digest("hex");
}

/** Build the next entry from the input and the previous hash. Pure apart from the clock. */
export function nextEntry(
  input: LedgerEntryInput,
  seq: number,
  prevHash: string,
  now: Date = new Date(),
): LedgerEntry {
  const body: Omit<LedgerEntry, "hash"> = {
    ...input,
    seq,
    ts: now.toISOString(),
    prevHash,
  };
  return { ...body, hash: hashEntry(body) };
}

export interface LedgerAppendResult {
  readonly entry: LedgerEntry;
  readonly seq: number;
}

/** The identifiers each claim must carry, so a line cannot assert work that left no trace. */
const EVIDENCE: Partial<Record<LedgerEvent, readonly (keyof LedgerEntryInput)[]>> = {
  promoted: ["commitSha", "patchRecordId"],
  gate_passed: ["commitSha"],
  prosecuted: ["commitSha"],
  published: ["commitSha"],
};

export class Ledger {
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  async append(input: LedgerEntryInput): Promise<LedgerAppendResult> {
    // A line that claims work has to carry the identifiers that prove it: a promotion without a commit and an
    // Omega patch record, a gate pass without a commit, a prosecution without the commit it attacked. The ledger
    // is the only thing the morning report trusts, so it refuses an entry it cannot tie to real work.
    const required = EVIDENCE[input.event] ?? [];
    for (const field of required) {
      const value = input[field];
      if (typeof value !== "string" || value.trim() === "") {
        throw new Error(`refusing to record ${input.event} without ${String(field)}: a claim without its evidence is not a ledger line`);
      }
    }
    if (Number(process.env.NIGHT_STUB_SECONDS ?? 0) > 0) {
      // The ledger is the record of what the crew actually did. A rehearsal is not that, and a stub that could
      // append here would be indistinguishable from a real promotion a week later.
      throw new Error("refusing to append to a ledger during a rehearsal (NIGHT_STUB_SECONDS is set)");
    }
    const existing = await this.entries();
    const last = existing.at(-1);
    const entry = nextEntry(input, last === undefined ? 1 : last.seq + 1, last?.hash ?? "genesis");
    await appendFile(this.#path, `${JSON.stringify(entry)}\n`, "utf8");
    return { entry, seq: entry.seq };
  }

  async entries(): Promise<readonly LedgerEntry[]> {
    let raw: string;
    try {
      raw = await readFile(this.#path, "utf8");
    } catch {
      return [];
    }
    return raw
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as LedgerEntry);
  }

  /** Verify the chain. Returns the first broken sequence number, or null when the chain is sound. */
  async verify(): Promise<number | null> {
    const entries = await this.entries();
    let prevHash = "genesis";
    for (const entry of entries) {
      const { hash, ...body } = entry;
      if (body.prevHash !== prevHash) {
        return entry.seq;
      }
      if (hashEntry(body) !== hash) {
        return entry.seq;
      }
      prevHash = hash;
    }
    return null;
  }
}
