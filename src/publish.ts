/**
 * Getting the attempt out of the box.
 *
 * A verdict nobody can see is not evidence. The attempt commit exists only in a worktree until it is pushed, and
 * SonarQube cannot analyse a revision it never received, so the gate would answer NONE forever. This module is
 * the only place that writes to the network on the target repository: it pushes the attempt as a branch, opens
 * the pull request that makes it reviewable, and waits for SonarQube to finish analysing that pull request
 * before the Judge is allowed to read a verdict.
 *
 * Everything here is scoped to one attempt and one branch. Nothing merges: merging is the Judge's decision and
 * the release gate's, never this module's.
 */

import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

import { resolveSha, sh } from "./git.ts";
import { gateStatus, pullRequestAnalysis, type GateStatus, type SonarConfig } from "./sonar.ts";

const API = "https://api.github.com";

async function token(): Promise<string> {
  return (await readFile(join(homedir(), ".nightjury", "gh.token"), "utf8")).trim();
}

/** `owner/repo` of the target's origin remote, so the crew never has to be told its own fork. */
export async function forkSlug(targetDir: string): Promise<string> {
  const remote = await sh("git", ["remote", "get-url", "origin"], targetDir);
  const match = remote.stdout.trim().match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/);
  if (match?.[1] === undefined || match[2] === undefined) {
    throw new Error(`cannot read the fork from origin: ${remote.stdout.trim()}`);
  }
  return `${match[1]}/${match[2]}`;
}

/** Push the attempt commit as `branch`. Idempotent: re-pushing the same sha is not an error. */
export async function pushBranch(targetDir: string, sha: string, branch: string): Promise<void> {
  // The token never goes on the command line, and it is not written into a git config string either. git asks for
  // credentials through GIT_ASKPASS, a private script that answers from the environment and exists only for this
  // push. Username and secret are answered separately, so no single string ever contains both.
  const askpassDir = await mkdtemp(join(tmpdir(), "nightjury-push-"));
  const askpass = join(askpassDir, "askpass.sh");
  await writeFile(
    askpass,
    '#!/bin/sh\ncase "$1" in\n  Username*) printf "%s\\n" "x-access-token" ;;\n  *) printf "%s\\n" "$NIGHTJURY_GH_TOKEN" ;;\nesac\n',
    { mode: 0o700 },
  );
  const pushed = await sh(
    "git",
    // The attempt branch belongs to the crew: a retried attempt legitimately rewrites it, so the lease is ours to
    // take. `--force-with-lease` still refuses if somebody else moved it in the meantime.
    ["push", "--force-with-lease", "origin", `${sha}:refs/heads/${branch}`],
    targetDir,
    { NIGHTJURY_GH_TOKEN: await token(), GIT_ASKPASS: askpass, GIT_TERMINAL_PROMPT: "0" },
  );
  if (pushed.exitCode !== 0) {
    throw new Error(`push of ${sha} to ${branch} failed: ${pushed.stderr.slice(-400)}`);
  }
}

interface PullRequest {
  readonly number: number;
  readonly html_url: string;
}

async function github<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await token()}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    throw new Error(`github ${method} ${path} answered ${response.status} ${(await response.text()).slice(0, 200)}`);
  }
  return (await response.json()) as T;
}

/** Open the pull request for this branch, or return the one that already exists for it. */
export async function openPullRequest(
  slug: string,
  branch: string,
  base: string,
  title: string,
  body: string,
): Promise<PullRequest> {
  const [owner] = slug.split("/");
  const existing = await github<PullRequest[]>("GET", `/repos/${slug}/pulls?state=open&head=${owner}:${encodeURIComponent(branch)}`);
  const found = existing[0];
  if (found !== undefined) {
    return found;
  }
  return github<PullRequest>("POST", `/repos/${slug}/pulls`, { title, head: branch, base, body });
}

/**
 * Merge the pull request, but only for an attempt the Judge promoted and the proof validated.
 *
 * This is the only irreversible thing the crew does, so it is guarded three ways: the caller passes the decision
 * rather than making it here, the head sha is pinned so a moved branch cannot be merged by accident, and the
 * merge is recorded as an Omega artifact so the release gate can see it happened.
 */
export async function mergePullRequest(
  slug: string,
  pullRequest: number,
  headSha: string,
  title: string,
): Promise<{ merged: boolean; sha: string | null; message: string }> {
  const body = await github<{ merged?: boolean; sha?: string; message?: string }>(
    "PUT",
    `/repos/${slug}/pulls/${pullRequest}/merge`,
    { commit_title: title, sha: headSha, merge_method: "squash" },
  );
  return { merged: body.merged === true, sha: body.sha ?? null, message: body.message ?? "" };
}

