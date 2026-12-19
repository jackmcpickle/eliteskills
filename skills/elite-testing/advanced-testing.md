# Advanced Testing Techniques

Example-based tests check the cases you thought of. These techniques find the cases you didn't, or check whether your tests would catch a bug at all.

## Contents

- Choosing a technique
- Mutation testing
- Property-based testing
- Fuzz testing
- Metamorphic testing
- Snapshot / approval testing
- Visual regression testing

## Choosing a Technique

| Signal in the code                                                                           | Technique                   |
| -------------------------------------------------------------------------------------------- | --------------------------- |
| High coverage, bugs still escape                                                             | Mutation testing            |
| Pure logic with a large input space (parsers, money, dates, sorting, serialization)          | Property-based testing      |
| Untrusted input crosses a boundary (file upload, API body, query string)                     | Fuzz testing                |
| No oracle: the correct output is unknown or costly to compute (search ranking, ML, numerics) | Metamorphic testing         |
| Large, stable output that is tedious to assert by hand (rendered HTML, codegen, CLI output)  | Snapshot / approval testing |
| UI layout and styling must not drift                                                         | Visual regression testing   |

## Mutation Testing

Coverage shows code was _executed_. Mutation testing shows the tests _catch bugs_.

**How it works:**

1. The tool mutates source code: flips `<` to `<=`, swaps `&&`/`||`, replaces return values, deletes statements
2. Runs the tests against each mutant
3. A test fails → mutant **killed**. All pass → mutant **survived** → the assertions are too weak

**Tools:** Stryker (JS/TS, with a Vitest runner), mutmut / cosmic-ray (Python), PIT (JVM), cargo-mutants (Rust), go-mutesting (Go).

```
// Stryker config, scoped to high-value code
// stryker.config.json
{
  "testRunner": "vitest",
  "mutate": ["src/domain/**/*.ts", "!src/**/*.test.ts"],
  "incremental": true,
  "thresholds": { "high": 85, "low": 70, "break": 60 }
}
```

**Reading results:** each survivor is a missing assertion. Write the test that kills it:

```
// Survivor: `age >= 18` mutated to `age > 18`, tests still pass
// → no test at the boundary. Kill it:
test("allows registration at exactly 18", () => {
  expect(canRegister({ age: 18 })).toBe(true);
});
```

**Equivalent mutants** change syntax without changing behaviour (e.g. mutating a log message or a redundant guard). Mark them ignored with a reason; never write a test to kill one.

**Targets:**

- Mutation score > 80% on domain logic → strong suite
- Survivors in domain rules, auth, money → fix first
- Survivors in logging and error messages → ignore

**Running it:** mutation runs are slow. Scope `mutate` to domain code, use incremental mode on PRs (only changed files), and run the full suite as a scheduled CI job. Use `break` as a ratchet like coverage (see [coverage-strategy.md](coverage-strategy.md)).

## Property-Based Testing

State a rule that holds for _every_ input, let the framework generate hundreds of inputs, and it shrinks any failure to the minimal counterexample.

**Tools:** fast-check (JS/TS), Hypothesis (Python), proptest / quickcheck (Rust), jqwik (JVM), rapid (Go).

**Property patterns** (pick the one that fits; most code has at least two):

| Pattern       | Rule                                                                       | Example                                                                   |
| ------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Round-trip    | `decode(encode(x)) == x`                                                   | JSON, URL params, DTO mapping, serialization                              |
| Invariant     | A fact always holds on the output                                          | Sorted output is ordered and the same length; a total never goes negative |
| Idempotence   | `f(f(x)) == f(x)`                                                          | Normalize, dedupe, format, migrate                                        |
| Oracle        | Matches a simple, slow reference                                           | Optimized search vs linear scan                                           |
| Commutativity | Order doesn't matter                                                       | Applying discounts, merging sets                                          |
| Model-based   | Real system matches a simple in-memory model over random command sequences | Cart, queue, state machine, cache                                         |

```
import fc from "fast-check";

test("money split never loses or creates cents", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 1_000_000 }),
      fc.integer({ min: 1, max: 100 }),
      (cents, parts) => {
        const shares = splitMoney(cents, parts);
        expect(shares).toHaveLength(parts);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(cents);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      },
    ),
  );
});

test("slug is idempotent", () => {
  fc.assert(fc.property(fc.string(), (s) => {
    expect(slugify(slugify(s))).toBe(slugify(s));
  }));
});
```

