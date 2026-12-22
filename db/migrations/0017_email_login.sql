-- Email login: a code proves that an email address belongs to the account (sign-up, adding or changing the email).
ALTER TABLE otp_challenges DROP CONSTRAINT IF EXISTS otp_challenges_purpose_check;
ALTER TABLE otp_challenges ADD CONSTRAINT otp_challenges_purpose_check CHECK (purpose IN ('register','login','password_reset','delivery','pickup','verify_email'));
