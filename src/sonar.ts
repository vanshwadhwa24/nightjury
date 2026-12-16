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

/** The number of open issues, which is the only number the morning report is allowed to call "closed". */
export async function countOpenIssues(config: SonarConfig): Promise<number> {
  const body = await getJson<IssuesResponse>(config, "/api/issues/search", {
    componentKeys: config.projectKey,
    resolved: "false",
    ps: "1",
  });
  return body.total ?? 0;
}

/** The gate as SonarQube reports it for a branch. The Judge refuses to promote without OK here. */
export async function gateStatus(config: SonarConfig, branch?: string): Promise<GateStatus> {
  const params: Record<string, string> = { projectKey: config.projectKey };
  if (branch !== undefined) {
    params.branch = branch;
  }
  const body = await getJson<GateResponse>(config, "/api/qualitygates/project_status", params);
  const status = body.projectStatus?.status ?? "NONE";
  const failed = (body.projectStatus?.conditions ?? [])
    .filter((condition) => condition.status === "ERROR")
    .map((condition) => `${condition.metricKey ?? "metric"}=${condition.actualValue ?? "?"}`);
  return {
    status: status === "OK" || status === "ERROR" || status === "WARN" ? status : "NONE",
    failedConditions: failed,
  };
}
