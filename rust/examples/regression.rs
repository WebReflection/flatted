// Command runner for the cross-language regression fixture.
//
// Usage: cargo run --quiet --example regression [fixture.json schema.json]

include!("../tests/regression/support.rs");

fn runtime() -> String {
    std::process::Command::new("rustc")
        .arg("--version")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .map(|text| {
            text.split_whitespace()
                .take(2)
                .collect::<Vec<_>>()
                .join(" ")
        })
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| format!("crate {}", env!("CARGO_PKG_VERSION")))
}

fn main() {
    let paths = fixture_paths();
    let mut args = std::env::args().skip(1);
    let fixture = args.next().map(std::path::PathBuf::from).unwrap_or(paths.0);
    let schema = args.next().map(std::path::PathBuf::from).unwrap_or(paths.1);

    match run(&fixture, &schema, iterations()) {
        Ok(summary) => {
            let result = json!({
                "language": "Rust",
                "runtime": runtime(),
                "parseMs": summary.parse_ms,
                "stringifyMs": summary.stringify_ms,
                "fixtureBytes": summary.fixture_bytes,
                "iterations": summary.iterations
            });
            println!("FLATTED_RESULT {result}");
        }
        Err(error) => {
            eprintln!("Rust: {error}");
            std::process::exit(1);
        }
    }
}
