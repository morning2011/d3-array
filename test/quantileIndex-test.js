import assert from "node:assert";
import {it} from "vitest";
import {quantileIndex} from "d3-array";

// Fixture: [10, null, 20, 30, 40] has M = 4 valid observations at original
// positions 0, 2, 3, 4; sorted valid values are [10@0, 20@2, 30@3, 40@4].
// Under the R-7 convention the lower anchor rank is k = floor((M - 1) * p).
it("quantileIndex computes the rank over valid observations only", () => {
  const data = [10, null, 20, 30, 40];
  assert.strictEqual(quantileIndex(data, 0), 0);      // min 10 @ 0
  assert.strictEqual(quantileIndex(data, 0.1), 0);  // k = floor(3 * .1) = 0 -> 10 @ 0
  assert.strictEqual(quantileIndex(data, 0.25), 0); // k = floor(3 * .25) = 0 -> 10 @ 0
  assert.strictEqual(quantileIndex(data, 0.5), 2);  // k = floor(3 * .5) = 1 -> 20 @ 2
  assert.strictEqual(quantileIndex(data, 0.75), 3); // k = floor(3 * .75) = 2 -> 30 @ 3
  assert.strictEqual(quantileIndex(data, 0.9), 3);  // k = floor(3 * .9) = 2 -> 30 @ 3
  assert.strictEqual(quantileIndex(data, 1), 4);    // max 40 @ 4

  // Every kind of missing/non-numeric observation is excluded alike.
  for (const hole of [null, undefined, NaN]) {
    const withHole = [10, hole, 20, 30, 40];
    assert.strictEqual(quantileIndex(withHole, 0.5), 2);
    assert.strictEqual(quantileIndex(withHole, 0.75), 3);
    assert.strictEqual(quantileIndex(withHole, 0), 0);
    assert.strictEqual(quantileIndex(withHole, 1), 4);
  }
});

it("quantileIndex returns hand-computed anchor positions for sorted and unsorted holes", () => {
  // M = 5 valid values at positions [0, 2, 3, 4, 5]:
  // sorted: 100@0, 200@2, 300@3, 400@4, 500@5.
  const ascending = [100, null, 200, 300, 400, 500];
  assert.strictEqual(quantileIndex(ascending, 0), 0);
  assert.strictEqual(quantileIndex(ascending, 0.25), 2);  // k = floor(4*.25) = 1 -> 200 @ 2
  assert.strictEqual(quantileIndex(ascending, 0.5), 3);   // k = floor(4*.5)  = 2 -> 300 @ 3
  assert.strictEqual(quantileIndex(ascending, 0.75), 4);  // k = floor(4*.75) = 3 -> 400 @ 4
  assert.strictEqual(quantileIndex(ascending, 0.9), 4);   // k = floor(4*.9)  = 3 -> 400 @ 4
  assert.strictEqual(quantileIndex(ascending, 1), 5);

  // Valid values: 50@0, 10@2, 40@3, 20@5, 30@6.
  // Sorted: 10@2, 20@5, 30@6, 40@3, 50@0.
  const unsorted = [50, undefined, 10, 40, null, 20, 30];
  assert.strictEqual(quantileIndex(unsorted, 0), 2);
  assert.strictEqual(quantileIndex(unsorted, 0.25), 5); // k = 1 -> 20 @ 5
  assert.strictEqual(quantileIndex(unsorted, 0.5), 6);  // k = 2 -> 30 @ 6
  assert.strictEqual(quantileIndex(unsorted, 0.75), 3); // k = 3 -> 40 @ 3
  assert.strictEqual(quantileIndex(unsorted, 1), 0);
});

it("quantileIndex keeps the existing endpoint and tie conventions", () => {
  // Pinned tie behavior from quantile-test.js.
  assert.strictEqual(quantileIndex([1, 1, 1, 2, 2, 3, 3, 3], 0.5), 4);
  assert.strictEqual(quantileIndex([1, 1, 1, null, 2, 3, 3, 3], 0.5), 4);
  assert.strictEqual(quantileIndex([1, 1, 1, null, 2, 3, 3, 3], 0.5, (d) => d), 4);
  // Endpoint ties keep the first occurrence of the extremum.
  assert.strictEqual(quantileIndex([2, 1, 1, null], 0), 1);
  assert.strictEqual(quantileIndex([null, 3, 2, 3], 1), 1);
  assert.strictEqual(quantileIndex([1, 2], 0), 0);
  assert.strictEqual(quantileIndex([1, 2], 0.5), 0); // lower anchor of an even sample
  assert.strictEqual(quantileIndex([1, 2], 1), 1);
});

