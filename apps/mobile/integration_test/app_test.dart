// Uses the app on a real Android device or emulator, with the offline demo shops: look around, order without an account,
// open the order again, log in. Takes a picture of every step (see .github/workflows/app-preview.yml).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:zahi_bazaar/main.dart' as app;
import 'package:zahi_bazaar/screens/chat.dart';
import 'package:zahi_bazaar/widgets.dart';

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('a whole order in the demo', (t) async {
    Future<void> settle([int ms = 900]) async {
      for (var i = 0; i < ms ~/ 100; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    }

    Future<void> see(Finder f) async {
      for (var i = 0; i < 200; i++) {
        await t.pump(const Duration(milliseconds: 100));
        if (f.evaluate().isNotEmpty) return;
      }
      throw TestFailure('Did not appear: $f');
    }

    Future<void> shot(String name) async {
      await settle();
      await binding.takeScreenshot(name);
    }

    Future<void> tapOn(Finder f) async {
      await see(f);
      await t.ensureVisible(f.first);
      await settle(300);
      await t.tap(f.first);
      await settle(500);
    }

    Finder tab(String label) => find.descendant(of: find.byType(NavigationBar), matching: find.text(label));

    await app.main();
    await see(find.text('Start demo'));
    await binding.convertFlutterSurfaceToImage();
    await shot('01-welcome');
    await tapOn(find.text('Start demo'));
    await see(find.text('Start shopping'));
    await shot('02-home');
    await tapOn(find.text('اردو'));
    await shot('03-home-urdu');
    await tapOn(find.text('EN'));
    await t.drag(find.byType(CustomScrollView).first, const Offset(0, -900));
    for (var i = 0; i < 6 && find.byType(ProductTile).evaluate().isEmpty; i++) {
      await t.drag(find.byType(CustomScrollView).first, const Offset(0, -250));
      await settle(400);
    }
    await see(find.byType(ProductTile));
    await shot('03b-home-items');
    await tapOn(tab('Categories'));
    await shot('04-categories');
    await tapOn(find.text('Grocery'));
    await see(find.byType(ProductTile));
    await shot('05-grocery');
    await tapOn(find.byType(ProductTile));
    await see(find.textContaining('Add to cart'));
    await shot('06-item');
    await tapOn(find.textContaining('Add to cart'));
    await t.pageBack();
    await settle();
    await t.pageBack();
    await settle();
    await tapOn(tab('Cart'));
    await see(find.text('Create an account to order'));
    await shot('07a-cart-needs-account');
    await tapOn(find.text('Log in'));
    await shot('08b-login');
    await tapOn(find.text('Demo Customer Ahmed'));
    await see(find.text('Home delivery'));
    await see(find.textContaining('Place order · Rs'));
    await t.drag(find.byType(ListView).last, const Offset(0, 1500));
    await shot('07-cart');
    await t.tap(find.textContaining('Place order · Rs'));
    await see(find.text('Delivery code'));
    await shot('08-order');
    await t.pageBack();
    await settle();
    await tapOn(tab('Orders'));
    await see(find.text('Waiting for the shop'));
    await tapOn(tab('Account'));
    await see(find.text('+923000000001'));
    await shot('09-account');
    await tapOn(tab('Orders'));
    await see(find.text('Being prepared'));
    await shot('10-orders');
    await tapOn(find.text('Being prepared'));
    await shot('11-order-road');
    await t.pageBack();
    await settle();
    // a shop that bothers somebody can be blocked in the chat
    await askShop(t.element(find.byType(NavigationBar).first), 'demo-kiryana-store');
    await settle();
    await tapOn(find.text('Is this available?'));
    await tapOn(find.byIcon(Icons.adaptive.more));
    await shot('11b-chat-menu');
    await tapOn(find.text('Block this shop'));
    await shot('11c-chat-block');
    await tapOn(find.widgetWithText(FilledButton, 'Block'));
    await see(find.textContaining('You blocked this shop'));
    await shot('11d-chat-blocked');
    await tapOn(find.text('Unblock'));
    await see(find.byType(TextField));
    await t.pageBack();
    await settle();
    await tapOn(tab('Home'));
    await tapOn(find.text('اردو'));
    await tapOn(tab('کیٹیگریز'));
    await shot('12-categories-urdu');
    await tapOn(tab('اکاؤنٹ'));
    await shot('13-account-urdu');
  });
}
