import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../cart.dart';
import '../main.dart';
import 'orders.dart';

/// Cart (new design): the total appears by itself once the address is complete, and one big
/// "Order karein" button stays at the bottom.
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
  bool quoting = false;
  bool authed = false;
  Timer? _timer;
  final idemKey = newIdempotencyKey(); // one key per checkout attempt: retries never create two orders

  bool get ur => isUrdu(context);

  @override
  void initState() {
    super.initState();
    for (final c in [name, phone, line1]) {
      c.addListener(_requote);
    }
    Api.instance.loggedIn.then((v) async {
      authed = v;
      if (v) {
        try {
          addresses = (await Api.instance.call('GET', '/me/addresses'))['addresses'] as List;
          addressId = addresses.isEmpty ? null : addresses.first['id'] as String;
        } catch (_) {}
      }
      if (mounted) {
        setState(() {});
        _requote();
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    name.dispose();
    phone.dispose();
    line1.dispose();
    super.dispose();
  }

  bool get typed => !(authed && addressId != null);

  Map<String, dynamic> get body => {
        'items': [for (final l in Cart.instance.lines) {'variantId': l.variantId, 'qty': l.qty, 'method': l.method}],
        'paymentMethod': Cart.instance.lines.every((l) => l.method == 'pickup') ? 'pay_at_pickup' : 'cod',
        if (!typed) 'addressId': addressId
        else 'guest': {'name': name.text, 'phone': phone.text, 'line1': line1.text, 'cityId': Api.instance.cityId},
      };

  bool get ready => Cart.instance.lines.isNotEmpty &&
      (!typed || (name.text.trim().length >= 2 && phone.text.trim().length >= 10 && line1.text.trim().length >= 3));

  /// Works out the total by itself, a moment after the last change.
  void _requote() {
    _timer?.cancel();
    if (!mounted) return;
    if (!ready) {
      setState(() { quote = null; quoting = false; });
      return;
    }
    setState(() => quoting = true);
    _timer = Timer(const Duration(milliseconds: 450), () async {
      try {
        final q = (await Api.instance.call('POST', '/checkout/quote', body: body))['quote'] as Map<String, dynamic>;
        if (mounted) setState(() { quote = q; error = null; });
      } catch (e) {
        if (mounted) setState(() { quote = null; error = friendlyError(e, ur: ur); });
      }
      if (mounted) setState(() => quoting = false);
    });
  }

  Future<void> _place() async {
    setState(() { busy = true; error = null; });
    try {
      final r = await Api.instance.call('POST', '/checkout/place', body: body, headers: {'idempotency-key': idemKey});
      await Cart.instance.clear();
      if (!mounted) return;
      Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => authed ? OrderDetailScreen(id: r['orderId'] as String)
          : Scaffold(appBar: AppBar(), body: Center(child: Text('Order ${r['orderNumber']} ✓')))));
    } catch (e) {
      if (mounted) setState(() => error = friendlyError(e, ur: ur));
    }
    if (mounted) setState(() => busy = false);
  }

  Widget _row(String a, String b, {bool big = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Expanded(child: Text(a, style: TextStyle(fontWeight: big ? FontWeight.w800 : FontWeight.normal))),
          Text(b, style: TextStyle(fontSize: big ? 22 : 14, fontWeight: big ? FontWeight.w800 : FontWeight.normal)),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final lines = Cart.instance.lines;
    final itemsSum = lines.fold<num>(0, (n, l) => n + l.unitPrice * l.qty);
    final label = ur ? 'آرڈر کریں' : 'Order karein';
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'کارٹ' : 'Cart')),
      bottomNavigationBar: lines.isEmpty ? null : SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
          child: SizedBox(
            height: 54,
            child: FilledButton(
              onPressed: (quote == null || busy || quoting) ? null : _place,
              child: Text(quote == null ? label : '$label · ${rs(quote!['grandTotal'] as num)}',
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
            ),
          ),
        ),
      ),
      body: lines.isEmpty ? Center(child: Text(ur ? 'آپ کی کارٹ خالی ہے' : 'Your cart is empty')) : ListView(padding: const EdgeInsets.all(12), children: [
        for (final l in lines)
          Card(child: Padding(
            padding: const EdgeInsets.all(10),
            child: Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                Text(l.storeName, style: const TextStyle(color: Colors.black54, fontSize: 12)),
                Text(rs(l.unitPrice * l.qty), style: const TextStyle(color: zbOrange, fontWeight: FontWeight.bold)),
              ])),
              Container(
                decoration: BoxDecoration(border: Border.all(color: const Color(0xFFDFE4EC)), borderRadius: BorderRadius.circular(10)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  IconButton(icon: Icon(l.qty == 1 ? Icons.delete_outline : Icons.remove), onPressed: () async {
                    await Cart.instance.setQty(l.variantId, l.qty - 1);
                    setState(() {});
                    _requote();
                  }),
                  Text('${l.qty}', style: const TextStyle(fontWeight: FontWeight.bold)),
                  IconButton(icon: const Icon(Icons.add), onPressed: () async {
                    await Cart.instance.setQty(l.variantId, l.qty + 1);
                    setState(() {});
                    _requote();
                  }),
                ]),
              ),
            ]),
          )),
        const SizedBox(height: 8),
        Card(child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ur ? '📍 کہاں بھیجیں؟' : '📍 Deliver to', style: const TextStyle(fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            if (authed && addresses.isNotEmpty)
              DropdownButtonFormField<String>(
                initialValue: addressId,
                isExpanded: true,
                items: [
                  for (final a in addresses) DropdownMenuItem(value: a['id'] as String, child: Text('${a['recipient_name']} — ${a['line1']}', overflow: TextOverflow.ellipsis)),
                  DropdownMenuItem(value: '', child: Text(ur ? '+ نیا پتہ' : '+ New address')),
                ],
                onChanged: (v) {
                  setState(() => addressId = (v == null || v.isEmpty) ? null : v);
                  _requote();
                },
              ),
            if (typed) ...[
              TextField(controller: name, decoration: InputDecoration(labelText: ur ? 'نام' : 'Name')),
              TextField(controller: phone, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: ur ? 'موبائل نمبر (03XX…)' : 'Mobile number (03XX…)')),
              TextField(controller: line1, decoration: InputDecoration(labelText: ur ? 'گھر / گلی / محلہ' : 'House / street / mohalla')),
            ],
          ]),
        )),
        Card(child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(children: [
            _row(ur ? 'سامان' : 'Items', rs(quote == null ? itemsSum : quote!['itemsTotal'] as num)),
            _row(ur ? 'ڈیلیوری' : 'Delivery', quote == null ? (quoting ? '…' : '—') : rs(quote!['shippingTotal'] as num)),
            if (quote != null && (quote!['discountTotal'] as num) > 0) _row(ur ? 'رعایت' : 'Discount', '− ${rs(quote!['discountTotal'] as num)}'),
            _row(ur ? 'کل' : 'Total', quote == null ? (quoting ? '…' : '—') : rs(quote!['grandTotal'] as num), big: true),
            Align(alignment: Alignment.centerLeft, child: Text(ur ? '💵 کیش آن ڈیلیوری' : '💵 Cash on delivery', style: const TextStyle(color: Colors.black54))),
          ]),
        )),
        if (!ready) Padding(padding: const EdgeInsets.all(8), child: Text(ur ? 'نام، موبائل اور پتہ لکھیں، کل رقم خود آ جائے گی۔' : 'Fill in name, mobile and address; the total appears by itself.',
            style: const TextStyle(color: Colors.black54))),
        if (error != null) Padding(padding: const EdgeInsets.all(8), child: Text(error!, style: const TextStyle(color: Colors.red))),
      ]),
    );
  }
}
