import { describe, expect, it } from 'vitest';
import { nearestArea, statsByArea, TRIPOLI_AREAS } from '../src/lib/tripoliAreas.js';
import { inServiceArea } from '../src/lib/serviceArea.js';

describe('Tripoli areas', () => {
  it('every area centre lies inside the service area', () => {
    for (const a of TRIPOLI_AREAS) expect(inServiceArea(a)).toBe(true);
  });
  it('a point is placed in the nearest area', () => {
    expect(nearestArea({ lat: 32.8941, lng: 13.2091 })?.slug).toBe('dahmani');
    expect(nearestArea({ lat: 32.831, lng: 13.012 })?.slug).toBe('janzour');
    expect(nearestArea({ lat: null, lng: null })).toBeNull();
  });
  it('counts lost and found per area, most first', () => {
    const s = statsByArea([
      { type: 'lost', lat: 32.8941, lng: 13.2091 },
      { type: 'found', lat: 32.8898, lng: 13.2089 },
      { type: 'lost', lat: 32.831, lng: 13.012 },
      { type: 'found', lat: null, lng: null },
    ]);
    expect(s[0]).toMatchObject({ area: 'dahmani', count: 2, lost: 1, found: 1 });
    expect(s.map((x) => x.area).sort()).toEqual(['dahmani', 'janzour', 'unknown']);
  });
});
