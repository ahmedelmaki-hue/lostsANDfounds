import 'package:flutter/material.dart';

import '../core/i18n.dart';
import '../core/theme.dart';

/// Explains a match score from the factors of the proposal's weighted formula
/// (category 30%, colour 20%, brand 15%, distance 15%, time 10%, marks 10%).
/// A full match shows a check, a partial or unknown one a neutral mark, a clash a cross.
class MatchFactors extends StatelessWidget {
  const MatchFactors({super.key, required this.factors, this.distanceKm, this.dayGap});
  final Map<String, double> factors;
  final double? distanceKm;
  final int? dayGap;

  @override
  Widget build(BuildContext context) {
    final items = <_Item>[];
    void add(String key, String full, String partial, String none) {
      final v = factors[key];
      if (v == null) return;
      items.add(
        v >= 1
            ? _Item(full, _Level.full)
            : v > 0
            ? _Item(partial, _Level.partial)
            : _Item(none, _Level.none),
      );
    }

    add('category', 'Same kind of item', 'Same category', 'Different category');
    add('colour', 'Same colour', 'Similar or unknown colour', 'Different colour');
    add('brand', 'Same brand', 'Brand unknown', 'Different brand');
    if (factors['distance'] != null && distanceKm != null) {
      final v = factors['distance']!;
      final label = distanceKm! < 1 ? context.tr('Less than 1 km') : context.tr('About {km} km', {'km': distanceKm!.round()});
      items.add(
        _Item(
          label,
          v >= 0.8
              ? _Level.full
              : v > 0
              ? _Level.partial
              : _Level.none,
          translated: true,
        ),
      );
    }
    if (factors['time'] != null && dayGap != null) {
      final d = dayGap!.abs();
      final label = d == 0
          ? context.tr('Same day')
          : context.isArabic
          ? (d == 1
                ? 'بفارق يوم واحد'
                : d == 2
                ? 'بفارق يومين'
                : d <= 10
                ? 'بفارق $d أيام'
                : 'بفارق $d يوماً')
          : (d == 1 ? '1 day apart' : '$d days apart');
      final v = factors['time']!;
      items.add(
        _Item(
          label,
          v >= 0.9
              ? _Level.full
              : v > 0
              ? _Level.partial
              : _Level.none,
          translated: true,
        ),
      );
    }
    if ((factors['marks'] ?? 0) > 0.5) items.add(_Item('Shared marks', _Level.full));

    return Wrap(spacing: 6, runSpacing: 6, children: [for (final i in items) _Chip(i)]);
  }
}

enum _Level { full, partial, none }

class _Item {
  const _Item(this.label, this.level, {this.translated = false});
  final String label;
  final _Level level;
  final bool translated;
}

class _Chip extends StatelessWidget {
  const _Chip(this.item);
  final _Item item;
  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final scheme = Theme.of(context).colorScheme;
    final color = switch (item.level) {
      _Level.full => dark ? AppColors.foundDark : AppColors.found,
      _Level.partial => scheme.onSurfaceVariant,
      _Level.none => scheme.error,
    };
    final icon = switch (item.level) {
      _Level.full => Icons.check_rounded,
      _Level.partial => Icons.remove_rounded,
      _Level.none => Icons.close_rounded,
    };
    return Container(
      padding: const EdgeInsetsDirectional.fromSTEB(6, 3, 10, 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        border: Border.all(color: color.withValues(alpha: 0.3)),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 4),
          Text(
            item.translated ? item.label : context.tr(item.label),
            style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 12, height: 1.3),
          ),
        ],
      ),
    );
  }
}

/// "Strong match" (80+, both people were notified) or "Possible match — check it
/// yourself" (50-79, shown without a notification), as in the proposal.
class MatchStrength extends StatelessWidget {
  const MatchStrength(this.score, {super.key});
  final num score;
  @override
  Widget build(BuildContext context) {
    final strong = score >= 80;
    final t = Theme.of(context).textTheme;
    return Text(
      context.tr(strong ? 'Strong match' : 'Possible match — check it yourself'),
      style: t.labelMedium?.copyWith(color: strong ? (Theme.of(context).brightness == Brightness.dark ? AppColors.foundDark : AppColors.found) : null),
    );
  }
}
