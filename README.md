# stepcode-lagfix

A native Step Code extension that reduces provider request size as sessions grow. It leaves the saved transcript unchanged.

## Install

Requires Node.js 22.19 or newer and Step Code with native package support.

```sh
step install npm:@rnd332/stepcode-lagfix@1.0.0
```

Or install from GitHub:

```sh
step install git:github.com/RND332/stepcode-lagfix
```

Restart Step Code after installing.

## What it changes

Successful tool results over 16,000 text characters are replaced in outgoing model requests with a 1,200-character preview. The preview keeps the beginning, end, and up to 20 lines containing errors or other diagnostics.

These results stay complete:

- Results marked as errors
- Results containing exit codes or failure messages
- File reads, searches, and directory listings
- Results containing images

The extension never changes session JSONL. Full tool output remains available in the UI transcript.

### Tradeoff

The model receives less of a large tool result. If it needs omitted output, it must request a narrower read or rerun the command with less output. File reads are exempt so the model can ask for specific line ranges.

This reduces provider tokens and wire bytes. It does not remove Step Code's internal history copying or transcript rendering, and it does not change model speed for an unchanged request.

## Why previews are deterministic

The same tool result always produces the same preview. Adding a new turn cannot move an old result across a "recent results" boundary and change its request bytes. This preserves prompt-cache reuse for the unchanged prefix.

Projection runs in the `context` hook. It only affects messages sent to the provider.

## Configuration

Create `~/.stepcode/agent/lagfix.json`:

```json
{
  "compactTools": true,
  "maxToolChars": 16000,
  "previewChars": 1200
}
```

- `compactTools`: Set to `false` to disable projection.
- `maxToolChars`: Minimum text size eligible for projection.
- `previewChars`: Preview size per eligible result. Must be at most 4,000 and no larger than `maxToolChars`.

Both sizes must be non-negative integers. Invalid settings disable projection for that session and report an error.

## Check the last request

Run `/lagfix` in Step Code. It reports how many results were projected and the text-character reduction.

To disable projection, set `compactTools` to `false` or remove the package with `step remove npm:@rnd332/stepcode-lagfix`.

## Development

```sh
npm install
npm run check
npm run check:package
```

Tests cover projection rules, failure and tail preservation, prompt-prefix stability across two real RPC turns, package loading, and npm package contents.

## License

MIT
