import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/providers.dart';
import '../widgets/common.dart';
import 'chat_screen.dart';
import 'claims_screen.dart';
import 'report_detail_screen.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  IconData _icon(String type) => switch (type) {
        'match' => Icons.auto_awesome_rounded,
        'message' => Icons.chat_bubble_outline_rounded,
        'claim_new' || 'claim_decision' => Icons.verified_user_outlined,
        'report_approved' => Icons.check_circle_outline_rounded,
        'report_rejected' => Icons.block_rounded,
        _ => Icons.notifications_outlined,
      };

  Color _color(BuildContext context, String type) => switch (type) {
        'match' => const Color(0xFF7C3AED),
        'message' => Theme.of(context).colorScheme.primary,
        'claim_new' || 'claim_decision' => const Color(0xFF0F766E),
        'report_approved' => const Color(0xFF15803D),
        'report_rejected' => const Color(0xFFB91C1C),
        _ => Theme.of(context).colorScheme.onSurfaceVariant,
      };

  void _open(BuildContext context, WidgetRef ref, AppNotification n) {
    // Opening a notification marks it as read, so the badge goes down at once.
    if (!n.read) {
      ref.read(apiProvider).markNotificationRead(n.id).then((_) {
        ref.invalidate(notificationsProvider);
        ref.invalidate(badgeCountsProvider);
        ref.invalidate(meProvider);
      }).catchError((_) {});
    }
    final d = n.data;
    Widget? page;
    if (d['conversation_id'] != null) {
      page = ChatScreen(conversationId: d['conversation_id'], title: n.title);
    } else if (n.type.startsWith('claim')) {
      page = const ClaimsScreen();
    } else if (d['report_id'] != null) {
      page = ReportDetailScreen(reportId: d['report_id']);
    }
    if (page != null) Navigator.push(context, MaterialPageRoute(builder: (_) => page!));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(notificationsProvider);
    final scheme = Theme.of(context).colorScheme;
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Notifications')), actions: [
        TextButton.icon(
          icon: const Icon(Icons.done_all_rounded, size: 20),
          onPressed: () async {
            await ref.read(apiProvider).markAllRead();
            ref.invalidate(notificationsProvider);
            ref.invalidate(meProvider);
            ref.invalidate(badgeCountsProvider);
          },
          label: Text(context.tr('Mark all read')),
        ),
        const SizedBox(width: 8),
      ]),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(notificationsProvider.future),
        child: AsyncView(
          value: list,
          loading: const TileListSkeleton(),
          onRetry: () => ref.invalidate(notificationsProvider),
          data: (items) => items.isEmpty
              ? ListView(children: [
                  EmptyState(icon: Icons.notifications_none_rounded, title: context.tr('You are all caught up'), text: context.tr('No notifications yet.')),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                  itemCount: items.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (_, i) {
                    final n = items[i];
                    final color = _color(context, n.type);
                    return AppCard(
                      onTap: () => _open(context, ref, n),
                      padding: const EdgeInsets.all(14),
                      color: n.read ? null : scheme.primaryContainer.withValues(alpha: 0.35),
                      borderColor: n.read ? null : scheme.primary.withValues(alpha: 0.18),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
                          child: Icon(_icon(n.type), color: color, size: 21),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Row(children: [
                              Expanded(child: Text(n.title, style: t.titleSmall?.copyWith(fontWeight: n.read ? FontWeight.w500 : FontWeight.w700))),
                              if (!n.read)
                                Container(
                                  width: 8,
                                  height: 8,
                                  margin: const EdgeInsetsDirectional.only(start: 8),
                                  decoration: BoxDecoration(color: scheme.primary, shape: BoxShape.circle),
                                ),
                            ]),
                            const SizedBox(height: 3),
                            Text(n.body, style: t.bodySmall?.copyWith(color: scheme.onSurface.withValues(alpha: 0.8))),
                            const SizedBox(height: 6),
                            Text(context.fmtDate(n.createdAt.toLocal(), 'd MMM, HH:mm'), style: t.bodySmall?.copyWith(fontSize: 12)),
                          ]),
                        ),
                      ]),
                    );
                  },
                ),
        ),
      ),
    );
  }
}
