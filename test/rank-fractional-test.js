import assert from "node:assert";
import {it} from "vitest";
import ascending from "../src/ascending.js";
import descending from "../src/descending.js";
import rankDefault, {
  rank,
  rankAverage,
  rankFractional,
  rankFrequency,
  rankFrequencies,
  rankByFrequency
} from "../src/rank.js";
import * as d3array from "d3-array";

const f64 = (values) => Float64Array.from(values);

it("rank default remains the zero-based competition ranking", () => {
  assert.deepStrictEqual(rank(["a", "b", "b", "b", "c"]), f64([0, 1, 1, 1, 4]));
  assert.deepStrictEqual(rank(["a", "b", "b", "b", "b", "c"]), f64([0, 1, 1, 1, 1, 5]));
  // The default export and the named export are the same function.
  assert.strictEqual(rankDefault, rank);
});

it("rank with ties average returns the mean of the occupied zero-based positions", () => {
  assert.deepStrictEqual(rank(["a", "b", "b", "b", "c"], {ties: "average"}), f64([0, 2, 2, 2, 4]));
  assert.deepStrictEqual(rank(["a", "b", "b", "b", "b", "c"], {ties: "average"}), f64([0, 2.5, 2.5, 2.5, 2.5, 5]));
  assert.deepStrictEqual(rank([1.2, 1.1, 1.2, 1.0, 1.5, 1.2], {ties: "average"}), f64([3, 1, 3, 0, 5, 3]));
  assert.deepStrictEqual(rank([1000, 10, 0], {ties: "average"}), f64([2, 1, 0]));
  assert.deepStrictEqual(rank([1], {ties: "average"}), f64([0]));
  assert.deepStrictEqual(rank([], {ties: "average"}), f64([]));
});

it("rank average keeps the total rank sum equal to n*(n-1)/2", () => {
  const cases = [
    ["a", "b", "b", "b", "c"],
    ["a", "b", "b", "b", "b", "c"],
    [1, 1, 1, 2, 2, 3, 3, 3, 3],
    [5, 1, 5, 2, 1, 3, 2, 5]
  ];
  for (const values of cases) {
    const r = rank(values, {ties: "average"});
    const sum = Array.from(r).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - values.length * (values.length - 1) / 2) < 1e-12,
      `total rank for ${JSON.stringify(values)}: ${sum}`);
  }
});

it("rank accepts the fractional mode through every supported option spelling", () => {
  const expected = f64([0, 2, 2, 2, 4]);
  const spellings = [
    {ties: "average"},
    {ties: "fractional"},
    {ties: "fractional-rank"},
    {ties: "mean"},
    {ties: "midrank"},
    {ties: "mid"},
    {fractional: true},
    {average: true},
    {mean: true},
    {midrank: true},
    "average",
    "fractional",
    "mean",
    true
  ];
  for (const options of spellings) {
    assert.deepStrictEqual(rank(["a", "b", "b", "b", "c"], options), expected,
      `spelling ${JSON.stringify(options)}`);
  }
  // Options as the second argument together with an accessor nested inside.
  assert.deepStrictEqual(
    rank([{x: 1}, {x: 2}, {x: 2}, {x: 3}], {valueof: (d) => d.x, ties: "average"}),
    f64([0, 1.5, 1.5, 3])
  );
});

it("rank with an explicit competition mode matches the default", () => {
  const data = [1.2, 1.1, 1.2, undefined, 1.0, 1.2, null, 1.5];
  assert.deepStrictEqual(rank(data, {ties: "competition"}), rank(data));
  assert.deepStrictEqual(rank(data, (d) => d, {ties: "low"}), rank(data, (d) => d));
});

