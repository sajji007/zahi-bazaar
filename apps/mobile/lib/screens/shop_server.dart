import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';

/// Connect the app to the shop server running on the owner's Windows PC (Zahi Bazaar Admin → Shop server),
/// over the same WiFi. The PC shows the address to type, e.g. 192.168.1.5:47810.
class ShopServerScreen extends StatefulWidget {
  const ShopServerScreen({super.key});
  @override
  State<ShopServerScreen> createState() => _ShopServerScreenState();
}

class _ShopServerScreenState extends State<ShopServerScreen> {
  final addr = TextEditingController();
  String? error;
  bool busy = false;

  bool get ur => isUrdu(context);

  @override
  void initState() {
    super.initState();
    final cur = Api.instance.shopServer.value;
    if (cur != null) addr.text = cur.replaceFirst('http://', '');
  }

  Future<void> connect() async {
    setState(() { error = null; busy = true; });
    final a = cleanServerAddress(addr.text);
    if (a == null) {
      setState(() { busy = false; error = ur
          ? 'پتہ درست نہیں۔ کمپیوٹر پر دکھایا گیا پتہ لکھیں، مثلاً 192.168.1.5:47810'
          : 'This address is not valid. Type the address shown on the computer, for example 192.168.1.5:47810'; });
      return;
    }
    final e = await Api.instance.testServer(a);
    if (!mounted) return;
    if (e != null) { setState(() { busy = false; error = e; }); return; }
    await Api.instance.setShopServer(a);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(ur ? 'دکان کے سرور سے جڑ گئے' : 'Connected to the shop server')));
    Navigator.of(context).popUntil((r) => r.isFirst);
  }

  @override
  Widget build(BuildContext context) {
    final cur = Api.instance.shopServer.value;
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'دکان کا سرور (وائی فائی)' : 'Shop server (WiFi)')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Card(color: const Color(0xFFEEF3FC), child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            const Icon(Icons.computer_rounded, color: zbBlue),
            const SizedBox(width: 8),
            Expanded(child: Text(ur ? 'اپنے کمپیوٹر کو سرور بنائیں' : 'Use your own computer as the server',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
          ]),
          const SizedBox(height: 8),
          Text(ur
              ? '1. کمپیوٹر پر Zahi Bazaar Admin کھولیں اور "Start shop server" دبائیں۔\n2. یہ فون اسی وائی فائی سے جوڑیں۔\n3. کمپیوٹر پر لکھا ہوا پتہ نیچے لکھیں اور Connect دبائیں۔'
              : '1. On the computer, open Zahi Bazaar Admin and press "Start shop server".\n2. Connect this phone to the same WiFi.\n3. Type the address the computer shows, then press Connect.',
              style: const TextStyle(height: 1.5)),
        ]))),
        const SizedBox(height: 12),
        TextField(
          controller: addr,
          keyboardType: TextInputType.url,
          autocorrect: false,
          decoration: const InputDecoration(labelText: 'Address', hintText: '192.168.1.5:47810', prefixIcon: Icon(Icons.wifi_rounded),
              filled: true, fillColor: Colors.white),
          onSubmitted: (_) => connect(),
        ),
        const SizedBox(height: 12),
        FilledButton.icon(onPressed: busy ? null : connect, icon: busy
            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
            : const Icon(Icons.link_rounded), label: Text(ur ? 'جوڑیں' : 'Connect')),
        if (error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error!, style: const TextStyle(color: Colors.red))),
        if (cur != null) ...[
          const SizedBox(height: 24),
          Text(ur ? 'ابھی جڑا ہوا: $cur' : 'Connected now: $cur', style: const TextStyle(color: Colors.black54)),
          TextButton.icon(
            onPressed: () async {
              await Api.instance.setShopServer(null);
              if (context.mounted) Navigator.of(context).popUntil((r) => r.isFirst);
            },
            icon: const Icon(Icons.cloud_outlined),
            label: Text(ur ? 'آن لائن سرور استعمال کریں' : 'Use the online server instead'),
          ),
        ],
        const SizedBox(height: 16),
        Text(ur
            ? 'یہ صرف آپ کے اپنے وائی فائی پر چلتا ہے۔ کمپیوٹر بند ہو تو ایپ نہیں چلے گی۔'
            : 'This works on your own WiFi only. When the computer is off, the app cannot reach the shop.',
            style: const TextStyle(fontSize: 12, color: Colors.black54)),
      ]),
    );
  }
}
