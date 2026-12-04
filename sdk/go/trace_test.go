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
