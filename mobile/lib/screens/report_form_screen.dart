import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';

import '../core/i18n.dart';
import '../core/item_colors.dart';
import '../core/photos.dart';
import '../core/providers.dart';
import '../core/service_area.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import '../widgets/location_picker.dart';

class ReportFormScreen extends ConsumerStatefulWidget {
  const ReportFormScreen({super.key, required this.type});
  final String type; // lost | found
  @override
  ConsumerState<ReportFormScreen> createState() => _ReportFormScreenState();
}

class _ReportFormScreenState extends ConsumerState<ReportFormScreen> {
  final _form = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _desc = TextEditingController();
  /// English colour key from [itemColors], or null when not specified.
  String? _color;
  final _brand = TextEditingController();
  final _address = TextEditingController();
  final _secret = TextEditingController();
  final List<Uint8List> _photos = [];
  String? _category;
  DateTime _date = DateTime.now();
  LatLng? _point;
  bool _busy = false;
  String _progress = '';

  bool get _isLost => widget.type == 'lost';
  /// Official documents (ID cards, passports…) are never photographed: a fake "found passport"
  /// photo is a phishing lure, and a real one exposes personal data. The server enforces this too.
  bool get _isDocuments => _category == 'documents';
  /// Loose cash: the amount is the owner's proof, so it is never photographed or published.
  bool get _isCash => _category == 'cash';
  /// Categories that never carry photos (the server enforces this too).
  bool get _noPhotos => _isDocuments || _isCash;

