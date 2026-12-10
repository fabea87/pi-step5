import {
  createProvider,
  openAICompletionsApi,
  type ApiKeyCredential,
} from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export const PROVIDER_ID = "step5";
export const MODEL_ID = "step-5";
export const BASE_URL = "https://co.air-outer.com/v1";
export const COST_URL = "https://co.air-outer.com/desk/v2/open/cost";
export const API_KEY_ENV = "STEP5_API_KEY";
export const DEFAULT_THINKING_LEVEL = "xhigh";

export const STEP5_MODEL = {
  type: "chat" as const,
  id: MODEL_ID,
  name: "Step-5 (Air Outer)",
  api: "openai-completions" as const,
  provider: PROVIDER_ID,
  baseUrl: BASE_URL,
  reasoning: true,
  input: ["text", "image"] as ("text" | "image")[],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 1_000_000,
  maxTokens: 65_536,
  // The service accepts all six OpenAI reasoning levels. "off" is deliberately
  // unavailable because Step-5 is a reasoning model and the API expects an effort.
  thinkingLevelMap: {
    off: null,
    minimal: "minimal",
    low: "low",
    medium: "medium",
    high: "high",
    xhigh: "xhigh",
    max: "max",
  },
  compat: {
    supportsReasoningEffort: true,
    thinkingFormat: "openai" as const,
    maxTokensField: "max_tokens" as const,
    supportsUsageInStreaming: true,
    supportsDeveloperRole: false,
    supportsStore: false,
  },
};

function step5Auth() {
  return {
    name: "Step-5 API key",
    async login(interaction: {
      prompt(prompt: { type: "secret"; message: string }): Promise<string>;
    }): Promise<ApiKeyCredential> {
      const key = (
        await interaction.prompt({
          type: "secret",
          message: `Enter your Step-5 API key (or set ${API_KEY_ENV})`,
        })
      ).trim();
      if (!key) throw new Error("API key cannot be empty.");
      return { type: "api_key", key };
    },
    async resolve({
      ctx,
      credential,
      signal,
    }: {
      ctx: { env(name: string): Promise<string | undefined> };
      credential?: ApiKeyCredential;
      signal: AbortSignal;
    }) {
      signal.throwIfAborted();
      const key = credential?.key ?? (await ctx.env(API_KEY_ENV));
      signal.throwIfAborted();
      if (!key?.trim()) return undefined;
      return {
        auth: { apiKey: key.trim() },
        source: credential?.key ? "stored API key" : API_KEY_ENV,
      };
    },
  };
}

export function createStep5Provider() {
  return createProvider({
    id: PROVIDER_ID,
    name: "Step-5 (Air Outer)",
    baseUrl: BASE_URL,
    auth: { apiKey: step5Auth() },
    models: [STEP5_MODEL],
    api: openAICompletionsApi(),
  });
}

interface CostResponse {
  code?: number;
  msg?: string;
  data?: {
    delay_notice?: string;
    usage_summary?: {
      total?: number;
      used?: number;
      unlimited?: boolean;
      cost_currency?: string;
      period_key?: string;
      total_calls?: number;
      success_calls?: number;
      failed_calls?: number;
      total_tokens?: number;
      last_updated_at?: number;
    };
  };
}

function formatQuota(data: NonNullable<CostResponse["data"]>): string {
  const u = data.usage_summary;
  if (!u) return "Step-5 quota: the API returned no usage summary.";
  const used = Number(u.used) || 0;
  const total = Number(u.total) || 0;
  const remaining = Math.max(total - used, 0);
  const currency = u.cost_currency ?? "";
  const quota = u.unlimited
    ? `unlimited; used ${used} ${currency}`.trim()
    : `${remaining} ${currency} remaining (${used} / ${total} ${currency})`.trim();
  const updated = u.last_updated_at
    ? new Date(u.last_updated_at * 1000).toLocaleString()
    : "unknown";
  return [
    `Step-5 quota: ${quota}`,
    `Period: ${u.period_key ?? "total"}; calls: ${u.total_calls ?? 0}; failed: ${u.failed_calls ?? 0}; tokens: ${u.total_tokens ?? 0}`,
    `Updated: ${updated}${data.delay_notice ? `; ${data.delay_notice}` : ""}`,
  ].join("\n");
}

export default function (pi: ExtensionAPI) {
  pi.registerProvider(createStep5Provider());

  pi.registerCommand("step5", {
    description: "Switch this session to Step-5 with xhigh reasoning",
    handler: async (_args, ctx) => {
      const model = ctx.modelRegistry.find(PROVIDER_ID, MODEL_ID);
      if (!model) {
        ctx.ui.notify("Step-5 is not registered. Run /reload.", "error");
        return;
      }
      if (!(await pi.setModel(model))) {
        ctx.ui.notify(`No Step-5 API key. Run /login ${PROVIDER_ID} or set ${API_KEY_ENV}.`, "error");
        return;
      }
      pi.setThinkingLevel(DEFAULT_THINKING_LEVEL);
      ctx.ui.notify("Switched to Step-5 with xhigh reasoning; image input enabled.", "success");
    },
  });

  pi.registerCommand("step5-quota", {
    description: "Query Step-5 quota, calls, and token usage",
    handler: async (_args, ctx) => {
      const resolved = await ctx.modelRegistry.getProviderAuth(PROVIDER_ID);
      const apiKey = resolved?.auth.apiKey;
      if (!apiKey) {
        ctx.ui.notify(`No Step-5 API key. Run /login ${PROVIDER_ID} or set ${API_KEY_ENV}.`, "error");
        return;
      }
      try {
        const response = await fetch(COST_URL, {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
          signal: AbortSignal.timeout(20_000),
        });
        const json = (await response.json()) as CostResponse;
        if (!response.ok || json.code !== 200 || !json.data) {
          throw new Error(json.msg || `HTTP ${response.status}`);
        }
        ctx.ui.notify(formatQuota(json.data), "info");
      } catch (error) {
        ctx.ui.notify(
          `Step-5 quota query failed: ${error instanceof Error ? error.message : String(error)}`,
          "error",
        );
      }
    },
  });
}
