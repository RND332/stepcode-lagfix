# stepcode-lagfix

A native Step Code extension that reduces provider request size as sessions grow without rewriting the transcript.

## Behavior

Successful, non-chunkable tool results larger than 16,000 text characters are sent to the model as a deterministic preview (default 1,200 characters, preserving head, tail, and diagnostic lines) plus a re-run marker. Everything else stays unchanged:

- Full tool output remains in the session JSONL and UI transcript.
- User messages, assistant messages, small results, failed results, and image-bearing results stay complete.
- A given tool result always projects to identical bytes. Appending a turn cannot move an earlier message across a recency boundary and invalidate the provider prefix cache.
- Projection happens in the `context` hook and affects only the outgoing request.

This targets request latency and token cost. It cannot remove Step's canonical session parsing or transcript rendering costs, and it cannot guarantee a speedup on every provider.

## Other known lag sources

Step deep-clones the full message history on every model request before extension hooks run. `stepcode-lagfix` cannot remove that host-side cost.

The separately installed TTS plugin also registers a markdown transformer even when speech is disabled. That transformer runs for assistant streaming updates, restored history, and width changes. It normalizes text once per render and, when an active spoken transcript exists, normalizes again for highlighting. This plugin does not address that rendering overhead. To remove it, disable or unload the TTS package in Step's plugin settings; no TTS files were changed here.

## Configuration

Optional `~/.stepcode/agent/lagfix.json`:

```json
{
  "compactTools": true,
  "maxToolChars": 16000,
  "previewChars": 1200
}
```

`maxToolChars` and `previewChars` are non-negative integers; `previewChars <= maxToolChars` and `previewChars <= 4000`. Invalid configuration disables projection for that session and reports an error.

## Development

```bash
npm install
npm run check
npm run check:package
```

## Trial without installation

```bash
step --no-extensions -e /home/rnd332/Projects/RND332/stepcode-lagfix/src/index.ts
```

Use `/lagfix` after a turn to see how many results were projected and the text-character reduction. Installation is intentionally left to the user.
