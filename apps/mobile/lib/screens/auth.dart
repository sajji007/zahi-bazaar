import 'package:flutter/material.dart';
import '../api.dart';
import '../demo.dart';
import '../main.dart';
import '../widgets.dart';

/// Log in or create an account; closes itself when done, so the customer is back where they were (often the cart).
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, this.register = false});
  final bool register;
  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final id = TextEditingController(), pw = TextEditingController(), fullName = TextEditingController();
  late bool registering = widget.register;
  bool busy = false, show = false;
  String? error;

  @override
  void dispose() {
    id.dispose();
    pw.dispose();
    fullName.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    final ur = isUrdu(context);
    setState(() { error = null; busy = true; });
    try {
      final r = registering
          ? await Api.instance.call('POST', '/auth/register', body: {'fullName': fullName.text.trim(), 'phone': id.text.trim(), 'password': pw.text, 'locale': ur ? 'ur' : 'en'})
          : await Api.instance.call('POST', '/auth/login', body: {'identifier': id.text.trim(), 'password': pw.text});
      if (r['mfaRequired'] == true) {
        setState(() { error = ur ? 'عملے کے اکاؤنٹ ویب سائٹ کے ایڈمن سے چلتے ہیں۔' : 'Staff accounts use the admin panel on the website.'; busy = false; });
        return;
      }
      await Api.instance.login(r as Map<String, dynamic>);
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) setState(() { error = friendlyError(e, ur: ur); busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    final title = registering ? (ur ? 'اکاؤنٹ بنائیں' : 'Create account') : (ur ? 'لاگ ان' : 'Log in');
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: AutofillGroup(
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (registering) ...[
            TextField(controller: fullName, textCapitalization: TextCapitalization.words, textInputAction: TextInputAction.next, autofillHints: const [AutofillHints.name], decoration: InputDecoration(labelText: ur ? 'پورا نام' : 'Full name')),
            const SizedBox(height: 12),
          ],
          TextField(controller: id, textDirection: TextDirection.ltr, keyboardType: registering ? TextInputType.phone : TextInputType.text, textInputAction: TextInputAction.next,
              autofillHints: const [AutofillHints.username, AutofillHints.telephoneNumber],
              decoration: InputDecoration(labelText: registering ? (ur ? 'موبائل نمبر' : 'Mobile number') : (ur ? 'موبائل نمبر یا ای میل' : 'Mobile number or email'), hintText: '03XX XXXXXXX')),
          const SizedBox(height: 12),
          TextField(controller: pw, obscureText: !show, autofillHints: [registering ? AutofillHints.newPassword : AutofillHints.password], onSubmitted: (_) => busy ? null : submit(),
              decoration: InputDecoration(labelText: registering ? (ur ? 'پاس ورڈ (کم از کم 8 حروف)' : 'Password (at least 8 characters)') : (ur ? 'پاس ورڈ' : 'Password'),
                  suffixIcon: IconButton(tooltip: ur ? 'پاس ورڈ دکھائیں' : 'Show password', icon: Icon(show ? Icons.visibility_off_outlined : Icons.visibility_outlined), onPressed: () => setState(() => show = !show)))),
          const SizedBox(height: 16),
          if (error != null) Note(error!, bad: true),
          FilledButton(onPressed: busy ? null : submit, child: Text(title)),
          TextButton(onPressed: () => setState(() { registering = !registering; error = null; }), child: Text(registering ? (ur ? 'پہلے سے اکاؤنٹ ہے؟ لاگ ان کریں' : 'Already have an account? Log in') : (ur ? 'نیا اکاؤنٹ بنائیں' : 'Create a new account'))),
          if (!registering) TextButton(onPressed: () => openLink(context, '$buildApiUrl/forgot'), child: Text(ur ? 'پاس ورڈ بھول گئے؟' : 'Forgot password?')),
          if (devTools && Demo.instance.on.value) ...[
            const SizedBox(height: 16),
            Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Demo accounts (any password)', style: TextStyle(fontWeight: FontWeight.w700)),
              for (final (phone, who) in const [('03000000001', 'Demo Customer Ahmed'), ('03000000002', 'Demo Customer Sana')])
                Padding(padding: const EdgeInsets.only(top: 8), child: OutlinedButton(onPressed: () { id.text = phone; pw.text = 'demo-password'; registering = false; submit(); }, child: Text(who))),
            ])),
          ],
        ]),
      ),
    );
  }
}
