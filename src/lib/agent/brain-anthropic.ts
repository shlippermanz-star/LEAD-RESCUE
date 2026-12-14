import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { AnalysisSchema, DraftSchema, type Analysis, type Brain, type BrainContext, type Draft, type DraftRequest } from "./brain-types";
import { analyzeSystem, analyzeUser, draftSystem, draftUser } from "./prompts";

export const DEFAULT_MODEL = "claude-opus-5-5";

export function createAnthropicBrain(apiKey: string, model?: string | null): Brain {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  const m = model || process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  return {
    mode: "anthropic",
    model: m,
    async analyze(ctx: BrainContext, latest: string, offeredSlots?: string[]): Promise<Analysis> {
      const res = await client.messages.parse({
        model: m,
        max_tokens: 4000,
        output_config: { effort: "low", format: zodOutputFormat(AnalysisSchema) },
        system: analyzeSystem(ctx),
        messages: [{ role: "user", content: analyzeUser(ctx, latest, offeredSlots) }],
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) throw new Error(`AI analysis unavailable (stop_reason=${res.stop_reason})`);
      return res.parsed_output;
    },
    async draft(req: DraftRequest): Promise<Draft> {
      const res = await client.messages.parse({
        model: m,
        max_tokens: 6000,
        output_config: { effort: "medium", format: zodOutputFormat(DraftSchema) },
        system: draftSystem(req),
        messages: [{ role: "user", content: draftUser(req) }],
      });
      if (res.stop_reason === "refusal" || !res.parsed_output) throw new Error(`AI draft unavailable (stop_reason=${res.stop_reason})`);
      return res.parsed_output;
    },
  };
}
