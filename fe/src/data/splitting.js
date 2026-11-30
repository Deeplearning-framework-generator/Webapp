export const SPLIT_KEYS = ["train", "val", "test"];

// Seeded random numbers: the same seed always gives the same split.
function seededRandom(seed) {
  return function () {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// How many files each split gets out of n.
// e.g. n = 6 at 80/10/10 -> { train: 4, val: 1, test: 1 }
function splitSizes(n, percents) {
  const pct = Object.fromEntries(SPLIT_KEYS.map((k) => [k, Math.max(0, Number(percents[k]) || 0)]));
  const total = SPLIT_KEYS.reduce((s, k) => s + pct[k], 0) || 1;
  const exact = Object.fromEntries(SPLIT_KEYS.map((k) => [k, (n * pct[k]) / total]));
  const sizes = Object.fromEntries(SPLIT_KEYS.map((k) => [k, Math.floor(exact[k])]));

  // 1. Files lost to rounding down go to the splits with the biggest leftover fraction.
  let left = n - SPLIT_KEYS.reduce((s, k) => s + sizes[k], 0);
  const byRemainder = [...SPLIT_KEYS].sort((a, b) => exact[b] - sizes[b] - (exact[a] - sizes[a]));
  for (const k of byRemainder) {
    if (left === 0) break;
    if (pct[k] > 0) {
      sizes[k]++;
      left--;
    }
  }

  // 2. Every split above 0% gets at least 1 file, taken from the biggest split.
  for (const k of SPLIT_KEYS) {
    if (pct[k] > 0 && sizes[k] === 0) {
      const biggest = SPLIT_KEYS.reduce((a, b) => (sizes[b] > sizes[a] ? b : a));
      if (sizes[biggest] > 1) {
        sizes[biggest]--;
        sizes[k]++;
      }
    }
  }
  return sizes;
}

// Splits each label separately, so every class keeps the same proportions in every split.
// percents = { train: 70, val: 15, test: 15 }; set val or test to 0 to skip that split.
export function assignSplits(files, labelOf, percents, seed) {
  const random = seededRandom(seed);

  const groups = new Map(); // label -> files
  for (const file of files) {
    const label = labelOf(file);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(file);
  }

  const manifest = [];
  for (const [label, group] of groups) {
    const shuffled = shuffle(group, random);
    const { val: nVal, test: nTest } = splitSizes(shuffled.length, percents);
    shuffled.forEach((file, i) => {
      const split = i < nVal ? "val" : i < nVal + nTest ? "test" : "train";
      manifest.push({ file, path: file.webkitRelativePath || file.name, label, split });
    });
  }
  return manifest;
}
