import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'flags.dart';
import 'main.dart';
import 'place.dart';
import 'screens/product.dart';

const zbInk = zbNavy;
const zbSoft = Color(0xFF4F2A12); // readable on the orange page and on white cards
const zbLine = Color(0xFFE9E8EE);
const zbGreen = Color(0xFF0C7A4B);
const zbRed = Color(0xFFD0241B);
const zbOrangeDeep = Color(0xFFC24E00);

/// Urdu or English text of a record field.
String pickText(BuildContext c, Object? en, Object? ur) => isUrdu(c) && ur != null && '$ur'.isNotEmpty ? '$ur' : '${en ?? ur ?? ''}';

void go(BuildContext c, Widget screen) => Navigator.push(c, MaterialPageRoute<void>(builder: (_) => screen));

Future<void> openLink(BuildContext c, String url) async {
  final ur = isUrdu(c);
  final m = ScaffoldMessenger.of(c);
  var ok = false;
  try {
    ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
  } catch (_) {}
  if (!ok) m.showSnackBar(SnackBar(content: Text(ur ? 'یہ لنک نہیں کھل سکا۔' : 'This link could not be opened.')));
}

/// Opens our own app for shops or riders when it is on this phone, else the page where it can be had.
Future<void> openWorkApp(BuildContext c, String who) async {
  try {
    if (await launchUrl(Uri.parse('zahi$who://open'), mode: LaunchMode.externalApplication)) return;
  } catch (_) {}
  if (c.mounted) await openLink(c, '$buildApiUrl/get?app=$who');
}

const shopColors = <Color>[Color(0xFF2F5BFF), zbSun, zbOrange, zbViolet, Color(0xFFBDF0D2), Color(0xFFFFC3DC)];
const tileColors = <Color>[Color(0xFFBDF0D2), Color(0xFFC6E6FF), zbSun, Color(0xFFFFC3DC), Color(0xFFD9CCFF), Color(0xFF2F5BFF), Color(0xFFFFB78A), Color(0xFFFFC3DC), Color(0xFFBDF0D2), Color(0xFFC6E6FF)];

/// A category as a solid block of colour with its 3D picture in the corner.
class Block extends StatelessWidget {
  const Block({super.key, required this.text, required this.picture, required this.color, required this.onTap, this.big = false});
  final String text, picture;
  final Color color;
  final VoidCallback onTap;
  final bool big;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context), ink = color.computeLuminance() < .25 ? Colors.white : zbInk;
    return Material(
      color: color,
      borderRadius: BorderRadius.circular(26),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: LayoutBuilder(builder: (_, box) {
          final size = big ? box.maxWidth * .8 : (box.maxHeight * .72).clamp(40, 96).toDouble();
          return Stack(children: [
            PositionedDirectional(end: big ? 2 : 4, bottom: -5, child: Image.asset(picture, width: size, height: size, fit: BoxFit.contain, excludeFromSemantics: true)),
            PositionedDirectional(start: 15, end: 10, top: ur ? 4 : 13, child: Text(text, maxLines: 2, overflow: TextOverflow.ellipsis,
                style: TextStyle(color: ink, fontSize: big ? 23 : 16.5, height: ur ? 1.8 : 1.15, fontWeight: FontWeight.w700))),
          ]);
        }),
      ),
    );
  }
}

/// The 3D category pictures (the same as on the website).
const _art = {'clothes', 'bags', 'furniture', 'tools', 'grocery', 'drinking-water', 'food', 'mobiles', 'electronics', 'fashion', 'home-kitchen', 'health-beauty', 'baby-kids', 'books-stationery', 'shoes', 'jewelry', 'bakery', 'meat', 'vegetables', 'fruits', 'pharmacy', 'sports'};
const _artOther = {'kapre': 'clothes', 'jewellery': 'jewelry', 'medicine': 'pharmacy', 'cosmetics': 'health-beauty', 'toys': 'baby-kids', 'other-products': 'parcel'};
String catArt(Object? slug) => 'assets/art/${_art.contains(slug) ? slug : _artOther[slug] ?? 'tag'}.webp';

