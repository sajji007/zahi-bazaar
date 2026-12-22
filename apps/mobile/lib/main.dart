import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'api.dart';
import 'cart.dart';
import 'demo.dart';
import 'flags.dart';
import 'place.dart';
import 'root.dart';
import 'widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/services.dart';

const zbBlue = Color(0xFF1649A5);
const zbNavy = Color(0xFF10254C);
const zbOrange = Color(0xFFE87918);
const zbGrey = Color(0xFFF3F5F8);

/// Tools for trying the app out (offline demo, shop server on the WiFi). Never part of the Play Store app.
const devTools = !kReleaseMode || bool.fromEnvironment('DEMO_TOOLS');

/// A shop server on the WiFi speaks plain http, which only debug builds allow.
const wifiTools = !kReleaseMode;

final localeNotifier = ValueNotifier<Locale>(const Locale('en'));

/// Changes the language and remembers it for the next time the app is opened.
Future<void> setAppLanguage(String code) async {
  localeNotifier.value = Locale(code);
  await (await SharedPreferences.getInstance()).setString('language', code);
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.instance.load();
  final prefs = await SharedPreferences.getInstance();
  // first start: Urdu when the phone itself is in Urdu
  localeNotifier.value = Locale(prefs.getString('language') ?? (PlatformDispatcher.instance.locale.languageCode == 'ur' ? 'ur' : 'en'));
  await Place.instance.load();
  await Demo.instance.load();
  if (!devTools) {
    if (Demo.instance.on.value) await Demo.instance.setOn(false);
    if (Api.instance.shopServer.value != null) await Api.instance.setShopServer(null);
  }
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
          colorScheme: ColorScheme.fromSeed(seedColor: zbBlue, primary: zbBlue, secondary: zbOrange, surface: Colors.white, onSurface: zbNavy, error: const Color(0xFFB42318)),
          scaffoldBackgroundColor: zbGrey,
          appBarTheme: const AppBarTheme(backgroundColor: zbNavy, foregroundColor: Colors.white, elevation: 0, scrolledUnderElevation: 0,
              systemOverlayStyle: SystemUiOverlayStyle.light, titleTextStyle: TextStyle(color: Colors.white, fontSize: 19, fontWeight: FontWeight.w700)),
          filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: zbOrange, foregroundColor: zbNavy, minimumSize: const Size(64, 48),
              textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)))),
          outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: zbBlue, minimumSize: const Size(64, 46), side: const BorderSide(color: Color(0xFFC3CDDD)),
              textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)))),
          inputDecorationTheme: InputDecorationTheme(filled: true, fillColor: Colors.white, contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Color(0xFFC3CDDD))),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(10))),
          navigationBarTheme: NavigationBarThemeData(backgroundColor: Colors.white, indicatorColor: const Color(0xFFFCE7D2), height: 66,
              labelTextStyle: WidgetStateProperty.resolveWith((st) => TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: st.contains(WidgetState.selected) ? zbNavy : const Color(0xFF5A6882)))),
          useMaterial3: true,
        ),
        home: ValueListenableBuilder<String?>(valueListenable: Flags.instance.mustUpdate, builder: (context, msg, _) => msg == null ? const RootScreen() : UpdateScreen(msg)),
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

/// Shown instead of the shop when this app is older than the server still supports.
class UpdateScreen extends StatelessWidget {
  const UpdateScreen(this.message, {super.key});
  final String message;
  @override
  Widget build(BuildContext context) {
    final ur = Localizations.localeOf(context).languageCode == 'ur';
    return Scaffold(body: SafeArea(child: EmptyBox(ur ? 'زاہی بازار کی نئی ایپ آ گئی ہے۔ آگے جانے کے لیے اپڈیٹ کریں۔' : message, icon: Icons.system_update,
        action: ur ? 'اپڈیٹ کریں' : 'Update', onAction: () => openLink(context, 'https://play.google.com/store/apps/details?id=pk.zahi.bazaar'))));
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

/// EN | اردو switch for the top bar (the new design): the chosen language is white.
class LangPill extends StatelessWidget {
  const LangPill({super.key});
  @override
  Widget build(BuildContext context) {
    final ur = Localizations.localeOf(context).languageCode == 'ur';
    Widget seg(String label, bool on, String code) => GestureDetector(
          onTap: () => setAppLanguage(code),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(color: on ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(16)),
            child: Text(label, style: TextStyle(color: on ? zbNavy : Colors.white, fontWeight: FontWeight.w700, fontSize: 12)),
          ),
        );
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: const Color(0x26FFFFFF), borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [seg('EN', !ur, 'en'), seg('اردو', ur, 'ur')]),
    );
  }
}

/// Category icons, by the category's address name.
const catIcon = <String, IconData>{
  'grocery': Icons.local_grocery_store_outlined, 'drinking-water': Icons.water_drop_outlined, 'food': Icons.ramen_dining_outlined, 'mobiles': Icons.smartphone,
  'electronics': Icons.lightbulb_outline, 'fashion': Icons.checkroom, 'home-kitchen': Icons.kitchen_outlined, 'health-beauty': Icons.spa_outlined,
  'baby-kids': Icons.toys_outlined, 'books-stationery': Icons.menu_book_outlined, 'clothes': Icons.checkroom, 'shoes': Icons.directions_walk,
  'jewelry': Icons.diamond_outlined, 'bakery': Icons.bakery_dining_outlined, 'vegetables': Icons.eco_outlined, 'fruits': Icons.apple, 'pharmacy': Icons.local_pharmacy_outlined,
};
