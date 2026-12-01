import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';

/// In-app chat. Polls for new messages every few seconds while open.
class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key, required this.conversationId, required this.title});
  final String conversationId;
  final String title;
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

  @override
  void initState() {
    super.initState();
    _fetch();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _fetch());
    _markRead();
    ref.read(apiProvider).conversationCategory(widget.conversationId).then((c) {
      if (mounted && c == 'documents') setState(() => _isDocument = true);
    }).catchError((_) {});
  }

  /// Marks this chat (and its message notifications) as read and refreshes the badges.
  void _markRead() {
    ref.read(apiProvider).markConversationRead(widget.conversationId).then((_) {
      if (!mounted) return;
      ref.invalidate(badgeCountsProvider);
      ref.invalidate(conversationsProvider);
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _timer?.cancel();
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

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final t = Theme.of(context).textTheme;
    final parts = widget.title.split(' · ');
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(children: [
          NameAvatar(parts.first, radius: 19),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              Text(parts.first, style: t.titleMedium, overflow: TextOverflow.ellipsis),
              if (parts.length > 1) Text(parts.sublist(1).join(' · '), style: t.bodySmall, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ]),
      ),
      body: Column(children: [
        Container(
          width: double.infinity,
          margin: const EdgeInsets.fromLTRB(16, 4, 16, 0),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
          decoration: BoxDecoration(
            color: const Color(0xFFB45309).withValues(alpha: 0.08),
            borderRadius: BorderRadius.circular(AppRadius.md),
            border: Border.all(color: const Color(0xFFB45309).withValues(alpha: 0.18)),
          ),
          child: Row(children: [
            Icon(Icons.shield_outlined, size: 18, color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFFFBBF24) : const Color(0xFFB45309)),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                context.tr(_isDocument
                    ? 'Do not pay any money to get it back — returning it is free. For official documents, we recommend the handover at a police station or a public place.'
                    : 'For your safety, phone numbers are hidden. Arrange the handover in a public place.'),
                style: t.bodySmall?.copyWith(color: scheme.onSurface.withValues(alpha: 0.8)),
              ),
            ),
          ]),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _messages.isEmpty
                  ? ListView(children: [
                      EmptyState(icon: Icons.waving_hand_outlined, title: context.tr('Say hello'), text: context.tr('Start the conversation to arrange the handover.')),
                    ])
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
                            child: Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisSize: MainAxisSize.min, children: [
                              Text(m.body, style: t.bodyMedium?.copyWith(color: m.isMine ? Colors.white : scheme.onSurface)),
                              const SizedBox(height: 2),
                              Text(
                                DateFormat('HH:mm').format(m.createdAt),
                                style: TextStyle(fontSize: 10.5, color: (m.isMine ? Colors.white : scheme.onSurface).withValues(alpha: 0.65)),
                              ),
                            ]),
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
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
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
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide(color: scheme.primary, width: 1.4)),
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
              ]),
            ),
          ),
        ),
      ]),
    );
  }
}