class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(14), this.margin = const EdgeInsets.only(bottom: 12)});
  final Widget child;
  final EdgeInsets padding, margin;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: margin,
        decoration: BoxDecoration(color: zbGrey, borderRadius: BorderRadius.circular(24)),
        clipBehavior: Clip.antiAlias,
        child: Material(
            type: MaterialType.transparency,
            // light buttons turn peach on the white panel, so they stay visible
            child: OutlinedButtonTheme(
                data: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(backgroundColor: zbPeach).merge(OutlinedButtonTheme.of(context).style)),
                child: Padding(padding: padding, child: child))),
      );
}

/// "#0A7D4F" → a colour; the shop's own, or [other] when it has none.
Color shopColor(Object? hex, [Color other = const Color(0xFF2F5BFF)]) {
  final n = hex is String && RegExp(r'^#[0-9A-Fa-f]{6}$').hasMatch(hex) ? int.parse(hex.substring(1), radix: 16) : null;
  return n == null ? other : Color(0xFF000000 | n);
}

class SectionHead extends StatelessWidget {
  const SectionHead(this.text, {super.key, this.onAll, this.end});
  final Widget? end;
  final String text;
  final VoidCallback? onAll;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsetsDirectional.fromSTEB(16, 18, 8, 8),
        child: Row(children: [
          Expanded(child: Text(text, style: TextStyle(fontSize: isUrdu(context) ? 18 : 21, fontWeight: FontWeight.w700))),
          if (end != null) end!,
          if (onAll != null) TextButton(onPressed: onAll, child: Text(isUrdu(context) ? 'سب دیکھیں' : 'See all')),
        ]),
      );
}

class Badge2 extends StatelessWidget {
  const Badge2(this.text, this.color, {super.key});
  final String text;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(20)),
        child: Text(text, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600)),
      );
}

/// A coloured note: what happened, or what to do next.
class Note extends StatelessWidget {
  const Note(this.text, {super.key, this.bad = false, this.good = false});
  final String text;
  final bool bad, good;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
            color: bad ? const Color(0xFFFDECEA) : good ? const Color(0xFFE6F5EE) : const Color(0xFFE8EFFC), borderRadius: BorderRadius.circular(10)),
        child: Text(text, style: TextStyle(color: bad ? zbRed : good ? zbGreen : zbBlue)),
      );
}

class EmptyBox extends StatelessWidget {
  const EmptyBox(this.text, {super.key, this.icon = Icons.inventory_2_outlined, this.action, this.onAction});
  final String text;
  final IconData icon;
  final String? action;
  final VoidCallback? onAction;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 48, color: zbSoft),
            const SizedBox(height: 12),
            Text(text, textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, color: zbSoft)),
            if (action != null) ...[const SizedBox(height: 16), FilledButton(onPressed: onAction, child: Text(action!))],
          ]),
        ),
      );
}

class ShopLogo extends StatelessWidget {
  const ShopLogo(this.name, {super.key, this.logoKey, this.size = 52});
  final String name;
  final String? logoKey;
  final double size;
  @override
  Widget build(BuildContext context) {
    final letter = name.replaceFirst(RegExp(r'^Demo\s+', caseSensitive: false), '');
    final url = logoKey == null || logoKey!.startsWith('/') ? '' : mediaUrl(logoKey);
    final text = Text(letter.isEmpty ? '?' : letter.substring(0, 1).toUpperCase(),
        style: TextStyle(color: zbInk, fontWeight: FontWeight.w800, fontSize: size * .4));
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      clipBehavior: Clip.antiAlias,
      decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.white),
      child: url.isEmpty ? text : Image.network(url, width: size, height: size, fit: BoxFit.cover, errorBuilder: (_, __, ___) => text),
    );
  }
}

