import max from "./max.js";
import maxIndex from "./maxIndex.js";
import min from "./min.js";
import minIndex from "./minIndex.js";
import quickselect from "./quickselect.js";
import number, {numbers} from "./number.js";
import {ascendingDefined} from "./sort.js";
import greatest from "./greatest.js";

export default function quantile(values, p, valueof) {
  values = Float64Array.from(numbers(values, valueof));
  if (!(n = values.length) || isNaN(p = +p)) return;
  if (p <= 0 || n < 2) return min(values);
  if (p >= 1) return max(values);
  var n,
      i = (n - 1) * p,
      i0 = Math.floor(i),
      value0 = max(quickselect(values, i0).subarray(0, i0 + 1)),
      value1 = min(values.subarray(i0 + 1));
  return value0 + (value1 - value0) * (i - i0);
}

export function quantileSorted(values, p, valueof = number) {
  if (!(n = values.length) || isNaN(p = +p)) return;
  if (p <= 0 || n < 2) return +valueof(values[0], 0, values);
  if (p >= 1) return +valueof(values[n - 1], n - 1, values);
  var n,
      i = (n - 1) * p,
      i0 = Math.floor(i),
      value0 = +valueof(values[i0], i0, values),
      value1 = +valueof(values[i0 + 1], i0 + 1, values);
  return value0 + (value1 - value0) * (i - i0);
}

export function quantileIndex(values, p, valueof = number) {
  if (isNaN(p = +p)) return;
  // Traverse values exactly once. numbers stays aligned with the original
  // positions (a NaN entry marks a missing or non-numeric observation), while
  // count is the number of valid observations; ranks are computed over those
  // valid observations only, so missing items never shift them. The accessor
  // still receives the observation's original position, and values itself is
  // never sorted or modified.
  const numbers = [];
  const index = [];
  let position = -1;
  let count = 0;
  for (const value of values) {
    ++position;
    const numberValue = number(valueof(value, position, values));
    numbers.push(numberValue);
    index.push(position);
    if (numberValue >= numberValue) ++count;
  }
  if (!count) return -1;
  if (p <= 0) return minIndex(numbers);
  if (p >= 1) return maxIndex(numbers);
  const j = numbers.length - 1;
  const k = Math.floor((count - 1) * p);
  quickselect(index, k, 0, j, (i, j) => ascendingDefined(numbers[i], numbers[j]));
  const anchor = greatest(index.slice(0, k + 1), (i) => numbers[i]);
  return anchor >= 0 ? anchor : -1;
}
