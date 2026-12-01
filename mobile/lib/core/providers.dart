import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'api.dart';
import 'models.dart';

final apiProvider = Provider<Api>((ref) => Api());

/// Emits the current Supabase session whenever it changes.
final sessionProvider = StreamProvider<Session?>((ref) async* {
  final auth = Supabase.instance.client.auth;
  yield auth.currentSession;
  await for (final state in auth.onAuthStateChange) {
    yield state.session;
  }
});

final meProvider = FutureProvider<Me>((ref) async {
  ref.watch(sessionProvider);
  return ref.watch(apiProvider).me();
});

/// Unread counts for the bottom-bar badges. Kept separate from [meProvider] so that
/// frequent refreshes (and a failed one on a weak connection) never disturb the
/// sign-in gate that watches [meProvider].
final badgeCountsProvider = FutureProvider.autoDispose<({int notifications, int conversations})>((ref) async {
  final me = await ref.watch(apiProvider).me();
  return (notifications: me.unread, conversations: me.unreadConversations);
});

final categoriesProvider = FutureProvider<List<Category>>((ref) => ref.watch(apiProvider).categories());

/// Filters for the browse screen.
class BrowseFilter {
  final String? type;
  final String? category;
  final String? city;
  final String? q;
  const BrowseFilter({this.type, this.category, this.city, this.q});

  BrowseFilter copyWith({String? type, String? category, String? city, String? q, bool clearType = false, bool clearCategory = false}) =>
      BrowseFilter(
        type: clearType ? null : (type ?? this.type),
        category: clearCategory ? null : (category ?? this.category),
        city: city ?? this.city,
        q: q ?? this.q,
      );
}

class BrowseFilterNotifier extends Notifier<BrowseFilter> {
  @override
  BrowseFilter build() => const BrowseFilter();
  void set(BrowseFilter f) => state = f;
}

final browseFilterProvider = NotifierProvider<BrowseFilterNotifier, BrowseFilter>(BrowseFilterNotifier.new);

final browseReportsProvider = FutureProvider.autoDispose<List<Report>>((ref) {
  final f = ref.watch(browseFilterProvider);
  return ref.watch(apiProvider).reports(type: f.type, category: f.category, city: f.city, q: f.q);
});

final myReportsProvider = FutureProvider.autoDispose<List<Report>>((ref) => ref.watch(apiProvider).myReports());

final reportProvider = FutureProvider.autoDispose.family<Report, String>((ref, id) => ref.watch(apiProvider).report(id));

final matchesProvider =
    FutureProvider.autoDispose.family<List<MatchItem>, String>((ref, id) => ref.watch(apiProvider).matches(id));

final conversationsProvider = FutureProvider.autoDispose<List<Conversation>>((ref) => ref.watch(apiProvider).conversations());

final incomingClaimsProvider = FutureProvider.autoDispose<List<Claim>>((ref) => ref.watch(apiProvider).incomingClaims());
final myClaimsProvider = FutureProvider.autoDispose<List<Claim>>((ref) => ref.watch(apiProvider).myClaims());

/// Received contact requests still waiting for my answer (shown on the home screen).
final pendingRequestsCountProvider = FutureProvider.autoDispose<int>((ref) async {
  final claims = await ref.watch(incomingClaimsProvider.future);
  return claims.where((c) => c.status == 'pending').length;
});

final notificationsProvider =
    FutureProvider.autoDispose<List<AppNotification>>((ref) => ref.watch(apiProvider).notifications());
