import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'handover_screens.dart';

/// In-app chat. Polls for new messages every few seconds while open.
class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key, required this.conversationId, required this.title});
  final String conversationId;

  /// Shown until the header loads. Only the chats list knows the other person's
  /// name ("Name · Report"); other entry points (accepting a request, a
  /// notification) pass something else, so the header is always loaded from the server.
  final String title;

  /// The conversation on screen right now, so a push for it shows no banner.
  static String? openConversationId;
  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final List<ChatMessage> _messages = [];
  Timer? _timer;
  bool _loading = true;
  bool _sending = false;

  /// Chat about an official document: show the anti-fraud notice instead of the generic one.
  bool _isDocument = false;

  /// Header: the other person's name and the report the chat is about.
  String? _otherName;
  String? _reportTitle;

  /// Verified handover of the accepted request (null on an older server).
  HandoverInfo? _handover;

  @override
  void initState() {
    super.initState();
    ChatScreen.openConversationId = widget.conversationId;
    final parts = widget.title.split(' · ');
    if (parts.length > 1) {
      _otherName = parts.first;
      _reportTitle = parts.sublist(1).join(' · ');
    }
    _fetch();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _fetch());
    _markRead();
    _loadInfo();
  }

  void _loadInfo() {
    ref
        .read(apiProvider)
        .conversationInfo(widget.conversationId)
        .then((info) {
          if (!mounted) return;
          setState(() {
            _isDocument = info.category == 'documents';
            _otherName = info.otherName ?? _otherName ?? widget.title; // older server: no name
            _reportTitle = info.reportTitle ?? _reportTitle;
            _handover = info.handover;
          });
        })
        .catchError((_) {
          if (mounted && _otherName == null) setState(() => _otherName = widget.title);
        });
  }

  /// Receiver: show the code. Giver: scan it. Afterwards reload (the chat may now be closed).
  Future<void> _openHandover() async {
    final h = _handover;
    if (h == null) return;
    final item = _reportTitle ?? context.tr('the item');
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => h.isReceiver ? HandoverCodeScreen(claimId: h.claimId, itemTitle: item) : HandoverScanScreen(claimId: h.claimId, itemTitle: item),
      ),
    );
    if (!mounted) return;
    _loadInfo();
    ref.invalidate(incomingClaimsProvider);
    ref.invalidate(myClaimsProvider);
    ref.invalidate(myReportsProvider);
  }

  /// Marks this chat (and its message notifications) as read and refreshes the badges.
  void _markRead() {
    ref
        .read(apiProvider)
        .markConversationRead(widget.conversationId)
        .then((_) {
          if (!mounted) return;
          ref.invalidate(badgeCountsProvider);
          ref.invalidate(conversationsProvider);
        })
        .catchError((_) {});
  }

  @override
  void dispose() {
    _timer?.cancel();
    if (ChatScreen.openConversationId == widget.conversationId) ChatScreen.openConversationId = null;
    super.dispose();
  }

  Future<void> _fetch() async {
    try {
      final after = _messages.isEmpty ? null : _messages.last.createdAtRaw;
      final fresh = await ref.read(apiProvider).messages(widget.conversationId, after: after);
      if (!mounted) return;
      final known = _messages.map((m) => m.id).toSet();
      final add = fresh.where((m) => !known.contains(m.id)).toList();
      if (add.isNotEmpty || _loading) {
        setState(() {
          _messages.addAll(add);
          _loading = false;
        });
        _scrollToEnd();
      }
      // New message from the other side while the chat is open: it is read already.
      if (add.any((m) => !m.isMine)) _markRead();
    } catch (e) {
      if (mounted && _loading) {
        setState(() => _loading = false);
        showError(context, e);
      }
    }
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 200), curve: Curves.easeOut);
    });
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    // The keyboard's send action bypasses the disabled button, so guard re-entry here.
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final msg = await ref.read(apiProvider).sendMessage(widget.conversationId, text);
      _input.clear();
      if (!mounted) return;
      // The 5-second poll may already have fetched this message while the send was in flight.
      setState(() {
        if (!_messages.any((m) => m.id == msg.id)) _messages.add(msg);
      });
      _scrollToEnd();
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _reportUser() async {
    final sent = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _ReportUserSheet(conversationId: widget.conversationId, name: _otherName),
    );
    if (sent == true && mounted) showInfo(context, context.tr('Report sent. An administrator will review it.'));
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final t = Theme.of(context).textTheme;
    final name = _otherName;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(
          children: [
            name == null
                ? CircleAvatar(
                    radius: 19,
                    backgroundColor: scheme.surfaceContainerHigh,
                    child: Icon(Icons.person_rounded, color: scheme.onSurfaceVariant),
                  )
                : NameAvatar(name, radius: 19),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  // While the header loads, show "Chat" rather than a wrong title.
                  Text(name ?? context.tr('Chat'), style: t.titleMedium, overflow: TextOverflow.ellipsis),
                  if (_reportTitle != null) Text(_reportTitle!, style: t.bodySmall, overflow: TextOverflow.ellipsis),
                ],
              ),
            ),
          ],
        ),
        actions: [
          PopupMenuButton<String>(
            tooltip: context.tr('More options'),
            onSelected: (_) => _reportUser(),
            itemBuilder: (_) => [
              PopupMenuItem(
                value: 'report',
                child: Row(
                  children: [
                    Icon(Icons.outlined_flag_rounded, size: 20, color: scheme.error),
                    const SizedBox(width: 10),
                    Text(context.tr('Report this user')),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          if (_handover != null) _HandoverStrip(handover: _handover!, onOpen: _openHandover),
          Container(
            width: double.infinity,
            margin: const EdgeInsets.fromLTRB(16, 4, 16, 0),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            decoration: BoxDecoration(
              color: const Color(0xFFB45309).withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(AppRadius.md),
              border: Border.all(color: const Color(0xFFB45309).withValues(alpha: 0.18)),
            ),
            child: Row(
              children: [
                Icon(
                  Icons.shield_outlined,
                  size: 18,
                  color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    context.tr(
                      _isDocument
                          ? 'Do not pay any money to get it back — returning it is free. For official documents, we recommend the handover at a police station or a public place.'
                          : 'For your safety, phone numbers are hidden. Arrange the handover in a public place.',
                    ),
                    style: t.bodySmall?.copyWith(color: scheme.onSurface.withValues(alpha: 0.8)),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _messages.isEmpty
                ? ListView(
                    children: [
                      EmptyState(
                        icon: Icons.waving_hand_outlined,
                        title: context.tr('Say hello'),
                        text: context.tr('Start the conversation to arrange the handover.'),
                      ),
                    ],
                  )
                : ListView.builder(
                    controller: _scroll,
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
                    itemCount: _messages.length,
                    itemBuilder: (_, i) {
                      final m = _messages[i];
                      final prevSame = i > 0 && _messages[i - 1].isMine == m.isMine;
                      const big = Radius.circular(18);
                      const small = Radius.circular(6);
                      return Align(
                        alignment: m.isMine ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                        child: Container(
                          constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
                          margin: EdgeInsets.only(top: prevSame ? 2 : 10),
                          padding: const EdgeInsets.fromLTRB(14, 9, 14, 7),
                          decoration: BoxDecoration(
                            gradient: m.isMine ? AppColors.brandGradient : null,
                            color: m.isMine ? null : scheme.surfaceContainerLowest,
                            border: m.isMine ? null : Border.all(color: scheme.outlineVariant),
                            boxShadow: m.isMine ? null : AppShadows.card(context),
                            borderRadius: BorderRadiusDirectional.only(
                              topStart: big,
                              topEnd: big,
                              bottomStart: m.isMine ? big : small,
                              bottomEnd: m.isMine ? small : big,
                            ),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(m.body, style: t.bodyMedium?.copyWith(color: m.isMine ? Colors.white : scheme.onSurface)),
                              const SizedBox(height: 2),
                              Text(
                                DateFormat('HH:mm').format(m.createdAt),
                                style: TextStyle(fontSize: 10.5, color: (m.isMine ? Colors.white : scheme.onSurface).withValues(alpha: 0.65)),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
          Container(
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLowest,
              border: Border(top: BorderSide(color: scheme.outlineVariant)),
            ),
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                // After the handover the chat stays readable but closed.
                child: _handover?.done == true
                    ? Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(Icons.lock_outline_rounded, size: 18, color: scheme.onSurfaceVariant),
                            const SizedBox(width: 8),
                            Flexible(child: Text(context.tr('The item was handed over. This chat is now read-only.'), style: t.bodySmall)),
                          ],
                        ),
                      )
                    : Row(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _input,
                              minLines: 1,
                              maxLines: 4,
                              textInputAction: TextInputAction.send,
                              textCapitalization: TextCapitalization.sentences,
                              onSubmitted: (_) => _send(),
                              decoration: InputDecoration(
                                hintText: context.tr('Message'),
                                isDense: true,
                                filled: true,
                                fillColor: scheme.surfaceContainer,
                                contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
                                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
                                focusedBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(24),
                                  borderSide: BorderSide(color: scheme.primary, width: 1.4),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          IconButton.filled(
                            tooltip: context.tr('Send'),
                            style: IconButton.styleFrom(minimumSize: const Size(48, 48)),
                            onPressed: _sending ? null : _send,
                            icon: _sending
                                ? SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: scheme.onPrimary))
                                : Icon(Icons.send_rounded, textDirection: Directionality.of(context)),
                          ),
                        ],
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Strip under the chat header: the only place to do the handover.
/// Receiver: "Got your item? Show the handover code". Giver: "Scan the owner's code".
class _HandoverStrip extends StatelessWidget {
  const _HandoverStrip({required this.handover, required this.onOpen});
  final HandoverInfo handover;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final green = dark ? AppColors.foundDark : AppColors.found;
    final t = Theme.of(context).textTheme;
    final done = handover.done;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.fromLTRB(16, 6, 16, 4),
      padding: EdgeInsetsDirectional.fromSTEB(12, done ? 10 : 8, done ? 12 : 8, done ? 10 : 8),
      decoration: BoxDecoration(
        color: green.withValues(alpha: dark ? 0.14 : 0.08),
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: green.withValues(alpha: 0.3)),
      ),
      child: Row(
        children: [
          Icon(done ? Icons.check_circle_rounded : (handover.isReceiver ? Icons.qr_code_2_rounded : Icons.qr_code_scanner_rounded), color: green, size: 22),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              context.tr(
                done
                    ? 'Item handed over'
                    : handover.isReceiver
                    ? 'Got your item? Show the handover code'
                    : "Handed the item over? Scan the owner's code",
              ),
              style: t.bodySmall?.copyWith(color: green, fontWeight: FontWeight.w600),
            ),
          ),
          if (!done) ...[
            const SizedBox(width: 8),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: green,
                foregroundColor: dark ? const Color(0xFF042F2E) : Colors.white,
                minimumSize: const Size(48, 40),
                padding: const EdgeInsets.symmetric(horizontal: 14),
              ),
              onPressed: onOpen,
              child: Text(context.tr(handover.isReceiver ? 'Handover code' : 'Confirm handover')),
            ),
          ],
        ],
      ),
    );
  }
}

/// "Report this user": reason, optional details, and consent to attach the chat
/// (chats are private; administrators read one only when the reporter agrees).
class _ReportUserSheet extends ConsumerStatefulWidget {
  const _ReportUserSheet({required this.conversationId, this.name});
  final String conversationId;
  final String? name;
  @override
  ConsumerState<_ReportUserSheet> createState() => _ReportUserSheetState();
}

class _ReportUserSheetState extends ConsumerState<_ReportUserSheet> {
  static const _reasons = {
    'fraud': 'Fraud or asking for money',
    'abuse': 'Abuse or offensive language',
    'false_claim': 'Claims an item that is not theirs',
    'other': 'Something else',
  };
  String? _reason;
  bool _includeChat = true;
  bool _busy = false;
  String? _error;
  final _details = TextEditingController();

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_reason == null) {
      setState(() => _error = context.tr('Choose a reason.'));
      return;
    }
    if (_reason == 'other' && _details.text.trim().length < 3) {
      setState(() => _error = context.tr('Describe the problem.'));
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).reportUser(widget.conversationId, reason: _reason!, details: _details.text.trim(), includeChat: _includeChat);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(widget.name == null ? context.tr('Report this user') : context.tr('Report {name}', {'name': widget.name}), style: t.titleLarge),
              const SizedBox(height: 4),
              Text(context.tr('{name} will not know who reported them.', {'name': widget.name ?? context.tr('This person')}), style: t.bodySmall),
              const SizedBox(height: 12),
              RadioGroup<String>(
                groupValue: _reason,
                onChanged: (v) => setState(() {
                  _reason = v;
                  _error = null;
                }),
                child: Column(
                  children: [
                    for (final e in _reasons.entries)
                      RadioListTile<String>(value: e.key, title: Text(context.tr(e.value)), contentPadding: EdgeInsets.zero, dense: true),
                  ],
                ),
              ),
              const SizedBox(height: 4),
              TextField(
                controller: _details,
                maxLines: 3,
                maxLength: 500,
                decoration: InputDecoration(
                  labelText: context.tr(_reason == 'other' ? 'Details' : 'Details (optional)'),
                  hintText: context.tr('What happened?'),
                  alignLabelWithHint: true,
                ),
              ),
              CheckboxListTile(
                value: _includeChat,
                onChanged: (v) => setState(() => _includeChat = v ?? false),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                title: Text(context.tr('Attach this chat to the report')),
                subtitle: Text(context.tr('Chats are private. Only administrators reviewing this report will read it.')),
              ),
              if (_error != null) InfoBanner(icon: Icons.error_outline_rounded, text: _error!, tone: BannerTone.danger),
              const SizedBox(height: 16),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: scheme.error, foregroundColor: scheme.onError),
                onPressed: _busy ? null : _send,
                child: BusyLabel(busy: _busy, label: context.tr('Send report')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
