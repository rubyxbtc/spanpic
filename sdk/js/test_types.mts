// Compile with the command in README.md. No runtime dependencies.
import { Trace, currentTrace, withTrace, type Snapshot } from "spanpic";

const run = new Trace("Types", { service: "api" });
const load = run.track("Load", async (id: number) => ({ id }));
const row: { id: number } = await run.span("Read", () => load(7));
const cost: number = run.span(
  "Answer",
  () => {
    currentTrace().usage(100, 25, { inputPerMillion: 1, outputPerMillion: 5 });
    return 0.000225;
  },
  { kind: "llm" },
);

let latest: Snapshot | undefined;
const handler = withTrace(
  async (request: Request) => Response.json({ method: request.method, row, cost }),
  (trace) => {
    latest = trace.snapshot();
  },
);
const response: Response = await handler(new Request("http://localhost/"));

// @ts-expect-error The original argument type must survive wrapping.
void load("invalid");
// @ts-expect-error Supply both prices or neither.
run.usage(1, 2, { inputPerMillion: 1 });