class ProductTile extends StatelessWidget {
  const ProductTile(this.p, {super.key});
  final Map<String, dynamic> p;
  @override
  Widget build(BuildContext context) {
    final price = (p['price'] as num?) ?? 0, list = (p['list_price'] as num?) ?? 0;
    final off = list > price && list > 0 ? ((1 - price / list) * 100).round() : 0;
    final ur = isUrdu(context), rated = (p['rating_count'] as num?) ?? 0, sold = (p['sold_count'] as num?) ?? 0;
    const small = TextStyle(fontSize: 12, height: 1.35, color: zbSoft);
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => go(context, ProductScreen(slug: p['slug'] as String)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
              child: Stack(fit: StackFit.expand, children: [
            ClipRRect(borderRadius: BorderRadius.circular(22), child: ProductImage(p['image_key'] as String?)),
            if (p['condition'] != null && p['condition'] != 'new' && Flags.instance.surelyOn('used_items'))
              PositionedDirectional(bottom: 8, start: 8, child: Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2), decoration: BoxDecoration(color: zbSun, borderRadius: BorderRadius.circular(20)),
                  child: Text(p['condition'] == 'used' ? (ur ? 'استعمال شدہ' : 'Used') : (ur ? 'مرمت شدہ' : 'Refurbished'), style: const TextStyle(color: zbInk, fontSize: 12, fontWeight: FontWeight.w700)))),
            if (off > 0)
              PositionedDirectional(
                  top: 8,
                  end: 8,
                  child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                      decoration: const BoxDecoration(color: zbOrange, borderRadius: BorderRadius.all(Radius.circular(20))),
                      child: Text(ur ? '$off٪ رعایت' : '$off% off', style: const TextStyle(color: zbInk, fontSize: 12, fontWeight: FontWeight.w700)))),
          ])),
          Padding(
            padding: const EdgeInsets.fromLTRB(9, 7, 9, 9),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(pickText(context, p['title_en'], p['title_ur']), maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, height: ur ? 1.75 : 1.25)),
              const SizedBox(height: 2),
              Row(children: [
                Text(rs(price), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18, height: 1.2, color: zbInk)),
                if (off > 0) ...[
                  const SizedBox(width: 5),
                  Flexible(child: Text(rs(list), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: zbSoft, fontSize: 11, height: 1.25, decoration: TextDecoration.lineThrough))),
                ],
              ]),
              if (rated > 0 || sold > 0) Row(children: [
                if (rated > 0) ...[const Icon(Icons.star_rounded, size: 14, color: zbOrangeDeep), Text('${(num.tryParse('${p['rating_avg']}') ?? 0).toStringAsFixed(1)} ($rated)  ', style: small)],
                if (sold > 0) Flexible(child: Text(ur ? '$sold فروخت' : '$sold sold', maxLines: 1, overflow: TextOverflow.ellipsis, style: small)),
              ]),
              Row(children: [Flexible(child: Text('${p['store_name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: small)), if (p['store_verified'] == true && Flags.instance.surelyOn('verified_badge')) const Padding(padding: EdgeInsetsDirectional.only(start: 4), child: Icon(Icons.check_circle, size: 14, color: zbGreen))]),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Height of the words under a product picture; follows the letter size chosen on the phone.
double tileWords(BuildContext c) => 22 + MediaQuery.textScalerOf(c).scale(isUrdu(c) ? 106 : 92);

/// Two items per row, more on a tablet; the text area keeps its room when the phone's letters are large.
SliverGridDelegate productGrid(BuildContext c) {
  final w = MediaQuery.sizeOf(c).width;
  final n = (w / 190).floor().clamp(2, 6);
  final cell = (w - 32 - (n - 1) * 10) / n;
  return SliverGridDelegateWithFixedCrossAxisCount(
      crossAxisCount: n, mainAxisSpacing: 10, crossAxisSpacing: 10, mainAxisExtent: cell + tileWords(c));
}

/// Loads something, shows it, and offers to try again when it fails. Pull down to load again.
class Loader extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder});
  final Future<dynamic> Function() load;
  final Widget Function(BuildContext, dynamic data, Future<void> Function() reload) builder;
  @override
  State<Loader> createState() => _LoaderState();
}

