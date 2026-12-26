-- The owner (26 Dec 2026): this is a pilot; shops are not asked for a tax number now. The one switch brings the whole tax part back when it is needed.
UPDATE feature_flags SET description = 'Shops are asked for their tax number (NTN), a new shop needs it, and the monthly tax list is shown', name_en = 'Tax part (NTN)', name_ur = 'ٹیکس کا حصہ' WHERE key = 'require_ntn';
UPDATE legal_pages SET version = version + 1, updated_at = now(),
 body_en = replace(body_en, 'gives its true NTN (and STRN if it has one).', 'gives its true NTN (and STRN if it has one) when Zahi Bazaar asks for it.'),
 body_ur = replace(body_ur, 'اور اپنا درست این ٹی این (اور ہو تو ایس ٹی آر این) دے گی۔', 'اور جب زاہی بازار مانگے تو اپنا درست این ٹی این (اور ہو تو ایس ٹی آر این) دے گی۔')
 WHERE slug = 'seller-agreement' AND is_draft_template AND body_en LIKE '%gives its true NTN (and STRN if it has one).%';
