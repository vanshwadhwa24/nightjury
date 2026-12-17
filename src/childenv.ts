/**
 * The environment a child process gets.
 *
 * Inheriting `PATH` wholesale is what Sonar's S4036 is about: whatever directory the parent's path happened to
 * contain becomes something this process will execute from. The crew knows exactly which directories hold its
 * tools - node and git in the system paths, `tirion` and `omega` in the two user bin directories - so it names
 * them instead of trusting an inherited string. The rest of the environment is passed through, because tokens and
 * model settings travel that way.
 */

import { homedir } from "node:os";
import { join } from "node:path";

const FIXED_PATH = ["/usr/local/bin", "/usr/bin", "/bin", join(homedir(), ".local/bin"), join(homedir(), ".npm-global/bin")].join(":");

export function childEnv(extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
  return { ...process.env, PATH: FIXED_PATH, ...extra };
}
