import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'api.dart';
import 'cart.dart';
import 'demo.dart';
import 'flags.dart';
import 'screens/home.dart';

const zbBlue = Color(0xFF1649A5);
const zbNavy = Color(0xFF10254C);
const zbOrange = Color(0xFFE87918);
const zbGrey = Color(0xFFF3F5F8);

final localeNotifier = ValueNotifier<Locale>(const Locale('en'));

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.instance.load();
  await Demo.instance.load();
  await Cart.instance.load();
  await Flags.instance.start();
  runApp(const ZahiBazaarApp());
}

class ZahiBazaarApp extends StatelessWidget {
  const ZahiBazaarApp({super.key});
  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<Locale>(
      valueListenable: localeNotifier,
      builder: (_, locale, __) => MaterialApp(
        title: 'Zahi Bazaar',
        debugShowCheckedModeBanner: false,
        locale: locale,
        supportedLocales: const [Locale('en'), Locale('ur')],
        localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(seedColor: zbBlue, primary: zbBlue, secondary: zbOrange, surface: Colors.white),
          scaffoldBackgroundColor: zbGrey,
          appBarTheme: const AppBarTheme(backgroundColor: zbNavy, foregroundColor: Colors.white),
          filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: zbOrange)),
          useMaterial3: true,
        ),
        home: const HomeScreen(),
        builder: (context, child) => ValueListenableBuilder<bool>(
          valueListenable: Demo.instance.on,
          builder: (context, demo, _) => demo ? DemoFrame(child: child!) : ValueListenableBuilder<String?>(
            valueListenable: Api.instance.shopServer,
            builder: (context, shop, _) => shop == null ? child! : DemoFrame(shop: shop, child: child!),
          ),
        ),
      ),
    );
  }
}

/// Orange strip on every screen while the app shows demo data, so nobody mistakes it for the real shop.
/// Blue strip while the app uses a shop server on the WiFi (real data on the owner's computer).
class DemoFrame extends StatelessWidget {
  const DemoFrame({super.key, required this.child, this.shop});
  final Widget child;
  final String? shop;
  @override
  Widget build(BuildContext context) {
    final ur = Localizations.localeOf(context).languageCode == 'ur';
    final top = MediaQuery.of(context).padding.top;
    return Column(children: [
      Material(
        color: shop == null ? zbOrange : zbBlue,
        child: Padding(
          padding: EdgeInsets.fromLTRB(12, top + 4, 12, 4),
          child: Row(children: [
            Icon(shop == null ? Icons.science_outlined : Icons.wifi_rounded, color: Colors.white, size: 16),
            const SizedBox(width: 6),
            Expanded(child: Text(shop != null
                ? (ur ? 'دکان کا سرور (وائی فائی): ${shop!.replaceFirst('http://', '')}' : 'SHOP SERVER (WiFi): ${shop!.replaceFirst('http://', '')}')
                : (ur ? 'ڈیمو: آزمائشی ڈیٹا، انٹرنیٹ کے بغیر۔ اصل آرڈر نہیں بنتا۔' : 'DEMO: test data, works without internet. No real orders.'),
                style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600))),
          ]),
        ),
      ),
      Expanded(child: MediaQuery.removePadding(context: context, removeTop: true, child: child)),
    ]);
  }
}

/// EN | اردو switch for the top bar (the new design): the chosen language is orange.
class LangPill extends StatelessWidget {
  const LangPill({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = Localizations.localeOf(context).languageCode == 'ur';
    Widget seg(String label, bool on, String code) => GestureDetector(
          onTap: () => localeNotifier.value = Locale(code),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(color: on ? zbOrange : Colors.transparent, borderRadius: BorderRadius.circular(16)),
            child: Text(label, style: TextStyle(color: on ? Colors.white : zbNavy, fontWeight: FontWeight.w700, fontSize: 12)),
          ),
        );
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [seg('EN', !ur, 'en'), seg('اردو', ur, 'ur')]),
    );
  }
}

/// Category icons (round), the same as on the website.
const catIcon = <String, String>{
  'grocery': '🛒', 'drinking-water': '💧', 'food': '🍲', 'mobiles': '📱', 'electronics': '💡', 'fashion': '👕', 'home-kitchen': '🍳',
  'health-beauty': '🧴', 'baby-kids': '🧸', 'books-stationery': '📚', 'clothes': '👗', 'shoes': '👟', 'jewelry': '💍', 'bakery': '🍞',
  'vegetables': '🥬', 'fruits': '🍎', 'pharmacy': '💊',
};
