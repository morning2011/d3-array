import {Adder} from "./fsum.js";

// Field names accepted for the compressed representation
// `{value, frequency}` (or `{value, weight}`, `[value, frequency]`, ...).
const VALUE_FIELDS = ["value", "val", "v", "x", "y", "observation", "amount", "price"];
const WEIGHT_FIELDS = ["weight", "weights", "w", "mass", "frequency", "freq", "frequencies", "count", "counts", "times", "n", "f"];

function isObject(x) {
  return x !== null && typeof x === "object";
}

function readField(item, fields) {
  for (let i = 0; i < fields.length; ++i) {
    const key = fields[i];
    if (Object.prototype.hasOwnProperty.call(item, key)) return item[key];
  }
  return undefined;
}

// Extracts the numeric observation value, following the `mean`/`numbers`
// convention: nullish values are missing and non-numeric values become NaN
// (and are then skipped). Returns NaN for missing observations.
function resolveValue(item, valueof, index, source) {
  let raw;
  if (valueof !== undefined) {
    raw = valueof(item, index, source);
  } else if (Array.isArray(item)) {
    raw = item[0];
  } else if (isObject(item)) {
    raw = readField(item, VALUE_FIELDS);
    if (raw === undefined) raw = item;
  } else {
    raw = item;
  }
  if (raw == null) return NaN;
  return +raw;
}

// Extracts the non-negative observation mass (frequency/weight). Plain
// numeric observations and compressed items without an explicit mass field
// carry unit mass.
function resolveWeight(item, weightof, index, source) {
  let raw;
  if (weightof !== undefined) {
    raw = weightof(item, index, source);
  } else if (Array.isArray(item)) {
    raw = item.length > 1 ? item[1] : 1;
  } else if (isObject(item)) {
    raw = readField(item, WEIGHT_FIELDS);
    if (raw === undefined) raw = 1;
  } else {
    raw = 1;
  }
  if (raw == null) return 0;
  return +raw;
}

function fractionFromOption(options, names) {
  for (let i = 0; i < names.length; ++i) {
    const name = names[i];
    if (Object.prototype.hasOwnProperty.call(options, name) && options[name] != null) {
      return +options[name];
    }
  }
  return undefined;
}

// Normalizes the overloaded argument shape:
//   trimmedMean(values)                         -> unweighted mean
//   trimmedMean(values, p)                      -> p mass trimmed from each tail
//   trimmedMean(values, left, right)            -> asymmetric mass fractions
//   trimmedMean(values, [left, right])
//   trimmedMean(values, {left, right, value?, weight?})
// and the d3-style accessor forms with the accessor in any trailing slot,
// e.g. trimmedMean(values, left, right, valueof, weightof).
function parseArguments(rest) {
  let left;
  let right;
  let valueof;
  let weightof;
  let scalarCount = 0;

  for (const arg of rest) {
    if (typeof arg === "function") {
      if (valueof === undefined) valueof = arg;
      else if (weightof === undefined) weightof = arg;
    } else if (isObject(arg) && !Array.isArray(arg)) {
      if (typeof arg.value === "function") valueof = arg.value;
      else if (typeof arg.valueof === "function") valueof = arg.valueof;
      else if (typeof arg.valueAccessor === "function") valueof = arg.valueAccessor;
      else if (typeof arg.x === "function") valueof = arg.x;

      if (typeof arg.weight === "function") weightof = arg.weight;
      else if (typeof arg.weightof === "function") weightof = arg.weightof;
      else if (typeof arg.weightAccessor === "function") weightof = arg.weightAccessor;

      const ol = fractionFromOption(arg, ["left", "l", "lower", "trimLeft", "leftFraction", "leftProportion"]);
      const or = fractionFromOption(arg, ["right", "r", "upper", "trimRight", "rightFraction", "rightProportion"]);
      const op = fractionFromOption(arg, ["proportion", "proportions", "p", "trim", "fraction", "percent", "alpha"]);

      if (ol !== undefined) left = ol;
      if (or !== undefined) right = or;
      if (op !== undefined) {
        if (Array.isArray(op)) {
          left = +op[0];
          right = +op[1];
        } else {
          left = op;
          right = op;
        }
      }
    } else if (Array.isArray(arg)) {
      left = +arg[0];
      right = +arg[1];
    } else if (arg != null || typeof arg === "number") {
      const f = +arg;
      ++scalarCount;
      if (left === undefined) left = f;
      else if (right === undefined) right = f;
    }
  }

  // A single scalar fraction denotes the symmetric per-tail proportion,
  // matching the usual trimmed-mean convention (scipy.stats.trim_mean).
  if (right === undefined && scalarCount === 1 && left !== undefined) right = left;
  if (left === undefined) left = 0;
  if (right === undefined) right = 0;

  return {left, right, valueof, weightof};
}

