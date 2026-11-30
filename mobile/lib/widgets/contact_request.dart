import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/providers.dart';
import 'common.dart';

/// Sends a contact request about [target] — the only way to start a private chat.
///
/// * [target] is a FOUND report → "This is mine": the requester writes a private
///   detail as proof; the finder compares it with the item in their hands.
/// * [target] is a LOST report → "I found it": the requester describes the item;
///   the owner checks it.
///
/// The chat opens only when the report owner accepts. The message is visible to
/// the two people involved only (not to administrators, not to the AI).
Future<void> sendContactRequest(
  BuildContext context,
  WidgetRef ref,
  Report target, {
  String? myReportId,
  String? matchId,
}) async {
  final ownership = !target.isLost;
  // Official documents: ask for partial data only, so a fake "found passport" post
  // cannot be used to harvest full names and document numbers (phishing).
  final document = target.category == 'documents';
  // Cash or a wallet: the exact amount is the best proof, and only the finder sees it.
  final money = target.category == 'cash' || target.category == 'wallet';
  final ctrl = TextEditingController();
  final message = await showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(context.tr(ownership ? 'This is mine' : 'I found this item')),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(context.tr(ownership
              ? 'Describe a detail only the owner would know (contents, marks, lock-screen picture…). The finder will compare it with the item and decide.'
              : 'Describe the item you found and where you found it. The owner will check it and decide.')),
          if (document) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Theme.of(ctx).colorScheme.errorContainer,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Theme.of(ctx).colorScheme.error.withValues(alpha: 0.5)),
              ),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(Icons.warning_amber_rounded, color: Theme.of(ctx).colorScheme.error),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    context.tr(ownership
                        ? 'Do not write the full document number. Write only your first name and the last 3 digits.'
                        : 'Do not write the full name or number on the document. The owner will confirm it with partial details.'),
                    style: TextStyle(color: Theme.of(ctx).colorScheme.onErrorContainer, fontWeight: FontWeight.w600),
                  ),
                ),
              ]),
            ),
          ],
          if (money && ownership) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Theme.of(ctx).colorScheme.primaryContainer.withValues(alpha: 0.5),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(Icons.payments_outlined, color: Theme.of(ctx).colorScheme.primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    context.tr('If there was money, write the exact amount and how it was (notes, envelope, with what…). Only the finder sees it.'),
                    style: TextStyle(color: Theme.of(ctx).colorScheme.onPrimaryContainer),
                  ),
                ),
              ]),
            ),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: ctrl,
            maxLines: 3,
            maxLength: 1000,
            decoration: InputDecoration(
              hintText: context.tr(document && ownership
                  ? 'e.g. Ahmed — last 3 digits 567'
                  : ownership
                      ? 'Your proof of ownership'
                      : 'Your message to the owner'),
            ),
          ),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(Icons.lock_outline_rounded, size: 15, color: Theme.of(ctx).colorScheme.onSurfaceVariant),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                context.tr('Only the other person sees this. The private chat opens if they accept.'),
                style: Theme.of(ctx).textTheme.bodySmall,
              ),
            ),
          ]),
        ]),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: Text(context.tr('Cancel'))),
        FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text.trim()), child: Text(context.tr('Send request'))),
      ],
    ),
  );
  if (message == null || message.length < 3) return;
  try {
    await ref.read(apiProvider).sendRequest(target.id, message, requesterReportId: myReportId, matchId: matchId);
    ref.invalidate(myClaimsProvider);
    if (context.mounted) showInfo(context, context.tr('Request sent. You will be notified when they respond.'));
  } catch (e) {
    if (context.mounted) showError(context, e);
  }
}
