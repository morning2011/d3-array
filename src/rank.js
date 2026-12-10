import ascending from "./ascending.js";
import {ascendingDefined, compareDefined} from "./sort.js";

// Tie strategies. The historical default is the "low" (competition) strategy:
// every member of a tie group receives the zero-based position of the group's
// first occupied slot, so the following group skips the occupied positions.
const TIES_COMPETITION = "competition";
// The fractional (average / mid-rank) strategy: every member of a tie group
// receives the mean of the zero-based positions occupied by the group,
// i.e. start + (count - 1) / 2. The sum of the returned ranks then equals the
// sum of the occupied positions (n * (n - 1) / 2 for n observations).
const TIES_AVERAGE = "average";

const COMPETITION_KEYS = new Set([
  "competition", "competitive", "low", "min", "minimum", "standard", "usual", "default"
]);

const AVERAGE_KEYS = new Set([
  "average", "avg", "mean", "arithmeticaverage",
  "fractional", "fraction", "fractionalrank", "fractionalranking", "fractionranks",
  "mid", "midrank", "midranks", "midranked", "midpoint", "midpointrank",
  "averagerank", "averageranks", "meanrank", "meanranks"
]);

function normalizeTies(mode) {
  if (mode === undefined || mode === null) return TIES_COMPETITION;
  if (typeof mode === "boolean") return mode ? TIES_AVERAGE : TIES_COMPETITION;
  const key = String(mode).toLowerCase().replace(/[^a-z]/g, "");
  if (AVERAGE_KEYS.has(key)) return TIES_AVERAGE;
  if (COMPETITION_KEYS.has(key)) return TIES_COMPETITION;
  throw new TypeError("rank: unknown ties strategy " + JSON.stringify(mode) + '; expected "competition" or "average"');
}

function firstDefined() {
  for (let i = 0; i < arguments.length; ++i) {
    if (arguments[i] !== undefined && arguments[i] !== null) return arguments[i];
  }
  return null;
}

// Normalizes the optional options argument (or a mode shorthand) into
// {mode, frequency, accessor}. Accepts the various spellings used across
// statistics libraries while keeping the documented d3-style object API
// canonical.
function normalizeOptions(input) {
  if (input === undefined || input === null) return {mode: null, frequency: null, accessor: null};
  if (typeof input === "boolean" || typeof input === "string") {
    return {mode: normalizeTies(input), frequency: null, accessor: null};
  }
  if (typeof input === "function") return {mode: null, frequency: null, accessor: null};
  if (typeof input !== "object") {
    throw new TypeError("rank: options must be an object, a ties strategy string, or a boolean");
  }

  const rawMode = firstDefined(
    input.ties, input.tie, input.mode, input.method, input.strategy,
    input.tieMethod, input.tiesMethod, input.tieStrategy, input.tiesStrategy,
    input.ranking, input.rank, input.rankMethod, input.rankMode, input.rankType,
    input.kind, input.type
  );

  let mode = rawMode === null ? null : normalizeTies(rawMode);
  if (mode === null) {
    if (input.fractional === true || input.fractionalRank === true
        || input.average === true || input.mean === true
        || input.midrank === true || input.midRank === true || input.mid === true) {
      mode = TIES_AVERAGE;
    } else if (input.competition === true || input.low === true || input.min === true) {
      mode = TIES_COMPETITION;
    }
  }

  const frequency = firstDefined(
    input.frequency, input.freq, input.frequencies, input.frequencyOf,
    input.frequencyAccessor, input.frequencyKey, input.freqKey,
    input.count, input.counts, input.countOf, input.countAccessor, input.countKey,
    input.weight, input.weights, input.weightOf, input.weightAccessor, input.weightKey,
    input.multiplicity, input.multiplicities
  );

  // An accessor nested inside the options object: rank(values, {valueof, ties}).
  const accessor = typeof input.valueof === "function" ? input.valueof
    : typeof input.accessor === "function" ? input.accessor
    : typeof input.valueAccessor === "function" ? input.valueAccessor
    : null;

  return {mode, frequency, accessor};
}

