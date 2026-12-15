import 'package:flutter/material.dart';
import '../api.dart';
import '../demo.dart';
import 'orders.dart';
import 'shop_server.dart';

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
        _shopServerTile(),
        if (Demo.instance.on.value) _exitDemo(),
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
      if (Demo.instance.on.value) ...[
        const SizedBox(height: 16),
        Card(color: const Color(0xFFFFF4EA), child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Demo accounts (any password)', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          for (final (phone, name) in const [('03000000001', 'Demo Customer Ahmed'), ('03000000002', 'Demo Customer Sana')])
            OutlinedButton(onPressed: () { id.text = phone; pw.text = 'demo-password'; registering = false; submit(); }, child: Text('Log in as $name')),
        ]))),
        _exitDemo(),
      ],
      const SizedBox(height: 16),
      _shopServerTile(),
    ]));
  }

  Widget _shopServerTile() => ListTile(
        leading: const Icon(Icons.wifi_rounded),
        title: const Text('Shop server (WiFi)'),
        subtitle: Text(Api.instance.shopServer.value == null ? 'Connect to Zahi Bazaar running on your computer' : 'Connected: ${Api.instance.shopServer.value}'),
        onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ShopServerScreen())),
      );

  Widget _exitDemo() => ListTile(
        leading: const Icon(Icons.cloud_outlined),
        title: const Text('Leave demo (use the real server)'),
        subtitle: const Text('Demo orders made on this phone are removed.'),
        onTap: () async {
          await Api.instance.setDemo(false);
          if (!mounted) return;
          Navigator.of(context).popUntil((r) => r.isFirst);
        },
      );
}
