import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'main.dart';
import 'screens/product.dart';

const zbInk = zbNavy;
const zbSoft = Color(0xFF5A6882);
const zbLine = Color(0xFFDDE3ED);
const zbGreen = Color(0xFF12734F);
const zbRed = Color(0xFFB42318);
const zbOrangeDeep = Color(0xFFB9560A);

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

const zbBrass = Color(0xFFD9B36C);

/// A colour under the fine brass star lattice of old Multani tiles: the top of every shop, the back of the front window.
class Kashi extends StatelessWidget {
  const Kashi({super.key, required this.color, this.height, this.strength = .38, this.tile = 56, this.child});
  final Color color;
  final double? height;
  final double strength, tile;
  final Widget? child;
  @override
  Widget build(BuildContext context) => SizedBox(height: height, width: double.infinity, child: CustomPaint(painter: _KashiPainter(color, strength, tile), child: child));
}

class _KashiPainter extends CustomPainter {
  _KashiPainter(this.color, this.strength, this.tile);
  final Color color;
  final double strength, tile;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.clipRect(Offset.zero & size);
    canvas.drawRect(Offset.zero & size, Paint()..color = color);
    final pen = Paint()..color = zbBrass.withValues(alpha: strength)..style = PaintingStyle.stroke..strokeWidth = .7;
    final one = Path(), u = tile / 96;
    void star(double r) {
      final q = r * .7071;
      one.addRect(Rect.fromCenter(center: Offset(48 * u, 48 * u), width: 2 * q * u, height: 2 * q * u));
      one.addPolygon([Offset(48 * u, (48 - r) * u), Offset((48 + r) * u, 48 * u), Offset(48 * u, (48 + r) * u), Offset((48 - r) * u, 48 * u)], true);
    }

    star(34);
    star(14);
    for (final l in const [[48, 0, 48, 14], [48, 82, 48, 96], [0, 48, 14, 48], [82, 48, 96, 48], [0, 0, 24, 24], [96, 0, 72, 24], [0, 96, 24, 72], [96, 96, 72, 72]]) {
      one..moveTo(l[0] * u, l[1] * u)..lineTo(l[2] * u, l[3] * u);
    }
    for (var x = (size.width % tile) / 2 - tile; x < size.width; x += tile) {
      for (var y = (size.height % tile) / 2 - tile; y < size.height; y += tile) {
        canvas.drawPath(one.shift(Offset(x, y)), pen);
      }
    }
  }

  @override
  bool shouldRepaint(_KashiPainter o) => o.color != color || o.strength != strength || o.tile != tile;
}

/// The pointed arch (mehrab) around a category picture.
class ArchClip extends CustomClipper<Path> {
  const ArchClip();
  @override
  Path getClip(Size z) {
    final w = z.width, h = z.height, s = w * .52;
    return Path()
      ..moveTo(0, h - 9)
      ..lineTo(0, s)
      ..cubicTo(0, s * .45, w * .30, s * .34, w / 2, 0)
      ..cubicTo(w * .70, s * .34, w, s * .45, w, s)
      ..lineTo(w, h - 9)
      ..quadraticBezierTo(w, h, w - 9, h)
      ..lineTo(9, h)
      ..quadraticBezierTo(0, h, 0, h - 9)
      ..close();
  }

  @override
  bool shouldReclip(ArchClip o) => false;
}

const shopColors = <Color>[zbBlue, Color(0xFF0E5F59), Color(0xFFA34A0C), Color(0xFF7A2748)];
const tileColors = <Color>[Color(0xFFFFE7CF), Color(0xFFDDE8FC), Color(0xFFDAF1E5), Color(0xFFFFF0C4), Color(0xFFFBDFDC), Color(0xFFE6E3FA)];

/// Zahi Bazaar's own category pictures (the same as on the website).
const _art = {'grocery', 'drinking-water', 'food', 'mobiles', 'electronics', 'fashion', 'home-kitchen', 'health-beauty', 'baby-kids', 'books-stationery', 'shoes', 'jewelry', 'bakery', 'meat', 'vegetables', 'fruits', 'pharmacy', 'sports'};
const _artOther = {'clothes': 'fashion-w', 'kapre': 'fashion-w', 'jewellery': 'jewelry', 'medicine': 'pharmacy', 'cosmetics': 'health-beauty', 'toys': 'baby-kids'};
String catArt(Object? slug) => 'assets/art/cat-${_art.contains(slug) ? slug : _artOther[slug] ?? 'tag'}.png';

class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(14), this.margin = const EdgeInsets.only(bottom: 12)});
  final Widget child;
  final EdgeInsets padding, margin;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: margin,
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: zbLine)),
        clipBehavior: Clip.antiAlias,
        child: Material(type: MaterialType.transparency, child: Padding(padding: padding, child: child)),
      );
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
        style: TextStyle(color: zbBlue, fontWeight: FontWeight.w800, fontSize: size * .4));
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      clipBehavior: Clip.antiAlias,
      decoration: const BoxDecoration(shape: BoxShape.circle, color: Color(0xFFEDF1F8)),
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
            ClipRRect(borderRadius: BorderRadius.circular(18), child: ProductImage(p['image_key'] as String?)),
            if (off > 0)
              PositionedDirectional(
                  top: 8,
                  end: 8,
                  child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                      decoration: const BoxDecoration(color: zbRed, borderRadius: BorderRadius.all(Radius.circular(8))),
                      child: Text(ur ? '$off٪ رعایت' : '$off% off', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)))),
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
              Text('${p['store_name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: small),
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
            color: selected ? const Color(0xFFF3F7FF) : Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: selected ? zbBlue : const Color(0xFFC3CDDD), width: selected ? 2 : 1)),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(children: [
                  Icon(icon, color: selected ? zbBlue : zbSoft),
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
  const QtyStepper({super.key, required this.qty, required this.onChanged, this.max = 100, this.removable = false});
  final int qty, max;
  final bool removable;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return Container(
      decoration: BoxDecoration(color: Colors.white, border: Border.all(color: const Color(0xFFC3CDDD)), borderRadius: BorderRadius.circular(10)),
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
              Positioned(left: 0, right: 0, bottom: 8, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                for (var i = 0; i < widget.children.length; i++)
                  AnimatedContainer(duration: const Duration(milliseconds: 200), margin: const EdgeInsets.all(3), width: i == at ? 20 : 7, height: 7, decoration: BoxDecoration(color: i == at ? zbOrange : Colors.white, borderRadius: BorderRadius.circular(7))),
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
