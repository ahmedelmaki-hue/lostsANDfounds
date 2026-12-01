import { describe, expect, it } from 'vitest';
import { distanceKm, inServiceArea, SERVICE_CENTER } from '../src/lib/serviceArea.js';

describe('service area (Tripoli only)', () => {
  it('accepts places across Greater Tripoli', () => {
    expect(inServiceArea(SERVICE_CENTER)).toBe(true);
    expect(inServiceArea({ lat: 32.8526, lng: 13.2223 })).toBe(true); // University of Tripoli
    expect(inServiceArea({ lat: 32.8811, lng: 13.3497 })).toBe(true); // Tajoura
    expect(inServiceArea({ lat: 32.8228, lng: 13.0118 })).toBe(true); // Janzour
    expect(inServiceArea({ lat: 32.6635, lng: 13.159 })).toBe(true); // Tripoli International Airport
  });

  it('rejects other cities', () => {
    expect(inServiceArea({ lat: 32.1167, lng: 20.0667 })).toBe(false); // Benghazi
    expect(inServiceArea({ lat: 32.3754, lng: 15.0925 })).toBe(false); // Misrata
    expect(inServiceArea({ lat: 32.7571, lng: 12.7276 })).toBe(false); // Zawiya
  });

  it('measures distance in kilometres', () => {
    // Tripoli -> Benghazi is about 650 km in a straight line.
    const km = distanceKm(SERVICE_CENTER, { lat: 32.1167, lng: 20.0667 });
    expect(km).toBeGreaterThan(600);
    expect(km).toBeLessThan(700);
  });
});
