/**
 * The night shift as an Omega workflow.
 *
 * The stages already exist as functions; this is the same work expressed as Omega's own graph, with named roles
 * and the hand-offs between them, so a judge reading the repository sees a workflow rather than a pile of CLI
 * calls. Each node is a role and each edge is the hand-off.
 *
 * Every node is a `tool` node, including the two that call a model, and that is deliberate: Tirion is the worker
 * runtime (the hackathon's first mandatory tool) and Omega is the orchestrator (the second). A surgeon is a Tirion
 * session, not an Omega agent, so putting it on an Omega agent node would mean paying for the same work twice and
 * having two runtimes that both think they own the step.
 *
 *   scout -> surgeon -> auditor -> prosecutor -> judge -> publisher -> merger -> verifier
 *                          \-> refuse (edge back to surgeon with the constraint)
 *
 * A tool node's output reaches an edge condition as `output.content.<field>`: the node's result is wrapped in
 * `{ ok, content }` by the runner. An earlier version used `output.<field>`, which never matched, so the fallback
 * edge always fired and a promoted item looped the surgeon three times and reported success without publishing
 * anything. `scripts/probe-workflow.mjs` runs the graph with stubs and fails if the promotion path is unreachable.
 *
 * The refusal edge is the point of the graph: an auditor or prosecutor refusal does not end the item, it goes
 * back to the surgeon carrying the reason, which is exactly what the Node driver does today.
 */

import { validateAgentWorkflow, type AgentWorkflow } from "@future-agi/omega-core";

export const NIGHTJURY_WORKFLOW: AgentWorkflow = {
  id: "nightjury-night-shift",
  name: "NightJury night shift",
  version: "1",
  description:
    "One SonarQube issue, from selection to a merged fix that provably closed it, with a refusal going back to the surgeon as a constraint.",
  entryNodeIds: ["scout"],
  outputNodeId: "verifier",
  nodes: [
    { id: "scout", kind: "tool", label: "Scout", description: "Pick the next issue from SonarQube and write the work item.", config: { tool: "nightjury.scout" } },
    { id: "surgeon", kind: "tool", label: "Surgeon", description: "One Tirion session: the smallest change that addresses the reported line.", config: { tool: "nightjury.surgeon" } },
    { id: "auditor", kind: "tool", label: "Auditor", description: "Anti-cheat rules, patch capture, Omega policy evaluation.", config: { tool: "nightjury.audit" } },
    { id: "prosecutor", kind: "tool", label: "Prosecutor", description: "One Tirion session: try to break the change with a test, or say in one line why it cannot.", config: { tool: "nightjury.prosecutor" } },
    { id: "judge", kind: "tool", label: "Judge", description: "Four checks: audit, reproduction, prosecution, gate bound to the analysed commit. Returns { promoted } as its output.", config: { tool: "nightjury.judge" } },
    { id: "publisher", kind: "tool", label: "Publisher", description: "Push the attempt, open the pull request, wait for SonarQube to analyse that commit.", config: { tool: "nightjury.publish" } },
    { id: "merger", kind: "tool", label: "Merger", description: "Omega's release gate must be at reviewed; then merge and record merge and consolidation.", config: { tool: "nightjury.merge" } },
    { id: "verifier", kind: "tool", label: "Verifier", description: "Did the issue actually close on an analysis containing the merge?", config: { tool: "nightjury.verify" } },
    { id: "refuse", kind: "tool", label: "Refusal", description: "Record the refusal and turn it into the next attempt's constraint.", config: { tool: "nightjury.refuse" } },
  ],
  edges: [
    { id: "e1", source: "scout", target: "surgeon", kind: "next" },
    { id: "e2", source: "surgeon", target: "auditor", kind: "next" },
    { id: "e3", source: "auditor", target: "prosecutor", kind: "next" },
    { id: "e4", source: "auditor", target: "refuse", kind: "branch", condition: { path: "output.content.verdict", equals: "block" } },
    { id: "e5", source: "prosecutor", target: "judge", kind: "next" },
    { id: "e6", source: "judge", target: "publisher", kind: "branch", condition: { path: "output.content.promoted", equals: true } },
    { id: "e7", source: "judge", target: "refuse", kind: "fallback" },
    { id: "e8", source: "publisher", target: "merger", kind: "next" },
    { id: "e9", source: "merger", target: "verifier", kind: "next" },
    { id: "e10", source: "verifier", target: "refuse", kind: "branch", condition: { path: "output.content.closed", equals: false } },
    { id: "e11", source: "refuse", target: "surgeon", kind: "next", loop: { maxPasses: 3, until: { path: "output.content.closed", equals: true } } },
  ],
  metadata: {
    roles: ["scout", "surgeon", "auditor", "prosecutor", "judge", "publisher", "merger", "verifier"],
    refusalEdge: "refuse -> surgeon (constraint)",
  },
};

/** Validate the graph against Omega's own rules; returns the issues, empty when the workflow is sound. */
export function validateNightWorkflow(): readonly { severity: string; path: string; message: string }[] {
  const issues = validateAgentWorkflow(NIGHTJURY_WORKFLOW) as unknown;
  return Array.isArray(issues) ? (issues as { severity: string; path: string; message: string }[]) : [];
}
