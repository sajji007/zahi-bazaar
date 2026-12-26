-- The privacy page with a contact address, as the Play Store asks. The email is needed for an account, so "if you give it" goes.
-- Done once, and only while the page is still a draft: a text that the owner has changed and approved is never touched.
UPDATE legal_pages SET
  body_en = rtrim(replace(body_en, 'Your name, mobile number and, if you give it, your email.', 'Your name, mobile number and email.'), E'\n') || '

How we protect it
Everything between your phone or browser and us travels encrypted (https). Only people who need your information for their work can open it.

Contact us
Questions about this policy or your information, or a request to delete it: write to Zahi Tech at zahitech.official@gmail.com
',
  body_ur = rtrim(replace(body_ur, 'آپ کا نام، موبائل نمبر، اور اگر آپ دیں تو ای میل۔', 'آپ کا نام، موبائل نمبر اور ای میل۔'), E'\n') || '

حفاظت
آپ کے فون یا براؤزر اور ہمارے درمیان ہر چیز محفوظ طریقے (https) سے آتی جاتی ہے۔ آپ کی معلومات صرف وہ لوگ کھول سکتے ہیں جنہیں کام کے لیے ضرورت ہو۔

ہم سے رابطہ
اس پالیسی یا اپنی معلومات کے بارے میں سوال ہو، یا انہیں حذف کروانا ہو تو زاہی ٹیک کو لکھیں: zahitech.official@gmail.com
',
  is_draft_template = false, version = version + 1, updated_at = now()
 WHERE slug = 'privacy' AND is_draft_template AND body_en NOT LIKE '%zahitech.official@gmail.com%';
