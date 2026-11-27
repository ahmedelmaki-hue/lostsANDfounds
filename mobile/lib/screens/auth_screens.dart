import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../config.dart';
import '../core/i18n.dart';
import '../core/providers.dart';
import '../widgets/common.dart';

/// Normalises local Libyan numbers (09XXXXXXXX) to E.164 (+2189XXXXXXXX).
String normalizePhone(String input) {
  var p = input.replaceAll(RegExp(r'[\s\-()]'), '');
  if (p.startsWith('00')) p = '+${p.substring(2)}';
  if (p.startsWith('+')) return p;
  if (p.startsWith('0')) p = p.substring(1);
  return '${AppConfig.defaultCountryCode}$p';
}

class PhoneLoginScreen extends StatefulWidget {
  const PhoneLoginScreen({super.key});
  @override
  State<PhoneLoginScreen> createState() => _PhoneLoginScreenState();
}

class _PhoneLoginScreenState extends State<PhoneLoginScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  String? _sentTo;
  bool _busy = false;

  Future<void> _send() async {
    final phone = normalizePhone(_phone.text);
    if (!RegExp(r'^\+\d{9,15}$').hasMatch(phone)) {
      showError(context, context.tr('Enter a valid phone number, e.g. 091 234 5678'));
      return;
    }
    setState(() => _busy = true);
    try {
      await Supabase.instance.client.auth.signInWithOtp(phone: phone);
      setState(() => _sentTo = phone);
    } on AuthException catch (e) {
      if (mounted) showError(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    setState(() => _busy = true);
    try {
      await Supabase.instance.client.auth.verifyOTP(phone: _sentTo!, token: _code.text.trim(), type: OtpType.sms);
      // AuthGate reacts to the new session.
    } on AuthException catch (e) {
      if (mounted) showError(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      body: Stack(children: [
        // Soft brand glow behind the header.
        PositionedDirectional(
          top: -140,
          end: -100,
          child: Container(
            width: 340,
            height: 340,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(colors: [scheme.primary.withValues(alpha: 0.14), scheme.primary.withValues(alpha: 0)]),
            ),
          ),
        ),
        SafeArea(
          child: LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight - 32),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 440),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Align(alignment: AlignmentDirectional.centerEnd, child: LanguageButton()),
                        const SizedBox(height: 24),
                        const Center(child: LogoMark(size: 84)),
                        const SizedBox(height: 24),
                        Text(context.tr('Lost & Found Libya'), textAlign: TextAlign.center, style: t.headlineMedium),
                        const SizedBox(height: 8),
                        Text(
                          context.tr('Report what you lost or found, and let smart matching reunite items with their owners.'),
                          textAlign: TextAlign.center,
                          style: t.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
                        ),
                        const SizedBox(height: 36),
                        AppCard(
                          padding: const EdgeInsets.all(20),
                          child: AnimatedSwitcher(
                            duration: const Duration(milliseconds: 220),
                            child: _sentTo == null
                                ? Column(key: const ValueKey('phone'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                    Text(context.tr('Sign in with your phone'), style: t.titleMedium),
                                    const SizedBox(height: 4),
                                    Text(context.tr('We will send you a one-time verification code.'), style: t.bodySmall),
                                    const SizedBox(height: 18),
                                    TextField(
                                      controller: _phone,
                                      keyboardType: TextInputType.phone,
                                      textDirection: TextDirection.ltr,
                                      autofillHints: const [AutofillHints.telephoneNumber],
                                      onSubmitted: (_) => _busy ? null : _send(),
                                      decoration: InputDecoration(
                                        labelText: context.tr('Phone number'),
                                        hintText: '091 234 5678',
                                        prefixIcon: const Icon(Icons.phone_iphone_rounded),
                                        prefixText: '+218 ',
                                      ),
                                    ),
                                    const SizedBox(height: 16),
                                    FilledButton(
                                      onPressed: _busy ? null : _send,
                                      child: BusyLabel(busy: _busy, label: context.tr(_busy ? 'Sending…' : 'Send verification code')),
                                    ),
                                  ])
                                : Column(key: const ValueKey('code'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                    Container(
                                      width: 52,
                                      height: 52,
                                      alignment: Alignment.center,
                                      decoration: BoxDecoration(color: scheme.primaryContainer, shape: BoxShape.circle),
                                      child: Icon(Icons.sms_outlined, color: scheme.primary),
                                    ),
                                    const SizedBox(height: 12),
                                    Text(context.tr('Check your messages'), textAlign: TextAlign.center, style: t.titleMedium),
                                    const SizedBox(height: 4),
                                    Text(
                                      context.tr('Enter the 6-digit code sent to {phone}', {'phone': '\u2066$_sentTo\u2069'}),
                                      textAlign: TextAlign.center,
                                      style: t.bodySmall,
                                    ),
                                    const SizedBox(height: 18),
                                    TextField(
                                      controller: _code,
                                      keyboardType: TextInputType.number,
                                      maxLength: 6,
                                      autofocus: true,
                                      autofillHints: const [AutofillHints.oneTimeCode],
                                      textAlign: TextAlign.center,
                                      textDirection: TextDirection.ltr,
                                      onSubmitted: (_) => _busy ? null : _verify(),
                                      style: t.headlineSmall?.copyWith(letterSpacing: 12, fontWeight: FontWeight.w600),
                                      decoration: const InputDecoration(counterText: '', hintText: '••••••'),
                                    ),
                                    const SizedBox(height: 16),
                                    FilledButton(
                                      onPressed: _busy ? null : _verify,
                                      child: BusyLabel(busy: _busy, label: context.tr(_busy ? 'Verifying…' : 'Verify')),
                                    ),
                                    const SizedBox(height: 4),
                                    TextButton.icon(
                                      onPressed: _busy ? null : () => setState(() => _sentTo = null),
                                      icon: const Icon(Icons.edit_outlined, size: 18),
                                      label: Text(context.tr('Change number')),
                                    ),
                                  ]),
                          ),
                        ),
                        const SizedBox(height: 20),
                        Row(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Icon(Icons.lock_outline_rounded, size: 15, color: scheme.onSurfaceVariant),
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              context.tr('Your phone number is used only to verify your account. It is never shown to other users.'),
                              textAlign: TextAlign.center,
                              style: t.bodySmall,
                            ),
                          ),
                        ]),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}

const libyanCities = [
  'Tripoli', 'Benghazi', 'Misrata', 'Zawiya', 'Bayda', 'Gharyan', 'Tobruk', 'Ajdabiya', 'Zliten',
  'Sabha', 'Sirte', 'Khoms', 'Derna', 'Sabratha', 'Zuwara', 'Marj', 'Bani Walid', 'Tarhuna', 'Ghat', 'Kufra',
];

class ProfileSetupScreen extends ConsumerStatefulWidget {
  const ProfileSetupScreen({super.key});
  @override
  ConsumerState<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends ConsumerState<ProfileSetupScreen> {
  final _name = TextEditingController();
  String? _city;
  bool _busy = false;

  Future<void> _save() async {
    if (_name.text.trim().length < 2) {
      showError(context, context.tr('Please enter your name'));
      return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(apiProvider).updateMe(displayName: _name.text.trim(), city: _city);
      ref.invalidate(meProvider);
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Complete your profile'))),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 24), children: [
          Center(
            child: Container(
              width: 76,
              height: 76,
              decoration: BoxDecoration(color: scheme.primaryContainer, shape: BoxShape.circle),
              child: Icon(Icons.person_rounded, size: 40, color: scheme.primary),
            ),
          ),
          const SizedBox(height: 16),
          Text(context.tr('Welcome! Tell us a little about you'), textAlign: TextAlign.center, style: t.titleLarge),
          const SizedBox(height: 6),
          Text(
            context.tr('This name is shown to people you talk to about an item. Your phone number stays private.'),
            textAlign: TextAlign.center,
            style: t.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
          ),
          const SizedBox(height: 28),
          TextField(
            controller: _name,
            textCapitalization: TextCapitalization.words,
            autofillHints: const [AutofillHints.name],
            decoration: InputDecoration(labelText: context.tr('Display name'), prefixIcon: const Icon(Icons.badge_outlined)),
          ),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            initialValue: _city,
            decoration: InputDecoration(labelText: context.tr('City'), prefixIcon: const Icon(Icons.location_city_rounded)),
            items: libyanCities.map((c) => DropdownMenuItem(value: c, child: Text(context.city(c)))).toList(),
            onChanged: (v) => setState(() => _city = v),
          ),
          const SizedBox(height: 28),
          FilledButton(onPressed: _busy ? null : _save, child: BusyLabel(busy: _busy, label: context.tr('Continue'))),
        ]),
      ),
    );
  }
}
