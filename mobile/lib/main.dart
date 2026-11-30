import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'config.dart';
import 'core/i18n.dart';
import 'core/providers.dart';
import 'core/push.dart';
import 'core/theme.dart';
import 'screens/auth_screens.dart';
import 'screens/home_shell.dart';
import 'widgets/common.dart';

final messengerKey = GlobalKey<ScaffoldMessengerState>();
/// Lets a tapped push notification open a screen from outside the widget tree.
final navigatorKey = GlobalKey<NavigatorState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await I18n.loadSaved();
  await AppConfig.load();
  if (AppConfig.isConfigured) {
    await Supabase.initialize(url: AppConfig.supabaseUrl, publishableKey: AppConfig.supabaseAnonKey);
    await PushService.init();
  }
  runApp(const ProviderScope(child: LostFoundApp()));
}

class LostFoundApp extends ConsumerWidget {
  const LostFoundApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final locale = ref.watch(localeProvider);
    return MaterialApp(
      title: locale.languageCode == 'ar' ? 'المفقودات ليبيا' : 'Lost & Found Libya',
      locale: locale,
      supportedLocales: I18n.supportedLocales,
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: messengerKey,
      navigatorKey: navigatorKey,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      home: AppConfig.isConfigured ? const AuthGate() : const _NotConfigured(),
    );
  }
}

/// Routes between sign-in, profile completion and the main app.
class AuthGate extends ConsumerWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    return session.when(
      loading: () => const _Splash(),
      error: (e, _) => Scaffold(body: Center(child: Text('$e'))),
      data: (s) {
        if (s == null) return const PhoneLoginScreen();
        final me = ref.watch(meProvider);
        return me.when(
          loading: () => const _Splash(),
          error: (e, _) => Scaffold(
            body: SafeArea(
              child: Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(24),
                  child: EmptyState(
                    icon: Icons.cloud_off_rounded,
                    title: context.tr('Something went wrong'),
                    text: context.tr('Could not reach the server.\n{error}', {'error': e}),
                    action: Column(mainAxisSize: MainAxisSize.min, children: [
                      FilledButton.icon(onPressed: () => ref.invalidate(meProvider), icon: const Icon(Icons.refresh_rounded), label: Text(context.tr('Retry'))),
                      const SizedBox(height: 8),
                      TextButton(onPressed: () => Supabase.instance.client.auth.signOut(), child: Text(context.tr('Sign out'))),
                    ]),
                  ),
                ),
              ),
            ),
          ),
          data: (m) {
            if (m.displayName == null || m.displayName!.isEmpty) return const ProfileSetupScreen();
            return const HomeShell();
          },
        );
      },
    );
  }
}

/// Brand splash shown while the session and profile load.
class _Splash extends StatelessWidget {
  const _Splash();
  @override
  Widget build(BuildContext context) => const Scaffold(
        body: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            LogoMark(size: 76),
            SizedBox(height: 28),
            SizedBox(width: 28, height: 28, child: CircularProgressIndicator(strokeWidth: 2.6)),
          ]),
        ),
      );
}

class _NotConfigured extends StatelessWidget {
  const _NotConfigured();
  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: EmptyState(
                icon: Icons.settings_outlined,
                text: context.tr('App not configured.\nCopy config.example.json to config.json, fill it in, and rebuild the app.'),
              ),
            ),
          ),
        ),
      );
}
