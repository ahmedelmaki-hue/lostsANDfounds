import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/providers.dart';
import '../core/theme.dart';
import '../widgets/common.dart';

/// Verified handover, opened from the chat after a request is accepted:
///  - the receiver (the item's owner) shows a one-time QR + 6-digit code;
///  - the giver scans it, or types the digits if the camera does not work.
/// A correct code records the return and closes both reports (server side).

/// Receiver: shows the code until the giver confirms, then the success screen.
class HandoverCodeScreen extends ConsumerStatefulWidget {
  const HandoverCodeScreen({super.key, required this.claimId, required this.itemTitle});
  final String claimId;
  final String itemTitle;
  @override
  ConsumerState<HandoverCodeScreen> createState() => _HandoverCodeScreenState();
}

class _HandoverCodeScreenState extends ConsumerState<HandoverCodeScreen> {
  HandoverCode? _code;
  Object? _error;
  Timer? _tick;
  Timer? _poll;
  Duration _left = Duration.zero;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _newCode();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) => _onTick());
    _poll = Timer.periodic(const Duration(seconds: 3), (_) => _checkStatus());
  }

  @override
  void dispose() {
    _tick?.cancel();
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _newCode() async {
    if (_loading) return;
    setState(() => _loading = true);
    try {
      final c = await ref.read(apiProvider).handoverCode(widget.claimId);
      if (!mounted) return;
      setState(() {
        _code = c;
        _error = null;
        _left = c.expiresAt.difference(DateTime.now());
      });
    } catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _onTick() {
    final c = _code;
    if (c == null || !mounted) return;
    final left = c.expiresAt.difference(DateTime.now());
    setState(() => _left = left.isNegative ? Duration.zero : left);
    if (left <= Duration.zero) _newCode(); // expired: show a fresh one
  }

  Future<void> _checkStatus() async {
    try {
      final s = await ref.read(apiProvider).handoverStatus(widget.claimId);
      if (!mounted) return;
      if (s.done) {
        _tick?.cancel();
        _poll?.cancel();
        Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => HandoverDoneScreen(itemTitle: widget.itemTitle)));
      } else if (!s.codeActive && _code != null && !_loading) {
        _newCode(); // too many wrong tries: the old code stopped working
      }
    } catch (_) {
      // Network hiccup: try again on the next poll.
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final t = Theme.of(context).textTheme;
    final c = _code;
    final mm = _left.inMinutes.remainder(60).toString().padLeft(2, '0');
    final ss = _left.inSeconds.remainder(60).toString().padLeft(2, '0');
    final digits = c == null ? '' : '${c.code.substring(0, 3)} ${c.code.substring(3)}';

    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Handover code'))),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
          children: [
            Text(widget.itemTitle, textAlign: TextAlign.center, style: t.titleMedium),
            const SizedBox(height: 4),
            Text(context.tr('Show this code to the person who found your item, after you receive it'), textAlign: TextAlign.center, style: t.bodySmall),
            const SizedBox(height: 20),
            Center(
              child: Container(
                width: 232,
                height: 232,
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white, // QR codes need a light background to scan, also in dark mode
                  borderRadius: BorderRadius.circular(AppRadius.lg),
                  border: Border.all(color: scheme.primary, width: 2),
                ),
                child: c == null
                    ? Center(child: _error == null ? const CircularProgressIndicator() : Icon(Icons.qr_code_2_rounded, size: 64, color: scheme.outline))
                    : QrImageView(
                        data: c.qr,
                        version: QrVersions.auto,
                        backgroundColor: Colors.white,
                        eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Color(0xFF0F172A)),
                        dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Color(0xFF0F172A)),
                        semanticsLabel: context.tr('Handover code'),
                      ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              InfoBanner(icon: Icons.error_outline_rounded, text: _error.toString(), tone: BannerTone.danger),
            ],
            if (c != null) ...[
              const SizedBox(height: 18),
              Text(context.tr('Or the code:'), textAlign: TextAlign.center, style: t.bodySmall),
              const SizedBox(height: 4),
              Directionality(
                textDirection: TextDirection.ltr,
                child: Text(
                  digits,
                  textAlign: TextAlign.center,
                  style: t.headlineMedium?.copyWith(fontSize: 34, letterSpacing: 6, fontFeatures: const [FontFeature.tabularFigures()]),
                ),
              ),
              const SizedBox(height: 12),
              Center(
                child: InfoPill(icon: Icons.schedule_rounded, label: context.tr('Valid for {time}', {'time': '$mm:$ss'})),
              ),
            ],
            const SizedBox(height: 28),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.lock_outline_rounded, size: 16, color: scheme.onSurfaceVariant),
                const SizedBox(width: 6),
                Flexible(child: Text(context.tr('One-time code. Do not share it before you receive the item.'), style: t.bodySmall)),
              ],
            ),
            const SizedBox(height: 8),
            Center(
              child: TextButton.icon(
                onPressed: _loading ? null : _newCode,
                icon: const Icon(Icons.refresh_rounded, size: 18),
                label: Text(context.tr('New code')),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Giver: scans the receiver's QR, or types the 6 digits.
class HandoverScanScreen extends ConsumerStatefulWidget {
  const HandoverScanScreen({super.key, required this.claimId, required this.itemTitle});
  final String claimId;
  final String itemTitle;
  @override
  ConsumerState<HandoverScanScreen> createState() => _HandoverScanScreenState();
}

class _HandoverScanScreenState extends ConsumerState<HandoverScanScreen> {
  final _scanner = MobileScannerController(formats: const [BarcodeFormat.qrCode]);
  final _digits = TextEditingController();
  final _focus = FocusNode();
  bool _manual = false;
  bool _busy = false;
  String? _message;

  @override
  void dispose() {
    _scanner.dispose();
    _digits.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _submit(String code) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await ref.read(apiProvider).confirmHandover(widget.claimId, code);
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => HandoverDoneScreen(itemTitle: widget.itemTitle)));
    } catch (e) {
      if (!mounted) return;
      HapticFeedback.heavyImpact();
      setState(() => _message = e.toString());
      _digits.clear();
      // Let the same QR be read again after a short pause.
      await Future<void>.delayed(const Duration(seconds: 2));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _onDetect(BarcodeCapture capture) {
    final raw = capture.barcodes.map((b) => b.rawValue).whereType<String>().firstOrNull;
    if (raw == null || _busy) return;
    if (!raw.startsWith('LF1:')) {
      setState(() => _message = context.tr('This is not a handover code.'));
      return;
    }
    _submit(raw);
  }

  void _setManual(bool manual) {
    setState(() {
      _manual = manual;
      _message = null;
    });
    if (manual) {
      _scanner.stop();
      WidgetsBinding.instance.addPostFrameCallback((_) => _focus.requestFocus());
    } else {
      _scanner.start();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(context.tr(_manual ? 'Enter the handover code' : 'Confirm handover'))),
      body: _manual ? _manualView(context) : _scanView(context),
    );
  }

  Widget _scanView(BuildContext context) {
    return Column(
      children: [
        Expanded(
          child: Stack(
            fit: StackFit.expand,
            children: [
              MobileScanner(
                controller: _scanner,
                onDetect: _onDetect,
                errorBuilder: (context, error) => _CameraError(onManual: () => _setManual(true)),
              ),
              const IgnorePointer(child: Center(child: _ScanFrame())),
              PositionedDirectional(
                start: 16,
                end: 16,
                bottom: 24,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_busy) const CircularProgressIndicator(color: Colors.white),
                    if (_message != null) _ScanMessage(_message!),
                    const SizedBox(height: 8),
                    Text(
                      context.tr("Point the camera at the owner's code"),
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white, fontSize: 14, shadows: [Shadow(blurRadius: 6)]),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
              onPressed: () => _setManual(true),
              icon: const Icon(Icons.keyboard_outlined),
              label: Text(context.tr('Enter the code manually')),
            ),
          ),
        ),
      ],
    );
  }

  Widget _manualView(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
        children: [
          Text(context.tr("Type the code shown on the owner's phone"), textAlign: TextAlign.center, style: t.titleMedium),
          const SizedBox(height: 4),
          Text(context.tr('6 digits under the QR code'), textAlign: TextAlign.center, style: t.bodySmall),
          const SizedBox(height: 24),
          // Six boxes drawn over one invisible field (paste and SMS-style input still work).
          Directionality(
            textDirection: TextDirection.ltr,
            child: GestureDetector(
              onTap: () => _focus.requestFocus(),
              child: Stack(
                alignment: Alignment.center,
                children: [
                  Opacity(
                    opacity: 0,
                    child: TextField(
                      controller: _digits,
                      focusNode: _focus,
                      keyboardType: TextInputType.number,
                      maxLength: 6,
                      autofillHints: const [AutofillHints.oneTimeCode],
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      onChanged: (v) {
                        setState(() => _message = null);
                        if (v.length == 6) _submit(v);
                      },
                    ),
                  ),
                  ValueListenableBuilder<TextEditingValue>(
                    valueListenable: _digits,
                    builder: (context, v, _) => Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        for (var i = 0; i < 6; i++) ...[
                          if (i == 3) const SizedBox(width: 10),
                          Container(
                            width: 44,
                            height: 56,
                            margin: const EdgeInsets.symmetric(horizontal: 3),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(AppRadius.sm),
                              border: Border.all(color: i == v.text.length ? scheme.primary : scheme.outlineVariant, width: i == v.text.length ? 2 : 1.2),
                            ),
                            child: Text(i < v.text.length ? v.text[i] : '', style: t.headlineSmall),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          if (_message != null) InfoBanner(icon: Icons.error_outline_rounded, text: _message!, tone: BannerTone.danger),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: _busy || _digits.text.length != 6 ? null : () => _submit(_digits.text),
            child: BusyLabel(busy: _busy, label: context.tr('Confirm handover')),
          ),
          const SizedBox(height: 8),
          TextButton.icon(
            onPressed: _busy ? null : () => _setManual(false),
            icon: const Icon(Icons.qr_code_scanner_rounded),
            label: Text(context.tr('Back to camera scan')),
          ),
        ],
      ),
    );
  }
}

class _ScanFrame extends StatelessWidget {
  const _ScanFrame();
  @override
  Widget build(BuildContext context) {
    const side = 240.0;
    const c = Color(0xFF38BDF8);
    Widget corner(AlignmentGeometry a, BorderRadius r, Border b) => Align(
      alignment: a,
      child: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(border: b, borderRadius: r),
      ),
    );
    const w = BorderSide(color: c, width: 4);
    return SizedBox(
      width: side,
      height: side,
      child: Stack(
        children: [
          Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: Colors.white24, width: 2),
            ),
          ),
          corner(Alignment.topLeft, const BorderRadius.only(topLeft: Radius.circular(22)), const Border(top: w, left: w)),
          corner(Alignment.topRight, const BorderRadius.only(topRight: Radius.circular(22)), const Border(top: w, right: w)),
          corner(Alignment.bottomLeft, const BorderRadius.only(bottomLeft: Radius.circular(22)), const Border(bottom: w, left: w)),
          corner(Alignment.bottomRight, const BorderRadius.only(bottomRight: Radius.circular(22)), const Border(bottom: w, right: w)),
        ],
      ),
    );
  }
}

