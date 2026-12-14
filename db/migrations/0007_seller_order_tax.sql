-- Migration 0007: keep tax per seller order so ledger postings balance when tax is configured
ALTER TABLE seller_orders ADD COLUMN tax_amount bigint NOT NULL DEFAULT 0 CHECK (tax_amount >= 0);
