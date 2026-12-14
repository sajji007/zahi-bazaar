import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'api.dart';
import 'cart.dart';
import 'screens/home.dart';

const zbBlue = Color(0xFF1649A5);
const zbNavy = Color(0xFF10254C);
const zbOrange = Color(0xFFE87918);
const zbGrey = Color(0xFFF3F5F8);

final localeNotifier = ValueNotifier<Locale>(const Locale('en'));

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Api.instance.load();
  await Cart.instance.load();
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
      ),
    );
  }
}