  Future<void> _addPhoto() async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: Text(context.tr('Camera')), onTap: () => Navigator.pop(ctx, ImageSource.camera)),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: Text(context.tr('Gallery')), onTap: () => Navigator.pop(ctx, ImageSource.gallery)),
          const SizedBox(height: 8),
        ]),
      ),
    );
    if (source == null) return;
    final bytes = await PhotoHelper.pick(source);
    if (bytes != null) setState(() => _photos.add(bytes));
  }

  Future<void> _pickLocation() async {
    final p = await Navigator.push<LatLng>(context, MaterialPageRoute(builder: (_) => LocationPickerScreen(initial: _point)));
    if (p != null) setState(() => _point = p);
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    if (_noPhotos) _photos.clear(); // never upload photos of official documents or cash

    setState(() => _busy = true);
    final api = ref.read(apiProvider);
    try {
      final paths = <String>[];
      for (var i = 0; i < _photos.length; i++) {
        setState(() => _progress = context.tr('Uploading photo {i}/{n}…', {'i': i + 1, 'n': _photos.length}));
        paths.add(await api.uploadPhoto(_photos[i]));
      }
      setState(() => _progress = context.tr('Publishing…'));
      await api.createReport({
        'type': widget.type,
        'title': _title.text.trim(),
        'description': _desc.text.trim(),
        'category': _category,
        'color': _color,
        'brand': _brand.text.trim().isEmpty ? null : _brand.text.trim(),
        'event_date': _date.toIso8601String().substring(0, 10),
        'lat': _point?.latitude,
        'lng': _point?.longitude,
        'city': serviceCity, // the service covers Tripoli only
        'address_text': _address.text.trim().isEmpty ? null : _address.text.trim(),
        'photos': paths,
        'secret': _secret.text.trim().isEmpty ? null : _secret.text.trim(),
      });
      if (!mounted) return;
      showInfo(context, context.tr('Report submitted. It will be published after review, and AI matching will start automatically.'));
      Navigator.pop(context, true);
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cats = ref.watch(categoriesProvider);
    final scheme = Theme.of(context).colorScheme;
    final accent = typeColor(context, _isLost);
    return Scaffold(
      appBar: AppBar(title: Text(context.tr(_isLost ? 'Report a lost item' : 'Report a found item'))),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(color: scheme.surfaceContainerLowest, border: Border(top: BorderSide(color: scheme.outlineVariant))),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: FilledButton.icon(
              onPressed: _busy ? null : _submit,
              icon: _busy
                  ? SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: scheme.onPrimary))
                  : Icon(Icons.send_rounded, textDirection: Directionality.of(context)),
              label: Text(_busy ? _progress : context.tr('Publish report')),
            ),
          ),
        ),
      ),
      body: Form(
        key: _form,
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
          // Intro
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: 0.07),
              borderRadius: BorderRadius.circular(AppRadius.md),
              border: Border.all(color: accent.withValues(alpha: 0.2)),
            ),
            child: Row(children: [
              Icon(_isLost ? Icons.search_off_rounded : Icons.volunteer_activism_rounded, color: accent),
              const SizedBox(width: 12),
              Expanded(child: Text(context.tr(_isLost ? 'Publish a lost item report' : 'Help the owner get it back'), style: Theme.of(context).textTheme.bodyMedium)),
            ]),
          ),

          if (_noPhotos)
            InfoBanner(
              icon: Icons.no_photography_outlined,
              tone: BannerTone.warning,
              text: context.tr(_isCash
                  ? 'Photos are not allowed for cash, and the amount must not be written: the real owner proves ownership by stating the exact amount in a private request.'
                  : 'Photos are not allowed for official documents, to protect personal data and prevent fraud. Describe the document in words: its type (ID card, passport, licence…) and where it was issued — without the name or number.'),
            )
          else
          _FormSection(
            icon: Icons.photo_camera_outlined,
            title: context.tr('Photos'),
            subtitle: context.tr('Up to 5 photos. Clear photos improve AI matching.'),
            child: SizedBox(
              height: 100,
              child: ListView(scrollDirection: Axis.horizontal, children: [
                for (var i = 0; i < _photos.length; i++)
                  Padding(
                    padding: const EdgeInsetsDirectional.only(end: 10),
                    child: Stack(children: [
                      ClipRRect(borderRadius: BorderRadius.circular(AppRadius.md), child: Image.memory(_photos[i], width: 100, height: 100, fit: BoxFit.cover)),
                      PositionedDirectional(
                        end: 4,
                        top: 4,
                        child: Material(
                          color: Colors.black.withValues(alpha: 0.55),
                          shape: const CircleBorder(),
                          child: InkWell(
                            customBorder: const CircleBorder(),
                            onTap: () => setState(() => _photos.removeAt(i)),
                            child: Padding(
                              padding: const EdgeInsets.all(6),
                              child: Icon(Icons.close_rounded, size: 16, color: Colors.white, semanticLabel: context.tr('Remove photo')),
                            ),
                          ),
                        ),
                      ),
                    ]),
                  ),
                if (_photos.length < 5)
                  Material(
                    color: scheme.primaryContainer.withValues(alpha: 0.4),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    child: InkWell(
                      onTap: _addPhoto,
                      borderRadius: BorderRadius.circular(AppRadius.md),
                      child: Container(
                        width: 100,
                        decoration: BoxDecoration(
                          border: Border.all(color: scheme.primary.withValues(alpha: 0.35), width: 1.4),
                          borderRadius: BorderRadius.circular(AppRadius.md),
                        ),
                        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          Icon(Icons.add_a_photo_outlined, color: scheme.primary),
                          const SizedBox(height: 6),
                          Text(context.tr('Add photo'), style: TextStyle(color: scheme.primary, fontWeight: FontWeight.w600, fontSize: 12.5)),
                          Text('${_photos.length}/5', style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11)),
                        ]),
                      ),
                    ),
                  ),
              ]),
            ),
          ),

          _FormSection(
            icon: Icons.description_outlined,
            title: context.tr('Item details'),
            child: Column(children: [
              TextFormField(
                controller: _title,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  labelText: context.tr('Title *'),
                  hintText: context.tr('e.g. Black leather wallet'),
                  // For found items the title stays public while photos and description are hidden.
                  helperText: _isDocuments
                      ? context.tr('Do not write the name or the number of the document.')
                      : _isCash
                          ? context.tr('Do not write the amount.')
                          : _isLost
                              ? null
                              : context.tr('Shown to everyone — do not write contents or amounts of money here.'),
                  helperMaxLines: 2,
                ),
                validator: (v) => (v == null || v.trim().length < 3) ? context.tr('At least 3 characters') : null,
                maxLength: 120,
              ),
              const SizedBox(height: 6),
              cats.when(
                data: (list) => DropdownButtonFormField<String>(
                  initialValue: _category,
                  isExpanded: true,
                  decoration: InputDecoration(labelText: context.tr('Category *'), prefixIcon: const Icon(Icons.category_outlined)),
                  items: list.map((c) => DropdownMenuItem(value: c.slug, child: Text(context.category(c)))).toList(),
                  onChanged: (v) => setState(() {
                    _category = v;
                    if (v == 'documents' || v == 'cash') _photos.clear();
                  }),
                  validator: (v) => v == null ? context.tr('Choose a category') : null,
                ),
                loading: () => const LinearProgressIndicator(),
                error: (e, _) => InfoBanner(
                  icon: Icons.cloud_off_rounded,
                  tone: BannerTone.danger,
                  margin: EdgeInsets.zero,
                  text: context.tr('Could not load categories: {error}', {'error': e}),
                ),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _desc,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  labelText: context.tr('Description'),
                  hintText: context.tr('Appearance, stickers, case, where exactly…'),
                  alignLabelWithHint: true,
                  // Amounts of money are the owner's proof: never published.
                  helperText: _isCash || _isLost ? context.tr('Do not write the exact amount of money — keep it to prove ownership.') : null,
                  helperMaxLines: 2,
                ),
                maxLines: 4,
                maxLength: 2000,
              ),
              const SizedBox(height: 6),
              Row(children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _color,
                    isExpanded: true,
                    menuMaxHeight: 360,
                    decoration: InputDecoration(labelText: context.tr('Colour'), prefixIcon: const Icon(Icons.palette_outlined)),
                    items: [
                      DropdownMenuItem<String>(value: null, child: Text(context.tr('Not specified'), overflow: TextOverflow.ellipsis)),
                      for (final c in itemColors)
                        DropdownMenuItem<String>(
                          value: c.key,
                          child: Row(children: [
                            _ColorDot(c),
                            const SizedBox(width: 8),
                            Flexible(child: Text(context.colorName(c.key), overflow: TextOverflow.ellipsis)),
                          ]),
                        ),
                    ],
                    onChanged: (v) => setState(() => _color = v),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(child: TextFormField(controller: _brand, decoration: InputDecoration(labelText: context.tr('Brand'), prefixIcon: const Icon(Icons.sell_outlined)))),
              ]),
            ]),
          ),

          _FormSection(
            icon: Icons.place_outlined,
            title: context.tr('When & where'),
            child: Column(children: [
              Material(
                color: scheme.surfaceContainerLowest,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md), side: BorderSide(color: scheme.outlineVariant)),
                clipBehavior: Clip.antiAlias,
                child: ListTile(
                  leading: Icon(Icons.event_outlined, color: scheme.primary),
                  title: Text(context.tr(_isLost ? 'Date lost' : 'Date found'), style: Theme.of(context).textTheme.bodySmall),
                  subtitle: Text(context.fmtDate(_date), style: Theme.of(context).textTheme.titleSmall),
                  trailing: const Icon(Icons.edit_calendar_outlined),
                  onTap: () async {
                    final d = await showDatePicker(
                      context: context,
                      initialDate: _date,
                      firstDate: DateTime.now().subtract(const Duration(days: 365)),
                      lastDate: DateTime.now(),
                    );
                    if (d != null) setState(() => _date = d);
                  },
                ),
              ),
              const SizedBox(height: 16),
              // The service covers Tripoli only: the city is fixed, not chosen.
              InputDecorator(
                decoration: InputDecoration(
                  labelText: context.tr('City'),
                  prefixIcon: const Icon(Icons.location_city_rounded),
                  helperText: context.tr('The app currently works in Tripoli only.'),
                ),
                child: Text(context.city(serviceCity)),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _address,
                decoration: InputDecoration(labelText: context.tr('Place'), hintText: context.tr('e.g. University cafeteria'), prefixIcon: const Icon(Icons.storefront_outlined)),
              ),
              const SizedBox(height: 16),
              Material(
                color: scheme.surfaceContainer,
                borderRadius: BorderRadius.circular(AppRadius.md),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: _pickLocation,
                  child: SizedBox(
                    height: 150,
                    child: _point == null
                        ? Center(
                            child: Column(mainAxisSize: MainAxisSize.min, children: [
                              Container(
                                width: 48,
                                height: 48,
                                decoration: BoxDecoration(color: scheme.primaryContainer, shape: BoxShape.circle),
                                child: Icon(Icons.add_location_alt_outlined, color: scheme.primary),
                              ),
                              const SizedBox(height: 8),
                              Text(context.tr('Set location on the map'), style: TextStyle(color: scheme.primary, fontWeight: FontWeight.w600)),
                            ]),
                          )
                        : Stack(children: [
                            IgnorePointer(
                              child: FlutterMap(
                                key: ValueKey(_point),
                                options: MapOptions(initialCenter: _point!, initialZoom: 15),
                                children: [
                                  osmTiles(),
                                  MarkerLayer(markers: [
                                    Marker(point: _point!, width: 36, height: 36, alignment: Alignment.topCenter, child: Icon(Icons.location_on_rounded, color: accent, size: 36)),
                                  ]),
                                ],
                              ),
                            ),
                            PositionedDirectional(
                              end: 8,
                              bottom: 8,
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(color: scheme.surfaceContainerLowest, borderRadius: BorderRadius.circular(999), boxShadow: AppShadows.raised(context)),
                                child: Row(mainAxisSize: MainAxisSize.min, children: [
                                  Icon(Icons.edit_location_alt_outlined, size: 16, color: scheme.primary),
                                  const SizedBox(width: 4),
                                  Text(context.tr('Change'), style: TextStyle(color: scheme.primary, fontWeight: FontWeight.w600, fontSize: 12.5)),
                                ]),
                              ),
                            ),
                          ]),
                  ),
                ),
              ),
            ]),
          ),

          if (!_isLost)
            _FormSection(
              icon: Icons.lock_outline_rounded,
              title: context.tr('Ownership verification (private)'),
              subtitle: context.tr('Write a detail only the real owner would know (e.g. what is inside, the lock-screen picture). It is never shown publicly or sent to the AI.'),
              tint: Theme.of(context).brightness == Brightness.dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309),
              child: TextFormField(
                controller: _secret,
                decoration: InputDecoration(labelText: context.tr('Confidential detail'), prefixIcon: const Icon(Icons.key_rounded)),
                maxLines: 2,
                validator: (v) => (v == null || v.trim().length < 3) ? context.tr('Required for found items') : null,
              ),
            ),
        ]),
      ),
    );
  }
}

