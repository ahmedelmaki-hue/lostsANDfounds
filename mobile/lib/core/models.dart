// Plain data classes for the API's JSON.

import 'dart:convert';

import 'i18n.dart';

double? _toDouble(dynamic v) => v == null ? null : (v as num).toDouble();

class Category {
  final String slug;
  final String nameEn;
  final String nameAr;
  Category({required this.slug, required this.nameEn, required this.nameAr});
  factory Category.fromJson(Map<String, dynamic> j) =>
      Category(slug: j['slug'], nameEn: j['name_en'], nameAr: j['name_ar']);
}

class AiAttributes {
  final String itemType;
  final List<String> colors;
  final String? brand;
  final String? model;
  final String summaryEn;
  final String summaryAr;
  AiAttributes({
    required this.itemType,
    required this.colors,
    this.brand,
    this.model,
    required this.summaryEn,
    required this.summaryAr,
  });
  factory AiAttributes.fromJson(Map<String, dynamic> j) => AiAttributes(
        itemType: j['item_type'] ?? '',
        colors: List<String>.from(j['colors'] ?? const []),
        brand: j['brand'],
        model: j['model'],
        summaryEn: j['summary_en'] ?? '',
        summaryAr: j['summary_ar'] ?? '',
      );
}

class Report {
  final String id;
  final String type; // lost | found
  final String title;
  final String description;
  final String category;
  final String? color;
  final String? brand;
  final DateTime eventDate;
  final String? city;
  final String? addressText;
  final double? lat;
  final double? lng;
  final String status;
  final String aiStatus;
  final AiAttributes? ai;
  final List<String> photoUrls;
  final DateTime createdAt;
  final String ownerId;
  final String ownerName;
  final bool isMine;
  final String? secret; // only present for the owner
  final String? rejectionReason;
  /// True for a FOUND report seen by someone other than its finder before a contact
  /// request was accepted: photos, description and AI summary are withheld by the server.
  final bool detailsHidden;

  Report({
    required this.id,
    required this.type,
    required this.title,
    required this.description,
    required this.category,
    this.color,
    this.brand,
    required this.eventDate,
    this.city,
    this.addressText,
    this.lat,
    this.lng,
    required this.status,
    required this.aiStatus,
    this.ai,
    required this.photoUrls,
    required this.createdAt,
    required this.ownerId,
    required this.ownerName,
    required this.isMine,
    this.secret,
    this.rejectionReason,
    this.detailsHidden = false,
  });

  bool get isLost => type == 'lost';
  bool get hasLocation => lat != null && lng != null;

  factory Report.fromJson(Map<String, dynamic> j) => Report(
        id: j['id'],
        type: j['type'],
        title: j['title'],
        description: j['description'] ?? '',
        category: j['category'],
        color: j['color'],
        brand: j['brand'],
        eventDate: DateTime.parse(j['event_date']),
        city: j['city'],
        addressText: j['address_text'],
        lat: _toDouble(j['lat']),
        lng: _toDouble(j['lng']),
        status: j['status'],
        aiStatus: j['ai_status'] ?? 'pending',
        ai: j['ai_attributes'] == null ? null : AiAttributes.fromJson(Map<String, dynamic>.from(j['ai_attributes'])),
        photoUrls: List<String>.from(j['photo_urls'] ?? const []),
        createdAt: DateTime.parse(j['created_at']),
        ownerId: j['owner']?['id'] ?? '',
        ownerName: j['owner']?['display_name'] ?? tr('User'),
        isMine: j['is_mine'] == true,
        secret: j['secret'],
        rejectionReason: j['rejection_reason'],
        detailsHidden: j['details_hidden'] == true,
      );
}

