// Shared support for the Rust fixture runner and integration test.
//
// Included by both rust/examples/regression.rs and rust/tests/regression.rs so
// the command and `cargo test` check the same thing.

use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::rc::Rc;
use std::time::Instant;

use flatted::{parse_simple, stringify_simple, Value};
use serde_json::{json, Value as JsonValue};

pub struct Summary {
    pub fixture_bytes: usize,
    pub parse_ms: f64,
    pub stringify_ms: f64,
    pub iterations: usize,
}

struct Canonicalizer {
    ids: HashMap<usize, usize>,
    nodes: Vec<JsonValue>,
}

impl Canonicalizer {
    fn identity(value: &Value) -> Option<usize> {
        match value {
            Value::Array(array) => Some(Rc::as_ptr(array) as *const () as usize),
            Value::Object(object) => Some(Rc::as_ptr(object) as *const () as usize),
            _ => None,
        }
    }

    fn visit(&mut self, value: &Value) -> usize {
        if let Some(pointer) = Self::identity(value) {
            if let Some(id) = self.ids.get(&pointer) {
                return *id;
            }
            let id = self.nodes.len();
            self.ids.insert(pointer, id);
            self.nodes.push(JsonValue::Null);
            match value {
                Value::Array(array) => {
                    let items: Vec<JsonValue> = array
                        .borrow()
                        .iter()
                        .map(|child| json!(self.visit(child)))
                        .collect();
                    self.nodes[id] = json!({"type": "array", "items": items});
                }
                Value::Object(object) => {
                    let borrow = object.borrow();
                    let mut keys: Vec<&String> = borrow.keys().collect();
                    keys.sort();
                    let entries: Vec<JsonValue> = keys
                        .into_iter()
                        .map(|key| {
                            let child = borrow.get(key).expect("object key");
                            json!([key, self.visit(child)])
                        })
                        .collect();
                    self.nodes[id] = json!({"type": "object", "entries": entries});
                }
                _ => unreachable!("identity only exists for containers"),
            }
            return id;
        }

        let id = self.nodes.len();
        let node = match value {
            Value::Null => json!({"type": "null"}),
            Value::Bool(value) => json!({"type": "boolean", "value": value}),
            Value::Number(value) => json!({"type": "number", "value": value}),
            Value::String(value) => json!({"type": "string", "value": value}),
            Value::Array(_) | Value::Object(_) => unreachable!("containers have identity"),
        };
        self.nodes.push(node);
        id
    }

    fn finish(self, root: usize) -> JsonValue {
        json!({"root": root, "nodes": self.nodes})
    }
}

fn canonicalize(value: &Value) -> JsonValue {
    let mut canonicalizer = Canonicalizer {
        ids: HashMap::new(),
        nodes: Vec::new(),
    };
    let root = canonicalizer.visit(value);
    canonicalizer.finish(root)
}

pub fn run(
    fixture_path: &Path,
    schema_path: &Path,
    iterations: usize,
) -> Result<Summary, Box<dyn std::error::Error>> {
    let fixture = fs::read_to_string(fixture_path)?
        .trim_end_matches(['\r', '\n'])
        .to_owned();
    let schema = fs::read_to_string(schema_path)?;

    let expected: JsonValue = serde_json::from_str(&schema)?;
    let value = parse_simple(&fixture)?;
    let actual = canonicalize(&value);

    if actual["root"] != expected["root"] || actual["nodes"] != expected["nodes"] {
        return Err("parsed graph does not match the expected schema".into());
    }

    let serialized = stringify_simple(&value)?;
    if serialized != fixture {
        let mut at = 0;
        while at < serialized.len() && at < fixture.len() && serialized.as_bytes()[at] == fixture.as_bytes()[at] {
            at += 1;
        }
        return Err(format!(
            "round-trip differs at byte {at}\nexpected: {:?}\nactual:   {:?}",
            slice(&fixture, at, at + 80),
            slice(&serialized, at, at + 80),
        ).into());
    }

    for _ in 0..3 {
        parse_simple(&fixture)?;
    }
    let start = Instant::now();
    for _ in 0..iterations {
        parse_simple(&fixture)?;
    }
    let parse_ms = start.elapsed().as_secs_f64() * 1000.0 / iterations as f64;

    for _ in 0..3 {
        stringify_simple(&value)?;
    }
    let start = Instant::now();
    for _ in 0..iterations {
        stringify_simple(&value)?;
    }
    let stringify_ms = start.elapsed().as_secs_f64() * 1000.0 / iterations as f64;

    Ok(Summary {
        fixture_bytes: fixture.len(),
        parse_ms,
        stringify_ms,
        iterations,
    })
}

fn slice(value: &str, from: usize, to: usize) -> &str {
    let from = from.min(value.len());
    let to = to.min(value.len());
    &value[from..to]
}

pub fn iterations() -> usize {
    std::env::var("FLATTED_BENCH_ITERATIONS")
        .ok()
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|value| *value > 0)
        .unwrap_or(50)
}

pub fn fixture_paths() -> (std::path::PathBuf, std::path::PathBuf) {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    (
        root.join("test/fixtures/regression.json"),
        root.join("test/fixtures/regression.schema.json"),
    )
}
