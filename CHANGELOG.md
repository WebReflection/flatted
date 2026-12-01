# Changelog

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
