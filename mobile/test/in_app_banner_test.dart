import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lost_found/widgets/in_app_banner.dart';

void main() {
  final navigator = GlobalKey<NavigatorState>();

  Future<void> pumpApp(WidgetTester tester) =>
      tester.pumpWidget(MaterialApp(navigatorKey: navigator, home: const Scaffold(body: SizedBox.expand())));

  testWidgets('shows at the top and hides itself after 5 seconds', (tester) async {
    await pumpApp(tester);
    InAppBanner.show(navigator.currentState!.overlay, title: 'Possible match', body: 'Black wallet — 92%');
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('Possible match'), findsOneWidget);
    expect(tester.getTopLeft(find.text('Possible match')).dy, lessThan(100)); // top of the screen

    await tester.pump(const Duration(seconds: 4));
    expect(find.text('Possible match'), findsOneWidget); // still visible before 5 s

    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(find.text('Possible match'), findsNothing);
  });

  testWidgets('tapping it runs the action and closes it', (tester) async {
    await pumpApp(tester);
    var opened = false;
    InAppBanner.show(navigator.currentState!.overlay, title: 'New message', body: 'Hello', onTap: () => opened = true);
    await tester.pumpAndSettle();

    await tester.tap(find.text('New message'));
    await tester.pumpAndSettle();
    expect(opened, isTrue);
    expect(find.text('New message'), findsNothing);
  });

  testWidgets('a new notification replaces the current one', (tester) async {
    await pumpApp(tester);
    InAppBanner.show(navigator.currentState!.overlay, title: 'First', body: '');
    await tester.pumpAndSettle();
    InAppBanner.show(navigator.currentState!.overlay, title: 'Second', body: '');
    await tester.pumpAndSettle();

    expect(find.text('First'), findsNothing);
    expect(find.text('Second'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
  });
}
