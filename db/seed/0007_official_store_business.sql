-- Accounts, permissions and the first warehouse for the Official Store's own business.
INSERT INTO financial_accounts (code, name, type, owner_type) VALUES
 ('platform:fee_revenue','Fees charged to shops','revenue','platform'),
 ('official:sales','Official Store sales','revenue','platform'),
 ('official:delivery_income','Official Store delivery charges','revenue','platform'),
 ('official:discounts','Official Store discounts given','expense','platform'),
 ('official:refunds','Official Store refunds','expense','platform'),
 ('official:cogs','Official Store cost of goods sold','expense','platform'),
 ('official:operating_expenses','Official Store running expenses','expense','platform'),
 ('official:stock_loss','Official Store damaged or missing stock','expense','platform'),
 ('official:inventory','Official Store stock at cost','asset','platform'),
 ('official:opening_stock','Official Store stock found or brought in','equity','platform'),
 ('official:cash','Official Store cash box and own bank','asset','platform'),
 ('official:marketplace_commission','Commission the Official Store pays to the marketplace','expense','platform'),
 ('official:tax_payable','Sales tax collected by the Official Store','liability','platform')
ON CONFLICT (code) DO NOTHING;
INSERT INTO permissions (code, description) VALUES
 ('official_store.stock','Official Store suppliers, warehouses, purchase orders and stock'),
 ('official_store.finance','Official Store profit, supplier payments and expenses')
ON CONFLICT (code) DO NOTHING;
INSERT INTO role_permissions (role_code, permission_code) VALUES
 ('super_admin','official_store.stock'),('super_admin','official_store.finance'),('finance','official_store.finance')
ON CONFLICT DO NOTHING;
INSERT INTO warehouses (id, name, is_default) VALUES ('a0000000-0000-4000-8000-000000000010','Main store room',true) ON CONFLICT DO NOTHING;
-- stock the Official Store already has goes to the main store room; its cost is not known yet, so it starts at zero cost
INSERT INTO warehouse_stock (warehouse_id, variant_id, qty)
  SELECT 'a0000000-0000-4000-8000-000000000010', v.id, i.on_hand FROM product_variants v JOIN products p ON p.id = v.product_id
    JOIN sellers s ON s.id = p.seller_id JOIN inventory i ON i.variant_id = v.id WHERE s.is_platform_owned AND i.on_hand > 0
ON CONFLICT DO NOTHING;
INSERT INTO variant_costs (variant_id, qty, total_value)
  SELECT v.id, i.on_hand, 0 FROM product_variants v JOIN products p ON p.id = v.product_id
    JOIN sellers s ON s.id = p.seller_id JOIN inventory i ON i.variant_id = v.id WHERE s.is_platform_owned
ON CONFLICT DO NOTHING;
