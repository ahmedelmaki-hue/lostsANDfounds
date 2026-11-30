import 'package:flutter/material.dart' hide Thumb;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'chat_screen.dart';

/// Contact requests: received (on my reports) and sent (by me).
/// A private chat opens only when the report owner accepts a request.
class ClaimsScreen extends ConsumerWidget {
  const ClaimsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text(context.tr('Contact requests')),
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(60),
            child: Container(
              height: 48,
              margin: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surfaceContainer,
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: TabBar(tabs: [Tab(text: context.tr('Received')), Tab(text: context.tr('Sent'))]),
            ),
          ),
        ),
        body: TabBarView(children: [
          _ClaimList(provider: incomingClaimsProvider, incoming: true),
          _ClaimList(provider: myClaimsProvider, incoming: false),
        ]),
      ),
    );
  }
}

class _ClaimList extends ConsumerWidget {
  const _ClaimList({required this.provider, required this.incoming});
  final FutureProvider<List<Claim>> provider;
  final bool incoming;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return RefreshIndicator(
      onRefresh: () => ref.refresh(provider.future),
      child: AsyncView(
        value: ref.watch(provider),
        loading: const ReportListSkeleton(count: 3),
        onRetry: () => ref.invalidate(provider),
        data: (claims) => claims.isEmpty
            ? ListView(children: [
                EmptyState(
                  icon: Icons.verified_user_outlined,
                  title: context.tr('No requests yet'),
                  text: context.tr(incoming ? 'Nobody has sent a request on your reports yet.' : 'You have not sent any request.'),
                ),
              ])
            : ListView(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                children: claims.map((c) => _ClaimCard(claim: c, incoming: incoming, onChanged: () => ref.invalidate(provider))).toList(),
              ),
      ),
    );
  }
}

class _ClaimCard extends ConsumerWidget {
  const _ClaimCard({required this.claim, required this.incoming, required this.onChanged});
  final Claim claim;
  final bool incoming;
  final VoidCallback onChanged;

  Future<void> _run(BuildContext context, Future<void> Function() fn) async {
    try {
      await fn();
      onChanged();
    } catch (e) {
      if (context.mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final api = ref.read(apiProvider);
    final c = claim;
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final pending = c.status == 'pending';
    return AppCard(
      margin: const EdgeInsets.only(bottom: 12),
      padding: EdgeInsets.zero,
      borderColor: pending ? statusColor('pending').withValues(alpha: 0.35) : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 0),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Thumb(c.report?.photoUrls.firstOrNull, size: 52),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(c.report?.title ?? context.tr('Item'), style: t.titleMedium, maxLines: 2, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 2),
                Text(
                  [if (incoming) context.tr('From {name}', {'name': c.requesterName}), context.fmtDate(c.createdAt.toLocal())].join(' · '),
                  style: t.bodySmall,
                ),
              ]),
            ),
            const SizedBox(width: 8),
            StatusChip(c.status),
          ]),
        ),
        const SizedBox(height: 14),
        _Block(
          icon: Icons.format_quote_rounded,
          color: scheme.primary,
          label: context.tr(incoming
              ? (c.isOwnership ? 'Their proof of ownership' : 'Their description of the item')
              : (c.isOwnership ? 'Your proof of ownership' : 'Your message to the owner')),
          text: c.message,
        ),
        // The owner's own private note (e.g. what the finder recorded), to compare with.
        if (incoming && c.verificationSecret != null)
          _Block(
            icon: Icons.key_rounded,
            color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309),
            label: context.tr('Your verification detail'),
            text: c.verificationSecret!,
          ),
        if (c.decisionNote != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 8, 14, 0),
            child: Text(context.tr('Note: {note}', {'note': c.decisionNote}), style: t.bodySmall),
          ),
        if ((incoming && pending) || c.status == 'approved' || (!incoming && pending))
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
            child: Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.end, children: [
              if (incoming && pending) ...[
                OutlinedButton.icon(
                  icon: const Icon(Icons.close_rounded, size: 18),
                  onPressed: () => _run(context, () async {
                    await api.decideClaim(c.id, false,
                        note: context.tr(c.isOwnership ? 'The detail did not match the item' : 'This is not my item'));
                  }),
                  label: Text(context.tr('Reject')),
                ),
                FilledButton.icon(
                  icon: const Icon(Icons.check_rounded, size: 18),
                  onPressed: () => _run(context, () async {
                    final convId = await api.decideClaim(c.id, true);
                    if (convId != null && context.mounted) {
                      Navigator.push(context, MaterialPageRoute(builder: (_) => ChatScreen(conversationId: convId, title: c.report?.title ?? context.tr('Chat'))));
                    }
                  }),
                  label: Text(context.tr('Accept — open chat')),
                ),
              ],
              if (c.status == 'approved')
                FilledButton.tonalIcon(
                  icon: const Icon(Icons.volunteer_activism_outlined, size: 18),
                  onPressed: () => _run(context, () => api.markReturned(c.id)),
                  label: Text(context.tr('Mark as returned')),
                ),
              if (!incoming && pending)
                TextButton(onPressed: () => _run(context, () => api.cancelClaim(c.id)), child: Text(context.tr('Cancel request'))),
            ]),
          )
        else
          const SizedBox(height: 14),
      ]),
    );
  }
}

class _Block extends StatelessWidget {
  const _Block({required this.icon, required this.color, required this.label, required this.text});
  final IconData icon;
  final Color color;
  final String label;
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.fromLTRB(14, 0, 14, 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(AppRadius.md),
          border: Border.all(color: color.withValues(alpha: 0.15)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(icon, size: 15, color: color),
            const SizedBox(width: 6),
            Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 12.5)),
          ]),
          const SizedBox(height: 6),
          Text(text, style: Theme.of(context).textTheme.bodyMedium),
        ]),
      );
}
