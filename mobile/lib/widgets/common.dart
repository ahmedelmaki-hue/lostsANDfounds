import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/theme.dart';

/// Small rounded label with an icon; colour carries meaning together with text and icon.
class _Pill extends StatelessWidget {
  const _Pill({required this.label, required this.color, required this.icon, this.filled = true});
  final String label;
  final Color color;
  final IconData icon;
  final bool filled;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsetsDirectional.fromSTEB(7, 3, 10, 3),
        decoration: BoxDecoration(
          color: color.withValues(alpha: filled ? 0.10 : 0.06),
          border: Border.all(color: color.withValues(alpha: filled ? 0.18 : 0.35)),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 13, color: color),
          const SizedBox(width: 4),
          Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 12, height: 1.3)),
        ]),
      );
}

/// Neutral fact label (e.g. distance, time between reports).
class InfoPill extends StatelessWidget {
  const InfoPill({super.key, required this.icon, required this.label});
  final IconData icon;
  final String label;
  @override
  Widget build(BuildContext context) => _Pill(label: label, color: Theme.of(context).colorScheme.onSurfaceVariant, icon: icon, filled: false);
}

class TypeChip extends StatelessWidget {
  const TypeChip(this.type, {super.key});
  final String type;
  @override
  Widget build(BuildContext context) {
    final lost = type == 'lost';
    return _Pill(
      label: context.tr(lost ? 'Lost' : 'Found'),
      color: typeColor(context, lost),
      icon: lost ? Icons.search_off_rounded : Icons.inventory_2_outlined,
    );
  }
}

class StatusChip extends StatelessWidget {
  const StatusChip(this.status, {super.key});
  final String status;
  @override
  Widget build(BuildContext context) =>
      _Pill(label: context.tr(statusLabels[status] ?? status), color: statusColor(status, dark: Theme.of(context).brightness == Brightness.dark), icon: statusIcon(status), filled: false);
}

class Thumb extends StatelessWidget {
  const Thumb(this.url, {super.key, this.size = 84, this.radius = AppRadius.md});
  final String? url;
  final double size;
  final double radius;
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final placeholder = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: AlignmentDirectional.topStart,
          end: AlignmentDirectional.bottomEnd,
          colors: [scheme.surfaceContainer, scheme.surfaceContainerHighest],
        ),
      ),
      child: Icon(Icons.image_outlined, color: scheme.outline, size: size * 0.34),
    );
    final r = BorderRadius.circular(radius);
    if (url == null) return ClipRRect(borderRadius: r, child: placeholder);
    return ClipRRect(
      borderRadius: r,
      child: CachedNetworkImage(
        imageUrl: url!,
        width: size,
        height: size,
        fit: BoxFit.cover,
        fadeInDuration: const Duration(milliseconds: 200),
        // Signed URLs change on every request; cache by the storage path instead.
        cacheKey: Uri.parse(url!).path,
        placeholder: (_, _) => placeholder,
        errorWidget: (_, _, _) => placeholder,
      ),
    );
  }
}

/// White rounded surface with a hairline border and soft shadow.
class AppCard extends StatelessWidget {
  const AppCard({super.key, required this.child, this.onTap, this.padding = const EdgeInsets.all(16), this.color, this.borderColor, this.margin});
  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry padding;
  final Color? color;
  final Color? borderColor;
  final EdgeInsetsGeometry? margin;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final r = BorderRadius.circular(AppRadius.lg);
    return Container(
      margin: margin,
      decoration: BoxDecoration(
        color: color ?? scheme.surfaceContainerLowest,
        borderRadius: r,
        border: Border.all(color: borderColor ?? scheme.outlineVariant),
        boxShadow: AppShadows.card(context),
      ),
      child: Material(
        type: MaterialType.transparency,
        borderRadius: r,
        clipBehavior: Clip.antiAlias,
        child: InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
      ),
    );
  }
}

