import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import '../core/i18n.dart';
import '../core/service_area.dart';

TileLayer osmTiles() => TileLayer(
      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      userAgentPackageName: 'ly.lostfound.lost_found',
    );

/// Returns the device position, asking for permission if needed. Null if unavailable.
Future<LatLng?> currentPosition() async {
  if (!await Geolocator.isLocationServiceEnabled()) return null;
  var perm = await Geolocator.checkPermission();
  if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
  if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) return null;
  final p = await Geolocator.getCurrentPosition(
    locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)),
  );
  return LatLng(p.latitude, p.longitude);
}

/// Full-screen map: tap to place the pin, or use GPS.
class LocationPickerScreen extends StatefulWidget {
  const LocationPickerScreen({super.key, this.initial});
  final LatLng? initial;
  @override
  State<LocationPickerScreen> createState() => _LocationPickerScreenState();
}

class _LocationPickerScreenState extends State<LocationPickerScreen> {
  final _map = MapController();
  LatLng? _point;
  bool _locating = false;

  @override
  void initState() {
    super.initState();
    _point = widget.initial;
  }

  void _outsideArea() {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(context.tr('The app currently works in Tripoli only. Choose a location in Tripoli.'))));
  }

  /// Places the pin only inside the service area (Tripoli).
  void _place(LatLng p) {
    if (!inServiceArea(p)) return _outsideArea();
    setState(() => _point = p);
  }

  Future<void> _useGps() async {
    setState(() => _locating = true);
    try {
      final p = await currentPosition();
      if (p == null) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(context.tr('Location unavailable. Tap the map instead.'))));
        }
        return;
      }
      if (!mounted) return;
      if (!inServiceArea(p)) return _outsideArea();
      setState(() => _point = p);
      _map.move(p, 16);
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Choose location')), actions: [
        TextButton(
          onPressed: _point == null ? null : () => Navigator.pop(context, _point),
          child: Text(context.tr('Done')),
        ),
      ]),
      body: Stack(children: [
        FlutterMap(
          mapController: _map,
          options: MapOptions(
            initialCenter: widget.initial ?? serviceCenter,
            initialZoom: widget.initial == null ? 12 : 16,
            minZoom: 9,
            cameraConstraint: CameraConstraint.containCenter(bounds: serviceBounds),
            onTap: (_, p) => _place(p),
          ),
          children: [
            osmTiles(),
            if (_point != null)
              MarkerLayer(markers: [
                Marker(
                  point: _point!,
                  width: 40,
                  height: 40,
                  alignment: Alignment.topCenter,
                  child: const Icon(Icons.location_on, size: 40, color: Colors.red),
                ),
              ]),
            const RichAttributionWidget(attributions: [TextSourceAttribution('OpenStreetMap contributors')]),
          ],
        ),
        Positioned(
          left: 16,
          right: 16,
          top: 12,
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Text(context.tr(_point == null ? 'Tap the map where the item was lost / found.' : 'Pin placed. Tap again to move it.')),
            ),
          ),
        ),
      ]),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _locating ? null : _useGps,
        icon: _locating ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.my_location),
        label: Text(context.tr('Use my location')),
      ),
    );
  }
}