/// Small colour swatch shown next to each colour in the dropdown.
class _ColorDot extends StatelessWidget {
  const _ColorDot(this.color);
  final ItemColor color;

  @override
  Widget build(BuildContext context) {
    final swatch = color.swatch;
    if (swatch == null) return Icon(Icons.palette_rounded, size: 18, color: Theme.of(context).colorScheme.primary);
    return Container(
      width: 18,
      height: 18,
      decoration: BoxDecoration(
        color: swatch,
        shape: BoxShape.circle,
        border: Border.all(color: Theme.of(context).colorScheme.outline.withValues(alpha: 0.6)),
      ),
    );
  }
}

/// Titled card grouping related form fields.
class _FormSection extends StatelessWidget {
  const _FormSection({required this.icon, required this.title, required this.child, this.subtitle, this.tint});
  final IconData icon;
  final String title;
  final String? subtitle;
  final Widget child;
  final Color? tint;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final color = tint ?? scheme.primary;
    return AppCard(
      margin: const EdgeInsets.only(top: 14),
      borderColor: tint?.withValues(alpha: 0.3),
      color: tint?.withValues(alpha: 0.04),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(AppRadius.sm)),
            child: Icon(icon, size: 18, color: color),
          ),
          const SizedBox(width: 10),
          Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
        ]),
        if (subtitle != null) ...[
          const SizedBox(height: 8),
          Text(subtitle!, style: Theme.of(context).textTheme.bodySmall),
        ],
        const SizedBox(height: 16),
        child,
      ]),
    );
  }
}