class _LoaderState extends State<Loader> {
  dynamic data;
  Object? error;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await widget.load();
      if (mounted) setState(() { data = d; error = null; });
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    if (error != null && data == null) {
      return EmptyBox(friendlyError(error!, ur: ur), icon: Icons.wifi_off_rounded, action: ur ? 'دوبارہ کوشش کریں' : 'Try again', onAction: () { setState(() => error = null); _load(); });
    }
    if (data == null) return const Center(child: CircularProgressIndicator());
    return RefreshIndicator(onRefresh: _load, child: widget.builder(context, data, _load));
  }
}

/// Choice of city area, used on the item page and in the cart.
class PickField extends StatelessWidget {
  const PickField({super.key, required this.label, required this.hint, required this.value, required this.items, required this.onChanged});
  final String label, hint;
  final String? value;
  final List<(String, String)> items;
  final ValueChanged<String?> onChanged;
  @override
  Widget build(BuildContext context) => DropdownButtonFormField<String>(
        key: ValueKey('$label|$value|${items.length}'),
        initialValue: items.any((i) => i.$1 == value) ? value : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        hint: Text(hint),
        items: [for (final i in items) DropdownMenuItem(value: i.$1, child: Text(i.$2, overflow: TextOverflow.ellipsis))],
        onChanged: onChanged,
      );
}

/// One selectable delivery choice.
class WayTile extends StatelessWidget {
  const WayTile({super.key, required this.selected, required this.icon, required this.title, required this.note, required this.price, required this.onTap});
  final bool selected;
  final IconData icon;
  final String title, note, price;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
        selected: selected,
        button: true,
        child: Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Material(
            color: zbPeach,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: selected ? zbInk : Colors.transparent, width: 2)),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(children: [
                  Icon(icon, color: selected ? zbInk : zbSoft),
                  const SizedBox(width: 12),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
                    if (note.isNotEmpty) Text(note, style: const TextStyle(fontSize: 13, color: zbSoft)),
                  ])),
                  Text(price, style: const TextStyle(fontWeight: FontWeight.w700)),
                ]),
              ),
            ),
          ),
        ),
      );
}

class QtyStepper extends StatelessWidget {
  const QtyStepper({super.key, required this.qty, required this.onChanged, this.max = 1000, this.removable = false});
  final int qty, max;
  final bool removable;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Container(
      decoration: BoxDecoration(color: Colors.white, border: Border.all(color: const Color(0xFFD2D0DB)), borderRadius: BorderRadius.circular(26)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        IconButton(
            visualDensity: VisualDensity.compact,
            tooltip: qty == 1 && removable ? (ur ? 'نکالیں' : 'Remove') : (ur ? 'ایک کم' : 'One less'),
            icon: Icon(qty == 1 && removable ? Icons.delete_outline : Icons.remove, size: 20),
            onPressed: qty <= 1 && !removable ? null : () => onChanged(qty - 1)),
        ConstrainedBox(constraints: const BoxConstraints(minWidth: 24), child: Text('$qty', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700))),
        IconButton(visualDensity: VisualDensity.compact, tooltip: ur ? 'ایک اور' : 'One more', icon: const Icon(Icons.add, size: 20), onPressed: qty >= max ? null : () => onChanged(qty + 1)),
      ]),
    );
  }
}

/// Pictures that slide by themselves every five seconds; a finger on them stops that. Still when the phone asks for less motion.
class Slider2 extends StatefulWidget {
  const Slider2({super.key, required this.height, required this.children});
  final double height;
  final List<Widget> children;
  @override
  State<Slider2> createState() => _Slider2State();
}

