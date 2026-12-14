import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

class CartLine {
  CartLine({required this.variantId, required this.qty, required this.method, required this.title, required this.unitPrice, required this.storeName});
  final String variantId;
  int qty;
  String method;
  final String title;
  final int unitPrice;
  final String storeName;
  Map<String, dynamic> toJson() => {'variantId': variantId, 'qty': qty, 'method': method, 'title': title, 'unitPrice': unitPrice, 'storeName': storeName};
  factory CartLine.fromJson(Map<String, dynamic> j) => CartLine(variantId: j['variantId'], qty: j['qty'], method: j['method'],
      title: j['title'], unitPrice: (j['unitPrice'] as num).toInt(), storeName: j['storeName']);
}

/// Local cart (works for guests). Prices and stock are always re-checked by the server quote before ordering.
class Cart extends ChangeNotifier {
  Cart._();
  static final Cart instance = Cart._();
  final List<CartLine> lines = [];

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    final raw = p.getString('cart');
    if (raw != null) lines..clear()..addAll((jsonDecode(raw) as List).map((e) => CartLine.fromJson(e as Map<String, dynamic>)));
    notifyListeners();
  }

  Future<void> _save() async {
    final p = await SharedPreferences.getInstance();
    await p.setString('cart', jsonEncode(lines.map((l) => l.toJson()).toList()));
    notifyListeners();
  }

  Future<void> add(CartLine l) async {
    final i = lines.indexWhere((x) => x.variantId == l.variantId);
    if (i >= 0) { lines[i].qty = (lines[i].qty + l.qty).clamp(1, 100); lines[i].method = l.method; } else { lines.add(l); }
    await _save();
  }

  Future<void> setQty(String variantId, int qty) async {
    if (qty <= 0) { lines.removeWhere((l) => l.variantId == variantId); } else { lines.firstWhere((l) => l.variantId == variantId).qty = qty; }
    await _save();
  }

  Future<void> clear() async { lines.clear(); await _save(); }
}
