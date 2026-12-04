// Integration test for the cross-language regression fixture.

include!("regression/support.rs");

#[test]
fn cross_language_fixture() {
    // The fixture is deliberately deep; the test thread's default 2 MiB stack
    // is too small for the schema walk (the library itself is iterative).
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(|| {
            let (fixture, schema) = fixture_paths();
            let summary = run(&fixture, &schema, 1).expect("fixture should round-trip");
            assert!(summary.fixture_bytes > 0);
        })
        .unwrap()
        .join()
        .unwrap();
}