// A resolved frequency specification describes how each compressed table row
// yields its integer multiplicity:
//   {kind: "pairs"}     rows are [value, count] pairs
//   {kind: "key", key}  row[key] is the count
//   {kind: "accessor", fn} fn(row, index, rows) returns the count
//   {kind: "array", counts} counts[index] is the count
//   {kind: "spec", count, value} object rows with configurable keys/accessors
function resolveFrequency(spec) {
  if (spec === null || spec === undefined || spec === false) return null;
  if (spec === true) return {kind: "pairs"};
  if (typeof spec === "function") return {kind: "accessor", fn: spec};
  if (typeof spec === "string") return {kind: "key", key: spec};
  if (Array.isArray(spec) || ArrayBuffer.isView(spec)) return {kind: "array", counts: spec};
  if (typeof spec === "object") {
    return {
      kind: "spec",
      count: firstDefined(spec.count, spec.counts, spec.countOf, spec.countKey, spec.countkey, spec.frequency),
      value: firstDefined(spec.value, spec.valueKey, spec.valuekey, spec.valueAccessor)
    };
  }
  return null;
}

function pairCount(row) {
  if (row === null || row === undefined) return NaN;
  if (Array.isArray(row)) return row[1];
  if (typeof row === "object") {
    if (row.count !== undefined) return row.count;
    if (row.frequency !== undefined) return row.frequency;
    if (row.freq !== undefined) return row.freq;
    if (row.n !== undefined) return row.n;
  }
  return undefined;
}

function pairValue(row) {
  if (row === null || row === undefined) return row;
  if (Array.isArray(row)) return row[0];
  if (typeof row === "object" && "value" in row) return row.value;
  return row;
}

function frequencyCount(row, index, rows, freq) {
  if (!freq) return 1;
  if (freq.kind === "pairs") {
    const c = pairCount(row);
    return c === undefined ? NaN : c;
  }
  if (freq.kind === "key") {
    return row === null || row === undefined ? NaN : row[freq.key];
  }
  if (freq.kind === "accessor") return freq.fn(row, index, rows);
  if (freq.kind === "array") return freq.counts[index];
  if (freq.kind === "spec") {
    const count = freq.count;
    if (typeof count === "function") return count(row, index, rows);
    if (typeof count === "string") return row === null || row === undefined ? NaN : row[count];
    if (typeof count === "number") return count;
    return row === null || row === undefined ? NaN : row.count;
  }
  return 1;
}

function frequencyValue(row, freq) {
  if (!freq) return row;
  if (freq.kind === "pairs") return pairValue(row);
  if (freq.kind === "key") {
    if (row !== null && typeof row === "object") {
      if ("value" in row) return row.value;
      if (Array.isArray(row)) return row[0];
    }
    return row;
  }
  if (freq.kind === "spec") {
    const value = freq.value;
    if (typeof value === "function") return value(row);
    if (typeof value === "string") return row === null || row === undefined ? row : row[value];
    if (value === null && row !== null && typeof row === "object") {
      if ("value" in row) return row.value;
      if (Array.isArray(row)) return row[0];
    }
    return row;
  }
  return row;
}

// The original zero-based competition ranking, kept verbatim for the classic
// rank(values) / rank(values, valueof) call shapes so that every historical
// behavior (including the Safari 14 index-sort chaining workaround and the
// exact NaN / comparator handling) is preserved.
function rankClassic(values, valueof) {
  if (typeof values[Symbol.iterator] !== "function") throw new TypeError("values is not iterable");
  let V = Array.from(values);
  const R = new Float64Array(V.length);
  if (valueof.length !== 2) V = V.map(valueof), valueof = ascending;
  const compareIndex = (i, j) => valueof(V[i], V[j]);
  let k, r;
  values = Uint32Array.from(V, (_, i) => i);
  // Risky chaining due to Safari 14 https://github.com/d3/d3-array/issues/123
  values.sort(valueof === ascending ? (i, j) => ascendingDefined(V[i], V[j]) : compareDefined(compareIndex));
  values.forEach((j, i) => {
      const c = compareIndex(j, k === undefined ? j : k);
      if (c >= 0) {
        if (k === undefined || c > 0) k = j, r = i;
        R[j] = r;
      } else {
        R[j] = NaN;
      }
    });
  return R;
}

