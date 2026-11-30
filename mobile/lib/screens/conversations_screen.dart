import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'chat_screen.dart';

class ConversationsScreen extends ConsumerWidget {
  const ConversationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final convs = ref.watch(conversationsProvider);
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Messages'))),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(conversationsProvider.future),
        child: AsyncView(
          value: convs,
          loading: const TileListSkeleton(),
          onRetry: () => ref.invalidate(conversationsProvider),
          data: (items) => items.isEmpty
              ? ListView(children: [
                  EmptyState(
                    icon: Icons.forum_outlined,
                    title: context.tr('No messages yet'),
                    text: context.tr('No conversations yet.\nSend a contact request from a report — the chat opens when it is accepted.'),
                  ),
                ])
              : ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
                  AppCard(
                    padding: EdgeInsets.zero,
                    child: Column(children: [
                      for (var i = 0; i < items.length; i++) ...[
                        if (i > 0) const Divider(indent: 78),
                        Builder(builder: (context) {
                          final c = items[i];
                          final lost = c.reportType == 'lost';
                          return InkWell(
                            onTap: () async {
                              await Navigator.push(
                                context,
                                MaterialPageRoute(builder: (_) => ChatScreen(conversationId: c.id, title: '${c.otherName} · ${c.reportTitle}')),
                              );
                              ref.invalidate(conversationsProvider);
                              ref.invalidate(badgeCountsProvider);
                            },
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Stack(clipBehavior: Clip.none, children: [
                                  NameAvatar(c.otherName, radius: 24),
                                  PositionedDirectional(
                                    end: -2,
                                    bottom: -2,
                                    child: Container(
                                      padding: const EdgeInsets.all(3),
                                      decoration: BoxDecoration(color: typeColor(context, lost), shape: BoxShape.circle, border: Border.all(color: Theme.of(context).colorScheme.surface, width: 2)),
                                      child: Icon(lost ? Icons.search_off_rounded : Icons.inventory_2_outlined, size: 10, color: Colors.white),
                                    ),
                                  ),
                                ]),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Row(children: [
                                      Expanded(
                                        child: Text(c.otherName,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: t.titleSmall?.copyWith(fontWeight: c.unread ? FontWeight.w800 : null)),
                                      ),
                                      const SizedBox(width: 8),
                                      Text(context.fmtDate(c.lastMessageAt.toLocal(), 'd MMM'),
                                          style: t.bodySmall?.copyWith(
                                              fontSize: 12, color: c.unread ? Theme.of(context).colorScheme.primary : null, fontWeight: c.unread ? FontWeight.w700 : null)),
                                      if (c.unread) ...[
                                        const SizedBox(width: 6),
                                        Container(width: 9, height: 9, decoration: BoxDecoration(color: Theme.of(context).colorScheme.primary, shape: BoxShape.circle)),
                                      ],
                                    ]),
                                    const SizedBox(height: 2),
                                    Text(c.reportTitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall?.copyWith(color: typeColor(context, lost), fontWeight: FontWeight.w600)),
                                    const SizedBox(height: 2),
                                    Text(c.lastMessage ?? context.tr('No messages yet'),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: c.unread ? t.bodySmall?.copyWith(fontWeight: FontWeight.w700, color: Theme.of(context).colorScheme.onSurface) : t.bodySmall),
                                  ]),
                                ),
                              ]),
                            ),
                          );
                        }),
                      ],
                    ]),
                  ),
                ]),
        ),
      ),
    );
  }
}
