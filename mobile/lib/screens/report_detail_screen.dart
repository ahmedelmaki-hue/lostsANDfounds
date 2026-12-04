import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart' hide Thumb;
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../core/i18n.dart';
import '../core/item_colors.dart';
import '../core/models.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import '../widgets/contact_request.dart';
import '../widgets/location_picker.dart';
import '../widgets/match_factors.dart';

class ReportDetailScreen extends ConsumerWidget {
  const ReportDetailScreen({super.key, required this.reportId});
  final String reportId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final report = ref.watch(reportProvider(reportId));
    return Scaffold(
      appBar: AppBar(
        title: Text(context.tr('Report')),
        actions: [
          if (report.value != null && !report.value!.isMine)
            PopupMenuButton<String>(
              onSelected: (v) => _flag(context, ref),
              itemBuilder: (_) => [PopupMenuItem(value: 'flag', child: Text(context.tr('Report as suspicious')))],
            ),
        ],
      ),
      body: AsyncView(
        value: report,
        onRetry: () => ref.invalidate(reportProvider(reportId)),
        data: (r) {
          final t = Theme.of(context).textTheme;
          final scheme = Theme.of(context).colorScheme;
          final category = ref.watch(categoriesProvider).value?.where((c) => c.slug == r.category).map(context.category).firstOrNull ?? r.category;
          return RefreshIndicator(
            onRefresh: () => ref.refresh(reportProvider(reportId).future),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 40),
              children: [
                if (r.photoUrls.isNotEmpty) _Gallery(urls: r.photoUrls),
                AppCard(
                  margin: EdgeInsets.only(top: r.photoUrls.isNotEmpty ? 12 : 0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Wrap(spacing: 6, runSpacing: 6, children: [TypeChip(r.type), StatusChip(r.status)]),
                      const SizedBox(height: 12),
                      Text(r.title, style: t.headlineSmall),
                      const SizedBox(height: 14),
                      _MetaRow(
                        icon: Icons.event_outlined,
                        text: context.tr(r.isLost ? 'Lost on {date}' : 'Found on {date}', {'date': context.fmtDate(r.eventDate)}),
                      ),
                      if (r.city != null || r.addressText != null)
                        _MetaRow(icon: Icons.place_outlined, text: [if (r.city != null) context.city(r.city), ?r.addressText].join(' · ')),
                      _MetaRow(icon: Icons.person_outline_rounded, text: context.tr('Posted by {name}', {'name': r.isMine ? context.tr('you') : r.ownerName})),
                      if (r.description.isNotEmpty) ...[
                        const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Divider()),
                        Text(r.description, style: t.bodyMedium?.copyWith(height: 1.65)),
                      ],
                      const SizedBox(height: 14),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _Attr(icon: Icons.category_outlined, text: category),
                          if (r.color != null) _Attr(icon: Icons.palette_outlined, text: context.tr('Colour: {color}', {'color': context.colorName(r.color)})),
                          if (r.brand != null) _Attr(icon: Icons.sell_outlined, text: context.tr('Brand: {brand}', {'brand': r.brand})),
                        ],
                      ),
                    ],
                  ),
                ),
                if (r.detailsHidden)
                  _Notice(
                    icon: Icons.visibility_off_outlined,
                    text: context.tr(
                      'Photos and description are hidden to protect this item from false claims. If it is yours, describe it in your request — the details appear once the finder accepts.',
                    ),
                  ),
                if (r.ai != null) _AiCard(ai: r.ai!),
                if (r.isMine) ..._ownerSection(context, ref, r) else ..._visitorSection(context, ref, r),
                // The exact location is private: only the owner sees it on a map.
                // (The API already withholds coordinates from everyone else.)
                if (r.isMine && r.hasLocation) ...[
                  SectionHeader(context.tr('Location')),
                  Container(
                    height: 200,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(AppRadius.lg),
                      border: Border.all(color: scheme.outlineVariant),
                      boxShadow: AppShadows.card(context),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: FlutterMap(
                      options: MapOptions(initialCenter: LatLng(r.lat!, r.lng!), initialZoom: 15),
                      children: [
                        osmTiles(),
                        MarkerLayer(
                          markers: [
                            Marker(
                              point: LatLng(r.lat!, r.lng!),
                              width: 40,
                              height: 40,
                              alignment: Alignment.topCenter,
                              child: Icon(Icons.location_on_rounded, size: 40, color: r.isLost ? AppColors.lost : AppColors.found),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
                // A visible way to flag someone else's post (the ⋮ menu is easy to miss).
                if (!r.isMine) ...[
                  const SizedBox(height: 24),
                  Center(
                    child: TextButton.icon(
                      style: TextButton.styleFrom(foregroundColor: scheme.error, minimumSize: const Size(48, 44)),
                      onPressed: () => _flag(context, ref),
                      icon: const Icon(Icons.outlined_flag_rounded, size: 20),
                      label: Text(context.tr('Report this post')),
                    ),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  /// Runs a close / reopen call, refreshes the screens that show this report, and confirms it.
  Future<void> _ownerAction(BuildContext context, WidgetRef ref, Report r, Future<void> Function() call, String done) async {
    try {
      await call();
      ref.invalidate(reportProvider(r.id));
      ref.invalidate(myReportsProvider);
      ref.invalidate(incomingClaimsProvider);
      if (context.mounted) showInfo(context, done);
    } catch (e) {
      if (context.mounted) showError(context, e);
    }
  }

  List<Widget> _ownerSection(BuildContext context, WidgetRef ref, Report r) {
    final matches = ref.watch(matchesProvider(r.id));
    return [
      if (r.status == 'pending')
        _Notice(
          icon: Icons.hourglass_top_rounded,
          tone: BannerTone.warning,
          text: context.tr('Waiting for review by an administrator. Matching starts once it is published.'),
        ),
      if (r.status == 'rejected')
        _Notice(
          icon: Icons.block_rounded,
          tone: BannerTone.danger,
          text: context.tr('Not approved: {reason}', {'reason': r.rejectionReason ?? context.tr('no reason given')}),
        ),
      if (r.secret != null) _Notice(icon: Icons.lock_outline_rounded, text: context.tr('Your private verification detail: {secret}', {'secret': r.secret})),
      SectionHeader(context.tr('Possible matches'), subtitle: context.tr('Suggested by AI. Review each one yourself — you decide whether it is your item.')),
      matches.when(
        loading: () => const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: LinearProgressIndicator()),
        error: (e, _) => InfoBanner(icon: Icons.cloud_off_rounded, tone: BannerTone.danger, text: '$e', margin: EdgeInsets.zero),
        data: (list) => list.isEmpty
            ? AppCard(
                child: Row(
                  children: [
                    Icon(Icons.radar_rounded, color: Theme.of(context).colorScheme.primary),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(context.tr('No matches yet. We will notify you as soon as one is found.'), style: Theme.of(context).textTheme.bodyMedium),
                    ),
                  ],
                ),
              )
            : Column(
                children: list.map((m) => _MatchTile(match: m, myReport: r)).toList(),
              ),
      ),
      const SizedBox(height: 20),
      if (r.status == 'closed')
        _Notice(
          icon: Icons.lock_clock_outlined,
          text: context.tr('This report is closed: others cannot see it and no new matches arrive. Reopen it if you closed it by mistake.'),
        ),
      const SizedBox(height: 8),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          if (r.status == 'closed')
            FilledButton.tonalIcon(
              icon: const Icon(Icons.lock_open_rounded),
              label: Text(context.tr('Reopen report')),
              onPressed: () => _ownerAction(context, ref, r, () => ref.read(apiProvider).reopenReport(r.id), context.tr('The report is open again.')),
            ),
          if (!['closed', 'returned'].contains(r.status))
            OutlinedButton.icon(
              icon: const Icon(Icons.check_circle_outline),
              label: Text(context.tr('Close report')),
              onPressed: () async {
                final reason = await showModalBottomSheet<String>(
                  context: context,
                  showDragHandle: true,
                  isScrollControlled: true,
                  builder: (_) => const _CloseReportSheet(),
                );
                if (reason == null || !context.mounted) return;
                await _ownerAction(context, ref, r, () => ref.read(apiProvider).closeReport(r.id, reason: reason), context.tr('The report is closed.'));
              },
            ),
          // A returned item is the recorded recovery: it stays.
          if (r.status != 'returned')
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error),
              icon: const Icon(Icons.delete_outline_rounded),
              label: Text(context.tr('Delete')),
              onPressed: () async {
                final ok = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: Text(context.tr('Delete report?')),
                    content: Text(context.tr('This removes the report and its photos permanently. Requests that were not accepted are cancelled.')),
                    actions: [
                      TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(context.tr('Cancel'))),
                      FilledButton(
                        style: FilledButton.styleFrom(backgroundColor: Theme.of(ctx).colorScheme.error, foregroundColor: Theme.of(ctx).colorScheme.onError),
                        onPressed: () => Navigator.pop(ctx, true),
                        child: Text(context.tr('Delete')),
                      ),
                    ],
                  ),
                );
                if (ok != true) return;
                try {
                  await ref.read(apiProvider).deleteReport(r.id);
                  ref.invalidate(myReportsProvider);
                  if (context.mounted) Navigator.pop(context);
                } catch (e) {
                  if (context.mounted) showError(context, e);
                }
              },
            ),
        ],
      ),
    ];
  }