// Shared engine for the optional tie mode and compressed frequency tables.
// Storage is O(number of input rows): only the row values, row indices and the
// output array are materialized; frequency multiplicities are carried as
// weights and never expanded into one slot per observation.
function rankEnhanced(values, valueof, mode, freq) {
  const rows = Array.from(values);
  const n = rows.length;
  const R = new Float64Array(n);

  let weights = null;
  if (freq) {
    weights = new Float64Array(n);
    for (let i = 0; i < n; ++i) {
      const c = frequencyCount(rows[i], i, rows, freq);
      weights[i] = typeof c === "number" ? c : Number(c);
    }
  }
  const weightOf = (i) => (weights ? weights[i] : 1);

  if (typeof valueof !== "function") valueof = ascending;

  let V;
  let compareIndex;
  let useDefinedAscendingSort;

  if (valueof.length !== 2) {
    // The valueof callback is an accessor (the historical arity heuristic:
    // only a function declaring two parameters is treated as a comparator).
    V = rows.map(valueof);
    compareIndex = (i, j) => ascending(V[i], V[j]);
    useDefinedAscendingSort = true;
  } else if (valueof === ascending) {
    // Default ordering over the (possibly frequency-unpacked) row values.
    V = freq ? rows.map(row => frequencyValue(row, freq)) : rows;
    compareIndex = (i, j) => ascending(V[i], V[j]);
    useDefinedAscendingSort = true;
  } else {
    // A user-supplied comparator receives the original rows, exactly as in
    // the classic implementation.
    V = rows;
    compareIndex = (i, j) => valueof(V[i], V[j]);
    useDefinedAscendingSort = false;
  }

  const order = Uint32Array.from(V, (_, i) => i);
  order.sort(useDefinedAscendingSort
    ? (i, j) => ascendingDefined(V[i], V[j])
    : compareDefined(compareIndex));

  // Walk the sorted rows and group equal values. For plain observations the
  // group's positions are the sorted slot indices (the same index the classic
  // loop records as `r`); for compressed frequency tables positions are
  // weighted occupied slots tracked by `cursor` (the total multiplicity of
  // already finalized groups).
  let cursor = 0;
  let open = false;
  let representative = -1;
  let groupStart = 0;
  let groupWeight = 0;
  let members = [];

  const flushGroup = () => {
    if (members.length === 0) return;
    const rank = mode === TIES_AVERAGE
      ? groupStart + (groupWeight - 1) / 2
      : groupStart;
    for (let i = 0; i < members.length; ++i) R[members[i]] = rank;
    cursor += groupWeight;
    members = [];
  };

  for (let p = 0; p < order.length; ++p) {
    const j = order[p];
    const c = open ? compareIndex(j, representative) : compareIndex(j, j);
    const w = weightOf(j);
    const countable = !weights || (Number.isFinite(w) && w > 0);

    if (c === 0 && countable) {
      if (!open) {
        open = true;
        representative = j;
        groupStart = weights ? cursor : p;
        groupWeight = 0;
      }
      members.push(j);
      groupWeight += w;
    } else if (c > 0 && countable) {
      flushGroup();
      open = true;
      representative = j;
      groupStart = weights ? cursor : p;
      groupWeight = w;
      members = [j];
    } else {
      // Incomparable / missing observations (and non-positive frequency
      // rows) keep the historical NaN rank and never shift positions.
      R[j] = NaN;
    }
  }
  flushGroup();

  return R;
}

