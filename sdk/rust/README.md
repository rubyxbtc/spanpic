# Rust

Use the local crate in a checkout. It depends on serde_json.

```toml
[dependencies]
spanpic = { path = "../spanpic/sdk/rust" }
```

Adjust the path to your checkout. See [example.rs](example.rs) for a complete program. From this directory, run the following.

```sh
cargo test
cargo run --example search
spanpic view rust.json -o rust.html
```

Use one Trace per synchronous job. A span wraps a closure returning `std::io::Result<T>`. Nested closures receive the same recorder. Errors and unwinding panics mark the step as failed and propagate. Save replaces the specified file. Use fixed labels without private data.

This recorder measures synchronous work. Wrapping construction of a future would only time its creation. For async or distributed services, import an OpenTelemetry trace instead.

Inside a model span, call `trace.usage("model-name", 120, 30, Some(0.004))?` once. The numbers are input tokens, output tokens and the total price in USD. Use `None` if the price is unknown.

**Bahasa Indonesia** · Gunakan crate lokal ini untuk langkah sinkron. Di dalam langkah model, panggil `usage` sekali dengan token masuk, token keluar, dan biaya total dalam USD. Gunakan `None` jika biayanya belum diketahui.
