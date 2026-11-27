import 'package:flutter/material.dart';

/// Design system: "Modern Premium" — shared with the admin dashboard and the
/// landing page. Navy ink, one sky-blue accent, cool neutral canvas, soft
/// layered shadows, 14 / 20 / 28 px radii, 48 px+ touch targets.
/// Font: IBM Plex Sans Arabic (Arabic + Latin).
class AppColors {
  static const brand = Color(0xFF0369A1); // primary blue (sky-700)
  static const brandLight = Color(0xFF38BDF8); // sky-400, gradients / dark mode
  static const brandDeep = Color(0xFF075985); // sky-800, gradient end
  static const navy = Color(0xFF0F172A); // headings / foreground
  static const navyDeep = Color(0xFF0B1220); // inverse surfaces
  static const lost = Color(0xFFC2410C); // orange-700: 5.2:1 on white
  static const found = Color(0xFF0F766E); // teal-700: 5.5:1 on white
  static const background = Color(0xFFF4F6FA); // canvas
  static const border = Color(0xFFE6EAF0);
  static const muted = Color(0xFF475569);

  // Dark-mode counterparts (lighter tints keep 4.5:1 on dark surfaces).
  static const lostDark = Color(0xFFFB923C);
  static const foundDark = Color(0xFF2DD4BF);

  /// Brand gradient used for hero surfaces and the logo mark.
  static const brandGradient = LinearGradient(
    begin: AlignmentDirectional.topStart,
    end: AlignmentDirectional.bottomEnd,
    colors: [Color(0xFF0EA5E9), brand, brandDeep],
  );
}

/// Corner radii used across the app.
class AppRadius {
  static const sm = 10.0;
  static const md = 14.0;
  static const lg = 20.0;
  static const xl = 28.0;
}

/// Soft, layered shadows (light mode). Dark mode relies on surface contrast instead.
class AppShadows {
  static List<BoxShadow> card(BuildContext context) => Theme.of(context).brightness == Brightness.dark
      ? const []
      : const [
          BoxShadow(color: Color(0x0A0F172A), blurRadius: 3, offset: Offset(0, 1)),
          BoxShadow(color: Color(0x0D0F172A), blurRadius: 16, spreadRadius: -4, offset: Offset(0, 6)),
        ];
  static List<BoxShadow> raised(BuildContext context) => Theme.of(context).brightness == Brightness.dark
      ? const []
      : const [
          BoxShadow(color: Color(0x140F172A), blurRadius: 24, spreadRadius: -6, offset: Offset(0, 12)),
          BoxShadow(color: Color(0x0A0F172A), blurRadius: 4, offset: Offset(0, 2)),
        ];
}

const fontFamily = 'IBMPlexSansArabic';

/// Lost / found colour for the current brightness.
Color typeColor(BuildContext context, bool lost) {
  final dark = Theme.of(context).brightness == Brightness.dark;
  return lost ? (dark ? AppColors.lostDark : AppColors.lost) : (dark ? AppColors.foundDark : AppColors.found);
}

