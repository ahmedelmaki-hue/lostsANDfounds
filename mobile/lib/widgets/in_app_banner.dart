import 'dart:async';

import 'package:flutter/material.dart';

import '../core/theme.dart';

/// Notification banner shown at the top of the screen while the app is open.
/// It slides down under the status bar, hides itself after [duration], and can
/// be tapped (opens the related screen) or swiped up to close it early.
/// Only one banner is shown at a time: a new one replaces the current one.
class InAppBanner {
  static OverlayEntry? _entry;
  static GlobalKey<_BannerState>? _key;

  static void show(OverlayState? overlay, {required String title, required String body, VoidCallback? onTap, Duration duration = const Duration(seconds: 5)}) {
    if (overlay == null) return;
    _remove();
    final key = GlobalKey<_BannerState>();
    late final OverlayEntry entry;
    entry = OverlayEntry(
      builder: (_) => _Banner(
        key: key,
        title: title,
        body: body,
        duration: duration,
        onTap: onTap,
        onClosed: () {
          if (identical(_entry, entry)) _remove();
        },
      ),
    );
    _entry = entry;
    _key = key;
    overlay.insert(entry);
  }

  /// Closes the current banner (with its slide-up animation).
  static void hide() => _key?.currentState?.close();

  static void _remove() {
    _entry?.remove();
    _entry = null;
    _key = null;
  }
}

class _Banner extends StatefulWidget {
  const _Banner({super.key, required this.title, required this.body, required this.duration, required this.onClosed, this.onTap});
  final String title;
  final String body;
  final Duration duration;
  final VoidCallback onClosed;
  final VoidCallback? onTap;

  @override
  State<_Banner> createState() => _BannerState();
}

class _BannerState extends State<_Banner> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 280),
    reverseDuration: const Duration(milliseconds: 200),
  );
  late final Animation<Offset> _slide = Tween(
    begin: const Offset(0, -1.2),
    end: Offset.zero,
  ).animate(CurvedAnimation(parent: _c, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic));
  Timer? _timer;
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(widget.duration, close);
  }

  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    // Respect the system "remove animations" setting: appear without sliding.
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) {
      _c.value = 1;
    } else {
      _c.forward();
    }
  }

  Future<void> close() async {
    if (_closing) return;
    _closing = true;
    _timer?.cancel();
    if (mounted) await _c.reverse();
    widget.onClosed();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final t = Theme.of(context).textTheme;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppRadius.md),
      side: BorderSide(color: scheme.outlineVariant),
    );

    return Positioned(
      top: 0,
      left: 0,
      right: 0,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
          child: SlideTransition(
            position: _slide,
            child: Dismissible(
              key: const ValueKey('in-app-banner'),
              direction: DismissDirection.up,
              onDismissed: (_) {
                _closing = true;
                _timer?.cancel();
                widget.onClosed();
              },
              child: Semantics(
                liveRegion: true,
                button: widget.onTap != null,
                child: DecoratedBox(
                  // The shadow sits outside the clipped Material so it is not cut off.
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(AppRadius.md), boxShadow: AppShadows.raised(context)),
                  child: Material(
                    color: scheme.surfaceContainerLowest,
                    shape: shape,
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      customBorder: shape,
                      onTap: () {
                        close();
                        widget.onTap?.call();
                      },
                      child: Padding(
                        padding: const EdgeInsetsDirectional.fromSTEB(12, 12, 6, 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(color: scheme.primaryContainer, borderRadius: BorderRadius.circular(AppRadius.md - 4)),
                              child: Icon(Icons.notifications_active_rounded, color: scheme.primary, size: 22),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  if (widget.title.isNotEmpty)
                                    Text(
                                      widget.title,
                                      style: t.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  if (widget.body.isNotEmpty) ...[
                                    const SizedBox(height: 2),
                                    Text(
                                      widget.body,
                                      style: t.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            IconButton(
                              tooltip: MaterialLocalizations.of(context).closeButtonTooltip,
                              visualDensity: VisualDensity.compact,
                              icon: Icon(Icons.close_rounded, size: 20, color: scheme.onSurfaceVariant),
                              onPressed: close,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