/**
 * Wait for SonarQube to analyse this revision, then return its gate.
 *
 * `NONE` right after a push means "not analysed yet", not "no conditions apply": the free plan takes a few
 * minutes. Reading it too early is how a green change gets reported as a gate failure, so this polls until the
 * gate says something or the deadline passes, and the caller gets the last answer either way.
 */
export async function waitForGate(
  config: SonarConfig,
  scope: { branch?: string; pullRequest?: string },
  deadlineMs: number,
  expectedSha?: string,
  pollMs = 20_000,
): Promise<{ gate: GateStatus; waitedMs: number; analysedSha: string | null }> {
  const started = Date.now();
  const settled = async (): Promise<{ gate: GateStatus; analysedSha: string | null }> => {
    const gate = await gateStatus(config, scope);
    const analysedSha = scope.pullRequest === undefined ? null : await pullRequestAnalysis(config, scope.pullRequest);
    return { gate, analysedSha };
  };
  let state = await settled();
  // A verdict about a different commit is not a verdict about this one. On the first retried attempt the PR still
  // carried the previous head's analysis, and the gate answered OK in zero seconds for a commit it had never seen.
  const stale = (): boolean => expectedSha !== undefined && state.analysedSha !== null && state.analysedSha !== expectedSha;
  while ((state.gate.status === "NONE" || stale()) && Date.now() - started < deadlineMs) {
    await new Promise((resolve) => setTimeout(resolve, pollMs));
    state = await settled();
  }
  return { ...state, waitedMs: Date.now() - started };
}

/**
 * Take back a merge that did not close its issue.
 *
 * Two NightJury merges on 17 Dec were green at every check and left their SonarQube issues open, so the fork
 * carried changes that fixed nothing. A merge the crew cannot verify should not survive the night: this reverts the
 * merge commit on a branch, opens a pull request and merges it, so the target repository's history records both the
 * mistake and its correction.
 */
export async function revertMerge(
  targetDir: string,
  mergeSha: string,
  issueKey: string,
): Promise<{ reverted: boolean; detail: string }> {
  const slug = await forkSlug(targetDir);
  const base = process.env.TARGET_BASE ?? "master";
  const branch = `nightjury/revert-${mergeSha.slice(0, 8)}`;
  const scratch = join(targetDir, "..", `revert-${mergeSha.slice(0, 8)}`);
  const fetched = await sh("git", ["fetch", "--quiet", "origin", base], targetDir);
  if (fetched.exitCode !== 0) {
    return { reverted: false, detail: `fetch of ${base} failed: ${fetched.stderr.slice(-200)}` };
  }
  await sh("git", ["worktree", "remove", "--force", scratch], targetDir);
  const added = await sh("git", ["worktree", "add", "--detach", scratch, `origin/${base}`], targetDir);
  if (added.exitCode !== 0) {
    return { reverted: false, detail: `worktree add failed: ${added.stderr.slice(-200)}` };
  }
  const reverted = await sh(
    "git",
    ["-c", "user.name=NightJury", "-c", "user.email=nightjury@example.invalid", "revert", "--no-edit", mergeSha],
    scratch,
  );
  if (reverted.exitCode !== 0) {
    return { reverted: false, detail: `revert failed: ${reverted.stderr.slice(-200)}` };
  }
  // resolveSha throws on a bad rev-parse rather than returning null, and a throw here would take the whole verify
  // stage down instead of reporting a revert that did not happen.
  let head: string;
  try {
    head = await resolveSha(scratch, "HEAD");
  } catch (error) {
    return { reverted: false, detail: `revert produced no commit: ${(error as Error).message.slice(0, 200)}` };
  }
  await pushBranch(targetDir, head, branch);
  const pullRequest = await openPullRequest(
    slug,
    branch,
    base,
    `Revert ${mergeSha.slice(0, 8)}: it did not close ${issueKey}`,
    `The crew merged this change and the SonarQube issue stayed open, so the change did not satisfy the rule. Reverting it keeps the fork honest; the attempt itself is recorded in the ledger of https://github.com/vanshwadhwa24/nightjury.`,
  );
  const merged = await mergePullRequest(slug, pullRequest.number, head, `Revert ${mergeSha.slice(0, 8)}: did not close ${issueKey}`);
  await sh("git", ["worktree", "remove", "--force", scratch], targetDir);
  return { reverted: merged.merged, detail: `${pullRequest.html_url} ${merged.message}`.trim() };
}
