# Go

From this directory, run `go run example.go`, then `spanpic view go.json -o go.html`. You can also open go.json in the browser viewer. Run the tests with `go test -race ./...`.

Requires Go 1.20+. To use a checkout in another module, add a local replacement and import the package as shown in [example.go](example.go).

```sh
go mod edit -replace github.com/rubyxbtc/spanpic/sdk/go=/absolute/path/to/spanpic/sdk/go
go get github.com/rubyxbtc/spanpic/sdk/go
```

Use one Trace per job. Pass the context supplied by Do to child calls, including goroutines, so concurrent work keeps the right parent. Join the workers before calling Save. Errors and panics mark a step as failed and propagate to the caller. Invalid labels or reaching the 50,000-step limit return an error before the callback runs.

Save replaces an existing file. Use short descriptive labels without customer data. The trace contains elapsed timings, nesting, service labels and failure flags.

For a model call, use `trace.Usage(ctx, "model-name", 120, 30, &cost)` once inside its callback. Pass the callback context, input and output tokens, and the total price in USD. A nil cost records an unpriced call.

**Bahasa Indonesia** · Teruskan context dari callback ke langkah anak. Tunggu semua goroutine sebelum menyimpan. Catat biaya total sekali per langkah dengan `Usage`. Gunakan nil jika biayanya belum diketahui.