it("rank average preserves missing-value semantics", () => {
  assert.deepStrictEqual(
    rank([1.2, 1.1, undefined, 1.0, undefined, 1.5], {ties: "average"}),
    f64([2, 1, NaN, 0, NaN, 3])
  );
  assert.deepStrictEqual(
    rank(["a", "b", null, "b", "b", "c"], {ties: "average"}),
    f64([0, 2, NaN, 2, 2, 4])
  );
  assert.deepStrictEqual(
    rank([, null, , 1.2, 1.1, undefined, 1.0, NaN, 1.5], {ties: "average"}),
    f64([NaN, NaN, NaN, 2, 1, NaN, 0, NaN, 3])
  );
  // Missing observations do not consume positions.
  assert.deepStrictEqual(
    rank(["a", null, "a", undefined, "b"], {ties: "average"}),
    f64([0.5, NaN, 0.5, NaN, 2])
  );
});

it("rank average honors a value accessor and reports original positions", () => {
  assert.deepStrictEqual(
    rank([{x: 3}, {x: 1}, {x: 2}, {x: 4}, {}], (d) => d.x, {ties: "average"}),
    f64([2, 0, 1, 3, NaN])
  );
  assert.deepStrictEqual(
    rank([{x: 1}, {x: 2}, {x: 2}, {x: 3}], (d) => d.x, {ties: "average"}),
    f64([0, 1.5, 1.5, 3])
  );
  assert.deepStrictEqual(
    rank([{x: 2}, {x: 1}, {x: 2}, {x: 1}], (d) => d.x, "average"),
    f64([2.5, 0.5, 2.5, 0.5])
  );

  const seen = [];
  const data = [{x: 1}, {x: 2}, {x: 2}];
  rank(data, (d, i, array) => {
    seen.push([d.x, i, array.length, array[i] === d]);
    return d.x;
  }, {ties: "average"});
  assert.deepStrictEqual(seen, [[1, 0, 3, true], [2, 1, 3, true], [2, 2, 3, true]]);

  let calls = 0;
  rank(data, (d) => { ++calls; return d.x; }, {ties: "average"});
  assert.strictEqual(calls, 3);
});

it("rank average honors a comparator, including descending order", () => {
  assert.deepStrictEqual(
    rank([{x: 3}, {x: 1}, {x: 2}, {x: 4}, {}], (a, b) => a.x - b.x, {ties: "average"}),
    f64([2, 0, 1, 3, NaN])
  );
  assert.deepStrictEqual(
    rank([{x: 3}, {x: 1}, {x: 2}, {x: 4}, {}], (a, b) => b.x - a.x, {ties: "average"}),
    f64([1, 3, 2, 0, NaN])
  );
  assert.deepStrictEqual(
    rank(["a", "b", "b", "b", "c"], descending, {ties: "average"}),
    f64([4, 2, 2, 2, 0])
  );
  assert.deepStrictEqual(
    rank(["aa", "ba", "bc", "bb", "ca"],
      (a, b) => ascending(a[0], b[0]) || ascending(a[1], b[1]),
      {ties: "average"}),
    f64([0, 1, 3, 2, 4])
  );
  assert.deepStrictEqual(
    rank(["A", null, "B", "C", "D"], descending, {ties: "average"}),
    f64([3, NaN, 2, 1, 0])
  );
});

it("rank average accepts iterators and one-time iterables", () => {
  function* generate() {
    yield "a";
    yield "b";
    yield "b";
    yield "c";
  }
  assert.deepStrictEqual(rank(generate(), {ties: "average"}), f64([0, 1.5, 1.5, 3]));
  assert.deepStrictEqual(rank(new Set(["B", "C", "A"]), {ties: "average"}), f64([1, 2, 0]));

  function* withTie() {
    yield "B";
    yield "C";
    yield "A";
    yield "B";
  }
  assert.deepStrictEqual(rank(withTie(), {ties: "average"}), f64([1.5, 3, 0, 1.5]));
});

