/**
 * The environment a child process gets.
 *
 * Two problems with handing a child the parent's whole environment. Sonar's S4036 is the first: whatever
 * directory the inherited `PATH` happened to name becomes somewhere this process will execute from, so the crew
 * names the directories it trusts instead. The second is that a child has no business inheriting unrelated
 * variables at all. Everything the crew's own stages need is passed explicitly by prefix, so adding a stage means
 * adding a prefix here rather than discovering later that it silently lost its configuration.
 */

import { homedir } from "node:os";
import { join } from "node:path";

export const FIXED_PATH = ["/usr/local/bin", "/usr/bin", "/bin", join(homedir(), ".local/bin"), join(homedir(), ".npm-global/bin")].join(":");

const PASS_THROUGH = ["NIGHTJURY_", "TIRION_", "PROSECUTOR_", "SURGEON_", "SONAR_", "MODEL_", "TARGET_", "GATE_", "MAX_ATTEMPTS"];

export function childEnv(extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
  const picked: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && PASS_THROUGH.some((prefix) => key.startsWith(prefix))) {
      picked[key] = value;
    }
  }
  return {
    PATH: FIXED_PATH,
    HOME: homedir(),
    LANG: process.env.LANG ?? "C.UTF-8",
    TZ: process.env.TZ ?? "Asia/Kolkata",
    GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? "",
    ...picked,
    ...extra,
  };
}
