package flatted

import (
	"encoding/json"
	"fmt"
	"reflect"
	"sort"
	"strconv"
	"strings"
)

// flattedIndex is a internal type used to distinguish between
// actual strings and flatted indices during the reconstruction phase.
type flattedIndex string

// Stringify converts a Go value into a specialized flatted JSON string.
func Stringify(value, replacer, space any) (string, error) {
	knownKeys := []any{}
	knownValues := []string{}
	input := []any{}

	index := func(v any) string {
		input = append(input, v)
		idx := strconv.Itoa(len(input) - 1)
		knownKeys = append(knownKeys, v)
		knownValues = append(knownValues, idx)
		return idx
	}

	relate := func(v any) any {
		if v == nil {
			return nil
		}
		rv := reflect.ValueOf(v)
		kind := rv.Kind()
		if kind == reflect.String || kind == reflect.Slice || kind == reflect.Map || kind == reflect.Pointer {
			for i, k := range knownKeys {
				if kind == reflect.String {
					if k == v {
						return knownValues[i]
					}
				} else {
					rk := reflect.ValueOf(k)
					if rk.Kind() == kind && rk.Pointer() == rv.Pointer() {
						return knownValues[i]
					}
				}
			}
			return index(v)
		}
		return v
	}

	transform := func(v any) any {
		rv := reflect.ValueOf(v)
		if !rv.IsValid() {
			return nil
		}
		if _, ok := v.(json.Marshaler); ok {
			return v
		}
		// Dereference pointers to process the underlying Slice, Map, or Array
		for rv.Kind() == reflect.Pointer && !rv.IsNil() {
			rv = rv.Elem()
		}
		switch rv.Kind() {
		case reflect.Slice, reflect.Array:
			res := make([]any, rv.Len())
			for i := 0; i < rv.Len(); i++ {
				res[i] = relate(rv.Index(i).Interface())
			}
			return res
		case reflect.Map:
			res := make(map[string]any)
			keys := rv.MapKeys()
			sort.Slice(keys, func(i, j int) bool {
				return keys[i].String() < keys[j].String()
			})

			whitelist, isWhitelist := replacer.([]string)
			for _, key := range keys {
				kStr := key.String()
				if isWhitelist {
					found := false
					for _, w := range whitelist {
						if w == kStr {
							found = true
							break
						}
					}
					if !found {
						continue
					}
				}
				res[kStr] = relate(rv.MapIndex(key).Interface())
			}
			return res
		case reflect.Struct:
			res := make(map[string]any)
			t := rv.Type()
			for i := 0; i < rv.NumField(); i++ {
				field := t.Field(i)
				if field.PkgPath != "" {
					continue
				}
				name := field.Name
				if tag := field.Tag.Get("json"); tag != "" {
					name = strings.Split(tag, ",")[0]
				}
				res[name] = relate(rv.Field(i).Interface())
			}
			return res
		default:
			return v
		}
	}

	index(value)
	output := []any{}
	for i := 0; i < len(input); i++ {
		output = append(output, transform(input[i]))
	}

	var b []byte
	var err error
	indent := ""
	switch v := space.(type) {
	case string:
		indent = v
	case int:
		indent = strings.Repeat(" ", v)
	}

	if indent != "" {
		b, err = json.MarshalIndent(output, "", indent)
	} else {
		b, err = json.Marshal(output)
	}

	if err != nil {
		return "", err
	}
	return string(b), nil
}

// Parse converts a specialized flatted string into a Go value.
func Parse(text string, reviver func(key string, value any) any) (any, error) {
	var jsonInput []any
	if err := json.Unmarshal([]byte(text), &jsonInput); err != nil {
		return nil, err
	}

	wrapped := make([]any, len(jsonInput))
	for i, v := range jsonInput {
		wrapped[i] = wrap(v)
	}

	input := make([]any, len(wrapped))
	for i, v := range wrapped {
		if fi, ok := v.(flattedIndex); ok {
			input[i] = string(fi)
		} else {
			input[i] = v
		}
	}

	if len(input) == 0 {
		return nil, nil
	}

	value := input[0]
	if ptr, ok := containerPointer(value); ok {
		set := make(map[uintptr]bool)
		set[ptr] = true
		if err := link(value, input, set); err != nil {
			return nil, err
		}
		if reviver != nil {
			return revive("", value, reviver), nil
		}
		return value, nil
	}

	if reviver != nil {
		return reviver("", value), nil
	}
	return value, nil
}

