# pi-step5

A Pi extension that adds the Air Outer **Step-5** endpoint as a native provider.

## Capabilities

- OpenAI-compatible Chat Completions at `https://co.air-outer.com/v1`
- 1,000,000-token context window
- 65,536-token maximum output
- Text and image input
- Streaming responses and token usage
- Tool calling and structured output through Pi's OpenAI Completions integration
- Reasoning levels: `minimal`, `low`, `medium`, `high`, `xhigh`, and `max`
- **`xhigh` is the configured startup default**
- `/step5-quota` queries quota, calls, tokens, and last update time
- Automatic footer quota monitor while Step-5 is active, refreshed after each completed run and every 60 seconds

The API key is never included in this package.

## Install

```bash
pi install git:github.com/fabea87/pi-step5
```

Or install a local checkout:

```bash
pi install /path/to/pi-step5
```

## Authenticate

Choose one method.

### Stored credential (recommended)

Start Pi and run:

```text
/login step5
```

Select the Step-5 API-key option and paste your key. Pi stores it in `~/.pi/agent/auth.json`. `/logout step5` removes it.

Use the in-Pi `/login` command rather than `pi auth login`: the standalone auth CLI lists built-in providers but does not load extension-registered providers in current Pi versions.

### Environment variable

Set `STEP5_API_KEY` in the environment that starts Pi. This takes precedence when no stored key exists and is suitable for CI.

## Select the model

Run `/step5` in Pi to switch the current session to Step-5 with `xhigh` reasoning. You can also use `/model` and `/thinking`.

To make Step-5 the default for new sessions, run `/model`, select **Step-5 (Air Outer)**, press **Ctrl+S**, then run `/thinking`, select **xhigh**, and press **Ctrl+S**.

Equivalent global settings:

```json
{
  "defaultProvider": "step5",
  "defaultModel": "step-5",
  "defaultThinkingLevel": "xhigh"
}
```

## Footer quota monitor

When Step-5 is the active model, the extension publishes a compact footer status:

```text
💰used ¥61.93 · left ¥4,938.07
```

Values come from the account's CNY-denominated quota endpoint. The monitor refreshes after each completed agent run and every 60 seconds, and clears itself when switching away from Step-5. Pi's built-in footer shows the status on its extension-status line; the minimal one-line footer used in this account includes the same status segment.

Run `/step5-quota` for the full breakdown, including total quota/deposit, calls, tokens, and the provider's update time.

## Commands

- `/step5` — select Step-5 and set `xhigh` for this session
- `/step5-quota` — show remaining quota, usage, period, calls, tokens, and update time

The quota command uses the same API key and the provider's `/desk/v2/open/cost` endpoint. The provider notes that usage may be delayed.

## Notes

- Pi's `openai-completions` transport handles streaming, images, tools, and structured tool calls.
- `off` is not offered because the endpoint expects a reasoning effort. All six supported effort values were accepted by the service.
- Pricing was not supplied, so Pi reports token usage with zero catalog cost. Quota is available in the footer and through `/step5-quota`.

## Development

```bash
npm test
pi -e ./extensions/step5.ts --list-models step-5
```

After changing an installed package, run `/reload` or restart Pi.