it("frequency pair tables agree with expanded observations on common ranks", () => {
  const table = [["a", 1], ["b", 3], ["c", 1]];
  const expanded = ["a", "b", "b", "b", "c"];
  const expandedRanks = rank(expanded, {ties: "average"});
  const tableRanks = rank(table, {ties: "average", frequency: true});

  assert.ok(tableRanks instanceof Float64Array);
  assert.deepStrictEqual(tableRanks, f64([0, 2, 4]));
  // Each compressed row carries the same common average rank as its expanded group.
  assert.strictEqual(tableRanks[0], expandedRanks[0]);
  assert.strictEqual(tableRanks[1], expandedRanks[1]);
  assert.strictEqual(tableRanks[2], expandedRanks[4]);

  // The weighted total rank equals the expanded total rank n*(n-1)/2.
  const total = table.reduce((sum, row) => sum + row[1], 0);
  const weightedSum = Array.from(tableRanks).reduce((sum, r, i) => sum + r * table[i][1], 0);
  assert.strictEqual(weightedSum, total * (total - 1) / 2);
  assert.strictEqual(weightedSum, Array.from(expandedRanks).reduce((a, b) => a + b, 0));

  // Row order is preserved: reordering the table reorders the results.
  const reordered = [["c", 1], ["b", 3], ["a", 1]];
  assert.deepStrictEqual(rank(reordered, {ties: "average", frequency: true}), f64([4, 2, 0]));
});

it("frequency input accepts object rows, keys, accessors and parallel counts", () => {
  const rows = [{v: "a", n: 1}, {v: "b", n: 3}, {v: "c", n: 1}];
  const expected = f64([0, 2, 4]);

  assert.deepStrictEqual(rank(rows, (d) => d.v, {ties: "average", frequency: "n"}), expected);
  assert.deepStrictEqual(rank(rows, {valueof: (d) => d.v, ties: "average", frequency: "n"}), expected);
  assert.deepStrictEqual(
    rank(rows, (d) => d.v, {ties: "average", frequency: (d) => d.n}),
    expected
  );
  assert.deepStrictEqual(
    rank(["a", "b", "c"], (d) => d, {ties: "average", frequency: [1, 3, 1]}),
    expected
  );
  // Fourth positional argument is the frequency specification.
  assert.deepStrictEqual(rank(rows, (d) => d.v, "average", "n"), expected);
  // Parallel integer counts as the second argument.
  assert.deepStrictEqual(rank(["a", "b", "c"], [1, 3, 1], {ties: "average"}), expected);
  assert.deepStrictEqual(rank(["a", "b", "c"], Uint32Array.of(1, 3, 1), {ties: "average"}), expected);
  assert.deepStrictEqual(rank(["a", "b", "c"], [1, 3, 1]), f64([0, 1, 4]));
  // Raw count accessor / counts array in the third position.
  assert.deepStrictEqual(
    rank(rows, (d) => d.v, (d) => d.n),
    f64([0, 1, 4]) // competition default with weighted start positions
  );
  assert.deepStrictEqual(
    rank(["a", "b", "c"], (d) => d, [1, 3, 1]),
    f64([0, 1, 4])
  );
  // A plain {value: count} map and a Map of pairs.
  assert.deepStrictEqual(rank({a: 1, b: 3, c: 1}, {ties: "average"}), expected);
  assert.deepStrictEqual(rank(new Map([["a", 1], ["b", 3], ["c", 1]]),
    {ties: "average", frequency: true}), expected);
  // Pair-frequency mode also tolerates {value, count|frequency|n} records.
  assert.deepStrictEqual(
    rank([{value: "a", count: 1}, {value: "b", count: 3}, {value: "c", count: 1}],
      {ties: "average", frequency: true}),
    expected
  );
  assert.deepStrictEqual(
    rank([{value: "a", frequency: 1}, {value: "b", frequency: 3}, {value: "c", frequency: 1}],
      {ties: "average", frequency: true}),
    expected
  );
});

