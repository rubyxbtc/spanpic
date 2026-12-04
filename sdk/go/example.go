//go:build ignore

// Run with go run example.go from sdk/go.
package main

import (
	"context"
	"github.com/rubyxbtc/spanpic/sdk/go"
	"log"
	"time"
)

func main() {
	trace, err := spanpic.New("Search", "catalog")
	if err != nil {
		log.Fatal(err)
	}
	err = trace.Do(context.Background(), "Request", func(ctx context.Context) error {
		return trace.Do(ctx, "Read index", func(context.Context) error {
			time.Sleep(12 * time.Millisecond)
			return nil
		})
	})
	if err != nil {
		log.Fatal(err)
	}
	if err := trace.Save("go.json"); err != nil {
		log.Fatal(err)
	}
}
