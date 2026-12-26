# Google login and codes by email: what the owner sets up once

Everything is built. Nothing is shown to people until the keys are on the server. The keys go only into GitHub (Settings > Secrets and variables > Actions), never into a chat or a file, and take effect with the next deployment (staging.yml).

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
