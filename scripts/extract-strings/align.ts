/**
 * Lines up the strings of two builds of the executable, e.g. a translated
 * edition against the English one.
 *
 * Both builds come from the same source, so the compiler lays out their
 * string literals in the same order. File names, cheat codes, debug lines,
 * the county names and other untranslated strings are identical in both and
 * anchor the alignment: the longest common subsequence of the two lists.
 * Between two anchors, a stretch with as many strings on both sides is paired
 * one to one (the translations of each other).
 *
 * Positional pairing alone can slip by a string where two messages meet: if
 * one message lost a fragment and the next one gained one, the stretch
 * between two county lists has the same count on both sides but is shifted.
 * Message titles and other repeated strings pin it down first. A text that
 * occurs in exactly the same stretches as a text of the other build (say
 * "Scouts reporting!" and "Verkenners doen verslag!", once in each of the
 * same four stretches) is its translation. When several texts share those
 * stretches they are matched by their order within the stretch.
 *
 * A stretch with different counts, where the translator split some lines in
 * two, is narrowed down by its repeated strings: "In progress" occurs as often
 * in the English tooltips as "In uitvoering" in the Dutch ones, at the same
 * relative places. Such a pair (matched by their order when several texts
 * repeat equally often, or else when it is the only pair that fits) anchors
 * the stretch the same way, and the smaller stretches between its
 * occurrences are paired or narrowed again. What remains uneven stays
 * unpaired: which fragment matches which is not knowable from the layout.
 */

/** How a string of the other build relates to the reference build. */
export interface Alignment {
  /** For every string of the other build, the index of its reference counterpart, or -1. */
  toReference: Int32Array;
  /** For every reference string, the index of its counterpart in the other build, or -1. */
  fromReference: Int32Array;
}

/** The longest common subsequence of `a` and `b`, as index pairs in order. */
export function commonSubsequence(
  a: readonly string[],
  b: readonly string[]
): [number, number][] {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  // dp[i * w + j]: LCS length of a[i..] and b[j..].
  const dp = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] =
        a[i] === b[j]
          ? dp[(i + 1) * w + j + 1] + 1
          : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j] && dp[i * w + j] === dp[(i + 1) * w + j + 1] + 1) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

/**
 * How far apart (as a fraction of the stretch) the k-th occurrences of a
 * repeated pair may lie. A translator who splits a few lines shifts the
 * rest of a stretch by about as many strings.
 */
const REPEAT_TOLERANCE = 0.15;

type Pair = (r: number, o: number) => void;

/** Indices of every text within [from, to). */
function occurrences(
  list: readonly string[],
  from: number,
  to: number
): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (let i = from; i < to; i++) {
    const s = out.get(list[i]);
    if (s) s.push(i);
    else out.set(list[i], [i]);
  }
  return out;
}

/** The longest run of `pairs` (sorted by their first index) whose second indices increase. */
function increasing(pairs: [number, number][]): [number, number][] {
  const best: number[] = [];
  const prev: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    best[i] = 1;
    prev[i] = -1;
    for (let j = 0; j < i; j++) {
      if (pairs[j][1] < pairs[i][1] && best[j] + 1 > best[i]) {
        best[i] = best[j] + 1;
        prev[i] = j;
      }
    }
  }
  let end = best.indexOf(Math.max(0, ...best));
  const out: [number, number][] = [];
  for (; end >= 0; end = prev[end]) out.unshift(pairs[end]);
  return out;
}

/**
 * Pairs the occurrences of the repeated strings of an uneven stretch (see the
 * file comment): a reference text and an other text match when they occur
 * equally often, at least twice, each k-th occurrence at about the same
 * relative place, and neither fits any other text.
 */
function repeatedAnchors(
  reference: readonly string[],
  other: readonly string[],
  [r0, r1]: [number, number],
  [o0, o1]: [number, number]
): [number, number][] {
  const rel = (i: number, a: number, b: number) => (i - a + 0.5) / (b - a);
  const rs = [...occurrences(reference, r0, r1)].filter(
    ([, at]) => at.length >= 2
  );
  const os = [...occurrences(other, o0, o1)].filter(([, at]) => at.length >= 2);
  /** Summed distance of the k-th occurrences, or Infinity when they do not fit. */
  const cost = (ra: number[], oa: number[]) => {
    if (ra.length !== oa.length) return Infinity;
    let sum = 0;
    for (let k = 0; k < ra.length; k++) {
      const d = Math.abs(rel(ra[k], r0, r1) - rel(oa[k], o0, o1));
      if (d > REPEAT_TOLERANCE) return Infinity;
      sum += d;
    }
    return sum;
  };
  const pairs: [number, number][] = [];
  const pairUp = (ra: number[], oa: number[]) =>
    ra.forEach((r, k) => pairs.push([r, oa[k]]));
  const done = new Set<number[]>();
  // Texts repeated equally often and always in the same order on each side
  // ("In progress" before "Click to cancel" every time) match by that order.
  for (const count of new Set(rs.map(([, at]) => at.length))) {
    const r = inOrder(rs.filter(([, at]) => at.length === count));
    const o = inOrder(os.filter(([, at]) => at.length === count));
    if (!r || !o || r.length !== o.length) continue;
    if (r.some((ra, j) => cost(ra, o[j]) === Infinity)) continue;
    r.forEach((ra, j) => {
      pairUp(ra, o[j]);
      done.add(ra).add(o[j]);
    });
  }
  // Any other repeated text matches the one text that fits it, if that fits no other.
  for (const [, ra] of rs) {
    if (done.has(ra)) continue;
    const match = os.filter(
      ([, oa]) => !done.has(oa) && cost(ra, oa) < Infinity
    );
    if (match.length !== 1) continue;
    const oa = match[0][1];
    if (
      rs.filter(([, x]) => !done.has(x) && cost(x, oa) < Infinity).length !== 1
    ) {
      continue;
    }
    pairUp(ra, oa);
  }
  return increasing(pairs.sort((a, b) => a[0] - b[0]));
}

