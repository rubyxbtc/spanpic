# What to try next

These are open questions. Examples from actual code reviews would help decide which to tackle first.

- **Repeated runs.** Would a median and range across several runs make comparisons more useful? How should retries count?
- **Large traces.** Try filtering by failure, label or duration while keeping enough parent context to understand a slow step.
- **Interchange.** Find a small OpenTelemetry export that maps cleanly to SpanPic. Document what gets lost when a trace crosses machines.

[Share a use case](https://github.com/rubyxbtc/spanpic/issues/new/choose). Please use synthetic data.
