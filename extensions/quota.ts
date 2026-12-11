export const COST_URL = "https://co.air-outer.com/desk/v2/open/cost";
export const QUOTA_STATUS_KEY = "step5-quota";
export const QUOTA_POLL_MS = 60_000;

export interface QuotaUsageSummary {
  used?: number;
  total?: number;
  unlimited?: boolean;
  cost_currency?: string;
  period_key?: string;
  total_calls?: number;
  success_calls?: number;
  failed_calls?: number;
  total_tokens?: number;
  last_updated_at?: number;
}

export interface QuotaData {
  delay_notice?: string;
  usage_summary?: QuotaUsageSummary;
}

export interface QuotaResponse {
  code?: number;
  msg?: string;
  data?: QuotaData;
}

function currencySymbol(currency = ""): string {
  switch (currency.toUpperCase()) {
    case "CNY":
    case "RMB":
      return "¥";
    case "USD":
      return "$";
    case "EUR":
      return "€";
    case "GBP":
      return "£";
    default:
      return currency ? `${currency} ` : "";
  }
}

function formatAmount(value: number, currency = "", fractionDigits = 2): string {
  return `${currencySymbol(currency)}${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value)}`;
}

export function formatQuotaFooter(data: QuotaData): string | undefined {
  const usage = data.usage_summary;
  if (!usage) return undefined;

  const currency = usage.cost_currency ?? "";
  const used = Number(usage.used) || 0;
  const total = Number(usage.total) || 0;
  const remaining = Math.max(total - used, 0);
  const usedText = formatAmount(used, currency);
  const remainingText = formatAmount(remaining, currency);

  if (usage.unlimited) return `💰used ${usedText} · unlimited`;
  return `💰used ${usedText} · left ${remainingText}`;
}

export function formatQuotaDetails(data: QuotaData): string {
  const usage = data.usage_summary;
  if (!usage) return "Step-5 quota: the API returned no usage summary.";

  const currency = usage.cost_currency ?? "";
  const used = Number(usage.used) || 0;
  const total = Number(usage.total) || 0;
  const remaining = Math.max(total - used, 0);
  const quota = usage.unlimited
    ? `unlimited; used ${formatAmount(used, currency, 4)}`
    : `${formatAmount(remaining, currency, 4)} remaining (${formatAmount(used, currency, 4)} used / ${formatAmount(total, currency, 4)} total)`;
  const updated = usage.last_updated_at
    ? new Date(usage.last_updated_at * 1000).toLocaleString()
    : "unknown";

  return [
    `Step-5 quota: ${quota}`,
    `Period: ${usage.period_key ?? "total"}; calls: ${usage.total_calls ?? 0}; failed: ${usage.failed_calls ?? 0}; tokens: ${usage.total_tokens ?? 0}`,
    `Updated: ${updated}${data.delay_notice ? `; ${data.delay_notice}` : ""}`,
  ].join("\n");
}

export async function fetchStep5Quota(apiKey: string, signal?: AbortSignal): Promise<QuotaData> {
  const timeout = AbortSignal.timeout(20_000);
  const response = await fetch(COST_URL, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  const json = (await response.json()) as QuotaResponse;
  if (!response.ok || json.code !== 200 || !json.data) {
    throw new Error(json.msg || `HTTP ${response.status}`);
  }
  return json.data;
}