class MatchItem {
  final String id;
  final double score;
  final double? aiScore;
  final double? distanceKm;
  final int? dayGap;
  final String reasons;
  final String status;
  final Report other;
  MatchItem({
    required this.id,
    required this.score,
    this.aiScore,
    this.distanceKm,
    this.dayGap,
    required this.reasons,
    required this.status,
    required this.other,
  });
  factory MatchItem.fromJson(Map<String, dynamic> j) => MatchItem(
        id: j['id'],
        score: _toDouble(j['score']) ?? 0,
        aiScore: _toDouble(j['ai_score']),
        distanceKm: _toDouble(j['distance_km']),
        dayGap: j['day_gap'],
        reasons: j['reasons'] ?? '',
        status: j['status'],
        other: Report.fromJson(Map<String, dynamic>.from(j['other_report'])),
      );
}

class SmartResult {
  final int score;
  final String why;
  final Report report;
  /// The weighted score's factors (0..1), when the server sends them.
  final Map<String, double>? factors;
  SmartResult({required this.score, required this.why, required this.report, this.factors});
  factory SmartResult.fromJson(Map<String, dynamic> j) => SmartResult(
        score: (j['score'] as num).round(),
        why: j['why'] ?? '',
        report: Report.fromJson(Map<String, dynamic>.from(j['report'])),
        factors: j['factors'] is Map ? (j['factors'] as Map).map((k, v) => MapEntry(k.toString(), (v as num).toDouble())) : null,
      );
}

/// matches.reasons in the weighted-score format ({"v":2,"factors":{...}}); null for
/// older matches whose reasons are a sentence.
Map<String, double>? matchFactors(String reasons) {
  if (!reasons.startsWith('{')) return null;
  try {
    final j = jsonDecode(reasons);
    if (j is! Map || j['v'] != 2 || j['factors'] is! Map) return null;
    return (j['factors'] as Map).map((k, v) => MapEntry(k.toString(), (v as num).toDouble()));
  } catch (_) {
    return null;
  }
}

class SmartQuestion {
  final String question;
  final List<String> options;
  SmartQuestion({required this.question, required this.options});
  factory SmartQuestion.fromJson(Map<String, dynamic> j) =>
      SmartQuestion(question: j['question'], options: List<String>.from(j['options'] ?? const []));
}

class Conversation {
  final String id;
  final String reportId;
  final String reportTitle;
  final String reportType;
  final String otherName;
  final String? lastMessage;
  final DateTime lastMessageAt;
  /// True when the other person sent something I have not read yet.
  final bool unread;
  Conversation({
    required this.id,
    required this.reportId,
    required this.reportTitle,
    required this.reportType,
    required this.otherName,
    this.lastMessage,
    required this.lastMessageAt,
    this.unread = false,
  });
  factory Conversation.fromJson(Map<String, dynamic> j) => Conversation(
        id: j['id'],
        reportId: j['report']?['id'] ?? '',
        reportTitle: j['report']?['title'] ?? tr('(deleted report)'),
        reportType: j['report']?['type'] ?? 'lost',
        otherName: j['other_party']?['display_name'] ?? tr('User'),
        lastMessage: j['last_message']?['body'],
        lastMessageAt: DateTime.parse(j['last_message_at']),
        unread: j['unread'] == true,
      );
}

/// Chat header (GET /conversations/:id). [otherName] is null on an older server.
class ConversationInfo {
  final String? otherName;
  final String? reportTitle;
  final String? category;
  final HandoverInfo? handover;
  const ConversationInfo({this.otherName, this.reportTitle, this.category, this.handover});
  factory ConversationInfo.fromJson(Map<String, dynamic> j) => ConversationInfo(
        otherName: j['other_party']?['display_name'] as String?,
        reportTitle: j['report']?['title'] as String?,
        category: j['report']?['category'] as String?,
        handover: j['handover'] is Map ? HandoverInfo.fromJson(Map<String, dynamic>.from(j['handover'])) : null,
      );
}