class ReportCard extends StatelessWidget {
  const ReportCard({super.key, required this.report, this.onTap, this.trailing});
  final Report report;
  final VoidCallback? onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final r = report;
    final t = Theme.of(context).textTheme;
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Thumb(r.photoUrls.isEmpty ? null : r.photoUrls.first, size: 92),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(spacing: 6, runSpacing: 4, children: [
                  TypeChip(r.type),
                  if (r.isMine) StatusChip(r.status),
                ]),
                const SizedBox(height: 8),
                Text(r.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleMedium),
                const SizedBox(height: 4),
                Row(children: [
                  Icon(Icons.place_outlined, size: 15, color: muted),
                  const SizedBox(width: 3),
                  Flexible(
                    child: Text(
                      [if (r.city != null) context.city(r.city), context.fmtDate(r.eventDate)].join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: t.bodySmall,
                    ),
                  ),
                ]),
                if (r.description.isNotEmpty) ...[
                  const SizedBox(height: 3),
                  Text(r.description, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall),
                ],
              ],
            ),
          ),
          if (trailing != null)
            Padding(padding: const EdgeInsetsDirectional.only(start: 8), child: trailing!)
          else if (onTap != null)
            Padding(
              padding: const EdgeInsetsDirectional.only(start: 4, top: 34),
              child: Icon(Icons.chevron_right_rounded, color: muted.withValues(alpha: 0.6), textDirection: Directionality.of(context)),
            ),
        ],
      ),
    );
  }
}

/// Section heading with optional supporting line and trailing action.
class SectionHeader extends StatelessWidget {
  const SectionHeader(this.title, {super.key, this.subtitle, this.trailing});
  final String title;
  final String? subtitle;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 24, bottom: 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: Theme.of(context).textTheme.titleMedium),
              if (subtitle != null) ...[
                const SizedBox(height: 2),
                Text(subtitle!, style: Theme.of(context).textTheme.bodySmall),
              ],
            ]),
          ),
          ?trailing,
        ]),
      );
}

/// Tinted banner for notices (info, warning, success, danger).
enum BannerTone { info, warning, success, danger }

class InfoBanner extends StatelessWidget {
  const InfoBanner({super.key, required this.icon, required this.text, this.tone = BannerTone.info, this.title, this.margin = const EdgeInsets.only(top: 12)});
  final IconData icon;
  final String text;
  final String? title;
  final BannerTone tone;
  final EdgeInsetsGeometry margin;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final color = switch (tone) {
      BannerTone.info => scheme.primary,
      BannerTone.warning => dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309),
      BannerTone.success => dark ? const Color(0xFF4ADE80) : const Color(0xFF15803D),
      BannerTone.danger => dark ? const Color(0xFFF87171) : const Color(0xFFB91C1C),
    };
    return Container(
      margin: margin,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? 0.12 : 0.07),
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: color.withValues(alpha: 0.22)),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(color: color.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(AppRadius.sm)),
          child: Icon(icon, size: 18, color: color),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) Text(title!, style: Theme.of(context).textTheme.titleSmall),
            Padding(padding: EdgeInsets.only(top: title != null ? 2 : 5), child: Text(text, style: Theme.of(context).textTheme.bodyMedium)),
          ]),
        ),
      ]),
    );
  }
}

/// Brand mark: gradient rounded square with the app icon.
class LogoMark extends StatelessWidget {
  const LogoMark({super.key, this.size = 56});
  final double size;
  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          gradient: AppColors.brandGradient,
          borderRadius: BorderRadius.circular(size * 0.3),
          boxShadow: [BoxShadow(color: AppColors.brand.withValues(alpha: 0.35), blurRadius: size * 0.4, offset: Offset(0, size * 0.15))],
        ),
        child: Icon(Icons.travel_explore_rounded, size: size * 0.52, color: Colors.white),
      );
}

