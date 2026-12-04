// Package spanpic records elapsed times for a single request or job.
package spanpic

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"os"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type usage struct {
	Input    int64   `json:"input"`
	Output   int64   `json:"output"`
	USD      float64 `json:"usd"`
	Unpriced int     `json:"unpriced"`
}

type row struct {
	Model    string `json:"model,omitempty"`
	Usage    *usage `json:"usage,omitempty"`
	closed   bool
	Name     string  `json:"name"`
	Service  string  `json:"service,omitempty"`
	Parent   *int    `json:"parent"`
	Start    float64 `json:"start"`
	Duration float64 `json:"duration"`
	Failed   bool    `json:"failed"`
}

type parentKey struct{}
type parent struct {
	trace *Trace
	index int
}

// Trace can be shared by goroutines. Pass the callback context to child work.
type Trace struct {
	mu             sync.Mutex
	title, service string
	origin         time.Time
	rows           []row
	active         int
}

func valid(s string) bool {
	return utf8.ValidString(s) && strings.TrimSpace(s) != "" && utf8.RuneCountInString(s) <= 160
}

// New creates a recorder. An empty service omits the service label.
func New(title, service string) (*Trace, error) {
	if !valid(title) || (service != "" && !valid(service)) {
		return nil, errors.New("spanpic: use labels of 1 to 160 characters")
	}
	return &Trace{title: title, service: service}, nil
}

// Do times fn and propagates its error or panic. Invalid input or a full trace
// returns an error before fn runs. Wait for all goroutines before exporting.
func (t *Trace) Do(ctx context.Context, name string, fn func(context.Context) error) (err error) {
	if !valid(name) || ctx == nil || fn == nil {
		return errors.New("spanpic: expected a context, step name and function")
	}
	r := row{Name: name, Service: t.service}
	if p, ok := ctx.Value(parentKey{}).(parent); ok && p.trace == t {
		r.Parent = &p.index
	}
	t.mu.Lock()
	if r.Parent != nil && t.rows[*r.Parent].closed {
		t.mu.Unlock()
		return errors.New("spanpic: parent has finished, use a fresh context")
	}
	if len(t.rows) >= 50000 {
		t.mu.Unlock()
		return errors.New("spanpic: 50000 steps recorded, start a new trace")
	}
	start := time.Now()
	if len(t.rows) == 0 {
		t.origin = start
	}
	r.Start = float64(start.Sub(t.origin)) / float64(time.Millisecond)
	index := len(t.rows)
	t.rows = append(t.rows, r)
	t.active++
	t.mu.Unlock()

	returned := false
	defer func() {
		elapsed := time.Since(start)
		t.mu.Lock()
		t.rows[index].Duration = float64(elapsed) / float64(time.Millisecond)
		t.rows[index].Failed = !returned || err != nil
		t.rows[index].closed = true
		t.active--
		t.mu.Unlock()
	}()
	err = fn(context.WithValue(ctx, parentKey{}, parent{t, index}))
	returned = true
	return err
}

// Usage records one model call on the active step. Pass nil for an unknown price.
// The optional amount is the total cost in USD, including any cache discounts.
func (t *Trace) Usage(ctx context.Context, model string, input, output int64, usd *float64) error {
	if ctx == nil || !valid(model) || input < 0 || output < 0 || input > 1e12 || output > 1e12 {
		return errors.New("spanpic: invalid model or token counts")
	}
	u := &usage{Input: input, Output: output}
	if usd == nil {
		u.Unpriced = 1
	} else if *usd < 0 || *usd > 1e290 || math.IsNaN(*usd) {
		return errors.New("spanpic: invalid cost")
	} else {
		u.USD = *usd
	}
	p, ok := ctx.Value(parentKey{}).(parent)
	t.mu.Lock()
	defer t.mu.Unlock()
	if !ok || p.trace != t || t.rows[p.index].closed {
		return errors.New("spanpic: record usage inside an active step")
	}
	r := &t.rows[p.index]
	if r.Usage != nil {
		return errors.New("spanpic: use one step per model call")
	}
	r.Model = model
	r.Usage = u
	return nil
}

// MarshalJSON returns a SpanPic v1 document after all callbacks finish.
func (t *Trace) MarshalJSON() ([]byte, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if len(t.rows) == 0 || t.active != 0 {
		return nil, errors.New("spanpic: record at least one step and finish all work before exporting")
	}
	return json.Marshal(map[string]any{"version": 1, "title": t.title, "language": "Go", "spans": t.rows})
}

// Save writes a JSON trace, replacing an existing file.
func (t *Trace) Save(path string) error {
	data, err := t.MarshalJSON()
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(data, '\n'), 0600)
}