ThemeData buildTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final base = ColorScheme.fromSeed(seedColor: AppColors.brand, brightness: brightness);
  final scheme = dark
      ? base.copyWith(
          primary: AppColors.brandLight,
          onPrimary: AppColors.navy,
          primaryContainer: const Color(0xFF0C3A5A),
          onPrimaryContainer: const Color(0xFFE0F2FE),
          secondaryContainer: const Color(0xFF16263F),
          onSecondaryContainer: const Color(0xFFE2E8F0),
          tertiaryContainer: const Color(0xFF3A2414),
          onTertiaryContainer: const Color(0xFFFED7AA),
          tertiary: AppColors.lostDark,
          surface: AppColors.navyDeep,
          onSurface: const Color(0xFFF1F5F9),
          surfaceContainerLowest: const Color(0xFF111A2E),
          surfaceContainerLow: const Color(0xFF0E1628),
          surfaceContainer: const Color(0xFF142036),
          surfaceContainerHigh: const Color(0xFF1B2740),
          surfaceContainerHighest: const Color(0xFF22304C),
          outline: const Color(0xFF64748B),
          outlineVariant: const Color(0xFF243149),
          onSurfaceVariant: const Color(0xFF94A3B8),
          error: const Color(0xFFF87171),
        )
      : base.copyWith(
          primary: AppColors.brand,
          onPrimary: Colors.white,
          primaryContainer: const Color(0xFFE0F2FE),
          onPrimaryContainer: const Color(0xFF0C4A6E),
          secondaryContainer: const Color(0xFFEFF6FF),
          onSecondaryContainer: AppColors.navy,
          tertiaryContainer: const Color(0xFFFFF7ED),
          onTertiaryContainer: const Color(0xFF7C2D12),
          tertiary: AppColors.lost,
          surface: Colors.white,
          onSurface: AppColors.navy,
          surfaceContainerLowest: Colors.white,
          surfaceContainerLow: const Color(0xFFF8FAFC),
          surfaceContainer: const Color(0xFFF1F5F9),
          surfaceContainerHigh: const Color(0xFFEDF1F6),
          surfaceContainerHighest: const Color(0xFFE8ECF1),
          outline: const Color(0xFF94A3B8),
          outlineVariant: AppColors.border,
          onSurfaceVariant: AppColors.muted,
          error: const Color(0xFFDC2626),
        );

  final canvas = dark ? AppColors.navyDeep : AppColors.background;
  final radius = BorderRadius.circular(AppRadius.md);
  final textTheme = (dark ? Typography.material2021().white : Typography.material2021().black)
      .apply(fontFamily: fontFamily, bodyColor: scheme.onSurface, displayColor: scheme.onSurface)
      .copyWith(
        headlineMedium: TextStyle(fontFamily: fontFamily, fontSize: 26, height: 1.3, fontWeight: FontWeight.w700, color: scheme.onSurface, letterSpacing: -0.3),
        headlineSmall: TextStyle(fontFamily: fontFamily, fontSize: 22, height: 1.35, fontWeight: FontWeight.w700, color: scheme.onSurface, letterSpacing: -0.2),
        titleLarge: TextStyle(fontFamily: fontFamily, fontSize: 20, height: 1.35, fontWeight: FontWeight.w700, color: scheme.onSurface),
        titleMedium: TextStyle(fontFamily: fontFamily, fontSize: 16, height: 1.4, fontWeight: FontWeight.w600, color: scheme.onSurface),
        titleSmall: TextStyle(fontFamily: fontFamily, fontSize: 14, height: 1.4, fontWeight: FontWeight.w600, color: scheme.onSurface),
        bodyLarge: TextStyle(fontFamily: fontFamily, fontSize: 16, height: 1.55, color: scheme.onSurface),
        bodyMedium: TextStyle(fontFamily: fontFamily, fontSize: 14.5, height: 1.55, color: scheme.onSurface),
        bodySmall: TextStyle(fontFamily: fontFamily, fontSize: 13, height: 1.5, color: scheme.onSurfaceVariant),
        labelLarge: const TextStyle(fontFamily: fontFamily, fontSize: 15, fontWeight: FontWeight.w600),
        labelMedium: TextStyle(fontFamily: fontFamily, fontSize: 12.5, fontWeight: FontWeight.w600, color: scheme.onSurfaceVariant),
      );

  const buttonSize = Size(64, 52);
  final buttonShape = RoundedRectangleBorder(borderRadius: radius);

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    fontFamily: fontFamily,
    textTheme: textTheme,
    scaffoldBackgroundColor: canvas,
    visualDensity: VisualDensity.standard,
    materialTapTargetSize: MaterialTapTargetSize.padded,
    splashFactory: InkSparkle.splashFactory,
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: PredictiveBackPageTransitionsBuilder(),
      TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
    }),
    appBarTheme: AppBarTheme(
      backgroundColor: canvas,
      foregroundColor: scheme.onSurface,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0.5,
      shadowColor: scheme.outlineVariant,
      centerTitle: false,
      titleSpacing: 20,
      titleTextStyle: textTheme.titleLarge,
    ),
    cardTheme: CardThemeData(
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      elevation: 0,
      color: scheme.surfaceContainerLowest,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.lg), side: BorderSide(color: scheme.outlineVariant)),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: scheme.surfaceContainerLowest,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: scheme.outline)),
      enabledBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: scheme.outlineVariant)),
      disabledBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: scheme.outlineVariant.withValues(alpha: 0.6))),
      focusedBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: scheme.primary, width: 1.8)),
      errorBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: scheme.error)),
      focusedErrorBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: scheme.error, width: 1.8)),
      labelStyle: TextStyle(color: scheme.onSurfaceVariant),
      floatingLabelStyle: WidgetStateTextStyle.resolveWith(
        (s) => TextStyle(color: s.contains(WidgetState.error) ? scheme.error : (s.contains(WidgetState.focused) ? scheme.primary : scheme.onSurfaceVariant), fontWeight: FontWeight.w600),
      ),
      hintStyle: TextStyle(color: scheme.onSurfaceVariant.withValues(alpha: 0.75)),
      prefixIconColor: scheme.onSurfaceVariant,
      suffixIconColor: scheme.onSurfaceVariant,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: buttonSize, shape: buttonShape, textStyle: textTheme.labelLarge, elevation: 0),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(minimumSize: buttonSize, shape: buttonShape, textStyle: textTheme.labelLarge),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: buttonSize,
        shape: buttonShape,
        side: BorderSide(color: scheme.outlineVariant, width: 1.2),
        foregroundColor: scheme.onSurface,
        backgroundColor: scheme.surfaceContainerLowest,
        textStyle: textTheme.labelLarge,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(minimumSize: const Size(48, 48), shape: buttonShape, textStyle: textTheme.labelLarge),
    ),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: const Size(48, 48))),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: scheme.primary,
      foregroundColor: scheme.onPrimary,
      elevation: 3,
      focusElevation: 4,
      hoverElevation: 4,
      highlightElevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.lg)),
      extendedTextStyle: textTheme.labelLarge,
      extendedPadding: const EdgeInsetsDirectional.only(start: 18, end: 22),
    ),
    navigationBarTheme: NavigationBarThemeData(
      height: 70,
      backgroundColor: scheme.surfaceContainerLowest,
      surfaceTintColor: Colors.transparent,
      indicatorColor: scheme.primaryContainer,
      indicatorShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
      elevation: 0,
      labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (s) => TextStyle(
          fontFamily: fontFamily,
          fontSize: 12,
          fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          color: s.contains(WidgetState.selected) ? scheme.primary : scheme.onSurfaceVariant,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (s) => IconThemeData(size: 24, color: s.contains(WidgetState.selected) ? (dark ? scheme.onPrimaryContainer : scheme.primary) : scheme.onSurfaceVariant),
      ),
    ),
    chipTheme: ChipThemeData(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
      side: BorderSide(color: scheme.outlineVariant),
      backgroundColor: scheme.surfaceContainerLowest,
      selectedColor: scheme.primaryContainer,
      labelStyle: TextStyle(fontFamily: fontFamily, fontSize: 13, fontWeight: FontWeight.w500, color: scheme.onSurface),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        backgroundColor: scheme.surfaceContainerLowest,
        selectedBackgroundColor: scheme.primaryContainer,
        selectedForegroundColor: dark ? scheme.onPrimaryContainer : const Color(0xFF0C4A6E),
        side: BorderSide(color: scheme.outlineVariant),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
        textStyle: const TextStyle(fontFamily: fontFamily, fontWeight: FontWeight.w600),
      ),
    ),
    searchBarTheme: SearchBarThemeData(
      elevation: const WidgetStatePropertyAll(0),
      backgroundColor: WidgetStatePropertyAll(scheme.surfaceContainerLowest),
      side: WidgetStateProperty.resolveWith((s) => BorderSide(color: s.contains(WidgetState.focused) ? scheme.primary : scheme.outlineVariant, width: s.contains(WidgetState.focused) ? 1.6 : 1)),
      shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: radius)),
      constraints: const BoxConstraints(minHeight: 52),
      padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 14)),
      hintStyle: WidgetStatePropertyAll(TextStyle(fontFamily: fontFamily, color: scheme.onSurfaceVariant)),
    ),
    listTileTheme: ListTileThemeData(
      minTileHeight: 56,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
      iconColor: scheme.onSurfaceVariant,
      titleTextStyle: textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w500),
      subtitleTextStyle: textTheme.bodySmall,
      shape: RoundedRectangleBorder(borderRadius: radius),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: scheme.surfaceContainerLowest,
      surfaceTintColor: Colors.transparent,
      elevation: 6,
      shadowColor: const Color(0x330F172A),
      shape: RoundedRectangleBorder(borderRadius: radius, side: BorderSide(color: scheme.outlineVariant)),
      textStyle: textTheme.bodyMedium,
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: scheme.surfaceContainerLowest,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.xl)),
      titleTextStyle: textTheme.titleLarge,
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: scheme.surfaceContainerLowest,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: scheme.outline.withValues(alpha: 0.5),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl))),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: dark ? const Color(0xFF22304C) : AppColors.navy,
      shape: RoundedRectangleBorder(borderRadius: radius),
      insetPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      contentTextStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14.5, color: Colors.white),
    ),
    tabBarTheme: TabBarThemeData(
      labelStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14.5, fontWeight: FontWeight.w700),
      unselectedLabelStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14.5, fontWeight: FontWeight.w500),
      labelColor: dark ? scheme.onPrimaryContainer : const Color(0xFF0C4A6E),
      unselectedLabelColor: scheme.onSurfaceVariant,
      indicatorSize: TabBarIndicatorSize.tab,
      indicator: BoxDecoration(color: scheme.primaryContainer, borderRadius: BorderRadius.circular(AppRadius.sm)),
      dividerColor: Colors.transparent,
      splashBorderRadius: BorderRadius.circular(AppRadius.sm),
    ),
    dividerTheme: DividerThemeData(color: scheme.outlineVariant, space: 1, thickness: 1),
    badgeTheme: BadgeThemeData(backgroundColor: scheme.error, textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 11, fontWeight: FontWeight.w600)),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: scheme.primary, linearTrackColor: scheme.primaryContainer, linearMinHeight: 3),
    datePickerTheme: DatePickerThemeData(
      backgroundColor: scheme.surfaceContainerLowest,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.xl)),
    ),
  );
}