  List<Widget> _visitorSection(BuildContext context, WidgetRef ref, Report r) {
    if (['returned', 'closed'].contains(r.status)) {
      return [
        _Notice(icon: Icons.verified_rounded, tone: BannerTone.success, text: context.tr('This item has already been returned or the report was closed.')),
      ];
    }
    return [
      const SizedBox(height: 20),
      // One way to get in touch: a contact request that the report owner accepts.
      FilledButton.icon(
        icon: Icon(r.isLost ? Icons.volunteer_activism_rounded : Icons.how_to_reg),
        label: Text(context.tr(r.isLost ? 'I found this — send a request to the owner' : 'This is mine — send a request to the finder')),
        onPressed: () => sendContactRequest(context, ref, r),
      ),
      const SizedBox(height: 12),
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.shield_outlined, size: 16, color: Theme.of(context).colorScheme.onSurfaceVariant),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              context.tr(
                'The private chat opens only if the other person accepts your request. Phone numbers are never shared. Meet in a public place for the handover.',
              ),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        ],
      ),
    ];
  }

  Future<void> _flag(BuildContext context, WidgetRef ref) async {
    final ctrl = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(context.tr('Report this post')),
        content: TextField(
          controller: ctrl,
          maxLines: 3,
          decoration: InputDecoration(hintText: context.tr('Why is it suspicious, fake or abusive?')),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(context.tr('Cancel'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text.trim()), child: Text(context.tr('Send'))),
        ],
      ),
    );
    if (reason == null || reason.length < 3) return;
    try {
      await ref.read(apiProvider).flagReport(reportId, reason);
      if (context.mounted) showInfo(context, context.tr('Thank you. An administrator will review it.'));
    } catch (e) {
      if (context.mounted) showError(context, e);
    }
  }
}