class _ScanMessage extends StatelessWidget {
  const _ScanMessage(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(top: 8),
    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
    decoration: BoxDecoration(color: const Color(0xFFB91C1C), borderRadius: BorderRadius.circular(AppRadius.md)),
    child: Text(
      text,
      textAlign: TextAlign.center,
      style: const TextStyle(color: Colors.white, fontSize: 13.5),
    ),
  );
}

class _CameraError extends StatelessWidget {
  const _CameraError({required this.onManual});
  final VoidCallback onManual;
  @override
  Widget build(BuildContext context) => ColoredBox(
    color: const Color(0xFF1F2430),
    child: Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.no_photography_outlined, color: Colors.white70, size: 48),
            const SizedBox(height: 12),
            Text(
              context.tr('Camera unavailable. Enter the code manually.'),
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white, fontSize: 15),
            ),
            const SizedBox(height: 16),
            FilledButton.icon(onPressed: onManual, icon: const Icon(Icons.keyboard_outlined), label: Text(context.tr('Enter the code manually'))),
          ],
        ),
      ),
    ),
  );
}

/// Shown to both sides once the handover is recorded.
class HandoverDoneScreen extends StatelessWidget {
  const HandoverDoneScreen({super.key, required this.itemTitle});
  final String itemTitle;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final green = Theme.of(context).brightness == Brightness.dark ? AppColors.foundDark : AppColors.found;
    Widget row(String text) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Icon(Icons.check_circle_outline_rounded, size: 20, color: green),
          const SizedBox(width: 8),
          Expanded(child: Text(context.tr(text), style: t.bodyMedium)),
        ],
      ),
    );
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        actions: [
          IconButton(
            tooltip: MaterialLocalizations.of(context).closeButtonTooltip,
            icon: const Icon(Icons.close_rounded),
            onPressed: () => Navigator.pop(context, true),
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 0, 24, 20),
          child: Column(
            children: [
              const Spacer(),
              Semantics(
                liveRegion: true,
                child: Container(
                  width: 96,
                  height: 96,
                  decoration: BoxDecoration(color: green.withValues(alpha: 0.14), shape: BoxShape.circle),
                  child: Icon(Icons.check_rounded, size: 56, color: green),
                ),
              ),
              const SizedBox(height: 18),
              Text(context.tr('Handover complete'), style: t.headlineSmall, textAlign: TextAlign.center),
              const SizedBox(height: 6),
              Text(
                context.tr('{item} is back with its owner', {'item': itemTitle}),
                style: t.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 22),
              AppCard(
                child: Column(children: [row('Both reports were closed'), row('Other requests on the item were closed'), row('The chat is now read-only')]),
              ),
              const Spacer(flex: 2),
              OutlinedButton(
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                onPressed: () => Navigator.pop(context, true),
                child: Text(context.tr('Back to the chat')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
