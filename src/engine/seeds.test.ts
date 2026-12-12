import { describe, expect, it } from 'vitest';
import { parseSeeds } from './seeds';

describe('seed lists', () => {
  it('reads ranges, lists and mixes', () => {
    expect(parseSeeds('1-30')).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(parseSeeds('1, 2, 5')).toEqual([1, 2, 5]);
    expect(parseSeeds('1-3, 7, 10–12')).toEqual([1, 2, 3, 7, 10, 11, 12]);
    expect(parseSeeds('30')).toEqual([30]);
    expect(parseSeeds('3, 3, 1-3')).toEqual([3, 1, 2]);
    expect(parseSeeds('abc')).toEqual([]);
  });
});