**Model-based (stateful) testing** pays off for state machines: generate random command sequences, apply each to the real implementation and to a trivial model, and assert they agree after every step. It finds ordering bugs that a transition matrix misses (see State Machine Testing in [test-types.md](test-types.md)).

**Rules:**

- **Determinism:** pin the seed in CI and print it on failure (fast-check and Hypothesis do this). Add a counterexample to the suite as a plain example test once it is found.
- **Constrain generators, not assertions:** build valid domain objects with arbitraries (`fc.record`, custom builders). Filtering out most inputs (`fc.pre`, `assume`) starves the run.
- **Restate the rule, not the code:** a property that reimplements the function under test proves nothing. Use one of the patterns above.
- Keep example tests for the named business cases; properties sit alongside them.

## Fuzz Testing

Throw random or malformed input at a boundary and assert it **fails safely**: no crash, no hang, no 500, no leaked stack trace. Property-based testing checks correctness; fuzzing checks robustness.

**Tools:** fast-check with broad arbitraries (`fc.anything()`, `fc.string({ unit: "binary" })`), Jazzer.js / Atheris / cargo-fuzz / Go native fuzzing (coverage-guided), Schemathesis (fuzzes an HTTP API from its OpenAPI schema).

```
test("parser rejects garbage without throwing unexpected errors", () => {
  fc.assert(fc.property(fc.string(), (input) => {
    const result = parseImport(input);
    expect(result.ok || result.error.code === "INVALID_FORMAT").toBe(true);
  }));
});

const post = (body: unknown) =>
  app.request("/api/resources", { method: "POST", body: JSON.stringify(body) });

// Robustness: arbitrary JSON never crashes the server
test("API never returns 5xx for any JSON body", async () => {
  await fc.assert(fc.asyncProperty(fc.jsonValue(), async (body) => {
    expect((await post(body)).status).toBeLessThan(500);
  }), { numRuns: 200 });
});

// Validation: schema-invalid bodies are rejected, never accepted
const invalidBody = fc.oneof(
  fc.record({ name: fc.oneof(fc.integer(), fc.constant(""), fc.constant(null)) }),
  fc.record({ unexpected: fc.string() }),
  fc.array(fc.jsonValue()),
);

test("API rejects schema-invalid bodies with 400", async () => {
  await fc.assert(fc.asyncProperty(invalidBody, async (body) => {
    expect((await post(body)).status).toBe(400);
  }), { numRuns: 200 });
});
```

`< 500` alone also passes when garbage gets a 2xx, so pair the no-crash property with a rejection property on inputs you know are invalid.

Save every crashing input to a corpus and replay it as a regression test.

## Metamorphic Testing

When you can't say what the right output is, assert how outputs _relate_ across related inputs.

- Search: adding a filter returns a subset of the unfiltered results
- Ranking: adding an irrelevant document doesn't change the top result
- Pricing: doubling quantity at fixed unit price doubles the subtotal
- LLM / classifier: rephrasing a question or changing a name keeps the label (see [llm-evals.md](llm-evals.md))

Pairs well with property-based generators: generate the input, derive the transformed input, compare.

## Snapshot / Approval Testing

Record output once, review it, then fail on any change.

- **Use for:** codegen output, serialized API responses, CLI output, rendered email HTML
- **Keep snapshots small and inline** (`toMatchInlineSnapshot`) so a reviewer reads them in the diff
- **Scrub** non-deterministic values (timestamps, IDs) before snapshotting
- A snapshot updated blindly with `-u` tests nothing. Review every snapshot diff like code.
- Assert the specific values when there are only a few; a snapshot is for output too big to assert by hand.

## Visual Regression Testing

Screenshot comparison for UI.

- Playwright `toHaveScreenshot()` with a fixed viewport, fonts, and disabled animations
- Mask dynamic regions (dates, avatars, ads)
- Generate baselines in CI's environment (same OS and browser) to avoid font-rendering diffs
- Cover key pages and component states (empty, loading, error, overflowing text), not every page