// Computes the weighted trimmed mean of compressed observations.
//
// Each input item represents one value with a non-negative mass (an integer
// frequency or a general weight). The left and right arguments are the
// fractions of the *total valid mass* removed from the low and high tails.
// Sorting by value, the mass interval of every distinct value is intersected
// with the kept mass interval [left*W, W-right*W]; a boundary value keeps the
// proportional share of its mass. This makes the result invariant to
// splitting equal-valued groups and to multiplying every weight by a common
// factor, and for integer frequencies it equals the trimmed mean of the
// fully expanded observations under the same mass-cut rule.
//
// Only the input items are copied; the caller's iterable/array is never
// sorted or mutated, and no expansion by frequency is performed, so space
// usage is O(number of input items).
export default function trimmedMean(values, ...rest) {
  const {left, right, valueof, weightof} = parseArguments(rest);

  // Non-numeric trim proportions follow the `quantile` convention: no result.
  if (Number.isNaN(left) || Number.isNaN(right)) return undefined;

  // A plain (non-iterable) object is accepted as a value -> mass map.
  let source = values;
  if (source !== null && typeof source === "object" && typeof source[Symbol.iterator] !== "function") {
    source = Object.entries(source);
  }
  if (source == null || typeof source[Symbol.iterator] !== "function") {
    throw new TypeError("trimmedMean: values is not iterable");
  }

  // Collect valid (value, mass) pairs. Missing observations (nullish values
  // or non-numeric coercions) are excluded exactly as in `mean`.
  const groups = [];
  let index = -1;
  for (const item of source) {
    ++index;
    const value = resolveValue(item, valueof, index, source);
    if (!(value >= value)) continue; // NaN (includes missing)
    const mass = resolveWeight(item, weightof, index, source);
    if (!(mass >= 0) || !Number.isFinite(mass) || mass === 0) continue;
    groups.push({value, mass});
  }
  if (groups.length === 0) return undefined;

  // Sort by value (stable; ties are coalesced below).
  groups.sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));

  // Coalesce equal values so splitting the same observation into several
  // items cannot affect the answer even at the summation level.
  const merged = [];
  for (const group of groups) {
    const last = merged[merged.length - 1];
    if (last !== undefined && last.value === group.value) {
      last.mass += group.mass;
    } else {
      merged.push({value: group.value, mass: group.mass});
    }
  }

  // Normalize masses by the largest group mass. Every normalized mass is in
  // (0, 1], keeping cumulative coordinates and products bounded regardless
  // of the overall weight scale.
  let massScale = 0;
  for (const group of merged) {
    if (group.mass > massScale) massScale = group.mass;
  }
  const normalized = new Array(merged.length);
  for (let i = 0; i < merged.length; ++i) {
    normalized[i] = merged[i].mass / massScale;
  }

  // Accurate prefix mass coordinates via the compensated Adder.
  const prefix = new Float64Array(merged.length + 1);
  const prefixAdder = new Adder();
  for (let i = 0; i < merged.length; ++i) {
    prefixAdder.add(normalized[i]);
    prefix[i + 1] = +prefixAdder;
  }
  const totalMass = prefix[merged.length];

  const leftCut = left * totalMass;
  const rightCut = totalMass - right * totalMass;

  // Intersect each group's mass interval with the kept interval.
  const retained = new Array(merged.length);
  let valueScale = 0;
  let infiniteSign = 0; // bit 1: +Infinity retained, bit 2: -Infinity retained
  let keptMass = 0;
  for (let i = 0; i < merged.length; ++i) {
    const lower = prefix[i];
    const upper = prefix[i + 1];
    let kept = Math.min(upper, rightCut) - Math.max(lower, leftCut);
    if (!(kept > 0)) {
      kept = 0;
    } else {
      // Guard against prefix-rounding overshoot so each retained share stays
      // within the group's own normalized mass.
      if (kept > normalized[i]) kept = normalized[i];
      const value = merged[i].value;
      if (!Number.isFinite(value)) {
        infiniteSign |= value > 0 ? 1 : 2;
      } else {
        const abs = value < 0 ? -value : value;
        if (abs > valueScale) valueScale = abs;
      }
      keptMass += kept;
    }
    retained[i] = kept;
  }

  if (keptMass <= 0) return undefined; // trims consume the whole mass

  // Extended-real conventions for non-finite retained values.
  if (infiniteSign !== 0) {
    if (infiniteSign === 3) return NaN;
    return infiniteSign === 1 ? Infinity : -Infinity;
  }

  // All retained values are zero.
  if (valueScale === 0) return 0;

  // Accumulate the weighted numerator and retained mass with compensated
  // summation. Masses were normalized by the largest group mass and each
  // retained share is clamped to its group's normalized mass (<= 1), so an
  // individual product cannot overflow. The raw numerator total can still
  // exceed the double range when many extreme values are retained; in that
  // case recompute in value-scaled coordinates, since the ratio itself is
  // always bounded by the retained value range.
  const numerator = new Adder();
  const denominator = new Adder();
  for (let i = 0; i < merged.length; ++i) {
    const kept = retained[i];
    if (kept > 0) {
      numerator.add(merged[i].value * kept);
      denominator.add(kept);
    }
  }

  const denominatorTotal = +denominator;
  if (!(denominatorTotal > 0)) return undefined;

  const numeratorTotal = +numerator;
  if (Number.isFinite(numeratorTotal)) {
    return numeratorTotal / denominatorTotal;
  }

  const scaledNumerator = new Adder();
  const scaledDenominator = new Adder();
  for (let i = 0; i < merged.length; ++i) {
    const kept = retained[i];
    if (kept > 0) {
      scaledNumerator.add((merged[i].value / valueScale) * kept);
      scaledDenominator.add(kept);
    }
  }

  const scaledDenominatorTotal = +scaledDenominator;
  if (!(scaledDenominatorTotal > 0)) return undefined;

  let ratio = (+scaledNumerator) / scaledDenominatorTotal;
  if (ratio > 1) ratio = 1;
  else if (ratio < -1) ratio = -1;
  return valueScale * ratio;
}

// Named export for direct module consumers and alternative naming.
export {trimmedMean};
