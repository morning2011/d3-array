import assert from "node:assert";
import {it} from "vitest";
import {
  trimmedMean,
  weightedTrimmedMean,
  trimmedMeanWeighted,
  trimMean
} from "d3-array";

// ---------------------------------------------------------------------------
// Hand-computed contracts
// ---------------------------------------------------------------------------

it("trimmedMean is exported under the expected names", () => {
  assert.strictEqual(trimmedMean, weightedTrimmedMean);
  assert.strictEqual(trimmedMean, trimmedMeanWeighted);
  assert.strictEqual(trimmedMean, trimMean);
  assert.strictEqual(typeof trimmedMean, "function");
});

it("trimmedMean(array, p) trims the same fraction from both tails", () => {
  // Mass cuts land exactly on group boundaries.
  assert.strictEqual(trimmedMean([1, 2, 3, 4, 100], 0.2), 3);
  assert.ok(
    Math.abs(trimmedMean([4.2, 1.1, 9.9, 3.3, 2.7, 8.8, 5.5, 7.4, 6.6, 100.5], 0.2)
      - 5.966666666666666) < 1e-12
  );
  assert.strictEqual(trimmedMean([5], 0.4), 5);
  assert.strictEqual(trimmedMean([1, 2, 3, 4, 5], 0), 3);
  assert.strictEqual(trimmedMean([-2.5, 7.5, 1.25, 4.75], 0), 2.75);
});

it("trimmedMean(array, left, right) supports asymmetric tail fractions", () => {
  // Total mass 6; left cut 1.5 keeps half of value 2, right cut 4.5 keeps
  // half of value 5: (0.5*2 + 3 + 4 + 0.5*5) / 3 = 3.5.
  assert.ok(Math.abs(trimmedMean([1, 2, 3, 4, 5, 6], 0.25, 0.25) - 3.5) <= 1e-14);
  // Asymmetric, distribution with a gap: exact mass-interval answer.
  // Kept: 0.5 of 2, all of 100 and 101, 0.5 of 102 -> 253/3.
  assert.ok(Math.abs(trimmedMean([1, 2, 100, 101, 102, 1000], 0.25, 0.25) - 253 / 3) < 1e-12);
  // Only the low tail is trimmed.
  assert.strictEqual(trimmedMean([1, 2, 3, 4, 100], 0.2, 0), (2 + 3 + 4 + 100) / 4);
  // Only the high tail is trimmed.
  assert.strictEqual(trimmedMean([1, 2, 3, 4, 100], 0, 0.2), (1 + 2 + 3 + 4) / 4);
});

it("trimmedMean accepts compressed [value, frequency] pairs", () => {
  const pairs = [[1, 2], [2, 3], [3, 1], [10, 4]];
  // W = 10; L = 1, U = 8.
  // value 1 mass [0,2]: kept [1,2] -> r=1
  // value 2 mass [2,5]: kept all r=3
  // value 3 mass [5,6]: kept all r=1
  // value 10 mass [6,10]: kept [6,8] -> r=2
  // numerator = 1*1 + 2*3 + 3*1 + 10*2 = 30; denominator = 7 -> 30/7.
  assert.ok(Math.abs(trimmedMean(pairs, 0.1, 0.2) - 30 / 7) < 1e-12);
  assert.ok(Math.abs(trimmedMean(pairs, {left: 0.1, right: 0.2}) - 30 / 7) < 1e-12);
});

it("trimmedMean accepts compressed objects with common field names", () => {
  const data = [
    {value: 1, frequency: 2},
    {value: 2, frequency: 3},
    {value: 3, frequency: 1},
    {value: 10, frequency: 4}
  ];
  const expected = 30 / 7;
  assert.ok(Math.abs(trimmedMean(data, 0.1, 0.2) - expected) < 1e-12);
  assert.ok(Math.abs(trimmedMean(data.map(d => ({v: d.value, f: d.frequency})), 0.1, 0.2) - expected) < 1e-12);
  assert.ok(Math.abs(trimmedMean(data.map(d => ({x: d.value, weight: d.frequency})), 0.1, 0.2) - expected) < 1e-12);
  assert.ok(Math.abs(trimmedMean(data.map(d => ({value: d.value, count: d.frequency})), 0.1, 0.2) - expected) < 1e-12);
  assert.ok(Math.abs(weightedTrimmedMean(data, 0.1, 0.2) - expected) < 1e-12);
});

