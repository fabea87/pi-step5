import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchStep5Quota,
  formatQuotaDetails,
  formatQuotaFooter,
  type QuotaData,
} from "./quota.ts";

const quota: QuotaData = {
  usage_summary: {
    used: 61.9313,
    total: 5000,
    unlimited: false,
    cost_currency: "CNY",
    period_key: "total",
    total_calls: 808,
    failed_calls: 9,
    total_tokens: 48_157_925,
    last_updated_at: 1_796_950_717,
  },
};

test("formats CNY quota for the one-line footer", () => {
  assert.equal(formatQuotaFooter(quota), "💰used ¥61.93 · left ¥4,938.07");
});

test("formats unlimited quota for the one-line footer", () => {
  assert.equal(
    formatQuotaFooter({ usage_summary: { ...quota.usage_summary, unlimited: true } }),
    "💰used ¥61.93 · unlimited",
  );
});

test("formats detailed quota with total deposit and usage", () => {
  const details = formatQuotaDetails(quota);
  assert.match(details, /¥4,938\.0687 remaining/);
  assert.match(details, /¥61\.9313 used \/ ¥5,000\.0000 total/);
  assert.match(details, /calls: 808; failed: 9; tokens: 48157925/);
});

test("handles a missing usage summary", () => {
  assert.equal(formatQuotaFooter({}), undefined);
  assert.equal(formatQuotaDetails({}), "Step-5 quota: the API returned no usage summary.");
});

test("fetches and validates quota data", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    new Response(JSON.stringify({ code: 200, data: quota }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  assert.deepEqual(await fetchStep5Quota("test-key"), quota);
});

test("rejects API errors", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    new Response(JSON.stringify({ code: 401, msg: "invalid key" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    }),
  );
  await assert.rejects(fetchStep5Quota("bad-key"), /invalid key/);
});
