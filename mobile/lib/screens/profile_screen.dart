import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/i18n.dart';
import '../core/providers.dart';
import '../core/push.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'auth_screens.dart' show libyanCities;
import 'claims_screen.dart';
import 'notifications_screen.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  Future<void> _edit(BuildContext context, WidgetRef ref, String? name, String? city) async {
    final nameCtrl = TextEditingController(text: name);
    String? selected = libyanCities.contains(city) ? city : null;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: Text(context.tr('Edit profile')),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: nameCtrl, decoration: InputDecoration(labelText: context.tr('Display name'), prefixIcon: const Icon(Icons.badge_outlined))),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: selected,
              decoration: InputDecoration(labelText: context.tr('City'), prefixIcon: const Icon(Icons.location_city_rounded)),
              items: libyanCities.map((c) => DropdownMenuItem(value: c, child: Text(context.city(c)))).toList(),
              onChanged: (v) => setState(() => selected = v),
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(context.tr('Cancel'))),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(context.tr('Save'))),
          ],
        ),
      ),
    );
    if (ok != true) return;
    try {
      await ref.read(apiProvider).updateMe(displayName: nameCtrl.text.trim(), city: selected);
      ref.invalidate(meProvider);
    } catch (e) {
      if (context.mounted) showError(context, e);
    }
  }

  Future<void> _signOut(BuildContext context, WidgetRef ref) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(context.tr('Sign out')),
        content: Text(context.tr('Are you sure you want to sign out?')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(context.tr('Cancel'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(context.tr('Sign out'))),
        ],
      ),
    );
    if (ok != true) return;
    await PushService.unregister(ref.read(apiProvider));
    await Supabase.instance.client.auth.signOut();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    final scheme = Theme.of(context).colorScheme;
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Profile'))),
      body: AsyncView(
        value: me,
        onRetry: () => ref.invalidate(meProvider),
        data: (m) => ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
          // Identity card
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: AppColors.brandGradient,
              borderRadius: BorderRadius.circular(AppRadius.lg),
              boxShadow: [BoxShadow(color: AppColors.brand.withValues(alpha: 0.25), blurRadius: 20, spreadRadius: -8, offset: const Offset(0, 10))],
            ),
            child: Row(children: [
              Container(
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.25)),
                child: NameAvatar(m.displayName ?? '?', radius: 32),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(m.displayName ?? '', style: t.titleLarge?.copyWith(color: Colors.white), overflow: TextOverflow.ellipsis),
                  const SizedBox(height: 4),
                  if (m.city != null)
                    _HeaderMeta(icon: Icons.place_outlined, text: context.city(m.city)),
                  if (m.phone != null) _HeaderMeta(icon: Icons.phone_iphone_rounded, text: '\u2066${m.phone}\u2069'),
                ]),
              ),
              IconButton(
                tooltip: context.tr('Edit profile'),
                style: IconButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: 0.16), foregroundColor: Colors.white),
                icon: const Icon(Icons.edit_outlined),
                onPressed: () => _edit(context, ref, m.displayName, m.city),
              ),
            ]),
          ),
          if (m.isBlocked)
            InfoBanner(
              icon: Icons.block_rounded,
              tone: BannerTone.danger,
              text: context.tr('Your account is blocked. You can browse, but not publish or message.'),
            ),

          _GroupLabel(context.tr('Activity')),
          _Group(children: [
            _Tile(
              icon: Icons.notifications_outlined,
              color: const Color(0xFF7C3AED),
              title: context.tr('Notifications'),
              badge: m.unread,
              onTap: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationsScreen()));
                ref.invalidate(meProvider);
              },
            ),
            _Tile(
              icon: Icons.verified_user_outlined,
              color: const Color(0xFF0F766E),
              title: context.tr('Contact requests'),
              onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ClaimsScreen())),
            ),
          ]),

          _GroupLabel(context.tr('Settings')),
          _Group(children: [
            _Tile(
              icon: Icons.person_outline_rounded,
              color: scheme.primary,
              title: context.tr('Edit profile'),
              onTap: () => _edit(context, ref, m.displayName, m.city),
            ),
            _Tile(
              icon: Icons.translate_rounded,
              color: const Color(0xFFB45309),
              title: context.tr('Language'),
              value: context.isArabic ? 'العربية' : 'English',
              onTap: () => ref.read(localeProvider.notifier).toggle(),
            ),
          ]),

          _GroupLabel(context.tr('Privacy')),
          AppCard(
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.shield_outlined, color: scheme.primary),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  context.tr(
                      'Your phone number is never shown to other users. Photos are analysed by an AI model to suggest matches; photos of identity documents are not sent to the AI. Final decisions are always made by people.'),
                  style: t.bodySmall?.copyWith(height: 1.6),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 20),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(foregroundColor: scheme.error, side: BorderSide(color: scheme.error.withValues(alpha: 0.35))),
            icon: const Icon(Icons.logout_rounded),
            label: Text(context.tr('Sign out')),
            onPressed: () => _signOut(context, ref),
          ),
        ]),
      ),
    );
  }
}

class _HeaderMeta extends StatelessWidget {
  const _HeaderMeta({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 2),
        child: Row(children: [
          Icon(icon, size: 15, color: Colors.white.withValues(alpha: 0.8)),
          const SizedBox(width: 5),
          Flexible(child: Text(text, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white.withValues(alpha: 0.9), fontSize: 13.5))),
        ]),
      );
}

class _GroupLabel extends StatelessWidget {
  const _GroupLabel(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsetsDirectional.only(start: 6, top: 24, bottom: 8),
        child: Text(text, style: Theme.of(context).textTheme.labelMedium),
      );
}

class _Group extends StatelessWidget {
  const _Group({required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => AppCard(
        padding: EdgeInsets.zero,
        child: Column(children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const Divider(indent: 64),
            children[i],
          ],
        ]),
      );
}

class _Tile extends StatelessWidget {
  const _Tile({required this.icon, required this.color, required this.title, required this.onTap, this.value, this.badge = 0});
  final IconData icon;
  final Color color;
  final String title;
  final String? value;
  final int badge;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      onTap: onTap,
      shape: const RoundedRectangleBorder(),
      contentPadding: const EdgeInsetsDirectional.only(start: 14, end: 10),
      leading: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(AppRadius.sm)),
        child: Icon(icon, size: 20, color: color),
      ),
      title: Text(title),
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        if (badge > 0) Badge(label: Text('$badge')),
        if (value != null) Text(value!, style: Theme.of(context).textTheme.bodySmall),
        const SizedBox(width: 4),
        Icon(Icons.chevron_right_rounded, color: scheme.onSurfaceVariant.withValues(alpha: 0.6)),
      ]),
    );
  }
}
