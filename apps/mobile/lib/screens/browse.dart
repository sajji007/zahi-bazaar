import 'package:flutter/material.dart';
import '../api.dart';
import '../flags.dart';
import '../main.dart';
import '../widgets.dart';

class SearchField extends StatefulWidget {
  const SearchField({super.key, required this.onSearch, this.initial = ''});
  final ValueChanged<String> onSearch;
  final String initial;
  @override
  State<SearchField> createState() => _SearchFieldState();
}

class _SearchFieldState extends State<SearchField> {
  late final c = TextEditingController(text: widget.initial);
  @override
  void dispose() {
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
        height: 48,
        child: TextField(
          controller: c,
          textInputAction: TextInputAction.search,
          style: const TextStyle(fontSize: 16, color: zbNavy),
          decoration: InputDecoration(
            hintText: isUrdu(context) ? 'چیز یا دکان تلاش کریں' : 'Search items or shops',
            prefixIcon: const Icon(Icons.search, color: zbSoft),
            contentPadding: EdgeInsets.zero,
            fillColor: zbGrey,
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(26), borderSide: BorderSide.none),
          ),
          onSubmitted: (v) { if (v.trim().isNotEmpty) widget.onSearch(v.trim()); },
        ),
      );
}

class CategoryTile extends StatelessWidget {
  const CategoryTile(this.c, this.index, {super.key, this.big = false});
  final Map<String, dynamic> c;
  final int index;
  final bool big;
  @override
  Widget build(BuildContext context) => Block(
      text: pickText(context, c['name_en'], c['name_ur']), picture: catArt(c['slug']), color: tileColors[index % tileColors.length], big: big, onTap: () => go(context, BrowseScreen(category: c['slug'] as String)));
}

/// Categories (as one of the five places), or the items of a category or search.
class BrowseScreen extends StatefulWidget {
  const BrowseScreen({super.key, this.query = '', this.category, this.onSale = false, this.newest = false});
  final bool onSale, newest;
  final String query;
  final String? category;
  @override
  State<BrowseScreen> createState() => _BrowseScreenState();
}

class _BrowseScreenState extends State<BrowseScreen> {
  late String q = widget.query;
  late String? cat = widget.category;
  late String sort = widget.newest ? 'newest' : q.isEmpty ? 'popular' : 'relevance';
  List<Map<String, dynamic>> cats = [];
  String brand = '', cond = '', price = '';
  bool pta = false;
  Map<String, dynamic>? filters; // brands, price steps, new or used: only where the category has them
  void _cat(String? c) => setState(() { cat = c; brand = cond = price = ''; pta = false; filters = null; });

  bool get listing => q.isNotEmpty || cat != null || widget.onSale || widget.newest;

  Future<Map<String, dynamic>> _load() async {
    cats = ((await Api.instance.call('GET', '/categories'))['categories'] as List).cast<Map<String, dynamic>>();
    if (!listing) return {'items': []};
    final r = await Api.instance.call('GET', '/search?q=${Uri.encodeQueryComponent(q)}&limit=60&sort=$sort${widget.onSale && q.isEmpty ? '&onSale=1' : ''}${cat == null ? '' : '&category=${Uri.encodeQueryComponent(cat!)}'}${brand.isEmpty ? '' : '&brand=$brand'}${cond.isEmpty ? '' : '&condition=$cond'}${pta ? '&pta=1' : ''}$price');
    if (r['filters'] is Map) filters = (r['filters'] as Map).cast<String, dynamic>();
    return r as Map<String, dynamic>;
  }

