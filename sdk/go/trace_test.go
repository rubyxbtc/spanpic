package spanpic

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"testing"
)

func TestConcurrentChildren(t *testing.T) {
	tr, err := New("Search", "catalog")
	if err != nil {
		t.Fatal(err)
	}
	err = tr.Do(context.Background(), "Request", func(ctx context.Context) error {
		if _, e := tr.MarshalJSON(); e == nil {
			t.Error("accepted active trace")
		}
		var group sync.WaitGroup
		for i := 0; i < 16; i++ {
			group.Add(1)
			go func() {
				defer group.Done()
				err := tr.Do(ctx, "Read", func(context.Context) error { return nil })
				if err != nil {
					t.Error(err)
				}
			}()
		}
		group.Wait()
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(tr)
	if err != nil {
		t.Fatal(err)
	}
	var out struct{ Spans []row }
	if err = json.Unmarshal(data, &out); err != nil {
		t.Fatal(err)
	}
	if len(out.Spans) != 17 || out.Spans[0].Parent != nil || out.Spans[0].Start != 0 {
		t.Fatal(string(data))
	}
	for i, r := range out.Spans[1:] {
		if r.Parent == nil || *r.Parent != 0 || r.Start < out.Spans[i].Start || r.Failed {
			t.Fatal(r)
		}
	}
}
func TestFailureAndPanic(t *testing.T) {
	tr, _ := New("test", "")
	sentinel := errors.New("failed")
	if tr.Do(context.Background(), "error", func(context.Context) error { return sentinel }) != sentinel {
		t.Fatal("lost error")
	}
	func() {
		defer func() {
			if recover() != sentinel {
				t.Fatal("lost panic")
			}
		}()
		_ = tr.Do(context.Background(), "panic", func(context.Context) error { panic(sentinel) })
	}()
	if !tr.rows[0].Failed || !tr.rows[1].Failed || tr.active != 0 {
		t.Fatal(tr.rows)
	}
}

func TestUsageLifetimeAndPrices(t *testing.T) {
	tr, _ := New("Request", "api")
	var old context.Context
	err := tr.Do(context.Background(), "Answer", func(ctx context.Context) error {
		old = ctx
		if tr.Usage(ctx, "sample", -1, 2, nil) == nil {
			t.Fatal("accepted negative count")
		}
		if err := tr.Usage(ctx, "sample", 1, 2, nil); err != nil {
			return err
		}
		if tr.Usage(ctx, "sample", 1, 2, nil) == nil {
			t.Fatal("overwrote usage")
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if tr.Usage(old, "sample", 2, 3, nil) == nil {
		t.Fatal("accepted stale context")
	}
	if tr.Do(old, "late", func(context.Context) error { t.Fatal("started child of a finished step"); return nil }) == nil {
		t.Fatal("accepted closed parent")
	}
	free := 0.0
	err = tr.Do(context.Background(), "Free", func(ctx context.Context) error {
		return tr.Usage(ctx, "sample", 1, 2, &free)
	})
	if err != nil {
		t.Fatal(err)
	}
	if tr.rows[0].Usage.Unpriced != 1 || tr.rows[1].Usage.Unpriced != 0 {
		t.Fatal("unknown and zero prices must differ")
	}
}