/**
 * Returns the zero-based rank of each value in *values*, in the original
 * order. By default tied values receive the competition ("low") rank: the
 * first position occupied by their tie group, matching d3-array's historical
 * behavior.
 *
 * The optional *options* argument selects the tie strategy:
 *
 * - `rank(values, valueof, {ties: "average"})` assigns every tied observation
 *   the average of the zero-based positions its group occupies (fractional
 *   ranks). `"fractional"`, `"mean"` and `"midrank"` are accepted as aliases;
 *   `{fractional: true}` and a bare `true` third argument do the same.
 *
 * A compressed integer frequency table can be ranked without expanding it:
 * pass `{frequency: true}` for `[value, count]` rows, `{frequency: "countKey"}`
 * for object rows, a count accessor `(row, i, rows) => count`, a parallel
 * array of counts, or an options object. Each table row receives the common
 * average rank of its value group, and the result has one entry per input
 * row. Weighted by the integer frequencies, the ranks sum to
 * `total * (total - 1) / 2`, exactly as for the expanded observations.
 *
 * The second argument remains either a value accessor (one declared
 * parameter) or a comparator (two declared parameters); missing and
 * non-orderable values are ranked `NaN` as before. The options may also be
 * supplied as the second argument, e.g. `rank(rows, {ties: "average"})`.
 */
export function rank(values, valueof = ascending, options, frequency) {
  const iterable = values !== null && typeof values !== "undefined"
    && typeof values[Symbol.iterator] === "function";

  // A plain {value: integerFrequency} map is an unambiguous compressed
  // frequency table in the options form; convert it to [value, count] rows.
  let objectTable = false;
  if (!iterable) {
    const optionsForm = typeof valueof !== "function" || options !== undefined || frequency !== undefined;
    if (optionsForm && values !== null && typeof values === "object" && !Array.isArray(values)) {
      values = Object.entries(values);
      objectTable = true;
    } else {
      throw new TypeError("values is not iterable");
    }
  }

  // Classic call shape with no mode/options: use the untouched implementation.
  if (typeof valueof === "function" && options === undefined && frequency === undefined && !objectTable) {
    return rankClassic(values, valueof);
  }

  let accessor;
  let mode = TIES_COMPETITION;
  let freqSpec = null;

  const frequencyLike = (x) => Array.isArray(x) || ArrayBuffer.isView(x) || typeof x === "function";

  if (typeof valueof === "function") {
    accessor = valueof;
    if (options !== undefined) {
      if (frequencyLike(options) && typeof options !== "string" && typeof options !== "boolean") {
        // Raw frequency specification in the third position:
        // rank(values, valueof, countAccessor | countsArray).
        freqSpec = resolveFrequency(options);
      } else {
        const o = normalizeOptions(options);
        if (o.mode) mode = o.mode;
        freqSpec = resolveFrequency(o.frequency);
        if (!accessor && o.accessor) accessor = o.accessor;
      }
    }
  } else if (frequencyLike(valueof)) {
    // Parallel integer frequencies as the second argument: rank(values, counts).
    freqSpec = resolveFrequency(valueof);
    accessor = ascending;
    if (options !== undefined) {
      if (frequencyLike(options)) {
        freqSpec = resolveFrequency(options);
      } else {
        const o2 = normalizeOptions(options);
        if (o2.mode) mode = o2.mode;
        if (o2.frequency !== null) freqSpec = resolveFrequency(o2.frequency);
        if (o2.accessor) accessor = o2.accessor;
      }
    }
  } else {
    // New-style second argument: options object, ties string, or boolean.
    const o = normalizeOptions(valueof);
    if (o.mode) mode = o.mode;
    freqSpec = resolveFrequency(o.frequency);
    accessor = o.accessor || ascending;
    if (options !== undefined) {
      const o2 = normalizeOptions(options);
      if (o2.mode) mode = o2.mode;
      if (!freqSpec) freqSpec = resolveFrequency(o2.frequency);
      if (accessor === ascending && o2.accessor) accessor = o2.accessor;
    }
  }

  // Object frequency maps become pair rows; pair counting is then implicit.
  if (objectTable && !freqSpec) freqSpec = {kind: "pairs"};

  // An explicit fourth positional argument is the frequency specification,
  // e.g. rank(rows, valueof, "average", countAccessor).
  if (frequency !== undefined) {
    freqSpec = resolveFrequency(frequency);
  }

  // Competition ranking on ordinary observations is the historical algorithm
  // itself, so even exotic comparator behavior is preserved exactly.
  if (mode === TIES_COMPETITION && !freqSpec) {
    return rankClassic(values, accessor);
  }

  return rankEnhanced(values, accessor, mode, freqSpec);
}

