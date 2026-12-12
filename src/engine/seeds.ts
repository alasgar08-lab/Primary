// Seed lists as typed by people: "1, 2, 3", "1-30", "1-10, 15, 20-22". Unique, in the order given.
export function parseSeeds(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(-?\d+)\s*(?:-|–|\.\.)\s*(-?\d+)$/.exec(part);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]), step = a <= b ? 1 : -1;
      if (Math.abs(b - a) > 10000) continue; // a typo, not a seed list
      for (let s = a; step > 0 ? s <= b : s >= b; s += step) out.push(s);
    } else if (/^-?\d+$/.test(part)) out.push(Number(part));
  }
  return [...new Set(out)];
}
