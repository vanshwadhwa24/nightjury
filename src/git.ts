/**
 * git, as the crew uses it: one throwaway worktree per attempt, never the running checkout, and a diff
 * that always names the commit it was taken against. A change that cannot be tied to a base commit is
 * a change the Judge refuses, so the base sha travels with every artefact.
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rm, symlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface CommandResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

/** Run a command without a shell, capturing everything. A non-zero exit is data, not an exception. */
export async function sh(
  command: string,
  args: readonly string[],
  cwd: string,
  extraEnv: Record<string, string> = {},
): Promise<CommandResult> {
  try {
    const { stdout, stderr } = await run(command, [...args], { cwd, env: { ...process.env, ...extraEnv }, maxBuffer: 32 * 1024 * 1024 });
    return { stdout, stderr, exitCode: 0 };
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string; code?: number };
    return {
      stdout: failure.stdout ?? "",
      stderr: failure.stderr ?? String(error),
      exitCode: typeof failure.code === "number" ? failure.code : 1,
    };
  }
}

export async function ensureClone(repoUrl: string, dir: string): Promise<string> {
  if (!existsSync(join(dir, ".git"))) {
    const cloned = await sh("git", ["clone", "--quiet", repoUrl, dir], "/tmp");
    if (cloned.exitCode !== 0) {
      throw new Error(`clone failed: ${cloned.stderr.slice(0, 400)}`);
    }
  }
  // Dependencies, once. `npm ci` is the right tool when the repository ships a lockfile; some targets (express,
  // for one) do not, and `npm ci` then fails outright, which would park every item on that repo for the wrong
  // reason.
  if (!existsSync(join(dir, "node_modules"))) {
    const lock = existsSync(join(dir, "package-lock.json")) || existsSync(join(dir, "npm-shrinkwrap.json"));
    const installed = await sh("npm", [lock ? "ci" : "install", "--no-audit", "--no-fund"], dir);
    if (installed.exitCode !== 0) {
      throw new Error(`dependency install failed: ${installed.stderr.slice(-400)}`);
    }
  }
  return dir;
}

/**
 * Bring the clone's remote refs up to date before a branch is cut.
 *
 * `ensureClone` clones once and never fetches again, so on a box that lives for days `origin/master` is whatever it
 * was the day the clone was made. That is what happened on the night of 19 December: every item carried baseSha
 * 6b9294f2, a fork commit from 17 December at 13:39Z, a day and a half behind the fork. An earlier merge had fixed
 * isTaxID.js at lines 950 and 965; every later branch on that file was cut without those fixes, SonarQube's
 * pull-request analysis still saw those two issues open and failed the gate on new_maintainability_rating, and three
 * items burned three attempts each on a base that could never pass. The tests passed and the prosecutor said
 * not_broken because they were right - the change was correct, the base was stale.
 */
export async function refreshClone(repoDir: string): Promise<void> {
  const fetched = await sh("git", ["fetch", "--prune", "--quiet", "origin"], repoDir);
  if (fetched.exitCode !== 0) {
    throw new Error(`fetch failed: ${fetched.stderr.slice(0, 300)}`);
  }
}

export async function resolveSha(repoDir: string, ref: string): Promise<string> {
  const result = await sh("git", ["rev-parse", ref], repoDir);
  if (result.exitCode !== 0) {
    throw new Error(`cannot resolve ${ref}: ${result.stderr.slice(0, 200)}`);
  }
  return result.stdout.trim();
}

/** A detached worktree at the base commit, plus the dependencies the tests need. */
export async function createWorktree(repoDir: string, path: string, sha: string): Promise<void> {
  await sh("git", ["worktree", "remove", "--force", path], repoDir);
  // A worktree left behind by a killed run (or by a second attempt on the same item) makes `worktree add` fail with
  // "already exists" and takes the whole run down. Clear the directory and prune the registration first: this is
  // exactly the crash-recovery path the six-hour run will hit.
  if (existsSync(path)) {
    await rm(path, { recursive: true, force: true });
    await sh("git", ["worktree", "prune"], repoDir);
  }
  const added = await sh("git", ["worktree", "add", "--detach", path, sha], repoDir);
  if (added.exitCode !== 0) {
    throw new Error(`worktree add failed: ${added.stderr.slice(0, 400)}`);
  }
  await excludeNoise(path);
  const modules = join(repoDir, "node_modules");
  if (existsSync(modules) && !existsSync(join(path, "node_modules"))) {
    await symlink(modules, join(path, "node_modules"), "dir");
  }
}

