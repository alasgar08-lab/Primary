import { describe, expect, it } from 'vitest';
import { splitDuration } from './format';

describe('duration split', () => {
  it('uses the working day length, not 24 h', () => {
    // 9 h working day = 540 min: 3639 = 6 × 540 + 399 → 6 d 6 h 39 min
    expect(splitDuration(3639, 540)).toEqual({ d: 6, h: 6, m: 39 });
    // 8 h day
    expect(splitDuration(3639, 480)).toEqual({ d: 7, h: 4, m: 39 });
    expect(splitDuration(59.6, 540)).toEqual({ d: 0, h: 1, m: 0 });
    expect(splitDuration(0, 540)).toEqual({ d: 0, h: 0, m: 0 });
  });
});
