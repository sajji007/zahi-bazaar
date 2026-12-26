# Google login and codes by email: what the owner sets up once

Everything is built. Nothing is shown to people until the keys are on the server. **The easy way: Admin > Settings > Email aur Google.** The keys are written there, tried out and switched on at once; they are kept encrypted, are never shown again, are not in the backups (write them again after a restore) and only a Super Admin can reach them. The GitHub way below still works and is used only while nothing is saved in Admin.

## Log in with Google (free)
1. console.cloud.google.com, new project "Zahi Bazaar". Google Auth Platform > Branding: name Zahi Bazaar, support email, domain `zahi.pk`, privacy page `https://zahi.pk/legal/privacy`.
2. Audience: External, then Publish app (In production). Only name, email and profile are asked for.
3. Clients > Create client > Web application. Authorised redirect URI, exactly: `https://zahi.pk/login/google`
4. GitHub: **variable** `GOOGLE_CLIENT_ID`, **secret** `GOOGLE_CLIENT_SECRET` (Google shows the secret once).

One web client serves the website and the Android app: the app opens the phone's browser and gets a one-time code back (`zahibazaar://login`), so no signing-key fingerprint has to be registered. The seller, rider and admin apps do not offer the button,
because Google refuses its login inside such apps; their people use email or number and password. Staff never come in through Google.

## Codes by email (forgotten password, confirming an address)
1. An account at Brevo (or Resend), sender `no-reply@zahi.pk`, and the DNS records it asks for at Cloudflare.
2. GitHub: **secret** `EMAIL_API_KEY`, **variables** `EMAIL_FROM` = `Zahi Bazaar <no-reply@zahi.pk>` and `EMAIL_PROVIDER` = `brevo` or `resend`.
