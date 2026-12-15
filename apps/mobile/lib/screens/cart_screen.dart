import 'package:flutter/material.dart';
import '../api.dart';
import '../cart.dart';
import '../main.dart';
import 'orders.dart';

class CartScreen extends StatefulWidget {
  const CartScreen({super.key});
  @override
  State<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends State<CartScreen> {
  final name = TextEditingController(), phone = TextEditingController(), line1 = TextEditingController();
  List<dynamic> addresses = [];
  String? addressId;
  Map<String, dynamic>? quote;
  String? error;
  bool busy = false;
  bool authed = false;
  final idemKey = newIdempotencyKey(); // one key per checkout attempt: retries never create two orders

  @override
  void initState() {
    super.initState();
    Api.instance.loggedIn.then((v) async {
      authed = v;
      if (v) {
        try { addresses = (await Api.instance.call('GET', '/me/addresses'))['addresses'] as List; addressId = addresses.isEmpty ? null : addresses.first['id'] as String; } catch (_) {}
      }
      if (mounted) setState(() {});
    });
  }

  Map<String, dynamic> get body => {
        'items': [for (final l in Cart.instance.lines) {'variantId': l.variantId, 'qty': l.qty, 'method': l.method}],
        'paymentMethod': Cart.instance.lines.every((l) => l.method == 'pickup') ? 'pay_at_pickup' : 'cod',
        if (authed && addressId != null) 'addressId': addressId
        else 'guest': {'name': name.text, 'phone': phone.text, 'line1': line1.text, 'cityId': Api.instance.cityId},
      };

  Future<void> run(Future<void> Function() f) async {
    setState(() { busy = true; error = null; });
    try { await f(); } catch (e) { error = friendlyError(e, ur: isUrdu(context)); }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final lines = Cart.instance.lines;
    return Scaffold(
      appBar: AppBar(title: const Text('Cart')),
      body: lines.isEmpty ? const Center(child: Text('Your cart is empty')) : ListView(padding: const EdgeInsets.all(12), children: [
        for (final l in lines)
          Card(child: ListTile(
            title: Text(l.title), subtitle: Text('${l.storeName} · ${l.method.replaceAll('_', ' ')}'),
            trailing: Row(mainAxisSize: MainAxisSize.min, children: [
              IconButton(icon: const Icon(Icons.remove), onPressed: () async { await Cart.instance.setQty(l.variantId, l.qty - 1); setState(() => quote = null); }),
              Text('${l.qty}'),
              IconButton(icon: const Icon(Icons.add), onPressed: () async { await Cart.instance.setQty(l.variantId, l.qty + 1); setState(() => quote = null); }),
            ]),
          )),
        const SizedBox(height: 8),
        if (authed && addresses.isNotEmpty)
          DropdownButtonFormField<String>(initialValue: addressId, decoration: const InputDecoration(labelText: 'Delivery address'),
              items: [for (final a in addresses) DropdownMenuItem(value: a['id'] as String, child: Text('${a['recipient_name']} — ${a['line1']}'))],
              onChanged: (v) => setState(() { addressId = v; quote = null; }))
        else ...[
          TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
          TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number (03XX…)')),
          TextField(controller: line1, decoration: const InputDecoration(labelText: 'House / street / area')),
        ],
        const SizedBox(height: 12),
        OutlinedButton(onPressed: busy ? null : () => run(() async { quote = (await Api.instance.call('POST', '/checkout/quote', body: body))['quote'] as Map<String, dynamic>; }),
            child: const Text('Check total')),
        if (quote != null) ...[
          for (final s in quote!['shipments'] as List) Text('${(s['method'] as String).replaceAll('_', ' ')}: ${rs(s['itemsTotal'] as num)} + delivery ${rs(s['shipping'] as num)}'),
          Text('Total: ${rs(quote!['grandTotal'] as num)}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: zbOrange)),
          FilledButton(
            onPressed: busy ? null : () => run(() async {
              final r = await Api.instance.call('POST', '/checkout/place', body: body, headers: {'idempotency-key': idemKey});
              await Cart.instance.clear();
              if (!context.mounted) return;
              Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => authed ? OrderDetailScreen(id: r['orderId'] as String)
                  : Scaffold(appBar: AppBar(), body: Center(child: Text('Order ${r['orderNumber']} placed ✓')))));
            }),
            child: const Text('Place order (Cash on Delivery)'),
          ),
        ],
        if (error != null) Text(error!, style: const TextStyle(color: Colors.red)),
      ]),
    );
  }
}
