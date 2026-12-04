import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../core/i18n.dart';
import '../core/models.dart';
import '../core/photos.dart';
import '../core/providers.dart';
import '../core/service_area.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import '../widgets/match_factors.dart';
import 'report_detail_screen.dart';

/// AI-assisted smart search: describe the lost item (text and/or photo), get the
/// closest found reports, and answer short clarifying questions to narrow them down.
/// The user decides whether to contact a finder.
class SmartSearchScreen extends ConsumerStatefulWidget {
  const SmartSearchScreen({super.key});
  @override
  ConsumerState<SmartSearchScreen> createState() => _SmartSearchScreenState();
}

class _SmartSearchScreenState extends ConsumerState<SmartSearchScreen> {
  final _text = TextEditingController();
  Uint8List? _photo;
  String? _photoPath; // uploaded once, reused across refinements
  String? _category;
  final List<Map<String, String>> _answers = [];

  bool _busy = false;
  bool _searched = false;
  bool _ai = true;
  bool? _photoRelevant;
  List<SmartResult> _results = [];
  List<SmartQuestion> _questions = [];

  Future<void> _search() async {
    if (_text.text.trim().length < 3 && _photo == null) {
      showError(context, context.tr('Describe the item or add a photo'));
      return;
    }
    setState(() => _busy = true);
    final api = ref.read(apiProvider);
    try {
      if (_photo != null && _photoPath == null) _photoPath = await api.uploadPhoto(_photo!, folder: 'search');
      final res = await api.smartSearch({
        'text': _text.text.trim(),
        'photo': _photoPath,
        'category': _category,
        'city': serviceCity, // the service covers Tripoli only
        'answers': _answers,
      });
      setState(() {
        _results = res.results;
        _questions = res.questions;
        _ai = res.ai;
        _photoRelevant = res.photoRelevant;
        _searched = true;
      });
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// The server stops asking after this many answers (search.ts MAX_ANSWERS).
  static const _maxAnswers = 3;

  void _answer(String question, String answer) {
    if (_busy || _answers.length >= _maxAnswers) return;
    // Answering the same question again replaces the earlier answer.
    _answers.removeWhere((a) => a['question'] == question);
    _answers.add({'question': question, 'answer': answer});
    _search();
  }

  void _removeAnswer(Map<String, String> a) {
    if (_busy) return;
    _answers.remove(a);
    _search();
  }

  void _reset() => setState(() {
    _answers.clear();
    _results = [];
    _questions = [];
    _photoRelevant = null;
    _searched = false;
  });

  @override
  Widget build(BuildContext context) {
    final cats = ref.watch(categoriesProvider).value ?? const [];
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: Text(context.tr('Smart search')),
        actions: [
          if (_searched) TextButton.icon(onPressed: _reset, icon: const Icon(Icons.restart_alt_rounded, size: 20), label: Text(context.tr('New search'))),
          const SizedBox(width: 8),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
        children: [
          if (!_searched)
            Container(
              padding: const EdgeInsets.all(18),
              margin: const EdgeInsets.only(bottom: 14),
              decoration: BoxDecoration(gradient: AppColors.brandGradient, borderRadius: BorderRadius.circular(AppRadius.lg)),
              child: Row(
                children: [
                  Container(
                    width: 46,
                    height: 46,
                    decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.16), borderRadius: BorderRadius.circular(AppRadius.md)),
                    child: const Icon(Icons.auto_awesome_rounded, color: Colors.white),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Text(
                      context.tr('Describe what you lost or add a photo — AI suggests the closest found items'),
                      style: const TextStyle(color: Colors.white, fontSize: 14, height: 1.5, fontWeight: FontWeight.w500),
                    ),
                  ),
                ],
              ),
            ),
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: _text,
                  enabled: !_searched,
                  maxLines: 3,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(
                    labelText: context.tr('Describe what you lost'),
                    hintText: context.tr('e.g. Black Samsung phone with a green case, lost near the university'),
                    alignLabelWithHint: true,
                  ),
                ),
                if (!_searched) ...[
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      if (_photo != null)
                        Padding(
                          padding: const EdgeInsetsDirectional.only(end: 10),
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(AppRadius.sm),
                            child: Image.memory(_photo!, width: 52, height: 52, fit: BoxFit.cover),
                          ),
                        ),
                      Expanded(
                        child: OutlinedButton.icon(
                          icon: const Icon(Icons.add_photo_alternate_outlined),
                          label: Text(context.tr(_photo == null ? 'Add a photo (optional)' : 'Change photo'), overflow: TextOverflow.ellipsis),
                          onPressed: () async {
                            final b = await PhotoHelper.pick(ImageSource.gallery);
                            if (b != null) {
                              setState(() {
                                _photo = b;
                                _photoPath = null;
                              });
                            }
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    initialValue: _category,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: context.tr('Category')),
                    items: [
                      DropdownMenuItem(value: null, child: Text(context.tr('Any'))),
                      ...cats.map((c) => DropdownMenuItem(value: c.slug, child: Text(context.category(c)))),
                    ],
                    onChanged: (v) => setState(() => _category = v),
                  ),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: _busy ? null : _search,
                    icon: _busy
                        ? SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: scheme.onPrimary))
                        : const Icon(Icons.auto_awesome_rounded),
                    label: Text(context.tr('Find similar found items')),
                  ),
                ],
              ],
            ),
          ),
          // Refining keeps the current results on screen (no jumping); a thin bar shows the update.
          if (_busy && _searched) const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
          if (_searched) ...[
            if (_answers.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(context.tr('Your answers'), style: t.labelMedium),
                    const SizedBox(height: 6),
                    for (final a in _answers)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: InputChip(
                          avatar: Icon(Icons.check_rounded, size: 16, color: scheme.primary),
                          label: Text('${a['question']} — ${a['answer']}', maxLines: 2, overflow: TextOverflow.ellipsis),
                          deleteButtonTooltipMessage: context.tr('Remove answer'),
                          onDeleted: _busy ? null : () => _removeAnswer(a),
                        ),
                      ),
                  ],
                ),
              ),
            if (_answers.length < _maxAnswers)
              for (final q in _questions) _QuestionCard(question: q, enabled: !_busy, onAnswer: (a) => _answer(q.question, a)),
            if (!_ai)
              InfoBanner(
                icon: Icons.info_outline_rounded,
                tone: BannerTone.warning,
                text: context.tr('AI is unavailable right now — showing keyword matches.'),
              ),
            if (_ai && _photoRelevant == false)
              InfoBanner(
                icon: Icons.hide_image_outlined,
                tone: BannerTone.warning,
                text: context.tr('The photo does not seem to show the lost item, so the results are based on your description only.'),
              ),
            if (_results.isEmpty)
              EmptyState(
                icon: Icons.search_off_rounded,
                title: context.tr('No close matches'),
                text: context.tr('No similar found items yet.\nPublish a lost report so we can notify you automatically.'),
              )
            else ...[
              SectionHeader(
                context.tr('Closest found items'),
                subtitle: context.tr('Suggestions only — open a report and decide yourself whether to contact the finder.'),
              ),
              for (final r in _results)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ReportCard(
                        report: r.report,
                        onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => ReportDetailScreen(reportId: r.report.id))),
                        trailing: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                          decoration: BoxDecoration(color: scheme.primaryContainer, borderRadius: BorderRadius.circular(999)),
                          child: Text(
                            '${r.score}%',
                            style: t.labelLarge?.copyWith(
                              color: Theme.of(context).brightness == Brightness.dark ? scheme.onPrimaryContainer : const Color(0xFF0C4A6E),
                            ),
                          ),
                        ),
                      ),
                      // Weighted score (proposal): explained factor by factor.
                      if (r.factors != null)
                        Padding(
                          padding: const EdgeInsetsDirectional.fromSTEB(12, 8, 12, 0),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              MatchStrength(r.score),
                              const SizedBox(height: 6),
                              MatchFactors(factors: r.factors!),
                            ],
                          ),
                        )
                      else if (r.why.isNotEmpty)
                        Padding(
                          padding: const EdgeInsetsDirectional.fromSTEB(12, 6, 12, 0),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(Icons.auto_awesome_rounded, size: 14, color: scheme.primary),
                              const SizedBox(width: 6),
                              // The AI may answer in English or Arabic: lay the text out in its own direction.
                              Expanded(
                                child: Text(r.why, textDirection: RegExp(r'[؀-ۿ]').hasMatch(r.why) ? TextDirection.rtl : TextDirection.ltr, style: t.bodySmall),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
            ],
          ],
        ],
      ),
    );
  }
}

