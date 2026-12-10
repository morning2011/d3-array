/* global BigInt */
// Robust linear interpolation between two adjacent observations.
//
// The straightforward evaluation `value0 + (value1 - value0) * t` relies on
// floating-point subtraction and multiplication.  When the endpoints are
// finite but very large and have opposite signs, `value1 - value0` can
// overflow to Infinity (and `Infinity * 0` at an integer position yields
// NaN); cancellation between the two terms can also leave the result several
// ulps away from the high-precision interpolation.
//
// For finite endpoints the interpolation is therefore evaluated as an exact
// rational number: every IEEE-754 double is an exact power-of-two rational,
// and the resulting rational is rounded once, round-to-nearest-even, back to
// a double.  The result is consequently always finite for finite endpoints,
// stays within the envelope of the two endpoints, is monotone in `t`, and is
// the correctly rounded high-precision interpolation (within zero ulps of it).
//
// Non-finite endpoints (Infinity or NaN, which can reach quantileSorted
// through an unfiltered accessor) keep the original floating-point
// expression so that pre-existing behavior is unchanged.

const ONE = BigInt(1);
const ZERO = BigInt(0);
const SIGN_BIT = ONE << BigInt(63);
const EXPONENT_MASK = (ONE << BigInt(11)) - ONE; // exponent field 2047
const MANTISSA_MASK = (ONE << BigInt(52)) - ONE;
const IMPLICIT_BIT = ONE << BigInt(52);

const buffer = new ArrayBuffer(8);
const view = new DataView(buffer);

function doubleBits(x) {
  view.setFloat64(0, x);
  return view.getBigUint64(0);
}

function bitsToDouble(bits) {
  view.setBigUint64(0, bits);
  return view.getFloat64(0);
}

function bitLength(x) {
  return x.toString(2).length;
}

// Exact rational representation of a double as {n, d} with d a positive
// power of two; zero is represented as n === 0.
function rationalOfDouble(x) {
  const bits = doubleBits(x);
  const sign = (bits & SIGN_BIT) ? -ONE : ONE;
  const exponentField = Number((bits >> BigInt(52)) & EXPONENT_MASK);
  const fraction = bits & MANTISSA_MASK;
  if (exponentField === 0) {
    // Subnormal number or zero: x = sign * fraction * 2 ** -1074.
    return {n: sign * fraction, d: ONE << BigInt(1074)};
  }
  // Normal number: x = sign * (fraction + 2**52) * 2 ** (exponentField - 1075).
  const significand = fraction + IMPLICIT_BIT;
  const scale = exponentField - 1075;
  if (scale >= 0) {
    return {n: sign * significand * (ONE << BigInt(scale)), d: ONE};
  }
  return {n: sign * significand, d: ONE << BigInt(-scale)};
}

function addRational(a, b) {
  return {n: a.n * b.d + b.n * a.d, d: a.d * b.d};
}

function subRational(a, b) {
  return {n: a.n * b.d - b.n * a.d, d: a.d * b.d};
}

function mulRational(a, b) {
  return {n: a.n * b.n, d: a.d * b.d};
}

// Compare n with d * 2 ** e for an integer exponent e (possibly negative).
function compareScaled(n, d, e) {
  if (e >= 0) {
    const scaled = d << BigInt(e);
    return n < scaled ? -1 : n > scaled ? 1 : 0;
  }
  const shifted = n << BigInt(-e); // n * 2 ** (-e)
  return shifted < d ? -1 : shifted > d ? 1 : 0;
}

// Round the exact rational n/d (d a positive power of two) to the nearest
// IEEE-754 double, ties to even.
function roundRationalToDouble(numerator, denominator) {
  if (numerator === ZERO) return 0;
  const negative = numerator < ZERO;
  if (negative) numerator = -numerator;

  // e = floor(log2(numerator / denominator)).
  let e = bitLength(numerator) - bitLength(denominator);
  while (compareScaled(numerator, denominator, e) < 0) --e;
  while (compareScaled(numerator, denominator, e + 1) >= 0) ++e;

  // denominator = 2 ** k.
  const k = bitLength(denominator) - 1;
  let bits;

  if (e < -1022) {
    // Subnormal grid spacing is 2 ** -1074: M = round(q / 2 ** -1074).
    const l = k - 1074;
    let mantissa;
    if (l >= 0) {
      const divisor = ONE << BigInt(l);
      const quotient = numerator / divisor;
      const remainder = numerator % divisor;
      mantissa = quotient;
      const twiceRemainder = remainder * BigInt(2);
      if (twiceRemainder > divisor || (twiceRemainder === divisor && (mantissa & ONE))) {
        mantissa += ONE;
      }
    } else {
      mantissa = numerator << BigInt(-l);
    }
    if (mantissa >= IMPLICIT_BIT) {
      // Rounding reached the smallest normal number.
      bits = (negative ? SIGN_BIT : ZERO) | (ONE << BigInt(52)) | (mantissa - IMPLICIT_BIT);
    } else {
      bits = (negative ? SIGN_BIT : ZERO) | mantissa;
    }
  } else {
    // Normal grid spacing is 2 ** (e - 52): M = round(q / 2 ** (e - 52)).
    const l = k + (e - 52);
    let mantissa;
    if (l >= 0) {
      const divisor = ONE << BigInt(l);
      const quotient = numerator / divisor;
      const remainder = numerator % divisor;
      mantissa = quotient;
      const twiceRemainder = remainder * BigInt(2);
      if (twiceRemainder > divisor || (twiceRemainder === divisor && (mantissa & ONE))) {
        mantissa += ONE;
      }
    } else {
      mantissa = numerator << BigInt(-l);
    }
    if (mantissa === (IMPLICIT_BIT << ONE)) {
      // Rounding overflowed the significand; normalize the binade.
      mantissa = IMPLICIT_BIT;
      ++e;
    }
    const exponentField = e + 1023;
    if (exponentField >= Number(EXPONENT_MASK)) {
      return bitsToDouble((negative ? SIGN_BIT : ZERO) | (EXPONENT_MASK << BigInt(52)));
    }
    bits = (negative ? SIGN_BIT : ZERO)
      | (BigInt(exponentField) << BigInt(52))
      | (mantissa - IMPLICIT_BIT);
  }

  return bitsToDouble(bits);
}

// Exact evaluation of value0 + (value1 - value0) * t followed by a single
// correctly-rounded conversion.
function interpolateExact(value0, value1, t) {
  const a = rationalOfDouble(value0);
  const b = rationalOfDouble(value1);
  const w = rationalOfDouble(t);
  const result = addRational(a, mulRational(subRational(b, a), w));
  return roundRationalToDouble(result.n, result.d);
}

export default function interpolate(value0, value1, t) {
  if (Number.isFinite(value0) && Number.isFinite(value1)) {
    return interpolateExact(value0, value1, t);
  }
  return value0 + (value1 - value0) * t;
}