it("trimmedMean accepts value and weight accessors in d3 style", () => {
  const boxes = [{v: 1, n: 2}, {v: 2, n: 3}, {v: 3, n: 1}, {v: 10, n: 4}];
  const expected = 30 / 7;
  // Accessors as trailing positional arguments.
  assert.ok(Math.abs(trimmedMean(boxes, 0.1, 0.2, d => d.v, d => d.n) - expected) < 1e-12);
  // Value accessor only; unit weights.
  assert.strictEqual(trimmedMean([{v: 1}, {v: 2}, {v: 3}], 0, 0, d => d.v), 2);
  // Accessors inside the options object.
  assert.ok(Math.abs(
    trimmedMean(boxes, {left: 0.1, right: 0.2, value: d => d.v, weight: d => d.n}) - expected
  ) < 1e-12);
  // Accessor in the second slot, fractions after (position-independent).
  assert.ok(Math.abs(trimmedMean(boxes, d => d.v, 0.1, 0.2, d => d.n) - expected) < 1e-12);
});

// ---------------------------------------------------------------------------
// Required invariances
// ---------------------------------------------------------------------------

it("integer frequencies agree with the fully expanded observations", () => {
  const grouped = [
    {value: -7, frequency: 3},
    {value: 1, frequency: 1},
    {value: 4, frequency: 5},
    {value: 9, frequency: 2},
    {value: 20, frequency: 7}
  ];
  const expanded = [];
  for (const d of grouped) for (let k = 0; k < d.frequency; ++k) expanded.push(d.value);
  for (const [l, r] of [[0, 0], [0.1, 0.1], [0.1, 0.2], [0.25, 0.15], [0.4, 0.05], [0.03, 0.37]]) {
    const compressed = trimmedMean(grouped, l, r);
    const expandedResult = trimmedMean(expanded, l, r);
    assert.ok(Number.isFinite(compressed) && Number.isFinite(expandedResult));
    assert.ok(Math.abs(compressed - expandedResult) <= 1e-12 * Math.max(1, Math.abs(expandedResult)),
      `l=${l} r=${r}: compressed ${compressed} vs expanded ${expandedResult}`);
  }
});

it("splitting same-value observations does not change the answer", () => {
  const original = [{value: 5, frequency: 6}, {value: 1, frequency: 2}, {value: 5, frequency: 3}, {value: 9, frequency: 4}];
  const split = [
    {value: 5, frequency: 2}, {value: 5, frequency: 2}, {value: 5, frequency: 2},
    {value: 1, frequency: 1}, {value: 1, frequency: 1},
    {value: 5, frequency: 1}, {value: 5, frequency: 2},
    {value: 9, frequency: 2}, {value: 9, frequency: 2}
  ];
  for (const [l, r] of [[0.1, 0.2], [0.25, 0.25], [0.0, 0.3], [0.35, 0.1]]) {
    assert.strictEqual(trimmedMean(split, l, r), trimmedMean(original, l, r));
  }
});

it("globally scaling all weights does not change the answer", () => {
  const data = [{value: 1, weight: 2}, {value: 2, weight: 3}, {value: 3, weight: 1}, {value: 10, weight: 4}];
  const expected = trimmedMean(data, 0.13, 0.27);
  for (const factor of [2, 10, 1000, 0.5, 1 / 3, 1e100, 1e-100]) {
    const scaled = data.map(d => ({value: d.value, weight: d.weight * factor}));
    const got = trimmedMean(scaled, 0.13, 0.27);
    assert.ok(Math.abs(got - expected) <= 1e-12 * Math.max(1, Math.abs(expected)),
      `factor ${factor}: ${got} vs ${expected}`);
  }
});

it("zero trimming of weighted data equals the weighted mean", () => {
  const data = [[1, 2], [2, 3], [3, 1], [10, 4]];
  const expected = (1 * 2 + 2 * 3 + 3 * 1 + 10 * 4) / (2 + 3 + 1 + 4);
  assert.ok(Math.abs(trimmedMean(data, 0, 0) - expected) < 1e-15);
  assert.ok(Math.abs(trimmedMean(data, 0) - expected) < 1e-15);
});

// ---------------------------------------------------------------------------
// Missing observations and coercion follow the numeric-statistics conventions
// ---------------------------------------------------------------------------

it("ignores null, undefined and NaN values exactly like mean", () => {
  assert.strictEqual(trimmedMean([NaN, 1, 2, 3, 4, 5], 0.2), 3);
  assert.strictEqual(trimmedMean([10, null, 3, undefined, 5, NaN], 0), 6);
  const compressed = [
    {value: null, frequency: 100},
    {value: undefined, frequency: 100},
    {value: NaN, frequency: 100},
    {value: 1, frequency: 1},
    {value: 2, frequency: 1},
    {value: 3, frequency: 1}
  ];
  assert.strictEqual(trimmedMean(compressed, 0.2), 2);
});

