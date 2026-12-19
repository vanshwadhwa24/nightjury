/**
 * SonarQube Cloud, read only. The Scout reads the work, the Judge reads the verdict, and nothing in
 * this file ever writes to SonarQube: the gate is the authority, so the crew is not allowed to move it.
 */

export interface SonarConfig {
  readonly host: string;
  readonly token: string;
  readonly projectKey: string;
}

export interface SonarIssue {
  readonly key: string;
  readonly rule: string;
  readonly type: string;
  readonly severity: string;
  readonly component: string;
  readonly line: number | null;
  readonly message: string;
}

export interface GateStatus {
  readonly status: "OK" | "ERROR" | "NONE" | "WARN";
  readonly failedConditions: readonly string[];
}

interface IssuesResponse {
  readonly total?: number;
  readonly issues?: readonly {
    key?: string;
    rule?: string;
    type?: string;
    severity?: string;
    component?: string;
    line?: number;
    message?: string;
    status?: string;
  }[];
}

interface GateResponse {
  readonly projectStatus?: {
    status?: string;
    conditions?: readonly { status?: string; metricKey?: string; actualValue?: string }[];
  };
}

function authHeader(token: string): string {
  return `Basic ${Buffer.from(`${token}:`).toString("base64")}`;
}

async function getJson<T>(config: SonarConfig, path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(path, config.host);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const response = await fetch(url, { headers: { Authorization: authHeader(config.token) } });
  if (!response.ok) {
    throw new Error(`sonar ${path} answered ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

/** Open issues for a project, newest first, as the crew's unit of work. */
export async function listIssues(config: SonarConfig, limit = 100): Promise<readonly SonarIssue[]> {
  const body = await getJson<IssuesResponse>(config, "/api/issues/search", {
    componentKeys: config.projectKey,
    resolved: "false",
    ps: String(Math.min(limit, 500)),
    s: "FILE_LINE",
    asc: "true",
  });
  return (body.issues ?? []).map((issue) => ({
    key: issue.key ?? "",
    rule: issue.rule ?? "",
    type: issue.type ?? "CODE_SMELL",
    severity: issue.severity ?? "MAJOR",
    component: issue.component ?? "",
    line: typeof issue.line === "number" ? issue.line : null,
    message: issue.message ?? "",
  }));
}

/**
 * One issue by key, open or not.
 *
 * `listIssues` reads a single page, and a project with 501 open issues (moment) does not fit in it: an explicit
 * `--issue` key outside the first 200 was reported as "not in the open list" and the run died before it started.
 * Asking for the key directly answers the same question for one issue at any position.
 */
export async function issueByKey(config: SonarConfig, issueKey: string): Promise<SonarIssue | null> {
  const body = await getJson<IssuesResponse>(config, "/api/issues/search", { issues: issueKey, ps: "1" });
  const issue = body.issues?.[0];
  if (issue === undefined || issue.status === "CLOSED") {
    return null;
  }
  return {
    key: issue.key ?? "",
    rule: issue.rule ?? "",
    type: issue.type ?? "CODE_SMELL",
    severity: issue.severity ?? "MAJOR",
    component: issue.component ?? "",
    line: typeof issue.line === "number" ? issue.line : null,
    message: issue.message ?? "",
  };
}

/** The number of open issues, which is the only number the morning report is allowed to call "closed". */
export interface RuleDetail {
  readonly key: string;
  readonly name: string;
  readonly type: string;
  readonly description: string;
}

/** Strip the HTML SonarQube returns for a rule so it can be put in a brief as prose. */
/** Remove HTML tags by walking the string, not with `<[^>]+>`, which S8786 flags as super-linear. */
function stripTags(text: string): string {
  let out = "";
  let index = 0;
  for (;;) {
    const open = text.indexOf("<", index);
    if (open === -1) {
      return out + text.slice(index);
    }
    const close = text.indexOf(">", open + 1);
    if (close === -1) {
      return out + text.slice(index);
    }
    out += `${text.slice(index, open)} `;
    index = close + 1;
  }
}

function plain(html: string): string {
  const withoutTags = stripTags(
    html.replace(/<pre>/g, "\n").replace(/<\/pre>/g, "\n").replace(/<code>/g, "`").replace(/<\/code>/g, "`"),
  );
  return withoutTags
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface RuleDetail {
  readonly key: string;
  readonly name: string;
  readonly type: string;
  readonly description: string;
}

/**
 * What the rule actually says.
 *
 * A brief that only carries the rule's key and the issue's message asks a model to guess the rule from one line
 * of English, and a plausible local edit that satisfies the diff-overlap check without satisfying the rule is
 * exactly what that produces. SonarQube publishes the rule's own description; the crew reads it.
 */
export async function ruleDetail(config: SonarConfig, ruleKey: string): Promise<RuleDetail | null> {
  // SonarCloud requires the organization alongside the key; without it the API answers 400.
  const organization = process.env.SONAR_ORGANIZATION ?? config.projectKey.split("_")[0] ?? "";
  const query = new URLSearchParams({ key: ruleKey });
  if (organization !== "") {
    query.set("organization", organization);
  }
  const response = await fetch(`${config.host}/api/rules/show?${query.toString()}`, {
    headers: { Authorization: `Bearer ${config.token}` },
  });
  if (!response.ok) {
    return null;
  }
  const body = (await response.json()) as { rule?: { key?: string; name?: string; type?: string; htmlDesc?: string } };
  const rule = body.rule;
  if (rule?.key === undefined) {
    return null;
  }
  return {
    key: rule.key,
    name: rule.name ?? rule.key,
    type: rule.type ?? "",
    description: plain(rule.htmlDesc ?? "").slice(0, 4000),
  };
}

export async function countOpenIssues(config: SonarConfig): Promise<number> {
  const body = await getJson<IssuesResponse>(config, "/api/issues/search", {
    componentKeys: config.projectKey,
    resolved: "false",
    ps: "1",
  });
  return body.total ?? 0;
}

/**
 * How many open findings sit in one file.
 *
 * An item is one line, and the ladder gives it three attempts. On a file carrying dozens of findings (isTaxID.js
 * held 66) a line that cannot converge comes back three times and leaves a branch each time: on 19 December that
 * was twelve pull requests on one file and no merge. Counting the file at pick is what lets the ladder stop after
 * the first refusal there instead of spending its attempts on the same line.
 */
export async function countOpenIssuesInFile(config: SonarConfig, filePath: string): Promise<number> {
  const body = await getJson<IssuesResponse>(config, "/api/issues/search", {
    componentKeys: `${config.projectKey}:${filePath}`,
    resolved: "false",
    ps: "1",
  });
  return body.total ?? 0;
}

/** The gate as SonarQube reports it for a branch. The Judge refuses to promote without OK here. */
/** The PR that carries this branch, if SonarQube has analysed one: the scope the gate should be asked about. */
export async function findPullRequest(config: SonarConfig, branch: string): Promise<string | undefined> {
  try {
    const body = await getJson<{ pullRequests?: { key?: string; branch?: string }[] }>(
      config,
      "/api/project_pull_requests/list",
      { project: config.projectKey },
    );
    const match = (body.pullRequests ?? []).find((pr) => pr.branch === branch);
    return match?.key;
  } catch {
    return undefined;
  }
}

export async function gateStatus(config: SonarConfig, scope?: { branch?: string; pullRequest?: string }): Promise<GateStatus> {
  const params: Record<string, string> = { projectKey: config.projectKey };
  // The gate must be asked about the revision under review, never about the project's default branch: a green
  // gate on somebody else's commit says nothing about ours. A pull request is the preferred scope; a branch
  // name is the fallback for a pushed branch with no PR yet.
  if (scope?.pullRequest !== undefined) {
    params.pullRequest = scope.pullRequest;
  } else if (scope?.branch !== undefined) {
    params.branch = scope.branch;
  }
  // An unanalysed revision answers 404, not an empty gate: that is "no evidence for this revision", which the
  // Judge must see as gate_missing rather than crash on.
  let body: GateResponse;
  try {
    body = await getJson<GateResponse>(config, "/api/qualitygates/project_status", params);
  } catch {
    return { status: "NONE", failedConditions: [] };
  }
  const status = body.projectStatus?.status ?? "NONE";
  const failed = (body.projectStatus?.conditions ?? [])
    .filter((condition) => condition.status === "ERROR")
    .map((condition) => `${condition.metricKey ?? "metric"}=${condition.actualValue ?? "?"}`);
  return {
    status: status === "OK" || status === "ERROR" || status === "WARN" ? status : "NONE",
    failedConditions: failed,
  };
}

/** The status of one issue, and the revision of the newest analysis that could have seen it. */
export async function issueStatus(
  config: SonarConfig,
  issueKey: string,
): Promise<{ status: string; resolution: string | null }> {
  const body = await getJson<{ issues?: { status?: string; resolution?: string }[] }>(config, "/api/issues/search", {
    issues: issueKey,
    ps: "1",
  });
  const issue = body.issues?.[0];
  return { status: issue?.status ?? "UNKNOWN", resolution: issue?.resolution ?? null };
}

/** Revision of the newest analysis of the project, so a verdict can be tied to a commit. */
export async function latestAnalysisRevision(config: SonarConfig): Promise<string | null> {
  const body = await getJson<{ analyses?: { revision?: string }[] }>(config, "/api/project_analyses/search", {
    project: config.projectKey,
    ps: "1",
  });
  return body.analyses?.[0]?.revision ?? null;
}

/** The commit SonarQube actually analysed for a pull request: the only revision a PR gate verdict can be about. */
/**
 * Does SonarQube hold an analysis of this exact revision?
 *
 * The `revision` query parameter on `project_analyses/search` is ignored by this instance - a bogus sha returns the
 * whole list - so the match is done here against the analyses the API actually returns. This is the question the
 * verifier has to ask: "is there an analysis that contains my merge", not "is my merge the latest thing analysed".
 * The difference matters because a later commit (another item merging, a revert, a manual push) moves "latest" away
 * from a merge that closed its issue perfectly well.
 */
export async function analysisForRevision(
  config: SonarConfig,
  revision: string,
): Promise<{ date: string } | null> {
  const body = await getJson<{ analyses?: { revision?: string; date?: string }[] }>(
    config,
    "/api/project_analyses/search",
    { project: config.projectKey, ps: "500" },
  );
  const found = (body.analyses ?? []).find((analysis) => analysis.revision === revision);
  return found === undefined ? null : { date: found.date ?? "" };
}

export async function pullRequestAnalysis(config: SonarConfig, pullRequest: string): Promise<string | null> {
  const body = await getJson<{ pullRequests?: { key?: string; commit?: { sha?: string } }[] }>(
    config,
    "/api/project_pull_requests/list",
    { project: config.projectKey },
  );
  const match = (body.pullRequests ?? []).find((pr) => pr.key === pullRequest);
  return match?.commit?.sha ?? null;
}