/// Verified handover of an accepted request. The receiver (the item's owner)
/// shows a one-time code; the giver scans it or types the 6 digits.
class HandoverInfo {
  final String claimId;
  final bool isReceiver;
  final String status; // approved | returned
  final bool codeActive;
  const HandoverInfo({required this.claimId, required this.isReceiver, required this.status, this.codeActive = false});
  bool get done => status == 'returned';
  factory HandoverInfo.fromJson(Map<String, dynamic> j) => HandoverInfo(
        claimId: j['claim_id'],
        isReceiver: j['role'] == 'receiver',
        status: j['status'] ?? 'approved',
        codeActive: j['code_active'] == true,
      );
}

/// One-time handover code shown by the receiver.
class HandoverCode {
  final String code;
  final String qr;
  final DateTime expiresAt;
  const HandoverCode({required this.code, required this.qr, required this.expiresAt});
  factory HandoverCode.fromJson(Map<String, dynamic> j) =>
      HandoverCode(code: j['code'], qr: j['qr'], expiresAt: DateTime.parse(j['expires_at']));
}

class ChatMessage {
  final String id;
  final String body;
  final bool isMine;
  final DateTime createdAt;
  final String createdAtRaw;
  ChatMessage({required this.id, required this.body, required this.isMine, required this.createdAt, required this.createdAtRaw});
  factory ChatMessage.fromJson(Map<String, dynamic> j) => ChatMessage(
        id: j['id'],
        body: j['body'],
        isMine: j['is_mine'] == true,
        createdAt: DateTime.parse(j['created_at']).toLocal(),
        createdAtRaw: j['created_at'],
      );
}

/// A contact request. Every private chat starts with one, and only the report
/// owner can accept it. Kinds:
///  * `ownership` – sent on a FOUND report by someone who says it is theirs,
///    with a private detail as proof.
///  * `found_it`  – sent on a LOST report by someone who says they found it.
class Claim {
  final String id;
  final String status;
  final String kind;
  final String message;
  final String? decisionNote;
  final String requesterName;
  final Report? report; // the report the request is about
  final String? verificationSecret; // only for the report owner (their own detail)
  final DateTime createdAt;
  Claim({
    required this.id,
    required this.status,
    required this.kind,
    required this.message,
    this.decisionNote,
    required this.requesterName,
    this.report,
    this.verificationSecret,
    required this.createdAt,
  });
  bool get isOwnership => kind == 'ownership';
  factory Claim.fromJson(Map<String, dynamic> j) => Claim(
        id: j['id'],
        status: j['status'],
        kind: j['kind'] ?? 'ownership',
        message: j['message'] ?? '',
        decisionNote: j['decision_note'],
        requesterName: j['requester']?['display_name'] ?? tr('User'),
        report: j['report'] == null ? null : Report.fromJson(Map<String, dynamic>.from(j['report'])),
        verificationSecret: j['verification_secret'],
        createdAt: DateTime.parse(j['created_at']),
      );
}

class AppNotification {
  final String id;
  final String type;
  final String title;
  final String body;
  final Map<String, dynamic> data;
  final bool read;
  final DateTime createdAt;
  AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.data,
    required this.read,
    required this.createdAt,
  });
  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: j['id'],
        type: j['type'],
        title: j['title'],
        body: j['body'],
        data: Map<String, dynamic>.from(j['data'] ?? const {}),
        read: j['read_at'] != null,
        createdAt: DateTime.parse(j['created_at']),
      );
}

class Me {
  final String id;
  final String? displayName;
  final String? phone;
  final String? city;
  final String role;
  final bool isBlocked;
  final int unread;
  /// Conversations with messages I have not read (badge on the Messages tab).
  final int unreadConversations;
  Me({required this.id, this.displayName, this.phone, this.city, required this.role, required this.isBlocked, required this.unread, this.unreadConversations = 0});
  factory Me.fromJson(Map<String, dynamic> j) => Me(
        id: j['id'],
        displayName: j['display_name'],
        phone: j['phone'],
        city: j['city'],
        role: j['role'] ?? 'user',
        isBlocked: j['is_blocked'] == true,
        unread: j['unread_notifications'] ?? 0,
        unreadConversations: j['unread_conversations'] ?? 0,
      );
}