const statusLabels = {
  'pending': 'Pending review',
  'approved': 'Published',
  'rejected': 'Rejected',
  'matched': 'Matched',
  'returned': 'Returned',
  'closed': 'Closed',
  'suggested': 'Suggested',
  'confirmed': 'Confirmed',
  'dismissed': 'Dismissed',
  'cancelled': 'Cancelled',
};

/// Status colours with >= 4.5:1 text contrast: -700 shades on light surfaces,
/// -300/-400 shades on dark surfaces.
Color statusColor(String s, {bool dark = false}) => switch (s) {
      'pending' || 'suggested' => dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309), // amber
      'approved' || 'confirmed' => dark ? const Color(0xFF4ADE80) : const Color(0xFF15803D), // green
      'rejected' => dark ? const Color(0xFFF87171) : const Color(0xFFB91C1C), // red
      'matched' => dark ? const Color(0xFFC4B5FD) : const Color(0xFF6D28D9), // violet
      'returned' => dark ? const Color(0xFF7DD3FC) : const Color(0xFF0369A1), // sky
      _ => dark ? const Color(0xFFCBD5E1) : const Color(0xFF475569), // slate
    };

IconData statusIcon(String s) => switch (s) {
      'pending' || 'suggested' => Icons.schedule,
      'approved' || 'confirmed' => Icons.check_circle_outline,
      'rejected' => Icons.block,
      'matched' => Icons.link,
      'returned' => Icons.volunteer_activism_outlined,
      _ => Icons.remove_circle_outline,
    };
