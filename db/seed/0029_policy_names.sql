-- Terms, Privacy and the shop agreement name only Zahi Bazaar (owner's choice, 30 Dec 2026). Agreements signed before keep their own copy.
UPDATE legal_pages SET
  body_en = replace(replace(replace(body_en, 'Zahi Bazaar is a marketplace by Zahi Tech.', 'Zahi Bazaar is an online marketplace.'), ', by Zahi Tech, ', ', '), 'write to Zahi Tech at', 'write to Zahi Bazaar at'),
  body_ur = replace(replace(replace(body_ur, 'زاہی بازار زاہی ٹیک کا بازار ہے', 'زاہی بازار ایک آن لائن بازار ہے'), '، زاہی ٹیک، ', '، '), 'تو زاہی ٹیک کو لکھیں', 'تو زاہی بازار کو لکھیں'),
  version = version + 1, updated_at = now()
 WHERE slug IN ('terms', 'privacy') AND (body_en LIKE '%Zahi Tech%' OR body_ur LIKE '%زاہی ٹیک%');
UPDATE setting_definitions SET default_value = '"Zahi Bazaar"' WHERE key = 'legal.operator_name' AND default_value = '"Zahi Tech (Zahi Bazaar)"';
-- The public address is zahibazaar@gmail.com (made by the owner, 30 Dec 2026).
UPDATE legal_pages SET body_en = replace(body_en, 'zahitech.official@gmail.com', 'zahibazaar@gmail.com'), body_ur = replace(body_ur, 'zahitech.official@gmail.com', 'zahibazaar@gmail.com'), updated_at = now()
 WHERE body_en LIKE '%zahitech.official@gmail.com%' OR body_ur LIKE '%zahitech.official@gmail.com%';
