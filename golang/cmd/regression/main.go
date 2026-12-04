// Command runner for the cross-language regression fixture.
//
// Usage: go run ./cmd/regression <fixture.json> <schema.json>
package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/WebReflection/flatted/golang/regression"
)

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintln(os.Stderr, "usage: regression <fixture.json> <schema.json>")
		os.Exit(2)
	}
	result, err := regression.Run(os.Args[1], os.Args[2], regression.Iterations())
	if err != nil {
		fmt.Fprintf(os.Stderr, "Go: %v\n", err)
		os.Exit(1)
	}
	encoded, err := json.Marshal(result)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Go: %v\n", err)
		os.Exit(1)
	}
	fmt.Printf("FLATTED_RESULT %s\n", encoded)
}
