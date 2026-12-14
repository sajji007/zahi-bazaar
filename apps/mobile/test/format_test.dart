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
}
