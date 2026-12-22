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

/// The striped bazaar awning with a scalloped edge: the sign of Zahi Bazaar over the front page and every shop.
class Awning extends StatelessWidget {
  const Awning({super.key, this.color = zbOrange, this.pale = const Color(0xFFFCE7D2), this.height = 22});
  final Color color, pale;
  final double height;
  @override
  Widget build(BuildContext context) =>
      ExcludeSemantics(child: SizedBox(height: height, width: double.infinity, child: CustomPaint(painter: _AwningPainter(color, pale))));
}

class _AwningPainter extends CustomPainter {
  _AwningPainter(this.a, this.b);
  final Color a, b;
  @override
  void paint(Canvas canvas, Size size) {
    final n = (size.width / 22).round().clamp(4, 80);
    final w = size.width / n, r = w / 2;
    for (var i = 0; i < n; i++) {
      final p = Paint()..color = i.isEven ? a : b;
      canvas.drawRect(Rect.fromLTWH(i * w, 0, w + .3, size.height - r), p);
      canvas.drawCircle(Offset(i * w + r, size.height - r), r, p);
    }
  }

  @override
  bool shouldRepaint(_AwningPainter old) => old.a != a || old.b != b;
}

const shopColors = <(Color, Color)>[
  (zbOrange, Color(0xFFFCE7D2)), (zbBlue, Color(0xFFDCE8FB)), (zbGreen, Color(0xFFDDF0E6)), (Color(0xFFA8325E), Color(0xFFF8E0E6)),
];
const tileColors = <Color>[Color(0xFFFCE9D6), Color(0xFFDCE8FB), Color(0xFFDDF0E6), Color(0xFFEAE4F7), Color(0xFFFBEFC9), Color(0xFFF8E0E6)];

class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(14), this.margin = const EdgeInsets.only(bottom: 12)});
  final Widget child;
  final EdgeInsets padding, margin;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: margin,
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: zbLine)),
        clipBehavior: Clip.antiAlias,
        child: Material(type: MaterialType.transparency, child: Padding(padding: padding, child: child)),
      );
}

class SectionHead extends StatelessWidget {
  const SectionHead(this.text, {super.key, this.onAll});
  final String text;
  final VoidCallback? onAll;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 18, 8, 8),
        child: Row(children: [
          Expanded(child: Text(text, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700))),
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
    return Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: zbLine)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => go(context, ProductScreen(slug: p['slug'] as String)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
              child: Stack(fit: StackFit.expand, children: [
            ProductImage(p['image_key'] as String?),
            if (off > 0)
              PositionedDirectional(
                  top: 8,
                  start: 8,
                  child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                      decoration: BoxDecoration(color: zbRed, borderRadius: BorderRadius.circular(6)),
                      child: Text(isUrdu(context) ? '$off٪ رعایت' : '$off% off', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)))),
          ])),
          Padding(
            padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Text(rs(price), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                if (off > 0) ...[
                  const SizedBox(width: 6),
                  Flexible(child: Text(rs(list), overflow: TextOverflow.ellipsis, style: const TextStyle(color: zbSoft, fontSize: 12, decoration: TextDecoration.lineThrough))),
                ],
              ]),
              Text(pickText(context, p['title_en'], p['title_ur']), maxLines: 1, overflow: TextOverflow.ellipsis),
              Text('${p['store_name']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: zbSoft)),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Two items per row, more on a tablet; the text area keeps its room when the phone's letters are large.
SliverGridDelegate productGrid(BuildContext c) {
  final w = MediaQuery.sizeOf(c).width;
  final n = (w / 190).floor().clamp(2, 6);
  final cell = (w - 32 - (n - 1) * 10) / n;
  return SliverGridDelegateWithFixedCrossAxisCount(
      crossAxisCount: n, mainAxisSpacing: 10, crossAxisSpacing: 10, mainAxisExtent: cell + MediaQuery.textScalerOf(c).scale(isUrdu(c) ? 100 : 82));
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
