import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';

import 'api.dart';

/// Firebase Cloud Messaging setup. If Firebase is not configured
/// (no google-services.json), the app keeps working with the in-app inbox only.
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

  /// Requests permission and registers this device's token with the backend.
  static Future<void> register(Api api, GlobalKey<ScaffoldMessengerState> messenger) async {
    if (!_ready) return;
    try {
      final fm = FirebaseMessaging.instance;
      await fm.requestPermission();
      final token = await fm.getToken();
      if (token != null) await api.setFcmToken(token);
      fm.onTokenRefresh.listen((t) => api.setFcmToken(t));

      // Show foreground notifications as a snackbar.
      FirebaseMessaging.onMessage.listen((msg) {
        final n = msg.notification;
        if (n == null) return;
        messenger.currentState?.showSnackBar(SnackBar(
          content: Text('${n.title ?? ''}\n${n.body ?? ''}'),
          duration: const Duration(seconds: 5),
        ));
      });
    } catch (e) {
      debugPrint('[push] registration failed: $e');
    }
  }

  static Future<void> unregister(Api api) async {
    if (!_ready) return;
    try {
      await api.setFcmToken(null);
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {}
  }
}
