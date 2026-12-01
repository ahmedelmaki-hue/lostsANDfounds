import 'package:flutter/widgets.dart';

import 'i18n.dart';

/// Colours offered in the report form. The stored value is the English key,
/// the same normalised names the matching engine compares (filterScore.ts).
class ItemColor {
  const ItemColor(this.key, this.en, this.ar, this.swatch);
  final String key;
  final String en;
  final String ar;

  /// Null for "multicolour" (shown with an icon instead of a swatch).
  final Color? swatch;
}

const itemColors = [
  ItemColor('black', 'Black', 'أسود', Color(0xFF111827)),
  ItemColor('white', 'White', 'أبيض', Color(0xFFFFFFFF)),
  ItemColor('gray', 'Gray', 'رمادي', Color(0xFF9CA3AF)),
  ItemColor('silver', 'Silver', 'فضي', Color(0xFFC0C4CC)),
  ItemColor('gold', 'Gold', 'ذهبي', Color(0xFFD4A017)),
  ItemColor('red', 'Red', 'أحمر', Color(0xFFDC2626)),
  ItemColor('blue', 'Blue', 'أزرق', Color(0xFF2563EB)),
  ItemColor('navy', 'Navy', 'كحلي', Color(0xFF1E3A8A)),
  ItemColor('green', 'Green', 'أخضر', Color(0xFF16A34A)),
  ItemColor('brown', 'Brown', 'بني', Color(0xFF8B5A2B)),
  ItemColor('beige', 'Beige', 'بيج', Color(0xFFE8D8B9)),
  ItemColor('yellow', 'Yellow', 'أصفر', Color(0xFFFACC15)),
  ItemColor('orange', 'Orange', 'برتقالي', Color(0xFFF97316)),
  ItemColor('pink', 'Pink', 'وردي', Color(0xFFF472B6)),
  ItemColor('purple', 'Purple', 'بنفسجي', Color(0xFF9333EA)),
  ItemColor('multicolor', 'Multicolour', 'متعدد الألوان', null),
];

ItemColor? itemColorByKey(String? key) {
  if (key == null) return null;
  final k = key.trim().toLowerCase();
  for (final c in itemColors) {
    if (c.key == k) return c;
  }
  return null;
}

extension ItemColorContext on BuildContext {
  /// Colour name in the current language. Older reports with a typed colour
  /// (before the colour list) are shown as they were written.
  String colorName(String? key) {
    final c = itemColorByKey(key);
    if (c == null) return key ?? '';
    return isArabic ? c.ar : c.en;
  }
}