class _QuestionCard extends StatefulWidget {
  const _QuestionCard({required this.question, required this.onAnswer, this.enabled = true});
  final SmartQuestion question;
  final ValueChanged<String> onAnswer;

  /// False while the previous answer is being searched.
  final bool enabled;
  @override
  State<_QuestionCard> createState() => _QuestionCardState();
}

class _QuestionCardState extends State<_QuestionCard> {
  final _ctrl = TextEditingController();
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AppCard(
      margin: const EdgeInsets.only(top: 12),
      color: scheme.primaryContainer.withValues(alpha: 0.35),
      borderColor: scheme.primary.withValues(alpha: 0.2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 30,
                height: 30,
                decoration: BoxDecoration(color: scheme.primary.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(9)),
                child: Icon(Icons.help_outline_rounded, size: 18, color: scheme.primary),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(widget.question.question, style: Theme.of(context).textTheme.titleSmall),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ...widget.question.options.map((o) => ActionChip(label: Text(o), onPressed: widget.enabled ? () => widget.onAnswer(o) : null)),
              ActionChip(label: Text(context.tr("I don't know")), onPressed: widget.enabled ? () => widget.onAnswer(context.tr("I don't know")) : null),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _ctrl,
            enabled: widget.enabled,
            decoration: InputDecoration(
              hintText: context.tr('Or type your answer'),
              isDense: true,
              suffixIcon: IconButton(
                tooltip: context.tr('Send'),
                icon: Icon(Icons.send_rounded, textDirection: Directionality.of(context)),
                onPressed: widget.enabled
                    ? () {
                        if (_ctrl.text.trim().isNotEmpty) widget.onAnswer(_ctrl.text.trim());
                      }
                    : null,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