/// Circle avatar with initial and a colour derived from the name.
class NameAvatar extends StatelessWidget {
  const NameAvatar(this.name, {super.key, this.radius = 22});
  final String name;
  final double radius;
  static const _palette = [
    (Color(0xFFE0F2FE), Color(0xFF075985)),
    (Color(0xFFEDE9FE), Color(0xFF5B21B6)),
    (Color(0xFFCCFBF1), Color(0xFF115E59)),
    (Color(0xFFFEF3C7), Color(0xFF92400E)),
    (Color(0xFFFFE4E6), Color(0xFF9F1239)),
    (Color(0xFFE0E7FF), Color(0xFF3730A3)),
  ];
  @override
  Widget build(BuildContext context) {
    final h = name.codeUnits.fold<int>(0, (a, c) => (a * 31 + c) & 0x7fffffff);
    final (bg, fg) = _palette[h % _palette.length];
    final initial = name.trim().isEmpty ? '?' : name.trim()[0].toUpperCase();
    return CircleAvatar(
      radius: radius,
      backgroundColor: bg,
      child: Text(initial, style: TextStyle(color: fg, fontWeight: FontWeight.w700, fontSize: radius * 0.8)),
    );
  }
}

// ---------- Loading skeletons ----------

/// Gently pulses its child's opacity; used for skeleton placeholders.
class Pulse extends StatefulWidget {
  const Pulse({super.key, required this.child});
  final Widget child;
  @override
  State<Pulse> createState() => _PulseState();
}

class _PulseState extends State<Pulse> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat(reverse: true);
  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.of(context).disableAnimations) return widget.child;
    return FadeTransition(opacity: Tween(begin: 0.45, end: 1.0).animate(CurvedAnimation(parent: _c, curve: Curves.easeInOut)), child: widget.child);
  }
}

class SkeletonBox extends StatelessWidget {
  const SkeletonBox({super.key, this.width, required this.height, this.radius = 8});
  final double? width;
  final double height;
  final double radius;
  @override
  Widget build(BuildContext context) => Container(
        width: width,
        height: height,
        decoration: BoxDecoration(color: Theme.of(context).colorScheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(radius)),
      );
}