  /// New or used, PTA, brands and price steps in one row.
  List<Widget> _facts(bool ur) {
    final f = filters;
    if (f == null) return const [];
    Widget chip(String text, bool on, VoidCallback tap) => Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(showCheckmark: false, label: Text(text), selected: on, onSelected: (_) => setState(tap)));
    final steps = ((f['prices'] as List?) ?? []).cast<num>().map((n) => n.toInt()).toList();
    String range(int i) => '${i == 0 ? '' : '&minPrice=${steps[i - 1] * 100}'}${i == steps.length ? '' : '&maxPrice=${steps[i] * 100}'}';
    return [
      if (f['condition'] == true) ...[
        chip(ur ? 'نیا' : 'New', cond == 'new', () => cond = cond == 'new' ? '' : 'new'),
        chip(ur ? 'استعمال شدہ' : 'Used', cond == 'used', () => cond = cond == 'used' ? '' : 'used'),
      ],
      if (f['pta'] == true) chip(ur ? 'پی ٹی اے منظور شدہ' : 'PTA approved', pta, () => pta = !pta),
      for (final b in ((f['brands'] as List?) ?? []).cast<Map>()) chip('${b['name']}', brand == b['slug'], () => brand = brand == b['slug'] ? '' : '${b['slug']}'),
      if (steps.isNotEmpty) for (var i = 0; i <= steps.length; i++)
        chip(i == 0 ? (ur ? '${rs(steps[0] * 100)} تک' : 'Up to ${rs(steps[0] * 100)}') : i == steps.length ? (ur ? '${rs(steps[i - 1] * 100)} سے اوپر' : 'Above ${rs(steps[i - 1] * 100)}') : '${rs(steps[i - 1] * 100)} – ${rs(steps[i] * 100)}',
            price == range(i), () => price = price == range(i) ? '' : range(i)),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    if (Api.instance.city == null) {
      return Scaffold(appBar: AppBar(title: Text(ur ? 'کیٹیگریز' : 'Categories')), body: EmptyBox(ur ? 'پہلے ہوم پر اپنا شہر چنیں۔' : 'Choose your city on Home first.', icon: Icons.location_city));
    }
    return Scaffold(
      appBar: AppBar(
        title: listing ? Text(q.isEmpty ? widget.onSale ? (ur ? 'رعایت والی چیزیں' : 'On sale') : widget.newest ? (ur ? 'نیا سامان' : 'New items') : (ur ? 'سامان' : 'Items') : q, overflow: TextOverflow.ellipsis) : Text(ur ? 'کیٹیگریز' : 'Categories'),
        flexibleSpace: null,
        bottom: Flags.instance.on('show_search') ? PreferredSize(
            preferredSize: const Size.fromHeight(60),
            child: Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 12), child: SearchField(initial: q, onSearch: (v) {
              if (listing) { setState(() { q = v; cat = null; sort = 'relevance'; }); } else { go(context, BrowseScreen(query: v)); }
            }))) : null,
        actions: listing ? [
          PopupMenuButton<String>(
            icon: const Icon(Icons.sort),
            tooltip: ur ? 'ترتیب' : 'Sort',
            initialValue: sort,
            onSelected: (v) => setState(() => sort = v),
            itemBuilder: (_) => [
              PopupMenuItem(value: 'popular', child: Text(ur ? 'مقبول' : 'Popular')),
              PopupMenuItem(value: 'newest', child: Text(ur ? 'نیا سامان' : 'Newest')),
              PopupMenuItem(value: 'price_asc', child: Text(ur ? 'سستا پہلے' : 'Price: low to high')),
              PopupMenuItem(value: 'price_desc', child: Text(ur ? 'مہنگا پہلے' : 'Price: high to low')),
            ],
          ),
        ] : null,
      ),
      body: Loader(
        key: ValueKey('$q|$cat|$sort|$brand|$cond|$price|$pta'),
        load: _load,
        builder: (context, data, _) {
          if (!listing) {
            final top = cats.where((c) => c['parent_id'] == null).toList();
            return GridView.builder(
              padding: const EdgeInsets.all(16),
              gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 210, mainAxisSpacing: 10, crossAxisSpacing: 10, mainAxisExtent: 72 + MediaQuery.textScalerOf(context).scale(isUrdu(context) ? 70 : 60)),
              itemCount: top.length,
              itemBuilder: (_, i) => CategoryTile(top[i], i),
            );
          }
          final now = cats.where((c) => c['slug'] == cat).firstOrNull;
          final parent = now?['parent_id'] == null ? now : cats.where((c) => c['id'] == now!['parent_id']).firstOrNull;
          final kids = parent == null ? <Map<String, dynamic>>[] : cats.where((c) => c['parent_id'] == parent['id']).toList();
          final chips = kids.isNotEmpty ? [parent!, ...kids] : cats.where((c) => c['parent_id'] == null).toList();
          final items = data['items'] as List;
          return CustomScrollView(slivers: [
            SliverToBoxAdapter(
              child: SizedBox(
                height: 60,
                child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8), children: [
                  if (q.isNotEmpty || widget.onSale || widget.newest) Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(showCheckmark: false, label: Text(ur ? 'سب' : 'All'), selected: cat == null, onSelected: (_) => _cat(null))),
                  for (final c in chips)
                    Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(showCheckmark: false, label: Text(pickText(context, c['name_en'], c['name_ur'])), selected: cat == c['slug'],
                        onSelected: (_) => _cat(c['slug'] as String))),
                ]),
              ),
            ),
            if (_facts(ur).isNotEmpty) SliverToBoxAdapter(child: SizedBox(height: 56, child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), children: _facts(ur)))),
            if (data['correctedQuery'] != null)
              SliverPadding(padding: const EdgeInsets.symmetric(horizontal: 16), sliver: SliverToBoxAdapter(child: Note(ur ? '”$q“ نہیں ملا۔ ${data['correctedQuery']} کے نتائج دکھائے جا رہے ہیں۔' : 'Nothing matched “$q”. Showing results for ${data['correctedQuery']}.'))),
            if (items.isEmpty)
              SliverFillRemaining(hasScrollBody: false, child: EmptyBox(ur ? 'یہ چیز ابھی کسی دکان پر نہیں ملی۔' : 'No shop has this yet. Try a shorter word or another category.', icon: Icons.search_off))
            else
              SliverPadding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 20), sliver: SliverGrid.builder(gridDelegate: productGrid(context), itemCount: items.length, itemBuilder: (_, i) => ProductTile(items[i] as Map<String, dynamic>))),
          ]);
        },
      ),
    );
  }
}
