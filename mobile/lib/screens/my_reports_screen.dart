import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/providers.dart';
import '../widgets/common.dart';
import 'claims_screen.dart';
import 'report_detail_screen.dart';

class MyReportsScreen extends ConsumerWidget {
  const MyReportsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final reports = ref.watch(myReportsProvider);
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('My reports')), actions: [
        Padding(
          padding: const EdgeInsetsDirectional.only(end: 8),
          child: TextButton.icon(
            icon: const Icon(Icons.verified_user_outlined),
            label: Text(context.tr('Requests')),
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ClaimsScreen())),
          ),
        ),
      ]),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(myReportsProvider.future),
        child: AsyncView(
          value: reports,
          loading: const ReportListSkeleton(),
          onRetry: () => ref.invalidate(myReportsProvider),
          data: (items) => items.isEmpty
              ? ListView(children: [
                  EmptyState(
                    icon: Icons.post_add_rounded,
                    title: context.tr('No reports yet'),
                    text: context.tr('You have no reports yet.\nTap “Report” to publish a lost or found item.'),
                  ),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 100),
                  itemCount: items.length + 1,
                  separatorBuilder: (_, i) => SizedBox(height: i == 0 ? 4 : 10),
                  itemBuilder: (_, i) {
                    if (i == 0) {
                      final active = items.where((r) => !['closed', 'returned', 'rejected'].contains(r.status)).length;
                      return Padding(
                        padding: const EdgeInsetsDirectional.only(start: 4, bottom: 4),
                        child: Text(context.tr('{n} active · {total} total', {'n': active, 'total': items.length}), style: Theme.of(context).textTheme.labelMedium),
                      );
                    }
                    final r = items[i - 1];
                    return ReportCard(
                      report: r,
                      onTap: () async {
                        await Navigator.push(context, MaterialPageRoute(builder: (_) => ReportDetailScreen(reportId: r.id)));
                        ref.invalidate(myReportsProvider);
                      },
                    );
                  },
                ),
        ),
      ),
    );
  }
}
