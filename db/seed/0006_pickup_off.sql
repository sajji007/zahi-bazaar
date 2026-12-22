-- Owner's decision (22 Dec 2026): customers do not collect from the shop for now; every order is delivered.
-- It is a normal switch: Admin → On/Off switches → "Store Pickup" turns it on again at any time. Open pickup orders are not touched.
UPDATE feature_flags SET enabled = false, updated_at = now() WHERE key = 'store_pickup';
