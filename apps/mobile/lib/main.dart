import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'api.dart';
import 'cart.dart';
import 'demo.dart';
import 'flags.dart';
import 'google_login.dart';
import 'place.dart';
import 'root.dart';
import 'widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/services.dart';

const zbBlue = Color(0xFF2347D9);
const zbNavy = Color(0xFF14121F);
const zbOrange = Color(0xFFFF7A1F);
const zbSun = Color(0xFFFFD12E);
const zbViolet = Color(0xFF5B2BD9);
const zbGrey = Color(0xFFFFFFFF); // cards: white on the orange page
const zbPeach = Color(0xFFFFF1E6); // buttons and pictures on a white card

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
  // first start: English (the owner's choice); one touch on the top bar changes it, and the choice is remembered
  localeNotifier.value = Locale(prefs.getString('language') ?? 'en');
  await Place.instance.load();
  await Demo.instance.load();
  if (!devTools) {
    if (Demo.instance.on.value) await Demo.instance.setOn(false);
    if (Api.instance.shopServer.value != null) await Api.instance.setShopServer(null);
  }
  await Cart.instance.load();
  await Flags.instance.start();
  GoogleLogin.instance.start();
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
          fontFamily: 'Anek',
          fontFamilyFallback: const ['ZahiNastaliq'],
          colorScheme: ColorScheme.fromSeed(seedColor: zbBlue, primary: zbBlue, secondary: zbOrange, surface: Colors.white, onSurfaceVariant: zbNavy, onSurface: zbNavy, error: const Color(0xFFB42318)),
          scaffoldBackgroundColor: zbOrange,
          textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: zbNavy)),
          progressIndicatorTheme: const ProgressIndicatorThemeData(color: zbNavy),
          appBarTheme: const AppBarTheme(backgroundColor: zbOrange, foregroundColor: zbNavy, surfaceTintColor: Colors.transparent, elevation: 0, scrolledUnderElevation: 0,
              systemOverlayStyle: SystemUiOverlayStyle.dark, titleTextStyle: TextStyle(fontFamily: 'Anek', fontFamilyFallback: ['ZahiNastaliq'], color: zbNavy, fontSize: 22, fontWeight: FontWeight.w800)),
          filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: zbNavy, foregroundColor: Colors.white, minimumSize: const Size(64, 50),
              textStyle: const TextStyle(fontFamily: 'Anek', fontFamilyFallback: ['ZahiNastaliq'], fontSize: 16, fontWeight: FontWeight.w700), shape: const StadiumBorder())),
          outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(foregroundColor: zbNavy, backgroundColor: zbGrey, minimumSize: const Size(64, 48), side: BorderSide.none,
              textStyle: const TextStyle(fontFamily: 'Anek', fontFamilyFallback: ['ZahiNastaliq'], fontSize: 15, fontWeight: FontWeight.w700), shape: const StadiumBorder())),
          inputDecorationTheme: InputDecorationTheme(filled: true, fillColor: Colors.white, contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFD2D0DB))),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(16))),
          navigationBarTheme: NavigationBarThemeData(backgroundColor: zbNavy, surfaceTintColor: Colors.transparent, indicatorColor: zbSun, height: 68,
              iconTheme: WidgetStateProperty.resolveWith((st) => IconThemeData(color: st.contains(WidgetState.selected) ? zbNavy : const Color(0xFFA9A4BD))),
              labelTextStyle: WidgetStateProperty.resolveWith((st) => TextStyle(fontFamily: 'Anek', fontFamilyFallback: const ['ZahiNastaliq'], fontSize: 12, fontWeight: FontWeight.w600, color: st.contains(WidgetState.selected) ? Colors.white : const Color(0xFFA9A4BD)))),
          chipTheme: const ChipThemeData(backgroundColor: zbGrey, selectedColor: zbSun, side: BorderSide.none, shape: StadiumBorder(), labelStyle: TextStyle(fontFamily: 'Anek', fontFamilyFallback: ['ZahiNastaliq'], color: zbNavy, fontSize: 14, fontWeight: FontWeight.w600)),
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
            decoration: BoxDecoration(color: on ? zbNavy : Colors.transparent, borderRadius: BorderRadius.circular(16)),
            child: Text(label, style: TextStyle(color: on ? Colors.white : zbNavy, fontWeight: FontWeight.w700, fontSize: 12)),
          ),
        );
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: zbGrey, borderRadius: BorderRadius.circular(20)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [seg('EN', !ur, 'en'), seg('اردو', ur, 'ur')]),
    );
  }
}
