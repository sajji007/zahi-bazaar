import 'package:flutter/material.dart';
import '../api.dart';
import '../demo.dart';
import '../flags.dart';
import '../google_login.dart';
import '../main.dart';
import '../widgets.dart';

/// Log in or create an account with an email; closes itself when done, so the customer is back where they were (often the cart).
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, this.register = false});
  final bool register;
  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final email = TextEditingController(), phone = TextEditingController(), pw = TextEditingController(), fullName = TextEditingController(), friend = TextEditingController();
  late bool registering = widget.register;
  bool busy = false, keep = true;
  String? error;

  // the browser may bring a finished Google login while this page waits
  final google = GoogleLogin.instance;
  @override
  void initState() {
    super.initState();
    Api.instance.sessionChanged.addListener(_session);
    google.problem.addListener(_problem);
  }

  Future<void> _session() async {
    if (busy) return;   // the form's own login closes the page itself
    if (await Api.instance.loggedIn && mounted) Navigator.pop(context);
  }

  void _problem() {
    if (google.problem.value != null && mounted) setState(() => error = friendlyError(google.problem.value!, ur: isUrdu(context)));
  }

  @override
  void dispose() {
    Api.instance.sessionChanged.removeListener(_session);
    google.problem.removeListener(_problem);
    for (final c in [email, phone, pw, fullName, friend]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> submit() async {
    final ur = isUrdu(context), mail = email.text.trim();
    if (registering && !mail.contains('@')) {
      setState(() => error = ur ? 'اپنی ای میل لکھیں، جیسے name@example.com' : 'Enter your email, for example name@example.com');
      return;
    }
    setState(() { error = null; busy = true; });
    try {
      final r = registering
          ? await Api.instance.call('POST', '/auth/register', body: {'fullName': fullName.text.trim(), 'email': mail, 'phone': phone.text.trim(), 'password': pw.text, 'locale': ur ? 'ur' : 'en', if (friend.text.trim().isNotEmpty) 'ref': friend.text.trim()})
          : await Api.instance.call('POST', '/auth/login', body: {'identifier': mail, 'password': pw.text, 'portal': 'shop', 'remember': keep});
      Api.instance.keep = registering || keep;
      if (r['mfaRequired'] == true) throw ApiException(403, 'forbidden', '');
      await Api.instance.login(r as Map<String, dynamic>);
      if (registering && Flags.instance.emailCodes.value) {
        // the account exists now; a problem with the email must not look like a failed sign-up
        final sent = await Api.instance.call('POST', '/auth/email/request', body: {'email': mail}).then((_) => true, onError: (_) => false);
        if (sent && mounted) {
          await Navigator.pushReplacement(context, MaterialPageRoute<void>(builder: (_) => EmailScreen(email: mail, sent: true)));
          return;
        }
      }
      if (mounted) Navigator.pop(context);
    } catch (e) {
      final staff = e is ApiException && e.status == 403 && !registering;
      if (mounted) setState(() { error = staff ? (ur ? 'عملے کے اکاؤنٹ ویب سائٹ کے ایڈمن لاگ ان سے کھلتے ہیں۔' : 'Staff accounts open with the admin login on the website.') : friendlyError(e, ur: ur); busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    final title = registering ? (ur ? 'اکاؤنٹ بنائیں' : 'Create account') : (ur ? 'لاگ ان' : 'Log in');
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: AutofillGroup(
        child: FormWidth(children: [
          const GoogleButton(),
          if (registering) ...[
            TextField(controller: fullName, textCapitalization: TextCapitalization.words, textInputAction: TextInputAction.next, autofillHints: const [AutofillHints.name], decoration: InputDecoration(labelText: ur ? 'پورا نام' : 'Full name')),
            const SizedBox(height: 14),
          ],
          TextField(controller: email, textDirection: TextDirection.ltr, keyboardType: TextInputType.emailAddress, autocorrect: false, textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.username, AutofillHints.email],
              decoration: InputDecoration(labelText: ur ? 'ای میل' : 'Email', hintText: 'name@example.com',
                  helperText: registering ? null : (ur ? 'پرانا اکاؤنٹ ہے تو موبائل نمبر لکھ دیں' : 'Older account? Enter its mobile number'))),
          const SizedBox(height: 14),
          if (registering) ...[
            TextField(controller: phone, textDirection: TextDirection.ltr, keyboardType: TextInputType.phone, textInputAction: TextInputAction.next, autofillHints: const [AutofillHints.telephoneNumber],
                decoration: InputDecoration(labelText: ur ? 'موبائل نمبر (ڈیلیوری کے لیے)' : 'Mobile number (for delivery)', hintText: '03XX XXXXXXX')),
            const SizedBox(height: 14),
          ],
          PasswordField(pw, fresh: registering, onDone: () { if (!busy) submit(); }),
          if (!registering) Align(alignment: AlignmentDirectional.centerEnd, child: TextButton(onPressed: () => go(context, ForgotScreen(email: email.text.trim())), child: Text(ur ? 'پاس ورڈ بھول گئے؟' : 'Forgot password?'))),
          const SizedBox(height: 12),
          if (!registering) CheckboxListTile(value: keep, onChanged: (v) => setState(() => keep = v ?? true), contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading,
              title: Text(ur ? 'لاگ اِن یاد رکھیں' : 'Keep me logged in', style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(ur ? 'صرف اپنے فون پر۔ ٹِک نہ ہو تو ایپ بند کرتے ہی لاگ اِن ختم۔' : 'Only on your own phone. Without it the login ends when the app closes.')),
          if (registering && Flags.instance.surelyOn('referral_system')) Padding(padding: const EdgeInsets.only(bottom: 14), child: TextField(controller: friend, textDirection: TextDirection.ltr, textCapitalization: TextCapitalization.characters, maxLength: 10, decoration: InputDecoration(labelText: ur ? 'دوست کا کوڈ (اگر ہے)' : 'Friend\'s code (if you have one)'))),
          if (error != null) Note(error!, bad: true),
          FilledButton(onPressed: busy ? null : submit, child: Text(title)),
          TextButton(onPressed: () => setState(() { registering = !registering; error = null; }), child: Text(registering ? (ur ? 'پہلے سے اکاؤنٹ ہے؟ لاگ ان کریں' : 'Already have an account? Log in') : (ur ? 'نیا اکاؤنٹ بنائیں' : 'New here? Create an account'))),
          if (devTools && Demo.instance.on.value) ...[
            const SizedBox(height: 16),
            Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Demo accounts (any password)', style: TextStyle(fontWeight: FontWeight.w700)),
              for (final (p, who) in const [('03000000001', 'Demo Customer Ahmed'), ('03000000002', 'Demo Customer Sana')])
                Padding(padding: const EdgeInsets.only(top: 8), child: OutlinedButton(onPressed: () { email.text = p; pw.text = 'demo-password'; registering = false; submit(); }, child: Text(who))),
            ])),
          ],
        ]),
      ),
    );
  }
}