/**
 * Keep the crew's own scaffolding out of every diff in this worktree.
 *
 * `git reset -- ...` after staging was not enough for Omega's patch capture: capture reads `git diff HEAD`, which
 * ignores the index, and it reported the installed `node_modules` symlink and the `.omega` store as part of the
 * attempt. A patch carrying those is refused by Omega's policy as high risk before anyone looks at the real fix.
 * `info/exclude` is per-worktree, so the fix stays inside the attempt and never touches the target repo's files.
 */
export async function excludeNoise(worktree: string): Promise<void> {
  const resolved = await sh("git", ["rev-parse", "--git-path", "info/exclude"], worktree);
  const path = resolved.stdout.trim();
  if (resolved.exitCode !== 0 || path === "") {
    return;
  }
  const target = path.startsWith("/") ? path : join(worktree, path);
  await mkdir(dirname(target), { recursive: true });
  const existing = existsSync(target) ? await readFile(target, "utf8") : "";
  const wanted = ["node_modules", ".omega/", "final_report.json", "final.json"].filter((entry) => !existing.split("\n").includes(entry));
  if (wanted.length > 0) {
    await appendFile(target, `${existing.endsWith("\n") || existing === "" ? "" : "\n"}${wanted.join("\n")}\n`);
  }
}

export async function removeWorktree(repoDir: string, path: string): Promise<void> {
  await sh("git", ["worktree", "remove", "--force", path], repoDir);
}

/** The diff of the attempt, taken against the base commit it started from. */
/**
 * Stage everything, then diff the index against the base.
 *
 * `git diff <base>` alone is blind to files the worker created: a skipped test file or a stubbed runner would
 * never reach the anti-cheat rules and would then be swept in by `commitAttempt`'s `git add --all`. Staging
 * first makes the audit see exactly what the commit will contain.
 */
export async function stageAll(worktree: string): Promise<void> {
  await sh("git", ["add", "--all"], worktree);
  await unstageNoise(worktree);
}

/**
 * Unstage what is not part of the change.
 *
 * The exclusion pathspecs (`:!node_modules`) did not take effect here, so the crew's first commit on this path
 * swept in the `node_modules` symlink and Tirion's `final_report.json`. Unstaging by name afterwards is duller
 * and works.
 */
export async function unstageNoise(worktree: string): Promise<void> {
  await sh("git", ["reset", "-q", "--", "node_modules", ".omega", "final_report.json", "final.json"], worktree);
}

/**
 * Fold whatever the worker committed back into the working tree, so the attempt is one change against the base.
 *
 * The worker runs with git available and commits its own work under its own author. Left alone, the attempt's
 * commit would carry a machine author and the orchestrator's own commit would contain only the leftovers -
 * which is exactly what happened on the first run of this stage. Resetting softly to the base keeps the changes
 * and drops the worker's commit, so the crew commits the whole attempt once, as him.
 */
export async function resetSoft(worktree: string, baseSha: string): Promise<void> {
  await sh("git", ["reset", "--soft", baseSha], worktree);
}

/**
 * Unstage everything while keeping the working tree, so the change is visible to tools that read
 * `git diff` against HEAD. Omega's patch capture is exactly such a tool: with the attempt staged it
 * reports an empty artifact (`method: git-working-tree`), and an empty patch then fails its own policy
 * as high risk. Staging again afterwards leaves the later stages reading the same cached diff as before.
 */
export async function unstageAll(worktree: string, baseSha: string): Promise<void> {
  await sh("git", ["reset", "-q", baseSha], worktree);
}

export async function diffAgainst(worktree: string, baseSha: string): Promise<string> {
  const result = await sh("git", ["diff", "--cached", baseSha, "--"], worktree);
  return result.stdout;
}

export async function changedFiles(worktree: string, baseSha: string): Promise<readonly string[]> {
  const result = await sh("git", ["diff", "--cached", "--name-only", baseSha, "--"], worktree);
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

/** Commit the attempt on a detached head. Returns the new sha, or null when nothing changed. */
export async function commitAttempt(
  worktree: string,
  message: string,
  author: { name: string; email: string },
): Promise<string | null> {
  await sh("git", ["add", "--all"], worktree);
  await unstageNoise(worktree);
  const staged = await sh("git", ["diff", "--cached", "--name-only"], worktree);
  if (staged.stdout.trim() === "") {
    return null;
  }
  const committed = await sh(
    "git",
    [
      "-c",
      `user.name=${author.name}`,
      "-c",
      `user.email=${author.email}`,
      "commit",
      "--quiet",
      "--no-verify",
      "-m",
      message,
    ],
    worktree,
  );
  if (committed.exitCode !== 0) {
    throw new Error(`commit failed: ${committed.stderr.slice(0, 400)}`);
  }
  return resolveSha(worktree, "HEAD");
}