func revive(key string, value any, reviver func(k string, v any) any) any {
	// Walk each container once so cycles and shared references terminate, while
	// repeated references still reach the reviver itself. An explicit stack
	// keeps long acyclic chains from growing the goroutine stack.
	seen := make(map[uintptr]bool)
	stack := []reviveStep{{key: key, value: value}}
	var result any

	for len(stack) > 0 {
		step := stack[len(stack)-1]
		stack = stack[:len(stack)-1]

		if step.leave {
			revived := reviver(step.key, step.value)
			assignRevived(step, revived, &result)
			continue
		}

		if ptr, ok := containerPointer(step.value); ok && !seen[ptr] {
			seen[ptr] = true
			stack = append(stack, reviveStep{
				key: step.key, value: step.value, parent: step.parent,
				index: step.index, mapKey: step.mapKey, leave: true,
			})
			switch container := step.value.(type) {
			case []any:
				for i := len(container) - 1; i >= 0; i-- {
					stack = append(stack, reviveStep{
						key: strconv.Itoa(i), value: container[i],
						parent: container, index: i,
					})
				}
			case map[string]any:
				keys := make([]string, 0, len(container))
				for k := range container {
					keys = append(keys, k)
				}
				sort.Strings(keys)
				for i := len(keys) - 1; i >= 0; i-- {
					k := keys[i]
					stack = append(stack, reviveStep{
						key: k, value: container[k], parent: container, mapKey: k,
					})
				}
			}
			continue
		}

		revived := reviver(step.key, step.value)
		assignRevived(step, revived, &result)
	}

	return result
}

type reviveStep struct {
	key    string
	value  any
	parent any
	index  int
	mapKey string
	leave  bool
}

func assignRevived(step reviveStep, value any, result *any) {
	switch parent := step.parent.(type) {
	case nil:
		*result = value
	case []any:
		parent[step.index] = value
	case map[string]any:
		parent[step.mapKey] = value
	}
}

func wrap(value any) any {
	switch v := value.(type) {
	case string:
		return flattedIndex(v)
	case []any:
		wrapContainer(v)
	case map[string]any:
		wrapContainer(v)
	}
	return value
}

func wrapContainer(value any) {
	stack := []any{value}
	for len(stack) > 0 {
		current := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		switch container := current.(type) {
		case []any:
			for i, item := range container {
				switch child := item.(type) {
				case string:
					container[i] = flattedIndex(child)
				case []any:
					stack = append(stack, child)
				case map[string]any:
					stack = append(stack, child)
				}
			}
		case map[string]any:
			for k, item := range container {
				switch child := item.(type) {
				case string:
					container[k] = flattedIndex(child)
				case []any:
					stack = append(stack, child)
				case map[string]any:
					stack = append(stack, child)
				}
			}
		}
	}
}

func containerPointer(value any) (uintptr, bool) {
	rv := reflect.ValueOf(value)
	if rv.IsValid() && (rv.Kind() == reflect.Slice || rv.Kind() == reflect.Map) {
		return rv.Pointer(), true
	}
	return 0, false
}

func link(value any, input []any, set map[uintptr]bool) error {
	// Resolve references with an explicit stack. Recursing per reference hop
	// would let a shallow flatted array abort the process via stack exhaustion
	// (GHSA-w3xw-5r53-33f3), even though JSON container nesting stays shallow.
	stack := []any{value}
	for len(stack) > 0 {
		current := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		switch container := current.(type) {
		case []any:
			for i, item := range container {
				fi, ok := item.(flattedIndex)
				if !ok {
					continue
				}
				resolved, err := resolve(fi, input)
				if err != nil {
					return err
				}
				container[i] = resolved
				if ptr, ok := containerPointer(resolved); ok && !set[ptr] {
					set[ptr] = true
					stack = append(stack, resolved)
				}
			}
		case map[string]any:
			for k, item := range container {
				fi, ok := item.(flattedIndex)
				if !ok {
					continue
				}
				resolved, err := resolve(fi, input)
				if err != nil {
					return err
				}
				container[k] = resolved
				if ptr, ok := containerPointer(resolved); ok && !set[ptr] {
					set[ptr] = true
					stack = append(stack, resolved)
				}
			}
		}
	}
	return nil
}

func resolve(fi flattedIndex, input []any) (any, error) {
	idx, err := strconv.Atoi(string(fi))
	if err != nil || idx < 0 || idx >= len(input) {
		return nil, fmt.Errorf("flatted: invalid index %q", string(fi))
	}
	return input[idx], nil
}

// ToJSON converts a generic value into a JSON serializable object without losing recursion.
func ToJSON(value any) (any, error) {
	s, err := Stringify(value, nil, nil)
	if err != nil {
		return nil, err
	}
	var res any
	err = json.Unmarshal([]byte(s), &res)
	return res, err
}

// FromJSON converts a previously serialized object with recursion into a recursive one.
func FromJSON(value any) (any, error) {
	b, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	return Parse(string(b), nil)
}
