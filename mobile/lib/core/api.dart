import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../config.dart';
import 'i18n.dart';
import 'models.dart';

/// Error with a user-readable message extracted from the API response.
class ApiException implements Exception {
  final int? status;
  final String message;
  ApiException(this.message, [this.status]);
  @override
  String toString() => message;
}

/// REST client for the Node.js backend. Attaches the Supabase session token.
class Api {
  Api() {
    _dio.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) {
        final token = Supabase.instance.client.auth.currentSession?.accessToken;
        if (token != null) options.headers['Authorization'] = 'Bearer $token';
        options.headers['Accept-Language'] = I18n.lang;
        handler.next(options);
      },
    ));
  }

  final Dio _dio = Dio(BaseOptions(
    baseUrl: AppConfig.apiUrl,
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 60),
  ));

  SupabaseClient get _sb => Supabase.instance.client;

  Future<T> _call<T>(Future<Response<dynamic>> Function() fn, T Function(dynamic data) parse) async {
    try {
      final res = await fn();
      return parse(res.data);
    } on DioException catch (e) {
      final data = e.response?.data;
      String msg = tr('Network error. Check your connection and try again.');
      if (data is Map && data['error'] is String) {
        // Known server messages have an Arabic translation; one carries a number.
        final wrong = RegExp(r'^Wrong code\. (\d+) tries left\.$').firstMatch(data['error']);
        msg = wrong != null ? tr('Wrong code. {n} tries left.', {'n': wrong.group(1)}) : tr(data['error']);
        final details = data['details'];
        if (details is List && details.isNotEmpty && details.first is Map) {
          msg = '$msg: ${details.first['message']}';
        }
      } else if (e.type == DioExceptionType.receiveTimeout) {
        msg = tr('The server took too long to respond.');
      }
      throw ApiException(msg, e.response?.statusCode);
    }
  }

  List<Map<String, dynamic>> _list(dynamic d) => (d as List).map((e) => Map<String, dynamic>.from(e)).toList();

  // ---- profile ----
  Future<Me> me() => _call(() => _dio.get('/me'), (d) => Me.fromJson(d));
  Future<void> updateMe({String? displayName, String? city}) => _call(
      () => _dio.patch('/me', data: {'display_name': ?displayName, 'city': ?city}), (_) {});
  Future<void> setFcmToken(String? token) => _call(() => _dio.post('/me/fcm-token', data: {'token': token}), (_) {});

  // ---- categories & reports ----
  Future<List<Category>> categories() =>
      _call(() => _dio.get('/categories'), (d) => _list(d).map(Category.fromJson).toList());

  Future<List<Report>> reports({String? type, String? category, String? city, String? q, int limit = 50}) =>
      _call(
        () => _dio.get('/reports', queryParameters: {
          'type': ?type,
          'category': ?category,
          if (city != null && city.isNotEmpty) 'city': city,
          if (q != null && q.isNotEmpty) 'q': q,
          'limit': limit,
        }),
        (d) => _list(d['items']).map(Report.fromJson).toList(),
      );

  Future<List<Report>> myReports() =>
      _call(() => _dio.get('/reports/mine'), (d) => _list(d).map(Report.fromJson).toList());

  Future<Report> report(String id) => _call(() => _dio.get('/reports/$id'), (d) => Report.fromJson(d));

  Future<Report> createReport(Map<String, dynamic> body) =>
      _call(() => _dio.post('/reports', data: body), (d) => Report.fromJson(d));

  /// [reason]: found_myself | returned_outside | not_needed. Pending requests on it are cancelled.
  Future<void> closeReport(String id, {String? reason}) => _call(() => _dio.post('/reports/$id/close', data: {'reason': reason}), (_) {});
  /// Undo a close: the report goes back to its previous status and matching resumes.
  Future<void> reopenReport(String id) => _call(() => _dio.post('/reports/$id/reopen'), (_) {});
  Future<void> deleteReport(String id) => _call(() => _dio.delete('/reports/$id'), (_) {});
  Future<void> flagReport(String id, String reason) =>
      _call(() => _dio.post('/reports/$id/flag', data: {'reason': reason}), (_) {});

  // ---- matches ----
  Future<List<MatchItem>> matches(String reportId) =>
      _call(() => _dio.get('/reports/$reportId/matches'), (d) => _list(d).map(MatchItem.fromJson).toList());
  Future<void> matchAction(String matchId, String action) => _call(() => _dio.post('/matches/$matchId/$action'), (_) {});

  // ---- smart search ----
  /// [photoRelevant] is false when the AI found that the attached photo does not show
  /// the item (the search then used the text only); null when there was no photo or no AI.
  Future<({List<SmartResult> results, List<SmartQuestion> questions, bool ai, bool? photoRelevant})> smartSearch(
          Map<String, dynamic> body) =>
      _call(
        () => _dio.post('/search/smart', data: body),
        (d) => (
          results: _list(d['results']).map(SmartResult.fromJson).toList(),
          questions: _list(d['questions']).map(SmartQuestion.fromJson).toList(),
          ai: d['ai'] == true,
          photoRelevant: d['photo_relevant'] as bool?,
        ),
      );

  // ---- conversations ----
  // There is no "open conversation" call: a chat opens only when the report
  // owner accepts a contact request (see decideClaim).
  /// Reports the other person in a chat. [includeChat]: the reporter agrees that
  /// administrators may read this chat to review the report.
  Future<void> reportUser(String conversationId, {required String reason, String? details, bool includeChat = false}) => _call(
      () => _dio.post('/conversations/$conversationId/report-user', data: {
            'reason': reason,
            if (details != null && details.isNotEmpty) 'details': details,
            'include_chat': includeChat,
          }),
      (_) {});
  /// Chat header: the other person's name and the report the chat is about.
  Future<ConversationInfo> conversationInfo(String conversationId) =>
      _call(() => _dio.get('/conversations/$conversationId'), (d) => ConversationInfo.fromJson(Map<String, dynamic>.from(d)));
  Future<List<Conversation>> conversations() =>
      _call(() => _dio.get('/conversations'), (d) => _list(d).map(Conversation.fromJson).toList());
  Future<List<ChatMessage>> messages(String conversationId, {String? after}) => _call(
      () => _dio.get('/conversations/$conversationId/messages', queryParameters: {'after': ?after}),
      (d) => _list(d).map(ChatMessage.fromJson).toList());
  Future<ChatMessage> sendMessage(String conversationId, String body) => _call(
      () => _dio.post('/conversations/$conversationId/messages', data: {'body': body}), (d) => ChatMessage.fromJson(d));

  // ---- contact requests (stored as "claims" on the server) ----
  Future<void> sendRequest(String reportId, String message, {String? requesterReportId, String? matchId}) => _call(
      () => _dio.post('/reports/$reportId/claims',
          data: {'message': message, 'requester_report_id': ?requesterReportId, 'match_id': ?matchId}),
      (_) {});
  Future<List<Claim>> incomingClaims() =>
      _call(() => _dio.get('/claims/incoming'), (d) => _list(d).map(Claim.fromJson).toList());
  Future<List<Claim>> myClaims() => _call(() => _dio.get('/claims/mine'), (d) => _list(d).map(Claim.fromJson).toList());
  Future<String?> decideClaim(String id, bool approve, {String? note}) => _call(
      () => _dio.post('/claims/$id/decision', data: {'decision': approve ? 'approve' : 'reject', 'note': ?note}),
      (d) => d['conversation_id'] as String?);
  // ---- verified handover (QR / 6-digit code) ----
  Future<HandoverInfo> handoverStatus(String claimId) =>
      _call(() => _dio.get('/claims/$claimId/handover'), (d) => HandoverInfo.fromJson(Map<String, dynamic>.from(d)));
  /// Receiver: a fresh one-time code (the previous one stops working).
  Future<HandoverCode> handoverCode(String claimId) =>
      _call(() => _dio.post('/claims/$claimId/handover-code'), (d) => HandoverCode.fromJson(Map<String, dynamic>.from(d)));
  /// Giver: the scanned QR payload or the typed 6 digits.
  Future<void> confirmHandover(String claimId, String code) =>
      _call(() => _dio.post('/claims/$claimId/handover', data: {'code': code}), (_) {});
  Future<void> cancelClaim(String id) => _call(() => _dio.post('/claims/$id/cancel'), (_) {});

  // ---- notifications ----
  Future<List<AppNotification>> notifications() =>
      _call(() => _dio.get('/notifications'), (d) => _list(d).map(AppNotification.fromJson).toList());
  Future<void> markAllRead() => _call(() => _dio.post('/notifications/read-all'), (_) {});
  Future<void> markNotificationRead(String id) => _call(() => _dio.post('/notifications/$id/read'), (_) {});
  /// Marks a chat as read (and its message notifications).
  Future<void> markConversationRead(String conversationId) =>
      _call(() => _dio.post('/conversations/$conversationId/read'), (_) {});

  // ---- storage ----
  /// Uploads a compressed JPEG into the user's own folder and returns its storage path.
  Future<String> uploadPhoto(Uint8List bytes, {String folder = 'reports'}) async {
    final uid = _sb.auth.currentUser!.id;
    final path = '$uid/$folder/${DateTime.now().millisecondsSinceEpoch}.jpg';
    try {
      await _sb.storage.from(AppConfig.photoBucket).uploadBinary(
            path,
            bytes,
            fileOptions: const FileOptions(contentType: 'image/jpeg', upsert: false),
          );
    } on StorageException catch (e) {
      throw ApiException(tr('Photo upload failed: {error}', {'error': e.message}));
    }
    return path;
  }
}
