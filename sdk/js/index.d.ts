export interface SpanOptions {
  service?: string;
  kind?: string;
  model?: string;
  source?: string;
  cache?: string;
  retry?: boolean;
  ttft_ms?: number;
  cpu_ms?: number;
  memory_bytes?: number;
}
export interface RecordedSpan extends SpanOptions {
  name: string;
  parent: number | null;
  start: number;
  duration: number;
  failed: boolean;
  usage?: { input: number; output: number; usd: number; unpriced: number };
}
export interface Snapshot {
  version: 1;
  language: "javascript";
  title: string;
  spans: RecordedSpan[];
}
export class Trace {
  constructor(title?: string, options?: { service?: string });
  readonly title: string;
  span<T>(name: string, fn: () => T, fields?: SpanOptions): T;
  track<This, A extends unknown[], R>(
    name: string,
    fn: (this: This, ...args: A) => R,
    fields?: SpanOptions,
  ): (this: This, ...args: A) => R;
  annotate(fields: SpanOptions): void;
  firstToken(): void;
  usage(
    input: number,
    output: number,
    rates?: { inputPerMillion: number; outputPerMillion: number },
  ): void;
  snapshot(): Snapshot;
  save(output?: string, options?: { baseline?: Trace; force?: boolean }): string;
}
export function currentTrace(): Trace;
export type OnTrace = (trace: Trace) => unknown;
interface ResponseEvents {
  statusCode: number;
  writableFinished: boolean;
  once(event: "finish" | "close", fn: () => void): unknown;
  off(event: "finish" | "close", fn: () => void): unknown;
}
export function expressMiddleware(
  onTrace: OnTrace,
): (req: unknown, res: ResponseEvents, next: () => void) => void;
export function withTrace<This, A extends unknown[], R>(
  handler: (this: This, ...args: A) => R,
  onTrace: OnTrace,
): (this: This, ...args: A) => Promise<Awaited<R>>;
