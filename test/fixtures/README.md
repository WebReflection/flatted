# Cross-language regression fixture

`regression.json` is a [flatted](https://github.com/WebReflection/flatted)
payload produced once by the JavaScript implementation (the reference port).
Every supported port (`JS`, `Python`, `PHP`, `Go`, `Rust`) must:

1. parse it into its native recursive value;
2. match `regression.schema.json`, a flat node table describing the exact graph
   (node types, object keys, shared references, cycles);
3. serialize it back to exactly the bytes in `regression.json`.

The same payload is also timed in each port so `node test/regression.mjs` can
print a comparison table.

## Regenerating

```sh
node test/fixtures/generate.mjs
node test/fixtures/generate.mjs --check # verify the checked-in files
```

The generator is deterministic. It deliberately keeps object keys sorted and
avoids non-ASCII text, slashes, `<`, `>`, and `&`, because JSON encoders differ
on those characters. It also avoids two distinct-but-deeply-equal containers:
Python and PHP deduplicate containers by equality while JS, Go, and Rust use
identity. Keep those constraints if you change the fixture.

`regression.schema.json` is stored compactly on purpose: pretty-printing a
500-level graph makes indentation dominate the file.
