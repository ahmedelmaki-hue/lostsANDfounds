/**
 * Service area. The first version of the platform covers Tripoli only: every
 * report is stored with this city, and a report's map location must lie within
 * SERVICE_RADIUS_KM of the city centre (Greater Tripoli, incl. Tajoura, Janzour
 * and the airport road). The mobile app uses the same values (service_area.dart).
 */
export const SERVICE_CITY = 'Tripoli';
export const SERVICE_CENTER = { lat: 32.8872, lng: 13.1913 } as const;
export const SERVICE_RADIUS_KM = 40;

/** Great-circle distance in kilometres. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function inServiceArea(p: { lat: number; lng: number }): boolean {
  return distanceKm(SERVICE_CENTER, p) <= SERVICE_RADIUS_KM;
}