/// "Continue with Google", only while the owner has it switched on and the server can do it.
class GoogleButton extends StatelessWidget {
  const GoogleButton({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return ListenableBuilder(listenable: Listenable.merge([Flags.instance.google, Flags.instance.values, GoogleLogin.instance.busy]), builder: (context, _) => !GoogleLogin.offered ? const SizedBox.shrink() : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      OutlinedButton(
        onPressed: GoogleLogin.instance.busy.value ? null : () async {
          final m = ScaffoldMessenger.of(context);
          if (!await GoogleLogin.instance.open()) m.showSnackBar(SnackBar(content: Text(ur ? 'براؤزر نہیں کھل سکا۔' : 'The browser could not be opened.')));
        },
        child: Text(GoogleLogin.instance.busy.value ? (ur ? 'ایک لمحہ…' : 'One moment…') : (ur ? 'گوگل سے جاری رکھیں' : 'Continue with Google')),
      ),
      Padding(padding: const EdgeInsets.symmetric(vertical: 14), child: Row(children: [const Expanded(child: Divider()), Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text(ur ? 'یا' : 'or')), const Expanded(child: Divider())])),
    ]));
  }
}

/// A form that fills a phone and stays readable on a tablet.
class FormWidth extends StatelessWidget {
  const FormWidth({super.key, required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 24), children: [
        Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 460), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children))),
      ]);
}

