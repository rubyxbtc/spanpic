# SpanPic for Node.js

If two requests each take 200 ms, did the user wait 200 ms or 400 ms? Record their start times as well as their durations and open the result in a browser.

The same package works with JavaScript and TypeScript. It runs on Node.js 18.17 or newer, has no runtime dependencies and supports both ESM and CommonJS.

## Install from a checkout

From your own application directory, install the local package and make a sample report.

```sh
npm install /path/to/spanpic/sdk/js
npx spanpic demo
```

Open `spanpic-demo.html`. The two sample requests have simulated timings. For a measured example, run `node example.mjs` from the SDK directory. It times two independent waits, first in sequence and then together.

The executable is named `spanpic` in both the Python and Node packages. Use `npx spanpic` after the local installation to select the Node CLI. Its `view` and `compare` commands read SpanPic v1 JSON from any SDK.

To distribute a single file, run `npm pack` in `sdk/js` and install the resulting tarball with `npm install ./spanpic-0.5.0.tgz`.

## Trace an existing Node script

```sh
npx spanpic run -o run.json -- node app.js
npx spanpic view run.json -o report.html
npx spanpic compare before.json after.json -o review.html
```

The wrapper launches your script with the current Node executable. It reports process elapsed time from preload, CPU time, peak resident memory and outgoing calls observed through Node's diagnostics channels. Built-in fetch and HTTP(S) timings end at response headers. Redirects can appear as separate calls. HTTP statuses of 400 or higher and unfinished requests count as failures. The recorder uses generic labels and skips URLs, request bodies and headers.

When your script imports the same installed copy of SpanPic as the CLI, you can call `currentTrace().span(...)` during the run to add application timings to the process trace.

This command is intended for short jobs. It writes on normal process exit, preserves a nonzero script exit status and does not follow workers or child processes. A killed process may leave no report. For servers, record individual requests instead. Pass `--force` to overwrite a report.

## Time your own functions

```js
import { Trace } from 'spanpic';
import { setTimeout as wait } from 'node:timers/promises';

const run = new Trace('Product page', { service: 'store' });
await run.span('Render', () => Promise.all([
  run.span('Stock', () => wait(40), { service: 'inventory' }),
  run.span('Price', () => wait(65), { service: 'catalog' })
]));

run.save('page.json');
run.save('page.html');
```

Use `const { Trace } = require('spanpic')` in CommonJS. The callback can return a plain value or a promise. Thrown errors and rejected promises mark the span as failed and propagate to your caller. To time a stream or generator, wrap the entire iteration in a span. To reuse a timer, call `const timed = run.track('Lookup', lookup)`.

Await all work before calling `snapshot()` or `save()`. Each trace holds up to 50,000 spans. Save synchronously to a fresh file or pass `{ force: true }` to replace one. To make a comparison in memory, use `after.save('review.html', { baseline: before })`.

## Model calls

Inside a span, pass the provider's actual token counts to `run.usage(input, output)`. The viewer tracks calls with missing rates separately. With illustrative USD prices per million tokens, a call might look like this.

```js
await run.span('Answer', async () => {
  // In a streaming client call firstToken() when the first token arrives.
  run.firstToken();
  run.usage(1200, 180, { inputPerMillion: 1, outputPerMillion: 5 });
}, { kind: 'llm', model: 'example' });
```

The first call to `firstToken()` records elapsed milliseconds from the span start. Use `annotate({ cache: 'hit', retry: false })` inside a span to add details learned later. Keep private data out of labels, model names and source fields. The HTML embeds the original trace, including those fields.

## Express

Register the middleware before your routes. This example keeps only the last completed request in memory.

```js
import express from 'express';
import { expressMiddleware, currentTrace } from 'spanpic';

const app = express();
let latest;
app.use(expressMiddleware(trace => { latest = trace.snapshot(); }));
app.get('/health', (req, res) => {
  const result = currentTrace().span('Check state', () => ({ ok: true }));
  res.json(result);
});
```

Each request gets its own trace. The outer span ends on response finish or early close. Early closes and 5xx responses flag the request.

## Next.js App Router

Use the Node runtime. The callback measures when the handler returns its response, which can be earlier than the last byte of a streamed body.

```ts
import { currentTrace, withTrace, type Snapshot } from 'spanpic';

export const runtime = 'nodejs';
let latest: Snapshot | undefined;

export const GET = withTrace(
  async () => currentTrace().span('Build response', () => Response.json({ ok: true })),
  trace => { latest = trace.snapshot(); }
);
```

Both adapters deliver the trace once the outer span and any outstanding child spans finish. Keep callbacks short, or enqueue work for later. A callback failure emits a warning. In-memory samples belong to one process and can disappear on restart. For deployments that bundle server code, use JSON or ship the package's `viewer.html` alongside its Node modules for local HTML generation.

Run `npm test` for SDK and CLI checks. To check the declarations with TypeScript 5, run `tsc --noEmit --strict --module nodenext --target es2022 test_types.mts` in the source checkout. See the [interactive viewer](https://rubyxbtc.github.io/spanpic/) and [guide](https://rubyxbtc.github.io/spanpic/docs.html).
