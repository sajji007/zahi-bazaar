import 'package:flutter/material.dart';
import '../api.dart';
import '../flags.dart';
import '../main.dart';
import '../widgets.dart';
import 'chat.dart';
import 'offers.dart';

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
        load: () async {
          final d = Map<String, dynamic>.from((await Api.instance.call('GET', '/stores/$slug?limit=100')) as Map);
          try {
            if (await Api.instance.loggedIn) d['mine'] = await Api.instance.call('GET', '/offers/state?store=$slug');
          } catch (_) {}
          return d;
        },
        builder: (context, data, _) {
          final s = data['store'] as Map, items = data['products'] as List;
          final open = s['open'] as Map?, mine = data['mine'] as Map?, follow = data['follow'] as Map?;
          final coupons = ((data['coupons'] as List?) ?? []).cast<Map<String, dynamic>>(), deals = ((data['deals'] as List?) ?? []).cast<Map<String, dynamic>>();
          final theme = (s['theme'] as Map?) ?? const {}, banner = s['banner_key'] as String?, notice = '${s['notice'] ?? ''}', photos = ((s['photo_keys'] as List?) ?? const []).cast<String>();
          final about = pickText(context, s['description'], s['description_ur'] ?? s['descriptionUr']);
          return CustomScrollView(slivers: [
            SliverToBoxAdapter(
              child: Panel(
                margin: const EdgeInsets.all(16),
                padding: EdgeInsets.zero,
                child: Column(children: [
                  Container(height: banner == null ? 72 : 140, width: double.infinity, color: shopColor(theme['primary'] ?? (theme['colors'] as Map?)?['primary']), child: banner == null ? null : ProductImage(banner)),
                  Padding(
                    padding: const EdgeInsets.all(14),
                    child: Row(children: [
                      ShopLogo('${s['name']}', logoKey: s['logo_key'] as String?, size: 60),
                      const SizedBox(width: 14),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(pickText(context, s['name'], s['name_ur'] ?? s['nameUr']), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
                        Text('${s['city_name'] ?? ''}', style: const TextStyle(color: zbSoft)),
                        if (open != null) Padding(padding: const EdgeInsets.only(top: 4), child: Badge2(open['open'] == true ? (ur ? 'کھلی ہے' : 'Open now') : (ur ? 'ابھی بند ہے' : 'Closed now'), open['open'] == true ? zbGreen : zbRed)),
                        if (s['is_verified'] == true && Flags.instance.surelyOn('verified_badge')) const Padding(padding: EdgeInsets.only(top: 6), child: CheckedShop()),
                        if (follow != null) Padding(padding: const EdgeInsets.only(top: 8), child: FollowButton(slug: slug, followers: (follow['followers'] as num?)?.toInt() ?? 0, following: mine?['following'] == true)),
                      ])),
                    ]),
                  ),
                  if (about.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(14, 0, 14, 14), child: Align(alignment: AlignmentDirectional.centerStart, child: Text(about))),
                ]),
              ),
            ),
            if (notice.isNotEmpty) SliverToBoxAdapter(child: Container(
              margin: const EdgeInsets.fromLTRB(16, 0, 16, 14), padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), decoration: BoxDecoration(color: zbSun, borderRadius: BorderRadius.circular(20)),
              child: Row(children: [const Icon(Icons.campaign_outlined, color: zbNavy), const SizedBox(width: 12), Expanded(child: Text(notice, style: const TextStyle(color: zbNavy, fontWeight: FontWeight.w700)))]))),
            if (photos.isNotEmpty) SliverToBoxAdapter(child: SizedBox(height: 134, child: ListView.separated(
              scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 0, 16, 14), itemCount: photos.length, separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (_, i) => ClipRRect(borderRadius: BorderRadius.circular(20), child: SizedBox(width: 160, child: ProductImage(photos[i])))))),
            if (coupons.isNotEmpty || deals.isNotEmpty) SliverPadding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 4), sliver: SliverList.list(children: [
              for (final c in coupons) CouponTicket(c, key: ValueKey(c['id']), collected: ((mine?['coupons'] as List?) ?? []).contains(c['id'])),
              for (final d in deals) DealBox(d),
            ])),
            if (items.isEmpty) SliverToBoxAdapter(child: EmptyBox(ur ? 'اس دکان پر ابھی سامان نہیں۔' : 'This shop has no items yet.'))
            else SliverPadding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 20), sliver: SliverGrid.builder(gridDelegate: productGrid(context), itemCount: items.length, itemBuilder: (_, i) => ProductTile(items[i] as Map<String, dynamic>))),
          ]);
        },
      ),
    );
  }
}
