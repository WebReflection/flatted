package regression

import (
	"os"
	"path/filepath"
	"testing"
)

func TestCrossLanguageFixture(t *testing.T) {
	root := filepath.Join("..", "..")
	result, err := Run(
		filepath.Join(root, "test", "fixtures", "regression.json"),
		filepath.Join(root, "test", "fixtures", "regression.schema.json"),
		1,
	)
	if err != nil {
		t.Fatal(err)
	}
	if result.FixtureBytes == 0 {
		t.Fatal("empty fixture")
	}
}

func TestIterations(t *testing.T) {
	old, had := os.LookupEnv("FLATTED_BENCH_ITERATIONS")
	t.Cleanup(func() {
		if had {
			_ = os.Setenv("FLATTED_BENCH_ITERATIONS", old)
		} else {
			_ = os.Unsetenv("FLATTED_BENCH_ITERATIONS")
		}
	})

	_ = os.Setenv("FLATTED_BENCH_ITERATIONS", "7")
	if got := Iterations(); got != 7 {
		t.Fatalf("expected 7, got %d", got)
	}
	_ = os.Setenv("FLATTED_BENCH_ITERATIONS", "not-a-number")
	if got := Iterations(); got != 50 {
		t.Fatalf("expected default 50, got %d", got)
	}
}