/// Asks why the report is being closed; returns the reason key (or null if cancelled).
class _CloseReportSheet extends StatefulWidget {
  const _CloseReportSheet();
  @override
  State<_CloseReportSheet> createState() => _CloseReportSheetState();
}

class _CloseReportSheetState extends State<_CloseReportSheet> {
  static const _reasons = {'found_myself': 'I found it myself', 'returned_outside': 'It was returned outside the app', 'not_needed': 'I no longer need it'};
  String? _reason;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(context.tr('Close report'), style: t.titleLarge),
            const SizedBox(height: 4),
            Text(
              context.tr(
                'Others will no longer see it and matching stops. Requests that were not accepted are cancelled; ongoing chats stay open. You can reopen it later.',
              ),
              style: t.bodySmall,
            ),
            const SizedBox(height: 8),
            Text(context.tr('Why are you closing it?'), style: t.titleSmall),
            RadioGroup<String>(
              groupValue: _reason,
              onChanged: (v) => setState(() => _reason = v),
              child: Column(
                children: [
                  for (final e in _reasons.entries)
                    RadioListTile<String>(value: e.key, title: Text(context.tr(e.value)), contentPadding: EdgeInsets.zero, dense: true),
                ],
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(onPressed: _reason == null ? null : () => Navigator.pop(context, _reason), child: Text(context.tr('Close report'))),
            TextButton(onPressed: () => Navigator.pop(context), child: Text(context.tr('Cancel'))),
          ],
        ),
      ),
    );
  }
}