/// Placeholder list shaped like [ReportCard]s.
class ReportListSkeleton extends StatelessWidget {
  const ReportListSkeleton({super.key, this.count = 6, this.padding = const EdgeInsets.fromLTRB(16, 4, 16, 16)});
  final int count;
  final EdgeInsetsGeometry padding;
  @override
  Widget build(BuildContext context) => Semantics(
        label: context.tr('Loading…'),
        child: Pulse(
          child: ListView.separated(
            physics: const NeverScrollableScrollPhysics(),
            padding: padding,
            itemCount: count,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (_, i) => AppCard(
              padding: const EdgeInsets.all(12),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const SkeletonBox(width: 92, height: 92, radius: AppRadius.md),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const SizedBox(height: 4),
                    const SkeletonBox(width: 64, height: 20, radius: 999),
                    const SizedBox(height: 12),
                    FractionallySizedBox(widthFactor: i.isEven ? 0.8 : 0.6, child: const SkeletonBox(height: 15)),
                    const SizedBox(height: 10),
                    const FractionallySizedBox(widthFactor: 0.5, child: SkeletonBox(height: 12)),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      );
}

/// Placeholder list shaped like list tiles with a leading avatar.
class TileListSkeleton extends StatelessWidget {
  const TileListSkeleton({super.key, this.count = 7});
  final int count;
  @override
  Widget build(BuildContext context) => Semantics(
        label: context.tr('Loading…'),
        child: Pulse(
          child: ListView.builder(
            physics: const NeverScrollableScrollPhysics(),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            itemCount: count,
            itemBuilder: (_, i) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: Row(children: [
                const SkeletonBox(width: 48, height: 48, radius: 999),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    FractionallySizedBox(widthFactor: i.isEven ? 0.5 : 0.65, child: const SkeletonBox(height: 14)),
                    const SizedBox(height: 8),
                    const FractionallySizedBox(widthFactor: 0.85, child: SkeletonBox(height: 12)),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      );
}

/// Renders an AsyncValue with consistent loading / error states.
class AsyncView<T> extends StatelessWidget {
  const AsyncView({super.key, required this.value, required this.data, this.onRetry, this.loading});
  final AsyncValue<T> value;
  final Widget Function(T data) data;
  final VoidCallback? onRetry;

  /// Optional skeleton shown while loading (defaults to a spinner).
  final Widget? loading;

  @override
  Widget build(BuildContext context) {
    return value.when(
      data: data,
      loading: () => loading ?? const Center(child: CircularProgressIndicator()),
      error: (e, _) => ListView(children: [
        _Message(
          icon: Icons.cloud_off_rounded,
          title: context.tr('Something went wrong'),
          text: '$e',
          danger: true,
          action: onRetry == null
              ? null
              : FilledButton.tonalIcon(onPressed: onRetry, icon: const Icon(Icons.refresh_rounded), label: Text(context.tr('Retry'))),
        ),
      ]),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.text, this.title, this.action});
  final IconData icon;
  final String text;
  final String? title;
  final Widget? action;
  @override
  Widget build(BuildContext context) => _Message(icon: icon, text: text, title: title, action: action);
}

class _Message extends StatelessWidget {
  const _Message({required this.icon, required this.text, this.title, this.action, this.danger = false});
  final IconData icon;
  final String text;
  final String? title;
  final Widget? action;
  final bool danger;
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final tint = danger ? scheme.error : scheme.primary;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 56),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Stack(alignment: Alignment.center, children: [
            Container(width: 112, height: 112, decoration: BoxDecoration(color: tint.withValues(alpha: 0.05), shape: BoxShape.circle)),
            Container(
              width: 76,
              height: 76,
              decoration: BoxDecoration(
                color: scheme.surfaceContainerLowest,
                shape: BoxShape.circle,
                border: Border.all(color: tint.withValues(alpha: 0.15)),
                boxShadow: AppShadows.card(context),
              ),
              child: Icon(icon, size: 34, color: tint),
            ),
          ]),
          const SizedBox(height: 20),
          if (title != null) ...[
            Text(title!, textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 6),
          ],
          Text(text, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: scheme.onSurfaceVariant)),
          if (action != null) ...[const SizedBox(height: 20), action!],
        ]),
      ),
    );
  }
}

/// Switches between Arabic and English.
class LanguageButton extends ConsumerWidget {
  const LanguageButton({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final label = context.isArabic ? 'English' : 'العربية';
    void toggle() => ref.read(localeProvider.notifier).toggle();
    // Icon-only on narrow phones so titles keep their room.
    if (MediaQuery.sizeOf(context).width < 360) {
      return IconButton(tooltip: label, icon: const Icon(Icons.translate_rounded), onPressed: toggle);
    }
    return TextButton.icon(icon: const Icon(Icons.translate_rounded, size: 20), label: Text(label), onPressed: toggle);
  }
}

/// Button content that swaps to a small spinner while [busy].
class BusyLabel extends StatelessWidget {
  const BusyLabel({super.key, required this.busy, required this.label, this.color});
  final bool busy;
  final String label;
  final Color? color;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        if (busy) ...[
          SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: color ?? Theme.of(context).colorScheme.onPrimary)),
          const SizedBox(width: 10),
        ],
        Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
      ]);
}

void showError(BuildContext context, Object e) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(
    content: Row(children: [
      const Icon(Icons.error_outline_rounded, color: Colors.white),
      const SizedBox(width: 12),
      Expanded(child: Text('$e')),
    ]),
    backgroundColor: const Color(0xFFB91C1C),
  ));
}

void showInfo(BuildContext context, String msg) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(
    content: Row(children: [
      const Icon(Icons.check_circle_rounded, color: Color(0xFF4ADE80)),
      const SizedBox(width: 12),
      Expanded(child: Text(msg)),
    ]),
  ));
}
