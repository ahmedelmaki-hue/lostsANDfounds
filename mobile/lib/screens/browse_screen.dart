import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'auth_screens.dart' show libyanCities;
import 'notifications_screen.dart';
import 'report_detail_screen.dart';
import 'smart_search_screen.dart';

class BrowseScreen extends ConsumerStatefulWidget {
  const BrowseScreen({super.key});
  @override
  ConsumerState<BrowseScreen> createState() => _BrowseScreenState();
}

class _BrowseScreenState extends ConsumerState<BrowseScreen> {
  final _search = TextEditingController();

  void _update(BrowseFilter f) => ref.read(browseFilterProvider.notifier).set(f);

  @override
  Widget build(BuildContext context) {
    final filter = ref.watch(browseFilterProvider);
    final reports = ref.watch(browseReportsProvider);
    final cats = ref.watch(categoriesProvider).value ?? const [];

    final unread = ref.watch(meProvider).value?.unread ?? 0;
    final scheme = Theme.of(context).colorScheme;
    final t = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 68,
        title: Row(children: [
          const LogoMark(size: 40),
          const SizedBox(width: 12),
          Flexible(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(context.tr('Lost & Found'), style: t.titleLarge, overflow: TextOverflow.ellipsis),
              Text(context.tr('Find it. Return it.'), style: t.bodySmall, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ]),
        actions: [
          const LanguageButton(),
          IconButton(
            tooltip: context.tr('Notifications'),
            icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), child: const Icon(Icons.notifications_outlined)),
            onPressed: () async {
              await Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen()));
              ref.invalidate(meProvider);
            },
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
          child: SearchBar(
            controller: _search,
            hintText: context.tr('Search items…'),
            leading: Icon(Icons.search_rounded, color: scheme.onSurfaceVariant),
            onChanged: (_) => setState(() {}),
            onSubmitted: (v) => _update(filter.copyWith(q: v.trim())),
            trailing: [
              if (_search.text.isNotEmpty)
                IconButton(
                  tooltip: context.tr('Clear'),
                  icon: const Icon(Icons.close_rounded),
                  onPressed: () {
                    _search.clear();
                    setState(() {});
                    _update(filter.copyWith(q: ''));
                  },
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: _SmartSearchCard(onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SmartSearchScreen()))),
        ),
        SizedBox(
          height: 66, // 48 px controls + 9 px padding above and below
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9), children: [
            SegmentedButton<String>(
              segments: [
                ButtonSegment(value: 'all', label: Text(context.tr('All'))),
                ButtonSegment(value: 'lost', label: Text(context.tr('Lost'))),
                ButtonSegment(value: 'found', label: Text(context.tr('Found'))),
              ],
              selected: {filter.type ?? 'all'},
              showSelectedIcon: false,
              onSelectionChanged: (s) => _update(s.first == 'all' ? filter.copyWith(clearType: true) : filter.copyWith(type: s.first)),
            ),
            const SizedBox(width: 8),
            _Dropdown(
              icon: Icons.location_city_rounded,
              active: (filter.city ?? '').isNotEmpty,
              label: (filter.city ?? '').isEmpty ? context.tr('Any city') : context.city(filter.city),
              items: {'': context.tr('Any city'), for (final c in libyanCities) c: context.city(c)},
              onSelected: (v) => _update(filter.copyWith(city: v)),
            ),
            const SizedBox(width: 8),
            _Dropdown(
              icon: Icons.category_outlined,
              active: filter.category != null && filter.category!.isNotEmpty,
              label: cats.where((c) => c.slug == filter.category).map(context.category).firstOrNull ?? context.tr('Any category'),
              items: {'': context.tr('Any category'), for (final c in cats) c.slug: context.category(c)},
              onSelected: (v) => _update(v.isEmpty ? filter.copyWith(clearCategory: true) : filter.copyWith(category: v)),
            ),
          ]),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => ref.refresh(browseReportsProvider.future),
            child: AsyncView(
              value: reports,
              loading: const ReportListSkeleton(),
              onRetry: () => ref.invalidate(browseReportsProvider),
              data: (items) => items.isEmpty
                  ? ListView(children: [
                      EmptyState(icon: Icons.inbox_outlined, title: context.tr('Nothing here yet'), text: context.tr('No reports match your filters.')),
                    ])
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 2, 16, 100),
                      itemCount: items.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (_, i) => ReportCard(
                        report: items[i],
                        onTap: () => Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => ReportDetailScreen(reportId: items[i].id)),
                        ),
                      ),
                    ),
            ),
          ),
        ),
      ]),
    );
  }
}

class _SmartSearchCard extends StatelessWidget {
  const _SmartSearchCard({required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(AppRadius.lg);
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: AppColors.brandGradient,
        borderRadius: r,
        boxShadow: [BoxShadow(color: AppColors.brand.withValues(alpha: 0.28), blurRadius: 18, spreadRadius: -6, offset: const Offset(0, 10))],
      ),
      child: Material(
        type: MaterialType.transparency,
        borderRadius: r,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
            child: Row(children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(AppRadius.md)),
                child: const Icon(Icons.auto_awesome_rounded, color: Colors.white),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(context.tr('Smart search'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 16)),
                  const SizedBox(height: 2),
                  Text(
                    context.tr('Describe what you lost or add a photo — AI suggests the closest found items'),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 12.5, height: 1.45),
                  ),
                ]),
              ),
              const SizedBox(width: 8),
              Icon(Icons.chevron_right_rounded, color: Colors.white.withValues(alpha: 0.9)),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Dropdown extends StatelessWidget {
  const _Dropdown({required this.label, required this.items, required this.onSelected, required this.icon, this.active = false});
  final String label;
  final Map<String, String> items; // value -> label
  final ValueChanged<String> onSelected;
  final IconData icon;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fg = active ? (Theme.of(context).brightness == Brightness.dark ? scheme.onPrimaryContainer : const Color(0xFF0C4A6E)) : scheme.onSurface;
    return PopupMenuButton<String>(
      onSelected: onSelected,
      tooltip: label,
      itemBuilder: (_) => items.entries.map((e) => PopupMenuItem(value: e.key, child: Text(e.value))).toList(),
      child: Container(
        padding: const EdgeInsetsDirectional.fromSTEB(12, 0, 8, 0),
        decoration: BoxDecoration(
          color: active ? scheme.primaryContainer : scheme.surfaceContainerLowest,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: active ? scheme.primary.withValues(alpha: 0.35) : scheme.outlineVariant),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 17, color: active ? fg : scheme.onSurfaceVariant),
          const SizedBox(width: 6),
          Text(label, style: TextStyle(color: fg, fontWeight: FontWeight.w600, fontSize: 13.5)),
          Icon(Icons.expand_more_rounded, size: 20, color: active ? fg : scheme.onSurfaceVariant),
        ]),
      ),
    );
  }
}
