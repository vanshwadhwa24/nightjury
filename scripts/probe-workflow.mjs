/**
 * Prove the workflow's edges fire, without spending a model call.
 *
 * `validateAgentWorkflow` only checks the graph's shape; it cannot tell you whether a node is reachable. This probe
 * runs the real graph on Omega's real runner with stub tools that report a promoted item, and prints the order the
 * roles executed in. If `publisher`, `merger` and `verifier` are missing, the run path is a false success and the
 * probe fails.
 */
import { AgentWorkflowRunner, OmegaRuntime } from "@future-agi/omega-core";

import { NIGHTJURY_WORKFLOW } from "../src/workflow.ts";

const order = [];
const runtime = new OmegaRuntime({});
const tools = NIGHTJURY_WORKFLOW.nodes.map((node) => node.config?.tool).filter(Boolean);
for (const name of new Set(tools)) {
  runtime.tools.register({
    name,
    description: `stub for ${name}`,
    inputSchema: { type: "object", properties: {} },
    execute: async () => {
      order.push(name);
      if (name === "nightjury.judge") {
        return { ok: true, promoted: true };
      }
      if (name === "nightjury.verify") {
        return { ok: true, closed: true };
      }
      if (name === "nightjury.prosecutor") {
        return { ok: true, verdict: "not_broken" };
      }
      return { ok: true };
    },
  });
}

const runner = new AgentWorkflowRunner({ runtime });
const result = await runner.run(NIGHTJURY_WORKFLOW, { input: { issueKey: "probe" } });

console.log("status:", result.status);
console.log("order:", order.join(" -> "));
const reached = ["nightjury.publish", "nightjury.merge", "nightjury.verify"].every((name) => order.includes(name));
console.log(reached ? "REACHED: the promotion path executes" : "MISSING: the promotion path never executes");
if (!reached) {
  process.exit(1);
}
