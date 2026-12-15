import 'package:flutter_test/flutter_test.dart';
import 'package:zahi_bazaar/api.dart';

void main() {
  test('formats paisa as rupees', () {
    expect(rs(150000), 'Rs 1,500');
    expect(rs(99), 'Rs 0.99');
  });
  test('idempotency keys are unique', () {
    expect(newIdempotencyKey() == newIdempotencyKey(), isFalse);
  });
  test('network trouble shows a friendly message, not exception text', () {
    final e = ApiException(0, 'offline', 'Could not reach the Zahi Bazaar server');
    expect(friendlyError(e, ur: false), contains('Check your internet'));
    expect(friendlyError(e, ur: true), contains('انٹرنیٹ'));
    expect(friendlyError(ApiException(409, 'out_of_stock', 'Only 2 left'), ur: false), 'Only 2 left');
    expect(friendlyError(StateError('boom'), ur: false), isNot(contains('boom')));
  });
}
