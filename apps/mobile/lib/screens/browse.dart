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
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
          ),
          onSubmitted: (v) { if (v.trim().isNotEmpty) widget.onSearch(v.trim()); },
        ),
      );
}

class CategoryTile extends StatelessWidget {
  const CategoryTile(this.c, this.index, {super.key});
  final Map<String, dynamic> c;
  final int index;
  @override
  Widget build(BuildContext context) => Material(
        color: tileColors[index % tileColors.length],
        borderRadius: BorderRadius.circular(22),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => go(context, BrowseScreen(category: c['slug'] as String)),
          child: Padding(
            padding: const EdgeInsets.all(13),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(pickText(context, c['name_en'], c['name_ur']), maxLines: 2, overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 16, height: isUrdu(context) ? 1.7 : 1.2, fontWeight: FontWeight.w700)),
              Expanded(child: Align(alignment: AlignmentDirectional.bottomEnd, child: Image.asset(catArt(c['slug']), width: 64, height: 64, excludeFromSemantics: true))),
            ]),
          ),
        ),
      );
}

/// A round category picture for the front page.
class CategoryDot extends StatelessWidget {
  const CategoryDot(this.c, this.index, {super.key});
  final Map<String, dynamic> c;
  final int index;
  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () => go(context, BrowseScreen(category: c['slug'] as String)),
        child: Column(children: [
          Container(width: 66, height: 66, padding: const EdgeInsets.all(11), decoration: BoxDecoration(borderRadius: BorderRadius.circular(21), color: tileColors[index % tileColors.length]), child: Image.asset(catArt(c['slug']), excludeFromSemantics: true)),
          const SizedBox(height: 4),
          Flexible(child: Text(pickText(context, c['name_en'], c['name_ur']), maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, height: isUrdu(context) ? 1.7 : 1.2, fontWeight: FontWeight.w600))),
        ]),
      );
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

  bool get listing => q.isNotEmpty || cat != null || widget.onSale || widget.newest;

  Future<Map<String, dynamic>> _load() async {
    cats = ((await Api.instance.call('GET', '/categories'))['categories'] as List).cast<Map<String, dynamic>>();
    if (!listing) return {'items': []};
    final r = await Api.instance.call('GET', '/search?q=${Uri.encodeQueryComponent(q)}&limit=60&sort=$sort${widget.onSale && q.isEmpty ? '&onSale=1' : ''}${cat == null ? '' : '&category=${Uri.encodeQueryComponent(cat!)}'}');
    return r as Map<String, dynamic>;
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
        key: ValueKey('$q|$cat|$sort'),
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
                  if (q.isNotEmpty || widget.onSale || widget.newest) Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(showCheckmark: false, label: Text(ur ? 'سب' : 'All'), selected: cat == null, onSelected: (_) => setState(() => cat = null))),
                  for (final c in chips)
                    Padding(padding: const EdgeInsetsDirectional.only(end: 8), child: ChoiceChip(showCheckmark: false, label: Text(pickText(context, c['name_en'], c['name_ur'])), selected: cat == c['slug'],
                        onSelected: (_) => setState(() => cat = c['slug'] as String))),
                ]),
              ),
            ),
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