export default rank;

/**
 * Fractional (average / mid-rank) version of {@link rank}: every tied group
 * receives the mean of the zero-based positions it occupies. Accepts the same
 * value accessor / comparator and frequency-table options as `rank`.
 */
export function rankAverage(values, valueof = ascending, options) {
  if (options === undefined) return rank(values, valueof, {ties: TIES_AVERAGE});
  if (typeof options === "object" && options !== null && typeof options !== "function") {
    const opts = {};
    for (const key of Object.keys(options)) opts[key] = options[key];
    opts.ties = TIES_AVERAGE;
    return rank(values, valueof, opts);
  }
  return rank(values, valueof, options);
}

// Descriptive alias matching the "fractional rank" terminology.
export const rankFractional = rankAverage;

/**
 * Ranks a compressed integer frequency table (rows of `[value, count]`
 * pairs by default) with fractional average ranks, without expanding the
 * multiplicities. The returned Float64Array has one common average rank per
 * input row, aligned with the table's original row order.
 *
 * Also accepts `rankFrequency(rows, valueof, frequencyof)` in d3 style, or
 * `rankFrequency(rows, options)` where options may include `valueof`,
 * `frequency` and `ties`.
 */
export function rankFrequency(table, valueof, frequencyof) {
  if (valueof !== undefined && typeof valueof === "object" && valueof !== null && typeof valueof !== "function") {
    const o = valueof;
    const vo = typeof o.valueof === "function" ? o.valueof
      : typeof o.value === "function" ? o.value : ascending;
    const opts = {};
    for (const key of Object.keys(o)) opts[key] = o[key];
    opts.ties = o.ties || TIES_AVERAGE;
    return rank(table, vo, opts);
  }
  if (frequencyof !== undefined) {
    return rank(table, valueof === undefined ? ascending : valueof, {ties: TIES_AVERAGE}, frequencyof);
  }
  if (typeof valueof === "function") {
    // d3 convention: the second argument is the value accessor/comparator;
    // the table is assumed to be [value, count] pairs.
    return rank(table, valueof, {ties: TIES_AVERAGE, frequency: true});
  }
  if (typeof valueof === "string" || typeof valueof === "boolean"
      || Array.isArray(valueof) || ArrayBuffer.isView(valueof)) {
    return rank(table, ascending, {ties: TIES_AVERAGE, frequency: valueof});
  }
  return rank(table, ascending, {ties: TIES_AVERAGE, frequency: true});
}

export const rankFrequencies = rankFrequency;
export const rankByFrequency = rankFrequency;
export const rankWeighted = rankFrequency;
export const frequencyRank = rankFrequency;
export const rankFreq = rankFrequency;
export const rankCounts = rankFrequency;
export const rankTable = rankFrequency;

// Additional descriptive aliases for the fractional (average) mode.
export const fractionalRank = rankAverage;
export const averageRank = rankAverage;
export const rankMean = rankAverage;
export const midRank = rankAverage;