it("frequency tables keep missing-value and comparator semantics", () => {
  assert.deepStrictEqual(
    rank([["a", 2], [null, 3], ["b", 1]], {ties: "average", frequency: true}),
    f64([0.5, NaN, 2])
  );
  // Two rows share the same value: their counts aggregate and both rows get
  // the group's common average rank. Expanded multiset is [a,a,b,a]: the
  // three a's occupy sorted slots 0,1,2 -> 1; b occupies slot 3 -> 3.
  assert.deepStrictEqual(
    rank([["a", 2], ["b", 1], ["a", 1]], {ties: "average", frequency: true}),
    f64([1, 3, 1])
  );
  // Comparator-driven ordering on pair rows; weighted slots: a x2 -> 0.5,
  // b x1 -> 2, c x1 -> 3, returned in the rows' original order c,a,b.
  assert.deepStrictEqual(
    rank([["c", 1], ["a", 2], ["b", 1]], (a, b) => ascending(a[0], b[0]),
      {ties: "average", frequency: true}),
    f64([3, 0.5, 2])
  );
  // Competition mode on a frequency table yields the weighted start positions.
  assert.deepStrictEqual(
    rank([["a", 1], ["b", 3], ["c", 1]], {ties: "competition", frequency: true}),
    f64([0, 1, 4])
  );
});

it("frequency ranking uses O(rows) storage and handles large integer counts", () => {
  // Two rows with huge multiplicities must return one rank per row and finish
  // immediately instead of materializing hundreds of millions of slots.
  const start = Date.now();
  const result = rank([["x", 10000000], ["y", 20000000]], {ties: "average", frequency: true});
  assert.ok(Date.now() - start < 2000);
  assert.strictEqual(result.length, 2);
  assert.deepStrictEqual(result, f64([4999999.5, 19999999.5]));

  const huge = rank([["a", 10 ** 12], ["b", 10 ** 12]], {ties: "average", frequency: true});
  assert.strictEqual(huge.length, 2);
  assert.ok(Number.isFinite(huge[0]) && Number.isFinite(huge[1]));
  assert.ok(huge[1] > huge[0]);
});

it("the standalone fractional and frequency helpers behave like rank", () => {
  assert.deepStrictEqual(rankAverage(["a", "b", "b", "c"]), f64([0, 1.5, 1.5, 3]));
  assert.deepStrictEqual(rankFractional(["a", "b", "b", "c"]), f64([0, 1.5, 1.5, 3]));
  assert.deepStrictEqual(rankAverage([{x: 1}, {x: 2}, {x: 2}], (d) => d.x), f64([0, 1.5, 1.5]));

  assert.deepStrictEqual(rankFrequency([["a", 1], ["b", 2], ["c", 1]]), f64([0, 1.5, 3]));
  assert.deepStrictEqual(rankFrequencies([["a", 1], ["b", 2], ["c", 1]]), f64([0, 1.5, 3]));
  assert.strictEqual(rankByFrequency, rankFrequency);
  assert.deepStrictEqual(
    rankFrequency([{v: "a", n: 1}, {v: "b", n: 3}, {v: "c", n: 1}],
      (d) => d.v, (d) => d.n),
    f64([0, 2, 4])
  );
  assert.deepStrictEqual(
    rankFrequency([{v: "a", n: 1}, {v: "b", n: 3}, {v: "c", n: 1}],
      {valueof: (d) => d.v, frequency: "n"}),
    f64([0, 2, 4])
  );
});

it("the new API is exported from the d3-array package entry", () => {
  assert.strictEqual(typeof d3array.rank, "function");
  assert.strictEqual(d3array.rankAverage, rankAverage);
  assert.strictEqual(d3array.rankFractional, rankFractional);
  assert.strictEqual(d3array.rankFrequency, rankFrequency);
  assert.deepStrictEqual(d3array.rank(["a", "b", "b", "c"], {ties: "average"}), f64([0, 1.5, 1.5, 3]));
});
