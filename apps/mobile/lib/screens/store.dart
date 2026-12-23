import 'package:flutter/material.dart';
import '../api.dart';
import '../flags.dart';
import '../main.dart';
import '../widgets.dart';
import 'chat.dart';

/// One shop: its sign, whether it is open, and everything it sells.
class StoreScreen extends StatelessWidget {
  const StoreScreen({super.key, required this.slug});
  final String slug;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Scaffold(
      appBar: AppBar(title: Text(ur ? 'دکان' : 'Shop'), actions: [
        if (Flags.instance.surelyOn('chat')) IconButton(tooltip: ur ? 'دکان سے پوچھیں' : 'Ask the shop', icon: const Icon(Icons.chat_bubble_outline), onPressed: () => askShop(context, slug)),
      ]),
      body: Loader(
        load: () => Api.instance.call('GET', '/stores/$slug?limit=100'),
        builder: (context, data, _) {
          final s = data['store'] as Map, items = data['products'] as List;
          final open = s['open'] as Map?;
          final about = pickText(context, s['description'], s['description_ur'] ?? s['descriptionUr']);
          return CustomScrollView(slivers: [
            SliverToBoxAdapter(
              child: Panel(
                margin: const EdgeInsets.all(16),
                padding: EdgeInsets.zero,
                child: Column(children: [
                  Container(height: 72, color: const Color(0xFF2F5BFF)),
                  Padding(
                    padding: const EdgeInsets.all(14),
                    child: Row(children: [
                      ShopLogo('${s['name']}', logoKey: s['logo_key'] as String?, size: 60),
                      const SizedBox(width: 14),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(pickText(context, s['name'], s['name_ur'] ?? s['nameUr']), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
                        Text('${s['city_name'] ?? ''}', style: const TextStyle(color: zbSoft)),
                        if (open != null) Padding(padding: const EdgeInsets.only(top: 4), child: Badge2(open['open'] == true ? (ur ? 'کھلی ہے' : 'Open now') : (ur ? 'ابھی بند ہے' : 'Closed now'), open['open'] == true ? zbGreen : zbRed)),
                      ])),
                    ]),
                  ),
                  if (about.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(14, 0, 14, 14), child: Align(alignment: AlignmentDirectional.centerStart, child: Text(about))),
                ]),
              ),
            ),
            if (items.isEmpty) SliverToBoxAdapter(child: EmptyBox(ur ? 'اس دکان پر ابھی سامان نہیں۔' : 'This shop has no items yet.'))
            else SliverPadding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 20), sliver: SliverGrid.builder(gridDelegate: productGrid(context), itemCount: items.length, itemBuilder: (_, i) => ProductTile(items[i] as Map<String, dynamic>))),
          ]);
        },
      ),
    );
  }
}
