import 'package:flutter/material.dart';
import '../api.dart';

class OrdersScreen extends StatelessWidget {
  const OrdersScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My orders')),
      body: FutureBuilder(
        future: Api.instance.call('GET', '/orders'),
        builder: (_, s) {
          if (s.hasError) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(friendlyError(s.error!, ur: isUrdu(context)), textAlign: TextAlign.center)));
          if (!s.hasData) return const Center(child: CircularProgressIndicator());
          final orders = (s.data as Map)['orders'] as List;
          if (orders.isEmpty) return const Center(child: Text('No orders yet'));
          return ListView(children: [for (final o in orders) ListTile(title: Text('${o['order_number']}'), subtitle: Text('${o['status']}'), trailing: Text(rs(o['grand_total'] as num)),
              onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => OrderDetailScreen(id: o['id'] as String))))]);
        },
      ),
    );
  }
}

class OrderDetailScreen extends StatelessWidget {
  const OrderDetailScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Order')),
      body: FutureBuilder(
        future: Api.instance.call('GET', '/orders/$id'),
        builder: (_, s) {
          if (s.hasError) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(friendlyError(s.error!, ur: isUrdu(context)), textAlign: TextAlign.center)));
          if (!s.hasData) return const Center(child: CircularProgressIndicator());
          final d = s.data as Map;
          return ListView(padding: const EdgeInsets.all(12), children: [
            Text('Order ${d['order']['order_number']}', style: Theme.of(context).textTheme.titleLarge),
            for (final so in d['sellerOrders'] as List)
              Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${so['store_name']} · ${so['status']}', style: const TextStyle(fontWeight: FontWeight.bold)),
                Text('Delivery: ${(so['delivery_method'] as String).replaceAll('_', ' ')}'),
                if (so['confirmationCode'] != null) ...[
                  const SizedBox(height: 6),
                  Text('Confirmation code: ${so['confirmationCode']}', style: const TextStyle(fontSize: 20, letterSpacing: 2)),
                  const Text('Share it only when you receive your parcel.'),
                ],
              ]))),
          ]);
        },
      ),
    );
  }
}
