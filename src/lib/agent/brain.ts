import type { Brain } from "./brain-types";
import { createAnthropicBrain } from "./brain-anthropic";
import { createSimulatedBrain } from "./brain-simulated";

/** Picks the real AI when a key is configured, otherwise the labelled simulator. */
export function getBrain(opts: { isDemo?: boolean; model?: string | null } = {}): Brain {
  const key = process.env.ANTHROPIC_API_KEY;
  const forceSim = process.env.AI_MODE === "simulated" || (opts.isDemo && process.env.DEMO_USE_REAL_AI !== "true");
  if (key && !forceSim) return createAnthropicBrain(key, opts.model);
  return createSimulatedBrain();
}
