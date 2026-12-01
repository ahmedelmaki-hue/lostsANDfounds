import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

/// Service area. The first version of the platform covers Tripoli only: every
/// report is stored with this city, and its map location must be within
/// [serviceRadiusKm] of the city centre (Greater Tripoli). The backend enforces
/// the same rule (backend/src/lib/serviceArea.ts).
const serviceCity = 'Tripoli';
const serviceCenter = LatLng(32.8872, 13.1913);
const serviceRadiusKm = 40.0;

bool inServiceArea(LatLng p) => const Distance().as(LengthUnit.Kilometer, serviceCenter, p) <= serviceRadiusKm;

/// Map panning is kept around Tripoli (a little wider than the service radius).
final serviceBounds = LatLngBounds(const LatLng(32.40, 12.60), const LatLng(33.30, 13.80));
