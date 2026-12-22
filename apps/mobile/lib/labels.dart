// One wording for order states, delivery methods and times, in both languages (the same words as on the website).
const _status = <String, (String, String)>{
  'pending': ('Waiting for the shop', 'دکان کی منظوری کا انتظار'),
  'confirmed': ('Accepted by the shop', 'دکان نے قبول کر لیا'),
  'preparing': ('Being prepared', 'تیار ہو رہا ہے'),
  'ready_for_pickup': ('Ready to collect', 'تیار ہے، لے جائیں'),
  'assigned_for_delivery': ('Given to the rider', 'رائیڈر کو دے دیا'),
  'shipped': ('Sent by courier', 'کوریئر سے روانہ'),
  'out_for_delivery': ('On the way', 'راستے میں ہے'),
  'delivered': ('Delivered', 'مل گیا'),
  'completed': ('Completed', 'مکمل'),
  'cancelled': ('Cancelled', 'منسوخ'),
  'delivery_failed': ('Could not be delivered', 'ڈیلیور نہیں ہو سکا'),
  'return_requested': ('Return requested', 'واپسی کی درخواست'),
  'returned': ('Returned', 'واپس ہو گیا'),
  'refund_pending': ('Refund on its way', 'رقم واپس ہو رہی ہے'),
  'refunded': ('Refunded', 'رقم واپس کر دی'),
  'in_progress': ('In progress', 'جاری ہے'),
};
const _method = <String, (String, String)>{
  'seller_delivery': ('Home delivery', 'گھر پر ڈیلیوری'),
  'zahi_rider': ('Home delivery (Zahi rider)', 'گھر پر ڈیلیوری (زاہی رائیڈر)'),
  'courier': ('Courier', 'کوریئر'),
  'pickup': ('Collect from the shop', 'دکان سے خود لیں'),
};
String statusText(String s, bool ur) => _status[s] == null ? s.replaceAll('_', ' ') : (ur ? _status[s]!.$2 : _status[s]!.$1);
String methodText(String m, bool ur) => _method[m] == null ? m.replaceAll('_', ' ') : (ur ? _method[m]!.$2 : _method[m]!.$1);
bool isDone(String s) => const ['delivered', 'completed', 'cancelled', 'returned', 'refunded'].contains(s);
bool isStopped(String s) => const ['cancelled', 'delivery_failed', 'returned', 'refunded', 'refund_pending'].contains(s);

/// The steps on the order page and how far the order has come (-1: stopped).
(List<String>, int) orderSteps(String status, String method, bool ur) {
  final pickup = method == 'pickup';
  final steps = pickup
      ? (ur ? ['آرڈر', 'قبول', 'تیار', 'مل گیا'] : ['Ordered', 'Accepted', 'Ready', 'Collected'])
      : (ur ? ['آرڈر', 'قبول', 'تیاری', 'راستے میں', 'مل گیا'] : ['Ordered', 'Accepted', 'Preparing', 'On the way', 'Delivered']);
  final last = steps.length - 1;
  final at = <String, int>{
    'pending': 0, 'confirmed': 1, 'preparing': pickup ? 1 : 2, 'ready_for_pickup': 2, 'assigned_for_delivery': 2,
    'shipped': 3, 'out_for_delivery': 3, 'delivered': last, 'completed': last, 'return_requested': last,
  };
  return (steps, at[status] ?? -1);
}

String etaText(Map o, bool ur) {
  final m = (o['etaMinutes'] as num?)?.toInt();
  if (m != null) {
    if (m < 60) return ur ? 'تقریباً $m منٹ' : 'about $m min';
    if (m < 1440) {
      final h = (m / 30).round() / 2;
      final t = h == h.roundToDouble() ? h.toStringAsFixed(0) : '$h';
      return ur ? 'تقریباً $t گھنٹے' : 'about $t hour${h == 1 ? '' : 's'}';
    }
    final d = (m / 1440).round();
    return ur ? 'تقریباً $d دن' : 'about $d day${d == 1 ? '' : 's'}';
  }
  final d = o['etaDays'] as List?;
  return d == null ? '' : (ur ? '${d[0]} سے ${d[1]} دن' : '${d[0]}–${d[1]} days');
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _monthsUr = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'];
String dayText(String? iso, bool ur, {bool time = false}) {
  final d = iso == null ? null : DateTime.tryParse(iso)?.toLocal();
  if (d == null) return '';
  final h = d.hour % 12 == 0 ? 12 : d.hour % 12;
  final t = time ? ', $h:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'am' : 'pm'}' : '';
  return '${d.day} ${(ur ? _monthsUr : _months)[d.month - 1]}$t';
}

String whatsappLink(String phone, String text) =>
    'https://wa.me/${phone.replaceAll(RegExp(r'[^0-9]'), '').replaceFirst(RegExp(r'^0'), '92')}?text=${Uri.encodeComponent(text)}';

/// The four groups on the account page and above the list of orders: wait, way, done, back.
String orderGroup(Map o) {
  final each = [for (final s in (o['shipment_statuses'] as List?) ?? []) '$s'], s = each.isEmpty ? ['${o['status']}'] : each;
  if (s.any((x) => x == 'pending')) return 'wait';
  if (s.every((x) => const ['cancelled', 'returned'].contains(x))) return 'back';
  if (s.every((x) => const ['delivered', 'completed', 'cancelled', 'returned'].contains(x))) return 'done';
  return 'way';
}
