import assert from "node:assert";
import {it} from "vitest";
import {quantile, quantileSorted, median} from "d3-array";

/* global BigInt */

const H = 2 ** 1023;

it("quantile and quantileSorted interpolate large opposite-sign values without overflowing", () => {
  for (const q of [quantile, quantileSorted]) {
    assert.strictEqual(q([-1e308, 1e308], 0.5), 0);
    assert.strictEqual(q([-1.5 * H, H], 0.25), -0.875 * H);
    assert.strictEqual(q([-1.5 * H, H], 0.5), -0.25 * H);
    assert.strictEqual(q([-1.5 * H, H], 0.75), 0.375 * H);
    assert.strictEqual(q([-H, 1.5 * H], 0.25), -0.375 * H);
    assert.strictEqual(q([-H, 1.5 * H], 0.5), 0.25 * H);
    assert.strictEqual(q([-H, 1.5 * H], 0.75), 0.875 * H);
    assert.strictEqual(q([-H, -H, H], 0.5), -H);
    assert.ok(Number.isFinite(q([-Number.MAX_VALUE, Number.MAX_VALUE], 0.13)));
  }
  assert.strictEqual(median([-1e308, 1e308]), 0);
  assert.strictEqual(median([-1.5 * H, H]), -0.25 * H);
  assert.strictEqual(median([-H, 1.5 * H]), 0.25 * H);
  assert.strictEqual(median([-H, -H, H]), -H);
});

// Exact high-precision reference: every double is an exact power-of-two
// rational; the R-7 interpolation is rounded once to nearest-even. This is
// independently checked against Python's correctly-rounded Fraction→float.
const dv = new DataView(new ArrayBuffer(8));
const doubleBits = (x) => { dv.setFloat64(0, x); return dv.getBigUint64(0); };
const bitsDouble = (b) => { dv.setBigUint64(0, b); return dv.getFloat64(0); };
const SIGN = BigInt(1) << BigInt(63);
const MASK52 = (BigInt(1) << BigInt(52)) - BigInt(1);
const IMPLICIT = BigInt(1) << BigInt(52);
const SIGN_MASK = SIGN - BigInt(1);

