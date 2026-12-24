import 'package:flutter/material.dart';
import 'api.dart';
import 'cart.dart';
import 'flags.dart';
import 'main.dart';
import 'screens/account.dart';
import 'screens/browse.dart';
import 'screens/cart_screen.dart';
import 'screens/home.dart';
import 'screens/orders.dart';

/// The five places of the app, always one tap away.
class RootScreen extends StatefulWidget {
  const RootScreen({super.key});

  static const home = 0, categories = 1, cart = 2, orders = 3, account = 4;
  static final ValueNotifier<int> tab = ValueNotifier<int>(0);

  /// Goes back to the main screen and opens one of the five places.
  static void open(BuildContext context, int index) {
    ScaffoldMessenger.of(context).clearSnackBars();
    Navigator.of(context).popUntil((r) => r.isFirst);
    tab.value = index;
  }

  @override
  State<RootScreen> createState() => _RootScreenState();
}

class _RootScreenState extends State<RootScreen> {
  final _seen = <int>{0};

  @override
  Widget build(BuildContext context) {
    final ur = isUrdu(context);
    return ListenableBuilder(
      listenable: Listenable.merge([RootScreen.tab, Cart.instance, Flags.instance.values, Api.instance.cityChanged, Api.instance.sessionChanged, Api.instance.shopServer]),
      builder: (context, _) {
        final i = RootScreen.tab.value;
        _seen.add(i);
        // a new city, server or login starts these screens afresh
        final city = '${Api.instance.city}|${Api.instance.shopServer.value}|${Api.instance.sessionChanged.value}';
        final screens = [
          HomeScreen(key: ValueKey('h$city')),
          BrowseScreen(key: ValueKey('b$city')),
          const CartScreen(),
          OrdersScreen(key: ValueKey('o$city')),
          AccountScreen(key: ValueKey('a$city')),
        ];
        final n = Cart.instance.count;
        return PopScope(
          canPop: i == 0,
          onPopInvokedWithResult: (did, _) { if (!did) RootScreen.tab.value = 0; },
          child: Scaffold(
            body: IndexedStack(index: i, children: [for (var k = 0; k < screens.length; k++) _seen.contains(k) ? screens[k] : const SizedBox.shrink()]),
            bottomNavigationBar: _Floating(child: NavigationBar(
              selectedIndex: i,
              onDestinationSelected: (v) {
                ScaffoldMessenger.of(context).clearSnackBars();
                RootScreen.tab.value = v;
              },
              destinations: [
                NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home), label: ur ? 'ہوم' : 'Home'),
                NavigationDestination(icon: const Icon(Icons.grid_view_outlined), selectedIcon: const Icon(Icons.grid_view_rounded), label: ur ? 'کیٹیگریز' : 'Categories'),
                NavigationDestination(icon: Badge(isLabelVisible: n > 0, label: Text('$n'), child: const Icon(Icons.shopping_cart_outlined)),
                    selectedIcon: Badge(isLabelVisible: n > 0, label: Text('$n'), child: const Icon(Icons.shopping_cart)), label: ur ? 'کارٹ' : 'Cart'),
                NavigationDestination(icon: const Icon(Icons.inventory_2_outlined), selectedIcon: const Icon(Icons.inventory_2), label: ur ? 'آرڈر' : 'Orders'),
                NavigationDestination(icon: const Icon(Icons.person_outline), selectedIcon: const Icon(Icons.person), label: ur ? 'اکاؤنٹ' : 'Account'),
              ],
            )),
          ),
        );
      },
    );
  }
}

/// The five places on a dark pill that stands free of the edges.
class _Floating extends StatelessWidget {
  const _Floating({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => ColoredBox(
        color: zbOrange,
        child: SafeArea(
          top: false,
          minimum: const EdgeInsets.fromLTRB(12, 0, 12, 10),
          child: ClipRRect(borderRadius: BorderRadius.circular(32), child: MediaQuery.removePadding(context: context, removeBottom: true, child: child)),
        ),
      );
}
