import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lost_found/core/api.dart';
import 'package:lost_found/core/i18n.dart';
import 'package:lost_found/core/models.dart';
import 'package:lost_found/core/providers.dart';
import 'package:lost_found/screens/handover_screens.dart';
import 'package:qr_flutter/qr_flutter.dart';

/// Server stand-in: hands out one code, then reports the handover as done
/// once [confirmed] is set (as if the giver scanned it).
class _FakeApi extends Api {
  bool confirmed = false;
  int codes = 0;

  @override
  Future<HandoverCode> handoverCode(String claimId) async {
    codes++;
    return HandoverCode(code: '482913', qr: 'LF1:$claimId:482913', expiresAt: DateTime.now().add(const Duration(minutes: 10)));
  }

  @override
  Future<HandoverInfo> handoverStatus(String claimId) async {
    return HandoverInfo(claimId: claimId, isReceiver: true, status: confirmed ? 'returned' : 'approved', codeActive: true);
  }
}

void main() {
  testWidgets('receiver sees the QR and the 6 digits, then the success screen', (tester) async {
    I18n.lang = 'en'; // the app defaults to Arabic
    final api = _FakeApi();
    await tester.pumpWidget(ProviderScope(
      overrides: [apiProvider.overrideWithValue(api)],
      child: const MaterialApp(home: HandoverCodeScreen(claimId: 'c1', itemTitle: 'Black wallet')),
    ));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byType(QrImageView), findsOneWidget);
    expect(find.text('482 913'), findsOneWidget);
    expect(find.text('Black wallet'), findsOneWidget);
    expect(api.codes, 1);

    // The giver scans the code; the next status poll (every 3 s) sees it.
    api.confirmed = true;
    await tester.pump(const Duration(seconds: 3));
    await tester.pumpAndSettle();
    expect(find.byType(HandoverDoneScreen), findsOneWidget);
    expect(find.text('Handover complete'), findsOneWidget);
    expect(find.text('Both reports were closed'), findsOneWidget);
  });
}
