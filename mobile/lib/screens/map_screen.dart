import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import '../widgets/location_picker.dart';
import 'report_detail_screen.dart';

/// Reports on an OpenStreetMap map. Loads the reports inside the visible area.
class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});
  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  final _map = MapController();
  List<Report> _reports = [];
  Report? _selected;
  Timer? _debounce;
  bool _loading = false;

  Future<void> _load() async {
    final b = _map.camera.visibleBounds;
    setState(() => _loading = true);
    try {
      final items = await ref.read(apiProvider).reports(bbox: '${b.south},${b.west},${b.north},${b.east}', limit: 200);
      if (mounted) setState(() => _reports = items.where((r) => r.hasLocation).toList());
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _onMove() {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 600), _load);
  }

  Future<void> _locate() async {
    final p = await currentPosition();
    if (p != null) _map.move(p, 14);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final lost = _reports.where((r) => r.isLost).length;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Map')), actions: [
        IconButton(onPressed: _locate, icon: const Icon(Icons.my_location_rounded), tooltip: context.tr('My location')),
        const SizedBox(width: 4),
      ]),
      body: Stack(children: [
        FlutterMap(
          mapController: _map,
          options: MapOptions(
            initialCenter: libyaCenter,
            initialZoom: 11,
            onMapReady: _load,
            onPositionChanged: (_, hasGesture) {
              if (hasGesture) _onMove();
            },
            onTap: (_, _) => setState(() => _selected = null),
          ),
          children: [
            osmTiles(),
            MarkerLayer(
              markers: _reports
                  .map((r) => Marker(
                        point: LatLng(r.lat!, r.lng!),
                        width: 44,
                        height: 44,
                        alignment: Alignment.topCenter,
                        child: GestureDetector(
                          onTap: () => setState(() => _selected = r),
                          child: AnimatedScale(
                            scale: _selected?.id == r.id ? 1.25 : 1,
                            duration: const Duration(milliseconds: 180),
                            alignment: Alignment.bottomCenter,
                            child: Icon(
                              Icons.location_on_rounded,
                              size: 40,
                              color: r.isLost ? AppColors.lost : AppColors.found,
                              shadows: const [Shadow(color: Color(0x55000000), blurRadius: 6, offset: Offset(0, 2))],
                            ),
                          ),
                        ),
                      ))
                  .toList(),
            ),
            const RichAttributionWidget(attributions: [TextSourceAttribution('OpenStreetMap contributors')]),
          ],
        ),
        PositionedDirectional(
          start: 12,
          top: 12,
          end: 12,
          child: Row(children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLowest.withValues(alpha: 0.96),
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: scheme.outlineVariant),
                boxShadow: AppShadows.raised(context),
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.circle, size: 11, color: AppColors.lost),
                const SizedBox(width: 6),
                Text('${context.tr('Lost')}  $lost', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                const SizedBox(width: 14),
                const Icon(Icons.circle, size: 11, color: AppColors.found),
                const SizedBox(width: 6),
                Text('${context.tr('Found')}  ${_reports.length - lost}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
              ]),
            ),
            const Spacer(),
            AnimatedOpacity(
              opacity: _loading ? 1 : 0,
              duration: const Duration(milliseconds: 200),
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: scheme.surfaceContainerLowest, shape: BoxShape.circle, boxShadow: AppShadows.raised(context)),
                child: const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2)),
              ),
            ),
          ]),
        ),
        AnimatedPositioned(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          left: 12,
          right: 12,
          bottom: _selected != null ? 12 : -200,
          child: _selected == null
              ? const SizedBox.shrink()
              : DecoratedBox(
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(AppRadius.lg), boxShadow: AppShadows.raised(context)),
                  child: ReportCard(
                    report: _selected!,
                    onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ReportDetailScreen(reportId: _selected!.id))),
                  ),
                ),
        ),
      ]),
    );
  }
}
