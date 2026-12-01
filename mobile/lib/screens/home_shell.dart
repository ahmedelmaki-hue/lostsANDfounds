import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/providers.dart';
import '../core/push.dart';
import '../core/theme.dart';
import '../main.dart';
import 'browse_screen.dart';
import 'conversations_screen.dart';
import 'my_reports_screen.dart';
import 'profile_screen.dart';
import 'report_form_screen.dart';
import 'smart_search_screen.dart';

class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key});
  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  int _index = 0;
  Timer? _badgeTimer;

  @override
  void initState() {
    super.initState();
    // Register for push notifications once signed in.
    WidgetsBinding.instance.addPostFrameCallback((_) => PushService.register(
          ref.read(apiProvider),
          messengerKey,
          navigatorKey,
          // A push means something changed: refresh the unread badges and the
          // home screen's pending-requests card right away.
          onReceived: () {
            if (!mounted) return;
            ref.invalidate(badgeCountsProvider);
            ref.invalidate(incomingClaimsProvider);
          },
        ));
    // Keep the unread badges and pending requests fresh while the app is open.
    _badgeTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      ref.invalidate(badgeCountsProvider);
      ref.invalidate(incomingClaimsProvider);
    });
  }

  @override
  void dispose() {
    _badgeTimer?.cancel();
    super.dispose();
  }

  Future<void> _newReport() async {
    final type = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.tr('New report'), style: Theme.of(ctx).textTheme.titleLarge),
            const SizedBox(height: 4),
            Text(context.tr('What would you like to report?'), style: Theme.of(ctx).textTheme.bodySmall),
            const SizedBox(height: 18),
            _ReportChoice(
              icon: Icons.search_off_rounded,
              color: typeColor(ctx, true),
              title: context.tr('I lost something'),
              subtitle: context.tr('Publish a lost item report'),
              onTap: () => Navigator.pop(ctx, 'lost'),
            ),
            const SizedBox(height: 12),
            _ReportChoice(
              icon: Icons.volunteer_activism_rounded,
              color: typeColor(ctx, false),
              title: context.tr('I found something'),
              subtitle: context.tr('Help the owner get it back'),
              onTap: () => Navigator.pop(ctx, 'found'),
            ),
          ]),
        ),
      ),
    );
    if (type == null || !mounted) return;
    final created = await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => ReportFormScreen(type: type)));
    if (created == true) {
      ref.invalidate(myReportsProvider);
      setState(() => _index = 2);
    }
  }

  @override
  Widget build(BuildContext context) {
    // Badge counts; on a failed refresh the last known values stay on screen.
    final badges = ref.watch(badgeCountsProvider).value;
    final unread = badges?.notifications ?? ref.watch(meProvider).value?.unread ?? 0;
    final unreadChats = badges?.conversations ?? 0;
    // No public map tab: exact report locations are private (owner and admins only).
    const pages = [BrowseScreen(), SmartSearchScreen(), MyReportsScreen(), ConversationsScreen(), ProfileScreen()];
    return Scaffold(
      body: IndexedStack(index: _index, children: pages),
      // Hidden on the smart search tab so it does not cover the search form.
      floatingActionButton: _index == 0 || _index == 2
          ? FloatingActionButton.extended(onPressed: _newReport, icon: const Icon(Icons.add_rounded), label: Text(context.tr('Report')))
          : null,
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(border: Border(top: BorderSide(color: Theme.of(context).colorScheme.outlineVariant))),
        child: NavigationBar(
          selectedIndex: _index,
          // On narrow phones long labels (e.g. "الملف الشخصي") would wrap; show only the active one.
          labelBehavior: MediaQuery.sizeOf(context).width < 360 ? NavigationDestinationLabelBehavior.onlyShowSelected : null,
          onDestinationSelected: (i) {
            setState(() => _index = i);
            if (i == 2) ref.invalidate(myReportsProvider);
            if (i == 3) ref.invalidate(conversationsProvider);
            ref.invalidate(badgeCountsProvider);
          },
          destinations: [
            NavigationDestination(icon: const Icon(Icons.explore_outlined), selectedIcon: const Icon(Icons.explore), label: context.tr('Browse')),
            NavigationDestination(icon: const Icon(Icons.auto_awesome_outlined), selectedIcon: const Icon(Icons.auto_awesome), label: context.tr('Smart search')),
            NavigationDestination(icon: const Icon(Icons.inventory_2_outlined), selectedIcon: const Icon(Icons.inventory_2), label: context.tr('My reports')),
            NavigationDestination(
              icon: Badge(isLabelVisible: unreadChats > 0, label: Text('$unreadChats'), child: const Icon(Icons.chat_bubble_outline_rounded)),
              selectedIcon: Badge(isLabelVisible: unreadChats > 0, label: Text('$unreadChats'), child: const Icon(Icons.chat_bubble_rounded)),
              label: context.tr('Messages'),
            ),
            NavigationDestination(
              icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), child: const Icon(Icons.person_outline_rounded)),
              selectedIcon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), child: const Icon(Icons.person_rounded)),
              label: context.tr('Profile'),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReportChoice extends StatelessWidget {
  const _ReportChoice({required this.icon, required this.color, required this.title, required this.subtitle, required this.onTap});
  final IconData icon;
  final Color color;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(AppRadius.lg);
    return Material(
      color: color.withValues(alpha: 0.06),
      shape: RoundedRectangleBorder(borderRadius: r, side: BorderSide(color: color.withValues(alpha: 0.22))),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(AppRadius.md)),
              child: Icon(icon, color: Colors.white, size: 26),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 2),
                Text(subtitle, style: Theme.of(context).textTheme.bodySmall),
              ]),
            ),
            Icon(Icons.chevron_right_rounded, color: color),
          ]),
        ),
      ),
    );
  }
}