class _Gallery extends StatefulWidget {
  const _Gallery({required this.urls});
  final List<String> urls;
  @override
  State<_Gallery> createState() => _GalleryState();
}

class _GalleryState extends State<_Gallery> {
  int _page = 0;
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: SizedBox(
        height: 280,
        child: Stack(
          children: [
            PageView(
              onPageChanged: (i) => setState(() => _page = i),
              children: widget.urls
                  .map(
                    (u) => CachedNetworkImage(
                      imageUrl: u,
                      cacheKey: Uri.parse(u).path,
                      fit: BoxFit.cover,
                      placeholder: (_, _) => Container(color: scheme.surfaceContainer),
                      errorWidget: (_, _, _) => Container(
                        color: scheme.surfaceContainer,
                        child: Icon(Icons.broken_image_outlined, color: scheme.outline),
                      ),
                    ),
                  )
                  .toList(),
            ),
            if (widget.urls.length > 1)
              Positioned(
                bottom: 12,
                left: 0,
                right: 0,
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                    decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.35), borderRadius: BorderRadius.circular(999)),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        for (var i = 0; i < widget.urls.length; i++)
                          AnimatedContainer(
                            duration: const Duration(milliseconds: 200),
                            margin: const EdgeInsets.symmetric(horizontal: 3),
                            width: i == _page ? 18 : 6,
                            height: 6,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: i == _page ? 1 : 0.55),
                              borderRadius: BorderRadius.circular(999),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _MetaRow extends StatelessWidget {
  const _MetaRow({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(color: scheme.surfaceContainer, borderRadius: BorderRadius.circular(9)),
            child: Icon(icon, size: 17, color: scheme.onSurfaceVariant),
          ),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: Theme.of(context).textTheme.bodyMedium)),
        ],
      ),
    );
  }
}

class _Attr extends StatelessWidget {
  const _Attr({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsetsDirectional.fromSTEB(10, 7, 12, 7),
      decoration: BoxDecoration(color: scheme.surfaceContainer, borderRadius: BorderRadius.circular(999)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: scheme.onSurfaceVariant),
          const SizedBox(width: 6),
          Text(text, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
        ],
      ),
    );
  }
}

class _AiCard extends StatelessWidget {
  const _AiCard({required this.ai});
  final AiAttributes ai;
  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final violet = dark ? const Color(0xFFC4B5FD) : const Color(0xFF6D28D9);
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: AlignmentDirectional.topStart,
          end: AlignmentDirectional.bottomEnd,
          colors: [
            violet.withValues(alpha: dark ? 0.16 : 0.08),
            violet.withValues(alpha: dark ? 0.06 : 0.02),
          ],
        ),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: violet.withValues(alpha: 0.2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 30,
                height: 30,
                decoration: BoxDecoration(color: violet.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(9)),
                child: Icon(Icons.auto_awesome_rounded, size: 17, color: violet),
              ),
              const SizedBox(width: 10),
              Text(
                context.tr('AI summary'),
                style: TextStyle(fontWeight: FontWeight.w700, color: violet),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(context.isArabic && ai.summaryAr.isNotEmpty ? ai.summaryAr : ai.summaryEn, style: Theme.of(context).textTheme.bodyMedium?.copyWith(height: 1.6)),
        ],
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice({required this.icon, required this.text, this.tone = BannerTone.info});
  final IconData icon;
  final String text;
  final BannerTone tone;
  @override
  Widget build(BuildContext context) => InfoBanner(icon: icon, text: text, tone: tone);
}

