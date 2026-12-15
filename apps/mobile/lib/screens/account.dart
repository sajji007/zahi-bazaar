import 'package:flutter/material.dart';
import '../api.dart';
import 'orders.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key});
  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  final id = TextEditingController(), pw = TextEditingController(), fullName = TextEditingController();
  bool? authed;
  bool registering = false;
  String? error;

  @override
  void initState() {
    super.initState();
    Api.instance.loggedIn.then((v) => setState(() => authed = v));
  }

  Future<void> submit() async {
    setState(() => error = null);
    try {
      final r = registering
          ? await Api.instance.call('POST', '/auth/register', body: {'fullName': fullName.text, 'phone': id.text, 'password': pw.text})
          : await Api.instance.call('POST', '/auth/login', body: {'identifier': id.text, 'password': pw.text});
      if (r['mfaRequired'] == true) { setState(() => error = 'Staff accounts use the web admin panel.'); return; }
      await Api.instance.saveSession(r as Map<String, dynamic>);
      setState(() => authed = true);
    } catch (e) { setState(() => error = friendlyError(e, ur: isUrdu(context))); }
  }

  @override
  Widget build(BuildContext context) {
    if (authed == null) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    if (authed!) {
      return Scaffold(appBar: AppBar(title: const Text('My account')), body: ListView(children: [
        ListTile(leading: const Icon(Icons.receipt_long), title: const Text('My orders'), onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const OrdersScreen()))),
        ListTile(leading: const Icon(Icons.logout), title: const Text('Log out'), onTap: () async { await Api.instance.logout(); setState(() => authed = false); }),
      ]));
    }
    return Scaffold(appBar: AppBar(title: Text(registering ? 'Create account' : 'Log in')), body: ListView(padding: const EdgeInsets.all(16), children: [
      if (registering) TextField(controller: fullName, decoration: const InputDecoration(labelText: 'Full name')),
      TextField(controller: id, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number')),
      TextField(controller: pw, obscureText: true, decoration: const InputDecoration(labelText: 'Password (8+ characters)')),
      const SizedBox(height: 12),
      FilledButton(onPressed: submit, child: Text(registering ? 'Create account' : 'Log in')),
      TextButton(onPressed: () => setState(() => registering = !registering), child: Text(registering ? 'I already have an account' : 'Create a new account')),
      if (error != null) Text(error!, style: const TextStyle(color: Colors.red)),
    ]));
  }
}