class PasswordField extends StatefulWidget {
  const PasswordField(this.controller, {super.key, this.fresh = false, this.label, this.onDone});
  final TextEditingController controller;
  final bool fresh;
  final String? label;
  final VoidCallback? onDone;
  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool show = false;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return TextField(controller: widget.controller, obscureText: !show, textDirection: TextDirection.ltr, autofillHints: [widget.fresh ? AutofillHints.newPassword : AutofillHints.password], onSubmitted: (_) => widget.onDone?.call(),
        decoration: InputDecoration(labelText: widget.label ?? (ur ? 'پاس ورڈ' : 'Password'), helperText: widget.fresh ? (ur ? 'کم از کم 8 حروف، حرف اور ہندسہ دونوں' : 'At least 8, with letters and numbers') : null,
            suffixIcon: IconButton(tooltip: ur ? 'پاس ورڈ دکھائیں' : 'Show password', icon: Icon(show ? Icons.visibility_off_outlined : Icons.visibility_outlined), onPressed: () => setState(() => show = !show))));
  }
}

class CodeField extends StatelessWidget {
  const CodeField(this.controller, {super.key});
  final TextEditingController controller;
  @override
  Widget build(BuildContext context) => TextField(controller: controller, textDirection: TextDirection.ltr, textAlign: TextAlign.center, keyboardType: TextInputType.number, maxLength: 6, autofillHints: const [AutofillHints.oneTimeCode],
      style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: 10), decoration: InputDecoration(labelText: isUrdu(context) ? '6 ہندسوں کا کوڈ' : '6-digit code', counterText: ''));
}

/// Forgotten password: a code by email, then a new password. Without email codes the website's WhatsApp help is used.
class ForgotScreen extends StatefulWidget {
  const ForgotScreen({super.key, this.email = ''});
  final String email;
  @override
  State<ForgotScreen> createState() => _ForgotScreenState();
}

class _ForgotScreenState extends State<ForgotScreen> {
  late final email = TextEditingController(text: widget.email.contains('@') ? widget.email : '');
  final code = TextEditingController(), pw = TextEditingController();
  bool sent = false, busy = false, done = false;
  String? error;

  @override
  void dispose() {
    for (final c in [email, code, pw]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> run(Future<void> Function() f) async {
    final ur = isUrdu(context);
    setState(() { busy = true; error = null; });
    try {
      await f();
    } catch (e) {
      error = friendlyError(e, ur: ur);
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'نیا پاس ورڈ' : 'New password')),
      body: done ? EmptyBox(ur ? 'نیا پاس ورڈ لگ گیا۔' : 'New password saved.', icon: Icons.check_circle_outline, action: ur ? 'لاگ ان' : 'Log in', onAction: () => Navigator.pop(context))
          : !Flags.instance.emailCodes.value ? EmptyBox(ur ? 'زاہی بازار آپ کے اپنے نمبر پر کوڈ بھیجے گا۔' : 'Zahi Bazaar sends a code to your own number.', icon: Icons.lock_reset, action: ur ? 'آگے' : 'Continue', onAction: () => openLink(context, '$buildApiUrl/forgot'))
          : FormWidth(children: [
              if (!sent) ...[
                Text(ur ? 'اپنی ای میل لکھیں، ہم کوڈ بھیج دیں گے۔' : 'Enter your email and we will send you a code.'),
                const SizedBox(height: 14),
                TextField(controller: email, textDirection: TextDirection.ltr, keyboardType: TextInputType.emailAddress, autocorrect: false, decoration: InputDecoration(labelText: ur ? 'ای میل' : 'Email', hintText: 'name@example.com')),
                const SizedBox(height: 14),
                if (error != null) Note(error!, bad: true),
                FilledButton(onPressed: busy ? null : () => run(() async { await Api.instance.call('POST', '/auth/password/forgot', body: {'email': email.text.trim()}); sent = true; }), child: Text(ur ? 'کوڈ بھیجیں' : 'Send code')),
                TextButton(onPressed: () => openLink(context, '$buildApiUrl/forgot'), child: Text(ur ? 'صرف موبائل نمبر والا پرانا اکاؤنٹ ہے؟' : 'Older account with only a mobile number?')),
              ] else ...[
                Text(ur ? 'اگر اس پتے پر اکاؤنٹ ہے تو کوڈ پہنچ گیا ہو گا۔ نہ ملے تو اسپیم فولڈر دیکھیں۔' : 'If an account uses this address, the code is on its way. Look in the spam folder too.'),
                Directionality(textDirection: TextDirection.ltr, child: Text(email.text.trim(), style: const TextStyle(fontWeight: FontWeight.w700))),
                const SizedBox(height: 14),
                CodeField(code),
                const SizedBox(height: 14),
                PasswordField(pw, fresh: true, label: ur ? 'نیا پاس ورڈ' : 'New password'),
                const SizedBox(height: 14),
                if (error != null) Note(error!, bad: true),
                FilledButton(onPressed: busy ? null : () => run(() async { await Api.instance.call('POST', '/auth/password/reset', body: {'identifier': email.text.trim(), 'code': code.text.trim(), 'newPassword': pw.text}); done = true; }), child: Text(ur ? 'نیا پاس ورڈ لگائیں' : 'Save new password')),
                TextButton(onPressed: () => setState(() { sent = false; error = null; code.clear(); }), child: Text(ur ? 'کوڈ نہیں ملا؟ پیچھے جائیں' : 'No code? Go back')),
              ],
            ]),
    );
  }
}

