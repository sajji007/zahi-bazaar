import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:zahi_bazaar/api.dart';
import 'package:zahi_bazaar/demo.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await Demo.instance.load();
    await Demo.instance.reset();
    await Demo.instance.setOn(true);
  });

  test('phone numbers are read the way people type them', () {
    expect(Demo.normalizePhone('03000000001'), '+923000000001');
    expect(Demo.normalizePhone('+92 300 0000001'), '+923000000001');
    expect(Demo.normalizePhone('3000000001'), '+923000000001');
  });

  test('demo browsing works without a server', () async {
    final cities = (await Api.instance.call('GET', '/cities'))['cities'] as List;
    final kpt = cities.firstWhere((c) => c['slug'] == 'khairpur-tamewali');
    await Api.instance.setCity('khairpur-tamewali', kpt['id'] as String);
    final home = await Api.instance.call('GET', '/home');
    expect(home['comingSoon'], isFalse);
    final all = (await Api.instance.call('GET', '/search?q='))['items'] as List;
    expect(all.length, 20);
    final sugar = (await Api.instance.call('GET', '/search?q=sugar'))['items'] as List;
    expect(sugar, isNotEmpty);
    final p = await Api.instance.call('GET', '/products/${sugar.first['slug']}');
    expect((p['deliveryOptions'] as List).map((o) => o['method']), contains('seller_delivery'));
    await expectLater(Api.instance.call('GET', '/products/not-a-product'), throwsA(isA<ApiException>()));
  });

  test('demo customer can log in, see orders, and place a new order', () async {
    await expectLater(Api.instance.call('POST', '/auth/login', body: {'identifier': '03001234567', 'password': 'x'}), throwsA(isA<ApiException>()));
    final t = await Api.instance.call('POST', '/auth/login', body: {'identifier': '03000000001', 'password': 'anything'});
    expect(t['accessToken'], startsWith('demo-'));
    final before = (await Api.instance.call('GET', '/orders'))['orders'] as List;
    expect(before, isNotEmpty);
    final detail = await Api.instance.call('GET', '/orders/${before.first['id']}');
    expect(detail['sellerOrders'], isNotEmpty);

    final items = (await Api.instance.call('GET', '/search?q=sugar'))['items'] as List;
    final p = await Api.instance.call('GET', '/products/${items.first['slug']}');
    final v = (p['variants'] as List).first;
    final address = ((await Api.instance.call('GET', '/me/addresses'))['addresses'] as List).first;
    final body = {'items': [{'variantId': v['id'], 'qty': 2, 'method': 'seller_delivery'}], 'paymentMethod': 'cod', 'addressId': address['id']};
    final q = (await Api.instance.call('POST', '/checkout/quote', body: body))['quote'];
    final unit = (v['sale_price'] ?? v['price']) as num;
    expect(q['grandTotal'], unit * 2 + 10000);
    final placed = await Api.instance.call('POST', '/checkout/place', body: body);
    expect(placed['orderNumber'], startsWith('DEMO-'));
    final after = (await Api.instance.call('GET', '/orders'))['orders'] as List;
    expect(after.length, before.length + 1);
    final mine = await Api.instance.call('GET', '/orders/${placed['orderId']}');
    expect((mine['sellerOrders'] as List).first['confirmationCode'], isNotNull);
  });

  test('more than the stock cannot be ordered', () async {
    final items = (await Api.instance.call('GET', '/search?q='))['items'] as List;
    final p = await Api.instance.call('GET', '/products/${items.first['slug']}');
    final v = (p['variants'] as List).first;
    final body = {'items': [{'variantId': v['id'], 'qty': (v['available'] as num) + 1, 'method': 'pickup'}], 'paymentMethod': 'pay_at_pickup',
      'guest': {'name': 'Test', 'phone': '03001112223', 'line1': 'Main Bazaar'}};
    await expectLater(Api.instance.call('POST', '/checkout/quote', body: body), throwsA(isA<ApiException>()));
  });

  test('shop server address is read the way people type it', () {
    expect(cleanServerAddress('192.168.1.5'), 'http://192.168.1.5:47810');
    expect(cleanServerAddress(' 192.168.1.5:47810/ '), 'http://192.168.1.5:47810');
    expect(cleanServerAddress('http://10.0.0.7:8080'), 'http://10.0.0.7:8080');
    expect(cleanServerAddress('172.20.1.2'), 'http://172.20.1.2:47810');
    // Plain http only inside the home or shop network.
    expect(cleanServerAddress('8.8.8.8'), isNull);
    expect(cleanServerAddress('http://example.com'), isNull);
    expect(cleanServerAddress(''), isNull);
    expect(isPrivateHost('192.168.0.1'), isTrue);
    expect(isPrivateHost('172.32.0.1'), isFalse);
    expect(isPrivateHost('999.1.1.1'), isFalse);
  });
}
