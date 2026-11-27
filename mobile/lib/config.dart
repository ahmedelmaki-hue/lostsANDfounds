import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;

/// App configuration. Values come from --dart-define (or --dart-define-from-file)
/// when given; otherwise from the bundled `config.json` asset, so a plain
/// `flutter run` / `flutter build apk` also works. See config.example.json.
class AppConfig {
  static String supabaseUrl = const String.fromEnvironment('SUPABASE_URL');
  static String supabaseAnonKey = const String.fromEnvironment('SUPABASE_ANON_KEY');

  /// 10.0.2.2 is the host machine as seen from the Android emulator.
  static String apiUrl = const String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000');

  static const photoBucket = 'report-photos';

  /// Default country code for phone numbers (Libya).
  static const defaultCountryCode = '+218';

  static bool get isConfigured => supabaseUrl.isNotEmpty && supabaseAnonKey.isNotEmpty;

  /// Fills in values not passed with --dart-define from the bundled config.json.
  static Future<void> load() async {
    if (isConfigured) return;
    try {
      final j = jsonDecode(await rootBundle.loadString('config.json')) as Map<String, dynamic>;
      supabaseUrl = (j['SUPABASE_URL'] as String?) ?? '';
      supabaseAnonKey = (j['SUPABASE_ANON_KEY'] as String?) ?? '';
      if (!const bool.hasEnvironment('API_URL') && j['API_URL'] is String) apiUrl = j['API_URL'];
    } catch (_) {
      // No usable config.json bundled: the app shows the "not configured" screen.
    }
  }
}