bool _hasArabic(String s) => RegExp(r'[؀-ۿ]').hasMatch(s);

/// "Less than 1 km" / "About 3 km" — never "0 km".
String _distanceLabel(BuildContext context, double km) => km < 1 ? context.tr('Less than 1 km') : context.tr('About {km} km', {'km': km.round()});

/// Time between the two reports in natural wording, with Arabic number agreement.
String _dayGapLabel(BuildContext context, int days) {
  final d = days.abs();
  if (d == 0) return context.tr('Same day');
  if (context.isArabic) {
    if (d == 1) return 'بفارق يوم واحد';
    if (d == 2) return 'بفارق يومين';
    return d <= 10 ? 'بفارق $d أيام' : 'بفارق $d يوماً';
  }
  return d == 1 ? '1 day apart' : '$d days apart';
}

class _MatchTile extends ConsumerWidget {
  const _MatchTile({required this.match, required this.myReport});
  final MatchItem match;
  final Report myReport;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final m = match;
    final pct = m.score.round();
    final t = Theme.of(context).textTheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final scoreColor = pct >= 80 ? (dark ? const Color(0xFF4ADE80) : const Color(0xFF15803D)) : (dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309));
    return AppCard(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(AppRadius.md),
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ReportDetailScreen(reportId: m.other.id))),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Thumb(m.other.photoUrls.firstOrNull, size: 64),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      TypeChip(m.other.type),
                      const SizedBox(height: 6),
                      Text(m.other.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleSmall),
                      Text(
                        [if (m.other.city != null) context.city(m.other.city), context.fmtDate(m.other.eventDate)].join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: t.bodySmall,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                SizedBox(
                  width: 58,
                  height: 58,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      SizedBox.expand(
                        child: CircularProgressIndicator(
                          value: (pct / 100).clamp(0, 1).toDouble(),
                          strokeWidth: 4.5,
                          strokeCap: StrokeCap.round,
                          color: scoreColor,
                          backgroundColor: scoreColor.withValues(alpha: 0.14),
                        ),
                      ),
                      Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            '$pct%',
                            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14, color: scoreColor, height: 1.1),
                          ),
                          Text(context.tr('match'), style: const TextStyle(fontSize: 10, height: 1.1)),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          // Weighted score (proposal): explained factor by factor.
          if (matchFactors(m.reasons) case final factors?) ...[
            MatchStrength(m.score),
            const SizedBox(height: 6),
            MatchFactors(factors: factors, distanceKm: m.distanceKm, dayGap: m.dayGap),
          ]
          // Older matches: a sentence, plus distance and time.
          else ...[
            if (m.reasons.isNotEmpty)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: Theme.of(context).colorScheme.surfaceContainer, borderRadius: BorderRadius.circular(AppRadius.sm)),
                // The AI may answer in English or Arabic: lay the text out in its own direction.
                child: Text(
                  m.reasons,
                  textDirection: _hasArabic(m.reasons) ? TextDirection.rtl : TextDirection.ltr,
                  style: t.bodySmall?.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.8)),
                ),
              ),
            if (m.distanceKm != null || m.dayGap != null) ...[
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  if (m.distanceKm != null) InfoPill(icon: Icons.near_me_outlined, label: _distanceLabel(context, m.distanceKm!)),
                  if (m.dayGap != null) InfoPill(icon: Icons.event_outlined, label: _dayGapLabel(context, m.dayGap!)),
                ],
              ),
            ],
          ],
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              if (m.status == 'suggested')
                TextButton(
                  onPressed: () async {
                    await ref.read(apiProvider).matchAction(m.id, 'dismiss');
                    ref.invalidate(matchesProvider(myReport.id));
                  },
                  child: Text(context.tr('Not mine')),
                ),
              const SizedBox(width: 4),
              FilledButton.tonalIcon(
                style: FilledButton.styleFrom(minimumSize: const Size(48, 44)),
                icon: const Icon(Icons.send_rounded, size: 18),
                onPressed: () => sendContactRequest(context, ref, m.other, myReportId: myReport.id, matchId: m.id),
                label: Text(context.tr('Send request')),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