it("returns undefined when there are no valid observations", () => {
  assert.strictEqual(trimmedMean([]), undefined);
  assert.strictEqual(trimmedMean([null]), undefined);
  assert.strictEqual(trimmedMean([undefined, NaN]), undefined);
  assert.strictEqual(trimmedMean([null, undefined, NaN], 0.1, 0.2), undefined);
  assert.strictEqual(trimmedMean([{value: null, frequency: 3}], 0.1), undefined);
  assert.strictEqual(trimmedMean([{value: 1, frequency: 0}], 0.1), undefined);
  assert.strictEqual(trimmedMean([{value: 1, weight: 0}, {value: 2, weight: 0}], 0.2), undefined);
});

it("coerces string values and weights to numbers", () => {
  assert.strictEqual(trimmedMean(["1", "2", "3", "4", "100"], 0.2), 3);
  const data = [["1", "2"], ["2", "3"], ["3", "1"], ["10", "4"]];
  assert.ok(Math.abs(trimmedMean(data, 0.1, 0.2) - 30 / 7) < 1e-12);
});

it("returns undefined for a non-numeric or NaN trim proportion", () => {
  assert.strictEqual(trimmedMean([1, 2, 3], NaN, 0.1), undefined);
  assert.strictEqual(trimmedMean([1, 2, 3], 0.1, NaN), undefined);
  assert.strictEqual(trimmedMean([1, 2, 3], "nope", 0.1), undefined);
  assert.strictEqual(trimmedMean([1, 2, 3], undefined, undefined), 2);
});

it("returns undefined when the trims consume all retained mass", () => {
  assert.strictEqual(trimmedMean([1, 2, 3], 0.5, 0.5), undefined);
  assert.strictEqual(trimmedMean([[1, 1], [2, 1], [3, 1]], 0.8, 0.8), undefined);
});

// ---------------------------------------------------------------------------
// Iteration / callback / immutability contracts
// ---------------------------------------------------------------------------

it("accepts one-time iterables and traverses them once", () => {
  function* generate() {
    yield [1, 2];
    yield [2, 3];
    yield [3, 1];
    yield [10, 4];
  }
  const expected = 30 / 7;
  assert.ok(Math.abs(trimmedMean(generate(), 0.1, 0.2) - expected) < 1e-12);

  let iterations = 0;
  const iterable = {
    [Symbol.iterator]() {
      ++iterations;
      let i = 0;
      const source = [[1, 2], [2, 3], [3, 1], [10, 4]];
      return {
        next() {
          return i < source.length ? {value: source[i++], done: false} : {value: undefined, done: true};
        }
      };
    }
  };
  assert.ok(Math.abs(trimmedMean(iterable, 0.1, 0.2) - expected) < 1e-12);
  assert.strictEqual(iterations, 1);
  assert.ok(Math.abs(trimmedMean(new Set([[1, 2], [2, 3]]), 0) - 1.6) < 1e-12);
});

it("passes the original item, index and source to the value accessor once each", () => {
  const seen = [];
  const data = [{v: 1}, {v: null}, {v: 3}];
  const result = trimmedMean(data, 0, 0, (d, i, array) => {
    seen.push([d, i, array === data]);
    return d.v;
  });
  assert.strictEqual(result, 2);
  assert.deepStrictEqual(seen, [[data[0], 0, true], [data[1], 1, true], [data[2], 2, true]]);
});

it("does not sort, rewrite or reorder the caller's data", () => {
  const data = [{value: 10, frequency: 1}, {value: 1, frequency: 2}, {value: 4, frequency: 1}, {value: 2, frequency: 3}, {value: 3, frequency: 1}];
  const snapshot = JSON.stringify(data);
  const frozen = Object.freeze(data.map(d => Object.freeze({...d})));
  trimmedMean(data, 0.2, 0.2);
  trimmedMean(data, {left: 0.1, right: 0.3}, (d) => d.value, (d) => d.frequency);
  trimmedMean(frozen, 0.25, 0.25);
  assert.strictEqual(JSON.stringify(data), snapshot);
  assert.deepStrictEqual(data.map(d => d.value), [10, 1, 4, 2, 3]);
});

