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
