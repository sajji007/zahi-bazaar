-- Migration 0006: platform settings (key/value, editable in Super Admin)
CREATE TABLE platform_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  description text,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO platform_settings (key, value, description) VALUES
 ('rider_delivery_charge', '15000', 'Zahi rider delivery charge in paisa (PKR 150)'),
 ('rider_delivery_minutes', '90', 'Estimated Zahi rider delivery time in minutes'),
 ('reservation_minutes', '2880', 'Minutes a pending (unconfirmed) order keeps its stock reserved'),
 ('pickup_expiry_hours', '72', 'Hours a ready-for-pickup order waits before it expires'),
 ('max_failed_cod_before_flag', '3', 'Failed COD deliveries per phone before a fraud flag'),
 ('max_orders_per_hour_per_user', '10', 'Orders per hour per customer before a fraud flag'),
 ('support_whatsapp', 'null', 'WhatsApp support link (configurable)'),
 ('tax_bps', '0', 'Sales tax in basis points applied at checkout (0 = none; confirm with tax adviser)')
ON CONFLICT (key) DO NOTHING;