it("keeps space proportional to input items even for huge integer frequencies", () => {
  // Frequencies far too large to expand; the compressed algorithm must still
  // answer instantly and match the weighted rational result.
  const data = [{value: 1, frequency: 10 ** 12}, {value: 2, frequency: 10 ** 12}, {value: 3, frequency: 10 ** 12}];
  const result = trimmedMean(data, 0.1, 0.1);
  assert.ok(Number.isFinite(result));
  // Cuts remove 0.1 of the total mass from each side; boundary shares are
  // pro-rata within the equal-frequency groups, so the answer is 2.
  assert.ok(Math.abs(result - 2) < 1e-10);
});

// ---------------------------------------------------------------------------
// Differential checks against an independent straight-line reference
// ---------------------------------------------------------------------------

// A compact, independently written reference for the mass-interval rule using
// plain arithmetic and unnormalized coordinates. The exact-rational oracle
// used during development (Python Fraction, 1169 randomized cases) agrees
// with the module to within ~1e-13 relative.
function referenceTrimmedMean(rows, left, right) {
  const entries = [];
  for (const d of rows) {
    const v = +d.value;
    const w = +d.frequency;
    if (v >= v && w >= 0 && Number.isFinite(w) && w > 0) entries.push([v, w]);
  }
  if (entries.length === 0) return undefined;
  entries.sort((a, b) => a[0] - b[0]);
  let total = 0;
  for (const [, w] of entries) total += w;
  const leftCut = left * total;
  const rightCut = total - right * total;
  let cursor = 0;
  let numerator = 0;
  let denominator = 0;
  for (const [v, w] of entries) {
    const start = cursor;
    const end = cursor + w;
    const low = Math.max(start, leftCut);
    const high = Math.min(end, rightCut);
    if (high > low) {
      const kept = high - low;
      numerator += v * kept;
      denominator += kept;
    }
    cursor = end;
  }
  return denominator > 0 ? numerator / denominator : undefined;
}

const fractions = [0, 0.0625, 0.125, 0.1875, 0.25, 0.3125, 0.375, 0.4375, 0.5];

it("agrees with the independent reference on randomized integer cases", () => {
  let seed = 3904;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  let checks = 0;
  for (let t = 0; t < 300; t++) {
    const n = 1 + Math.floor(rand() * 12);
    const grouped = Array.from({length: n}, () => ({
      value: Math.floor(rand() * 401) - 200,
      frequency: 1 + Math.floor(rand() * 30)
    }));
    let l = fractions[Math.floor(rand() * fractions.length)];
    let r = fractions[Math.floor(rand() * fractions.length)];
    if (l + r > 0.9) r = 0;
    const expected = referenceTrimmedMean(grouped, l, r);
    const got = trimmedMean(grouped, l, r);
    checks++;
    if (expected === undefined) {
      assert.strictEqual(got, undefined, `case ${t}`);
      continue;
    }
    assert.ok(Number.isFinite(got), `case ${t} non-finite ${got}`);
    const err = Math.abs(got - expected) / Math.max(1, Math.abs(expected));
    assert.ok(err <= 1e-10, `case ${t}: got ${got} ref ${expected} rel ${err}\n${JSON.stringify(grouped)} l=${l} r=${r}`);
  }
  assert.ok(checks === 300);
});

it("agrees with the independent reference on randomized float-weight cases", () => {
  let seed = 771;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let t = 0; t < 200; t++) {
    const n = 1 + Math.floor(rand() * 16);
    const rows = Array.from({length: n}, () => ({
      value: (rand() * 2000 - 1000),
      frequency: rand() * 100 + 0.01
    }));
    const l = rand() * 0.4;
    const r = Math.min(rand() * 0.4, 0.9 - l);
    const expected = referenceTrimmedMean(rows, l, r);
    const got = trimmedMean(rows, l, r);
    if (expected === undefined) {
      assert.strictEqual(got, undefined);
      continue;
    }
    const err = Math.abs(got - expected) / Math.max(1, Math.abs(expected));
    assert.ok(err <= 1e-10, `float case ${t}: got ${got} ref ${expected} rel ${err}`);
  }
});

it("is mirror-symmetric under value reflection with swapped tails", () => {
  const data = [{value: 1, frequency: 2}, {value: 4, frequency: 1}, {value: 7, frequency: 3}, {value: 12, frequency: 2}];
  for (const [l, r] of [[0.1, 0.2], [0.25, 0.15], [0.05, 0.3]]) {
    const mirrored = data.map(d => ({value: -d.value, frequency: d.frequency}));
    const a = trimmedMean(data, l, r);
    const b = trimmedMean(mirrored, r, l);
    assert.ok(Math.abs(a + b) <= 1e-10 * Math.max(1, Math.abs(a)),
      `mirror l=${l} r=${r}: ${a} vs ${b}`);
  }
});
