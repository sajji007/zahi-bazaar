# Shop server on your own computer (WiFi)

Run Zahi Bazaar with **real data** on your own Windows computer, with no hosting, no domain and no payment.
Phones on the **same WiFi** open the website or the Android app through the computer's WiFi address. Nothing is put on
the internet: people outside your WiFi cannot reach it.

## Start it
1. Open **Zahi Bazaar Admin** on the computer and choose **Shop server (real data on this computer)**
   (menu Zahi Bazaar → **Shop server** later).
2. First start only: Windows Firewall asks whether "Zahi Bazaar Admin" may use the network.
   - Tick **Private networks** and click **Allow access**. (Leave *Public networks* unticked.)
   - If you clicked Cancel: Start → type **Allow an app through Windows Firewall** → **Change settings** →
     find **Zahi Bazaar Admin** → tick **Private** → OK.
   - Your WiFi must be set to *Private*: Settings → Network & internet → WiFi → your network → **Private network**.
3. First start only: **create the first Super Admin** (your name, mobile number, a strong password of 10+ characters).
   Tick **Open Khairpur Tamewali for orders** and check the delivery areas (one per line).
4. Sign in to Super Admin and set up the authenticator: scan the **QR code** on the screen with Google Authenticator or
   Microsoft Authenticator, then type the 6-digit code.
5. The **Phones on WiFi** page (Ctrl+5) shows the address, for example `http://192.168.1.5:47810`, and a QR code.

## Phones
- **Android app:** Account → **Shop server (WiFi)** → type the address → **Connect**. A blue strip shows
  "SHOP SERVER (WiFi)". To go back: Account → Shop server → **Use the online server instead**.
- **Any phone browser (Chrome):** scan the QR code or type the address.
- **Sellers:** register as a seller on the website from their phone; you approve them in Super Admin → Sellers.
  They add products with photos from Seller Center; you approve products in Super Admin → Products.

## Where the data is
- Database and photos: `%APPDATA%\Zahi Bazaar Admin\shop-data` (menu → **Open the shop data folder**).
- **Back up** that folder (copy it while the app is closed) to a USB drive or another computer, regularly.
- The demo (`demo-data`) is separate and never mixes with the shop data.

## Limits
- Works only while the computer is on and the app is open, and only on the same WiFi. For customers outside the shop,
  use the cloud staging/production setup (docs/STAGING_SETUP.md).
- Plain `http` on the WiFi (no padlock). The Android **test (debug) APK** allows this; the release APK stays HTTPS-only.
- Product photos are kept on the computer (no Cloudflare R2 needed).
- No SMS/OTP, no online payments: Cash on Delivery and Pickup only, as in the main build.
- If the computer's WiFi address changes (new router, DHCP), open Phones on WiFi again and reconnect the phones.
  You can fix the address in the router (DHCP reservation) if it changes often.
- Ports used: 47810 (shared on WiFi), 47811–47813 (this computer only).