class _Slider2State extends State<Slider2> {
  final pages = PageController();
  Timer? timer;
  int at = 0;
  @override
  void initState() {
    super.initState();
    if (widget.children.length > 1) {
      timer = Timer.periodic(const Duration(seconds: 5), (_) {
        if (!mounted || !pages.hasClients || MediaQuery.disableAnimationsOf(context) || !TickerMode.valuesOf(context).enabled) return;
        pages.animateToPage((at + 1) % widget.children.length, duration: const Duration(milliseconds: 350), curve: Curves.easeOut);
      });
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
        height: widget.height,
        child: Listener(
          onPointerDown: (_) => timer?.cancel(),
          child: Stack(children: [
            PageView(controller: pages, onPageChanged: (i) => setState(() => at = i), children: widget.children),
            if (widget.children.length > 1)
              PositionedDirectional(start: 36, bottom: 9, child: Row(mainAxisSize: MainAxisSize.min, children: [
                for (var i = 0; i < widget.children.length; i++)
                  AnimatedContainer(duration: const Duration(milliseconds: 200), margin: const EdgeInsets.all(3), width: i == at ? 20 : 7, height: 7, decoration: BoxDecoration(color: i == at ? zbInk : const Color(0x4714121F), borderRadius: BorderRadius.circular(7))),
              ])),
          ]),
        ),
      );
}

/// Time left until a sale ends.
class CountdownText extends StatefulWidget {
  const CountdownText(this.until, {super.key});
  final DateTime until;
  @override
  State<CountdownText> createState() => _CountdownTextState();
}

class _CountdownTextState extends State<CountdownText> {
  late final Timer timer = Timer.periodic(const Duration(seconds: 1), (_) { if (mounted) setState(() {}); });
  @override
  void initState() {
    super.initState();
    timer.isActive;
  }

  @override
  void dispose() {
    timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final left = widget.until.difference(DateTime.now());
    if (left.isNegative) return const SizedBox.shrink();
    String two(int n) => n.toString().padLeft(2, '0');
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: zbNavy, borderRadius: BorderRadius.circular(6)),
      child: Text('${left.inDays > 0 ? '${left.inDays}d ' : ''}${two(left.inHours % 24)}:${two(left.inMinutes % 60)}:${two(left.inSeconds % 60)}',
          textDirection: TextDirection.ltr, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w700, fontFeatures: [FontFeature.tabularFigures()])),
    );
  }
}

/// The big button that stays at the bottom of the screen.
class BottomAction extends StatelessWidget {
  const BottomAction({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        shape: const Border(top: BorderSide(color: zbLine)),
        child: SafeArea(top: false, child: Padding(padding: const EdgeInsets.fromLTRB(16, 10, 16, 10), child: child)),
      );
}

/// "My location": picks the town and mohalla. Closes the sheet it stands in when [close] is true.
class FindMeButton extends StatefulWidget {
  const FindMeButton({super.key, this.close = true});
  final bool close;
  @override
  State<FindMeButton> createState() => _FindMeButtonState();
}

class _FindMeButtonState extends State<FindMeButton> {
  bool busy = false;
  String? why;
  Future<void> _find() async {
    setState(() { busy = true; why = null; });
    var r = 'no_net';
    try { r = await Place.instance.findMe(); } catch (_) {}
    if (!mounted) return;
    if (r == 'ok' && widget.close) { Navigator.pop(context); return; }
    setState(() { busy = false; why = r == 'ok' ? null : r; });
  }

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      FilledButton.icon(onPressed: busy ? null : _find, icon: const Icon(Icons.my_location_rounded, size: 20), label: Text(busy ? (ur ? 'ڈھونڈ رہے ہیں…' : 'Finding…') : ur ? 'میری لوکیشن سے چنیں' : 'Use my location')),
      if (why != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(
          why == 'far' ? (ur ? 'زاہی بازار ابھی آپ کے شہر میں نہیں کھلا۔ آپ فہرست سے کوئی شہر چن سکتے ہیں۔' : 'Zahi Bazaar is not open in your town yet. You can choose a city from the list.')
              : (ur ? 'لوکیشن نہیں ملی۔ فون کی لوکیشن آن کریں یا فہرست سے چنیں۔' : 'Your location was not available. Turn on location, or choose from the list.'))),
    ]);
  }
}