/// Confirms the email of the account, or adds or changes it (then the password is asked too).
class EmailScreen extends StatefulWidget {
  const EmailScreen({super.key, this.email, this.sent = false, this.confirmed = false});
  final String? email;
  final bool sent, confirmed;
  @override
  State<EmailScreen> createState() => _EmailScreenState();
}

class _EmailScreenState extends State<EmailScreen> {
  late final email = TextEditingController(text: widget.confirmed ? '' : widget.email ?? '');
  final code = TextEditingController(), pw = TextEditingController();
  late bool sent = widget.sent;
  bool busy = false;
  String? error;

  @override
  void dispose() {
    for (final c in [email, code, pw]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> run(Future<void> Function() f) async {
    final ur = isUrdu(context);
    setState(() { busy = true; error = null; });
    try {
      await f();
    } catch (e) {
      error = friendlyError(e, ur: ur);
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> ask() => run(() async {
        await Api.instance.call('POST', '/auth/email/request', body: {'email': email.text.trim(), if (pw.text.isNotEmpty) 'password': pw.text});
        sent = true;
      });

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'ای میل' : 'Email')),
      body: FormWidth(children: sent ? [
        Text(ur ? 'ہم نے 6 ہندسوں کا کوڈ اس پتے پر بھیجا ہے:' : 'We sent a 6-digit code to'),
        Directionality(textDirection: TextDirection.ltr, child: Text(email.text.trim(), style: const TextStyle(fontWeight: FontWeight.w700))),
        const SizedBox(height: 14),
        CodeField(code),
        const SizedBox(height: 14),
        if (error != null) Note(error!, bad: true),
        FilledButton(onPressed: busy ? null : () => run(() async {
          await Api.instance.call('POST', '/auth/email/confirm', body: {'email': email.text.trim(), 'code': code.text.trim()});
          if (context.mounted) Navigator.pop(context);
        }), child: Text(ur ? 'تصدیق کریں' : 'Confirm')),
        TextButton(onPressed: busy ? null : ask, child: Text(ur ? 'کوڈ دوبارہ بھیجیں' : 'Send again')),
        TextButton(onPressed: () => Navigator.pop(context), child: Text(ur ? 'بعد میں' : 'Later')),
      ] : [
        TextField(controller: email, textDirection: TextDirection.ltr, keyboardType: TextInputType.emailAddress, autocorrect: false, decoration: InputDecoration(labelText: ur ? 'ای میل' : 'Email', hintText: 'name@example.com')),
        const SizedBox(height: 14),
        PasswordField(pw, label: ur ? 'موجودہ پاس ورڈ' : 'Your current password'),
        const SizedBox(height: 14),
        if (error != null) Note(error!, bad: true),
        FilledButton(onPressed: busy ? null : ask, child: Text(ur ? 'کوڈ بھیجیں' : 'Send code')),
      ]),
    );
  }
}
