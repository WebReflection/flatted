// Package regression runs the cross-language fixture from Go.
package regression

import (
	"encoding/json"
	"fmt"
	"os"
	"reflect"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/WebReflection/flatted/golang/pkg/flatted"
)

// Result is the machine-readable timing block printed by the command runners.
type Result struct {
	Language     string  `json:"language"`
	Runtime      string  `json:"runtime"`
	ParseMs      float64 `json:"parseMs"`
	StringifyMs  float64 `json:"stringifyMs"`
	FixtureBytes int     `json:"fixtureBytes"`
	Iterations   int     `json:"iterations"`
}

// Run parses the fixture, verifies its graph against the schema, verifies the
// exact round-trip, then measures parse/stringify on the same payload.
func Run(fixturePath, schemaPath string, iterations int) (Result, error) {
	fixtureBytes, err := os.ReadFile(fixturePath) // #nosec G304 -- fixture path is supplied by the regression runner
	if err != nil {
		return Result{}, err
	}
	fixture := strings.TrimRight(string(fixtureBytes), "\r\n")

	schemaBytes, err := os.ReadFile(schemaPath) // #nosec G304 -- schema path is supplied by the regression runner
	if err != nil {
		return Result{}, err
	}
	var expected map[string]any
	if err := json.Unmarshal(schemaBytes, &expected); err != nil {
		return Result{}, fmt.Errorf("decode schema: %w", err)
	}

	value, err := flatted.Parse(fixture, nil)
	if err != nil {
		return Result{}, fmt.Errorf("parse fixture: %w", err)
	}

	schema, err := canonicalize(value)
	if err != nil {
		return Result{}, err
	}
	if !reflect.DeepEqual(schema["root"], expected["root"]) ||
		!reflect.DeepEqual(schema["nodes"], expected["nodes"]) {
		return Result{}, fmt.Errorf("parsed graph does not match the expected schema")
	}

	serialized, err := flatted.Stringify(value, nil, nil)
	if err != nil {
		return Result{}, fmt.Errorf("stringify fixture: %w", err)
	}
	if serialized != fixture {
		at := 0
		for at < len(serialized) && at < len(fixture) && serialized[at] == fixture[at] {
			at++
		}
		return Result{}, fmt.Errorf(
			"round-trip differs at byte %d\nexpected: %q\nactual:   %q",
			at, slice(fixture, at, at+80), slice(serialized, at, at+80),
		)
	}

	for i := 0; i < 3; i++ {
		if _, err := flatted.Parse(fixture, nil); err != nil {
			return Result{}, err
		}
	}
	start := time.Now()
	for i := 0; i < iterations; i++ {
		if _, err := flatted.Parse(fixture, nil); err != nil {
			return Result{}, err
		}
	}
	parseMs := float64(time.Since(start).Nanoseconds()) / 1e6 / float64(iterations)

	for i := 0; i < 3; i++ {
		if _, err := flatted.Stringify(value, nil, nil); err != nil {
			return Result{}, err
		}
	}
	start = time.Now()
	for i := 0; i < iterations; i++ {
		if _, err := flatted.Stringify(value, nil, nil); err != nil {
			return Result{}, err
		}
	}
	stringifyMs := float64(time.Since(start).Nanoseconds()) / 1e6 / float64(iterations)

	return Result{
		Language:     "Go",
		Runtime:      runtime.Version(),
		ParseMs:      parseMs,
		StringifyMs:  stringifyMs,
		FixtureBytes: len(fixture),
		Iterations:   iterations,
	}, nil
}

func slice(value string, from, to int) string {
	if from > len(value) {
		from = len(value)
	}
	if to > len(value) {
		to = len(value)
	}
	return value[from:to]
}

// canonicalize produces the same flat node table as test/fixtures/schema.mjs.
func canonicalize(value any) (map[string]any, error) {
	ids := make(map[uintptr]int)
	nodes := make([]any, 0)

	var visit func(any) (float64, error)
	visit = func(item any) (float64, error) {
		switch typed := item.(type) {
		case []any, map[string]any:
			ptr := reflect.ValueOf(typed).Pointer()
			if id, ok := ids[ptr]; ok {
				return float64(id), nil
			}
			id := len(nodes)
			ids[ptr] = id
			nodes = append(nodes, nil)

			if array, ok := typed.([]any); ok {
				items := make([]any, len(array))
				for i, child := range array {
					childID, err := visit(child)
					if err != nil {
						return 0, err
					}
					items[i] = childID
				}
				nodes[id] = map[string]any{"type": "array", "items": items}
			} else {
				object := typed.(map[string]any)
				keys := make([]string, 0, len(object))
				for key := range object {
					keys = append(keys, key)
				}
				sort.Strings(keys)
				entries := make([]any, 0, len(keys))
				for _, key := range keys {
					childID, err := visit(object[key])
					if err != nil {
						return 0, err
					}
					entries = append(entries, []any{key, childID})
				}
				nodes[id] = map[string]any{"type": "object", "entries": entries}
			}
			return float64(id), nil

		default:
			id := len(nodes)
			switch primitive := item.(type) {
			case nil:
				nodes = append(nodes, map[string]any{"type": "null"})
			case bool:
				nodes = append(nodes, map[string]any{"type": "boolean", "value": primitive})
			case float64:
				nodes = append(nodes, map[string]any{"type": "number", "value": primitive})
			case string:
				nodes = append(nodes, map[string]any{"type": "string", "value": primitive})
			default:
				return 0, fmt.Errorf("unsupported value: %T", item)
			}
			return float64(id), nil
		}
	}

	root, err := visit(value)
	if err != nil {
		return nil, err
	}
	return map[string]any{"root": root, "nodes": nodes}, nil
}

// Iterations reads FLATTED_BENCH_ITERATIONS, defaulting to 50.
func Iterations() int {
	if raw := os.Getenv("FLATTED_BENCH_ITERATIONS"); raw != "" {
		if value, err := strconv.Atoi(raw); err == nil && value > 0 {
			return value
		}
	}
	return 50
}