function rationalOf(x) {
  const b = doubleBits(x);
  const s = (b & SIGN) ? -BigInt(1) : BigInt(1);
  const e = Number((b >> BigInt(52)) & ((BigInt(1) << BigInt(11)) - BigInt(1)));
  const f = b & MASK52;
  if (e === 0) return {n: s * f, d: BigInt(1) << BigInt(1074)};
  const m = f + IMPLICIT, scale = e - 1075;
  return scale >= 0
    ? {n: s * m * (BigInt(1) << BigInt(scale)), d: BigInt(1)}
    : {n: s * m, d: BigInt(1) << BigInt(-scale)};
}
const radd = (a, b) => ({n: a.n * b.d + b.n * a.d, d: a.d * b.d});
const rsub = (a, b) => ({n: a.n * b.d - b.n * a.d, d: a.d * b.d});
const rmul = (a, b) => ({n: a.n * b.n, d: a.d * b.d});
function roundRational(n, d) {
  if (n === BigInt(0)) return 0;
  const neg = n < BigInt(0);
  if (neg) n = -n;
  const bitLen = (x) => x.toString(2).length;
  let e = bitLen(n) - bitLen(d);
  const cmp = (ee) => {
    if (ee >= 0) { const z = d << BigInt(ee); return n < z ? -1 : n > z ? 1 : 0; }
    const z = n << BigInt(-ee);
    return z < d ? -1 : z > d ? 1 : 0;
  };
  while (cmp(e) < 0) e--;
  while (cmp(e + 1) >= 0) e++;
  const k = bitLen(d) - 1;
  const roundedM = (l) => {
    if (l >= 0) {
      const D = BigInt(1) << BigInt(l);
      const q = n / D, r = n % D, t = r * BigInt(2);
      return q + ((t > D || (t === D && (q & BigInt(1)))) ? BigInt(1) : BigInt(0));
    }
    return n << BigInt(-l);
  };
  let bits;
  if (e < -1022) {
    const m = roundedM(k - 1074);
    bits = m >= IMPLICIT
      ? (neg ? SIGN : BigInt(0)) | (BigInt(1) << BigInt(52)) | (m - IMPLICIT)
      : (neg ? SIGN : BigInt(0)) | m;
  } else {
    let m = roundedM(k + e - 52);
    if (m === (IMPLICIT << BigInt(1))) { m = IMPLICIT; e++; }
    const ef = e + 1023;
    assert.ok(ef < 2047, "interpolation stays in finite double range");
    bits = (neg ? SIGN : BigInt(0)) | (BigInt(ef) << BigInt(52)) | (m - IMPLICIT);
  }
  return bitsDouble(bits);
}
function oracle(sorted, p) {
  const n = sorted.length;
  const i = (n - 1) * p, i0 = Math.floor(i), t = i - i0;
  const q = radd(rationalOf(sorted[i0]),
    rmul(rsub(rationalOf(sorted[i0 + 1]), rationalOf(sorted[i0])), rationalOf(t)));
  return {value: roundRational(q.n, q.d), a: sorted[i0], b: sorted[i0 + 1]};
}
function ulpDistance(x, y) {
  const key = (v) => { const b = doubleBits(v); return (b & SIGN) ? -BigInt(b & SIGN_MASK) : BigInt(b); };
  const kx = key(x), ky = key(y);
  return Number(kx > ky ? kx - ky : ky - kx);
}
function mulberry32(seed) {
  return function () {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(0x366);
function randomDouble() {
  const mode = rng();
  let e;
  if (mode < 0.3) e = 2046;
  else if (mode < 0.55) e = 1 + Math.floor(rng() * 20);
  else if (mode < 0.65) e = 0;
  else e = 1 + Math.floor(rng() * 2045);
  const sign = rng() < 0.5 ? SIGN : BigInt(0);
  const frac = (BigInt(Math.floor(rng() * 2 ** 32)) << BigInt(20))
    | BigInt(Math.floor(rng() * 2 ** 20));
  return bitsDouble(sign | (BigInt(e) << BigInt(52)) | (frac & MASK52));
}
const ascending = (x, y) => x - y;

it("quantile interpolation is finite, envelope-bound and within two ulps of high-precision rounding", () => {
  const probabilities = [0.01, 0.1, 0.25, 1 / 3, 0.4, 0.5, 0.6, 2 / 3, 0.75, 0.9, 0.99];
  let calls = 0;
  for (let trial = 0; trial < 120; trial++) {
    const n = 2 + Math.floor(rng() * 9);
    const arr = Array.from({length: n}, randomDouble).filter(Number.isFinite);
    assert.ok(arr.length >= 2);
    const sorted = [...arr].sort(ascending);
    for (const p of probabilities) {
      const ref = oracle(sorted, p);
      for (const got of [quantile(arr, p), quantileSorted(sorted, p)]) {
        calls++;
        assert.ok(Number.isFinite(got), `finite quantile for ${JSON.stringify(arr)} p=${p}`);
        assert.ok(got >= Math.min(ref.a, ref.b) && got <= Math.max(ref.a, ref.b),
          `envelope violation: ${got} outside [${ref.a}, ${ref.b}]`);
        const distance = ulpDistance(got, ref.value);
        assert.ok(distance <= 2, `ulp distance ${distance} > 2 for ${JSON.stringify(arr)} p=${p}: ${got} vs ${ref.value}`);
      }
    }
  }
  assert.ok(calls > 1000);
});

it("quantile results are monotonic as probability increases", () => {
  const arrays = [
    [-Number.MAX_VALUE, Number.MAX_VALUE],
    [-1.5 * H, H],
    [-H, 1.5 * H],
    [-1e308, 0, 1e308],
    [Number.MAX_VALUE * 0.9, Number.MAX_VALUE],
    ...Array.from({length: 24}, () => Array.from({length: 2 + Math.floor(rng() * 9)}, randomDouble)),
  ];
  for (const arr of arrays) {
    const sorted = [...arr].sort(ascending);
    for (const [fn, input] of [[quantile, arr], [quantileSorted, sorted]]) {
      let previous = -Infinity;
      for (let k = 0; k <= 500; k++) {
        const value = fn(input, k / 500);
        assert.ok(value >= previous, `monotonicity violation at k=${k}: ${value} < ${previous}`);
        previous = value;
      }
    }
  }
});

it("reflecting the observations mirrors the quantile relation", () => {
  // Deterministic extreme pairs: dyadic probabilities have exact float
  // complements, and the sign-symmetric interpolation mirrors bit-for-bit.
  const pairs = [
    [-Number.MAX_VALUE, Number.MAX_VALUE],
    [-1.5 * H, H],
    [-H, 1.5 * H],
    [-1e308, 1e308],
  ];
  for (const pair of pairs) {
    const reflected = [...pair].map((x) => -x).reverse();
    for (const p of [0.25, 0.5, 0.75]) {
      // ulp comparison treats +0 and -0 as the same representable value.
      assert.ok(ulpDistance(quantileSorted(reflected, p), -quantileSorted(pair, 1 - p)) === 0,
        `sorted reflection exact at p=${p}`);
      assert.ok(ulpDistance(quantile(reflected, p), -quantile(pair, 1 - p)) === 0,
        `unsorted reflection exact at p=${p}`);
    }
    assert.strictEqual(quantileSorted(reflected, 0), -quantileSorted(pair, 1));
    assert.strictEqual(quantileSorted(reflected, 1), -quantileSorted(pair, 0));
  }
  // Random extreme arrays at dyadic interior weights (exact complements).
  const arrays = [
    [-1e308, -1e-300, 0, 1e-300, 1e308],
    ...Array.from({length: 60}, () => Array.from({length: 2 + Math.floor(rng() * 9)}, randomDouble)),
  ];
  for (const arr of arrays) {
    const sorted = [...arr].sort(ascending);
    const reflectedSorted = sorted.map((x) => -x).reverse();
    for (const p of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
      const distance = ulpDistance(quantileSorted(reflectedSorted, p), -quantileSorted(sorted, 1 - p));
      assert.ok(distance <= 2, `reflection ulp distance ${distance} at p=${p}`);
      const distanceUnsorted = ulpDistance(
        quantile(arr.map((x) => -x), p),
        -quantile(arr, 1 - p));
      assert.ok(distanceUnsorted <= 2, `unsorted reflection ulp distance ${distanceUnsorted} at p=${p}`);
    }
  }
});

it("quantile interpolation preserves non-finite endpoint behavior and empty conventions", () => {
  assert.strictEqual(quantile([], 0.5), undefined);
  assert.strictEqual(quantileSorted([], 0.5), undefined);
  assert.strictEqual(quantile([], 0.5, (d) => d), undefined);
  // Non-finite endpoints keep the original floating-point evaluation.
  assert.ok(Number.isNaN(quantile([Infinity, Infinity], 0.5)));
  assert.ok(Number.isNaN(quantileSorted([1, NaN, 3], 0.5)));
  // Existing coercion and accessor conventions.
  assert.strictEqual(quantile(["1", "2", "3", "4"], 1 / 2), 2.5);
  assert.strictEqual(quantile([{v: 1}, {v: 2}, {v: 3}, {v: 4}], 0.5, (d) => d.v), 2.5);
  assert.strictEqual(quantileSorted([{v: 10}, {v: 20}], 0.25, (d) => d.v), 12.5);
});
