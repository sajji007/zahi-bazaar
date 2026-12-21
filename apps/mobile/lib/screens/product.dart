import 'package:flutter/material.dart';
import '../api.dart';
import '../cart.dart';
import '../flags.dart';
import '../main.dart';

const methodNames = {'seller_delivery': 'Seller delivery', 'zahi_rider': 'Zahi rider', 'courier': 'Courier (nationwide)', 'pickup': 'Store pickup'};

class ProductScreen extends StatefulWidget {
  const ProductScreen({super.key, required this.slug});
  final String slug;
  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  Map<String, dynamic>? data;
  String? error;
  String? method;
  int qty = 1;

  @override
  void initState() {
    super.initState();
    Api.instance.call('GET', '/products/${widget.slug}').then((d) => setState(() => data = d as Map<String, dynamic>)).catchError((e) => setState(() => error = friendlyError(e, ur: isUrdu(context))));
  }

  @override
  Widget build(BuildContext context) {
    if (error != null) return Scaffold(appBar: AppBar(), body: Center(child: Text(error!)));
    if (data == null) return Scaffold(appBar: AppBar(), body: const Center(child: CircularProgressIndicator()));
    final p = data!['product'] as Map<String, dynamic>;
    final v = (data!['variants'] as List).isEmpty ? null : (data!['variants'] as List).first as Map<String, dynamic>;
    final opts = (data!['deliveryOptions'] as List?) ?? [];
    final media = data!['media'] as List;
    final price = v == null ? 0 : ((v['sale_price'] ?? v['price']) as num).toInt();
    method ??= opts.isEmpty ? null : opts.first['method'] as String;
    return Scaffold(
      appBar: AppBar(title: Text('${p['title_en']}', overflow: TextOverflow.ellipsis)),
      body: ListView(padding: const EdgeInsets.all(12), children: [
        ClipRRect(borderRadius: BorderRadius.circular(14), child: AspectRatio(aspectRatio: 1,
            child: ProductImage(media.isEmpty ? null : media.first['storage_key'] as String?))),
        const SizedBox(height: 12),
        Text('${p['title_en']}', style: Theme.of(context).textTheme.titleLarge),
        Text('Sold by ${p['store_name']} · ${p['origin_city_name']}', style: const TextStyle(color: Colors.black54)),
        if (p['storeOpen'] is Map && (p['storeOpen'] as Map)['open'] == false)
          Container(
            margin: const EdgeInsets.only(top: 8),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: const Color(0xFFFFF4E5), borderRadius: BorderRadius.circular(10)),
            child: Text('🕒 ${p['store_name']} ${isUrdu(context) ? 'ابھی بند ہے' : 'is closed now'}'
                '${(p['storeOpen'] as Map)['opensText'] != null ? ' · ${(p['storeOpen'] as Map)['opensText']}' : ''}',
                style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
        const SizedBox(height: 8),
        Text(rs(price), style: const TextStyle(color: zbOrange, fontSize: 24, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        const Text('Delivery options', style: TextStyle(fontWeight: FontWeight.bold)),
        if (opts.isEmpty) const Text('This item cannot be delivered to your selected city.'),
        for (final o in opts)
          RadioListTile<String>(
            value: o['method'] as String, groupValue: method, onChanged: (m) => setState(() => method = m),
            title: Text('${methodNames[o['method']]} · ${(o['charge'] as num) == 0 ? 'Free' : rs(o['charge'] as num)}'),
            subtitle: o['codAllowed'] == true ? const Text('Cash on delivery available') : const Text('No cash on delivery'),
          ),
        if (Flags.instance.on('show_cart_button')) Row(children: [
          IconButton(onPressed: () => setState(() => qty = qty > 1 ? qty - 1 : 1), icon: const Icon(Icons.remove)),
          Text('$qty'),
          IconButton(onPressed: () => setState(() => qty = qty < 100 ? qty + 1 : 100), icon: const Icon(Icons.add)),
          const Spacer(),
          FilledButton(
            onPressed: v == null || (v['available'] as num) < 1 || method == null || (p['storeOpen'] is Map && (p['storeOpen'] as Map)['open'] == false) ? null : () async {
              await Cart.instance.add(CartLine(variantId: v['id'] as String, qty: qty, method: method!, title: '${p['title_en']}', unitPrice: price, storeName: '${p['store_name']}'));
              if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Added to cart')));
            },
            child: Text(v != null && (v['available'] as num) > 0 ? 'Add to cart' : 'Out of stock'),
          ),
        ]),
        if (p['description_en'] != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text('${p['description_en']}')),
      ]),
    );
  }
}