it("quantileIndex returns -1 when there are no valid observations", () => {
  assert.strictEqual(quantileIndex([], 0), -1);
  assert.strictEqual(quantileIndex([], 0.5), -1);
  assert.strictEqual(quantileIndex([], 1), -1);
  assert.strictEqual(quantileIndex([null], 0.5), -1);
  assert.strictEqual(quantileIndex([undefined, NaN], 0.5), -1);
  assert.strictEqual(quantileIndex([null, undefined, NaN], 0), -1);
  assert.strictEqual(quantileIndex([null, undefined, NaN], 1), -1);
  assert.strictEqual(quantileIndex(function* () { yield null; yield NaN; }(), 0.5), -1);
});

it("quantileIndex returns undefined for a non-numeric p", () => {
  assert.strictEqual(quantileIndex([1, 2, 3], "no"), undefined);
  assert.strictEqual(quantileIndex([1, 2, 3], NaN), undefined);
  assert.strictEqual(quantileIndex([1, 2, 3]), undefined);
  // Invalid p is rejected before touching a one-time iterable.
  let consumed = false;
  quantileIndex(function* () { consumed = true; yield 1; }(), "nope");
  assert.strictEqual(consumed, false);
});

it("quantileIndex accepts one-time iterables and traverses them once", () => {
  function* generate() {
    yield 10;
    yield null;
    yield 20;
    yield 30;
    yield 40;
  }
  assert.strictEqual(quantileIndex(generate(), 0), 0);
  assert.strictEqual(quantileIndex(generate(), 0.25), 0);
  assert.strictEqual(quantileIndex(generate(), 0.5), 2);
  assert.strictEqual(quantileIndex(generate(), 0.75), 3);
  assert.strictEqual(quantileIndex(generate(), 1), 4);

  let iteratorCalls = 0;
  const iterable = {
    [Symbol.iterator]() {
      ++iteratorCalls;
      let i = 0;
      const source = [10, null, 20, 30, 40];
      return {
        next() {
          return i < source.length ? {value: source[i++], done: false} : {value: undefined, done: true};
        }
      };
    }
  };
  assert.strictEqual(quantileIndex(iterable, 0.5), 2);
  assert.strictEqual(iteratorCalls, 1);

  // Re-iterable, non-indexed inputs work too (the old implementation read
  // values back through numeric indexing and saw only undefined).
  assert.strictEqual(quantileIndex(new Set([10, null, 20, 30, 40]), 0.5), 2);
  assert.strictEqual(quantileIndex(new Set([1, 2, 3, 4]), 0.5), 1);
});

it("quantileIndex passes the original observation position to the accessor", () => {
  const seen = [];
  const data = [10, null, 20, 30, 40];
  quantileIndex(data, 0.5, (d, i, array) => {
    seen.push([d, i, array === data]);
    return d;
  });
  assert.deepStrictEqual(seen, [
    [10, 0, true],
    [null, 1, true],
    [20, 2, true],
    [30, 3, true],
    [40, 4, true]
  ]);

  const boxes = [{value: 10}, {value: null}, {value: 20}, {value: 30}, {value: 40}];
  assert.strictEqual(quantileIndex(boxes, 0.5, (d) => d.value), 2);
});

it("quantileIndex invokes the accessor exactly once per observation", () => {
  let calls = 0;
  const boxes = [{v: 1}, {v: 2}, {v: 3}];
  const index = quantileIndex(boxes, 0.5, (d, i) => {
    ++calls;
    assert.strictEqual(d, boxes[i]);
    return d.v;
  });
  assert.strictEqual(calls, 3);
  assert.strictEqual(index, 1);
});

it("quantileIndex does not sort or rewrite the input", () => {
  const data = [3, 1, null, 2, 5, 4];
  const snapshot = JSON.stringify(data);
  quantileIndex(data, 0.2);
  quantileIndex(data, 0.5, (d) => d);
  quantileIndex(data, 0.8);
  assert.strictEqual(JSON.stringify(data), snapshot);
});