/**
 * The occurrence lists of `texts` sorted by first occurrence, if every k-th
 * occurrence keeps that order; otherwise undefined.
 */
function inOrder(texts: [string, number[]][]): number[][] | undefined {
  const sorted = texts.map(([, at]) => at).sort((a, b) => a[0] - b[0]);
  const consistent = sorted.every(
    (at, j) => j === 0 || at.every((x, k) => sorted[j - 1][k] < x)
  );
  return consistent ? sorted : undefined;
}

/** Pairs the strings between consecutive anchors, narrowing uneven stretches by their repeats. */
function pairBetween(
  reference: readonly string[],
  other: readonly string[],
  anchors: [number, number][],
  [r0, r1]: [number, number],
  [o0, o1]: [number, number],
  pair: Pair
) {
  let r = r0;
  let o = o0;
  // A sentinel anchor past both ends closes the last stretch.
  for (const [ar, ao] of [...anchors, [r1, o1]]) {
    if (ar - r === ao - o) {
      for (let k = 0; k < ar - r; k++) pair(r + k, o + k);
    } else if (ar > r && ao > o) {
      const inner = repeatedAnchors(reference, other, [r, ar], [o, ao]);
      if (inner.length) {
        pairBetween(reference, other, inner, [r, ar], [o, ao], pair);
      }
    }
    if (ar < r1) pair(ar, ao);
    r = ar + 1;
    o = ao + 1;
  }
}

/**
 * Pairs of repeated texts that occur in exactly the same stretches between
 * `anchors` (see the file comment), as index pairs.
 */
export function sharedStretchPairs(
  reference: readonly string[],
  other: readonly string[],
  anchors: readonly [number, number][]
): [number, number][] {
  /** Per index: the stretch it lies in, or -1 for an anchor. */
  const stretches = (length: number, side: 0 | 1) => {
    const out = new Int32Array(length);
    let k = 0;
    let next = 0;
    for (let i = 0; i < length; i++) {
      if (next < anchors.length && anchors[next][side] === i) {
        out[i] = -1;
        next++;
        k++;
      } else {
        out[i] = k;
      }
    }
    return out;
  };
  /** Texts outside the anchors that repeat, by the stretches they occur in. */
  const classes = (list: readonly string[], side: 0 | 1) => {
    const stretch = stretches(list.length, side);
    const at = new Map<string, number[]>();
    list.forEach((t, i) => {
      if (stretch[i] < 0) return;
      const xs = at.get(t);
      if (xs) xs.push(i);
      else at.set(t, [i]);
    });
    const bySignature = new Map<string, number[][]>();
    for (const xs of at.values()) {
      if (xs.length < 2) continue;
      const signature = xs.map((i) => stretch[i]).join(',');
      // A text twice in one stretch has no single place in it.
      if (new Set(signature.split(',')).size !== xs.length) continue;
      const members = bySignature.get(signature);
      if (members) members.push(xs);
      else bySignature.set(signature, [xs]);
    }
    return bySignature;
  };
  const refClasses = classes(reference, 0);
  const otherClasses = classes(other, 1);
  const pairs: [number, number][] = [];
  for (const [signature, refMembers] of refClasses) {
    const otherMembers = otherClasses.get(signature);
    if (!otherMembers || otherMembers.length !== refMembers.length) continue;
    // Members ordered by their first occurrence; every occurrence must keep that order.
    const ordered = (members: number[][]) =>
      [...members].sort((a, b) => a[0] - b[0]);
    const consistent = (members: number[][]) =>
      members[0].every((_, k) =>
        members.every((m, j) => j === 0 || members[j - 1][k] < m[k])
      );
    const r = ordered(refMembers);
    const o = ordered(otherMembers);
    if (!consistent(r) || !consistent(o)) continue;
    r.forEach((xs, j) => xs.forEach((x, k) => pairs.push([x, o[j][k]])));
  }
  return pairs.sort((a, b) => a[0] - b[0]);
}

/** Aligns `other` against `reference` (see the file comment). */
export function alignStrings(
  reference: readonly string[],
  other: readonly string[]
): Alignment {
  const fromReference = new Int32Array(reference.length).fill(-1);
  const toReference = new Int32Array(other.length).fill(-1);
  const pair: Pair = (r, o) => {
    fromReference[r] = o;
    toReference[o] = r;
  };
  const common = commonSubsequence(reference, other);
  const anchors = increasing(
    [...common, ...sharedStretchPairs(reference, other, common)].sort(
      (a, b) => a[0] - b[0]
    )
  );
  pairBetween(
    reference,
    other,
    anchors,
    [0, reference.length],
    [0, other.length],
    pair
  );
  return { toReference, fromReference };
}
