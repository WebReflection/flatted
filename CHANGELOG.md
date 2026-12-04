# Changelog

## 3.6.1

### Go security fix

- Fixed process-aborting stack exhaustion in the Go parser when resolving long acyclic reference chains ([GHSA-w3xw-5r53-33f3](https://github.com/WebReflection/flatted/security/advisories/GHSA-w3xw-5r53-33f3), [#121](https://github.com/WebReflection/flatted/pull/121)).
- `Parse()` now resolves references, applies the reviver, and wraps raw literal input with explicit stacks instead of recursion. A shallow flatted payload forming a long depth-2 chain can no longer exhaust the goroutine stack.
- Added a regression covering a 1.8M-hop acyclic chain with and without a reviver.

This is a Go-only patch release: the JavaScript runtime and published JavaScript entry points are unchanged.

## 3.6.0

### Rust security fix

- Fixed process-aborting stack overflows in the Rust port when handling valid, deeply nested reference graphs ([GHSA-543v-p5mr-fvjx](https://github.com/WebReflection/flatted/security/advisories/GHSA-543v-p5mr-fvjx), [#120](https://github.com/WebReflection/flatted/pull/120)).
- Dropping a parsed `Value`, running `parse()` with a reviver, and converting through `Value::to_serde_json()` (also used by the CLI) now use explicit stacks instead of recursion.
- `Value::to_serde_json()` is now bounded by `MAX_JSON_DEPTH` (512); deeper nesting becomes `null`, keeping the returned `serde_json::Value` safe to drop and serialize.
- Added regressions for dropping deep array and object chains (50,000 levels), reviving a 50,000-level chain, and bounded `to_serde_json()` output.

`Value` now implements `Drop`, so match patterns that previously moved fields out by value need to use `ref`/borrowing. There are no changes to the JavaScript runtime or the published JavaScript entry points.

## 3.5.1

### Packaging cleanup

- Moved benchmark-only comparison libraries (`@ungap/structured-clone`, `circular-json`, `circular-json-es6`, `flatted-view`, `jsan`) out of the root `devDependencies` and into `test/package.json`, where they are installed on demand via `npm run bench:install`.
- The root install and dependency graph now cover only build, test, and runtime code: faster installs, fewer transitive packages, and a smaller audit surface.
- Added `npm run bench` as the single entry point for benchmarks.
- Tests now enforce 100% coverage (`c8 --100`).
- Updated build and test tooling and pinned patched `glob`/`minimatch` versions through `overrides` to clear vulnerable transitive dependencies.

No API or runtime changes: the published entry points (`index.js`, `es.js`, `esm.js`, `min.js`, `cjs/`, `esm/`) are untouched.

## 3.5.0

- Security hardening for the JS and Go parsers: `parse()` no longer recurses over raw literal nesting, malformed `null` and out-of-range reference indices are handled safely, and the Go reviver handles cyclic/shared graphs without unbounded recursion.
- Restored `parse(text, reviver)` compatibility so revivers receive fully revived nested objects/arrays, matching `JSON.parse` semantics.
- Array-form replacer now matches `JSON.stringify`, without filtering array elements by index.
- Added the official Rust port: version **0.3.5** of the `webreflection-flatted` crate, included in the npm package.
