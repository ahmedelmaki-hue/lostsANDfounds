import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';

import '../screens/chat_screen.dart';
import '../screens/claims_screen.dart';
import '../screens/notifications_screen.dart';
import '../screens/report_detail_screen.dart';
import '../widgets/in_app_banner.dart';
import 'api.dart';
import 'i18n.dart';

/// Firebase Cloud Messaging setup. If Firebase is not configured
/// (no google-services.json), the app keeps working with the in-app inbox only.
///
/// The server sends a push for every in-app notification: possible matches (to
/// both people), new contact requests and decisions, chat messages, report
/// approval/rejection and "item returned". Tapping a push opens the screen it
/// is about.
///
/// Uses classic FCM registration tokens because the backend sends with
/// firebase-admin `send({token})`; the newer register()/onRegistered API returns
/// Firebase Installation IDs for a different direct-send path.
// ignore_for_file: deprecated_member_use
class PushService {
  static bool _ready = false;

  static Future<void> init() async {
    try {
      await Firebase.initializeApp();
      _ready = true;
    } catch (e) {
      debugPrint('[push] Firebase not configured, push disabled: $e');
    }
  }

  /// Requests permission, registers this device's token with the backend and wires
  /// up taps. [onReceived] runs whenever a push arrives or is opened (e.g. to refresh
  /// the unread badges).
  static Future<void> register(
    Api api,
    GlobalKey<ScaffoldMessengerState> messenger,
    GlobalKey<NavigatorState> navigator, {
    VoidCallback? onReceived,
  }) async {
    if (!_ready) return;
    try {
      final fm = FirebaseMessaging.instance;
      await fm.requestPermission();
      final token = await fm.getToken();
      if (token != null) await api.setFcmToken(token);
      fm.onTokenRefresh.listen((t) => api.setFcmToken(t));

      // App in the foreground: Android shows nothing by itself, so show a banner at
      // the top of the screen for 5 seconds; tapping it opens the related screen.
      // (A SnackBar with an action button would stay until closed.)
      FirebaseMessaging.onMessage.listen((msg) {
        onReceived?.call();
        final n = msg.notification;
        if (n == null) return;
        // The chat the message belongs to is already open: its messages appear there.
        final conversationId = msg.data['conversation_id']?.toString();
        if (conversationId != null && conversationId == ChatScreen.openConversationId) return;
        InAppBanner.show(
          navigator.currentState?.overlay,
          title: n.title ?? '',
          body: n.body ?? '',
          onTap: () => _open(navigator, msg.data),
        );
      });

      // App in the background: the user tapped the system notification.
      FirebaseMessaging.onMessageOpenedApp.listen((msg) {
        onReceived?.call();
        _open(navigator, msg.data);
      });

      // App was closed: it was launched by tapping a notification.
      final initial = await fm.getInitialMessage();
      if (initial != null) _open(navigator, initial.data);
    } catch (e) {
      debugPrint('[push] registration failed: $e');
    }
  }

  /// Opens the screen a notification is about (same rules as the in-app inbox).
  static void _open(GlobalKey<NavigatorState> navigator, Map<String, dynamic> data) {
    final nav = navigator.currentState;
    if (nav == null) return;
    final type = data['type']?.toString() ?? '';
    final Widget page;
    if (data['conversation_id'] != null) {
      page = ChatScreen(conversationId: data['conversation_id'].toString(), title: tr('Chat'));
    } else if (type.startsWith('claim')) {
      page = const ClaimsScreen();
    } else if (data['report_id'] != null) {
      page = ReportDetailScreen(reportId: data['report_id'].toString());
    } else {
      page = const NotificationsScreen();
    }
    nav.push(MaterialPageRoute(builder: (_) => page));
  }

  static Future<void> unregister(Api api) async {
    if (!_ready) return;
    try {
      await api.setFcmToken(null);
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {}
  }
}
