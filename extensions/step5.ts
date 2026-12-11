import {
  createProvider,
  openAICompletionsApi,
  type ApiKeyCredential,
} from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  fetchStep5Quota,
  formatQuotaDetails,
  formatQuotaFooter,
  QUOTA_POLL_MS,
  QUOTA_STATUS_KEY,
} from "./quota.ts";

export { COST_URL, QUOTA_POLL_MS, QUOTA_STATUS_KEY } from "./quota.ts";

export const PROVIDER_ID = "step5";
export const MODEL_ID = "step-5";
export const BASE_URL = "https://co.air-outer.com/v1";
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

export default function (pi: ExtensionAPI) {
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let pollController: AbortController | undefined;
  let monitoredContext: ExtensionContext | undefined;
  let refreshInFlight = false;

  const isStep5 = (ctx: ExtensionContext) => ctx.model?.provider === PROVIDER_ID;

  const stopMonitoring = () => {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = undefined;
    pollController?.abort();
    pollController = undefined;
    monitoredContext?.ui.setStatus(QUOTA_STATUS_KEY, undefined);
    monitoredContext = undefined;
  };

  const refreshQuota = async (ctx: ExtensionContext) => {
    if (!ctx.hasUI || ctx.mode !== "tui" || !isStep5(ctx) || refreshInFlight) return;
    refreshInFlight = true;
    const controller = new AbortController();
    pollController = controller;
    try {
      const resolved = await ctx.modelRegistry.getProviderAuth(PROVIDER_ID);
      const apiKey = resolved?.auth.apiKey;
      if (!apiKey) {
        ctx.ui.setStatus(QUOTA_STATUS_KEY, undefined);
        return;
      }
      const data = await fetchStep5Quota(apiKey, controller.signal);
      if (controller.signal.aborted || !isStep5(ctx)) return;
      ctx.ui.setStatus(QUOTA_STATUS_KEY, formatQuotaFooter(data));
    } catch {
      if (controller.signal.aborted || !isStep5(ctx)) return;
      ctx.ui.setStatus(QUOTA_STATUS_KEY, "⚠ Step-5 quota unavailable");
    } finally {
      if (pollController === controller) pollController = undefined;
      refreshInFlight = false;
    }
  };

  const startMonitoring = (ctx: ExtensionContext) => {
    if (!ctx.hasUI || ctx.mode !== "tui" || !isStep5(ctx)) return;
    monitoredContext = ctx;
    if (pollTimer) return;
    void refreshQuota(ctx);
    pollTimer = setInterval(() => void refreshQuota(ctx), QUOTA_POLL_MS);
    (pollTimer as { unref?: () => void }).unref?.();
  };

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
      startMonitoring(ctx);
      ctx.ui.notify("Switched to Step-5 with xhigh reasoning; image input enabled.", "success");
    },
  });

  pi.registerCommand("step5-quota", {
    description: "Query Step-5 quota, calls, and token usage",
    handler: async (_args, ctx) => {
      try {
        const resolved = await ctx.modelRegistry.getProviderAuth(PROVIDER_ID);
        const apiKey = resolved?.auth.apiKey;
        if (!apiKey) {
          ctx.ui.notify(`No Step-5 API key. Run /login ${PROVIDER_ID} or set ${API_KEY_ENV}.`, "error");
          return;
        }
        const data = await fetchStep5Quota(apiKey);
        if (ctx.hasUI && isStep5(ctx)) {
          ctx.ui.setStatus(QUOTA_STATUS_KEY, formatQuotaFooter(data));
        }
        ctx.ui.notify(formatQuotaDetails(data), "info");
      } catch (error) {
        ctx.ui.notify(
          `Step-5 quota query failed: ${error instanceof Error ? error.message : String(error)}`,
          "error",
        );
      }
    },
  });

  pi.on("session_start", async (_event, ctx) => {
    startMonitoring(ctx);
  });

  pi.on("model_select", async (event, ctx) => {
    if (event.model.provider === PROVIDER_ID) startMonitoring(ctx);
    else stopMonitoring();
  });

  pi.on("agent_settled", async (_event, ctx) => {
    if (isStep5(ctx)) void refreshQuota(ctx);
  });

  pi.on("session_shutdown", async () => {
    stopMonitoring();
  });
}
