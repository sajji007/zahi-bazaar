# Zahi Bazaar brand assets

- `source/zahi-bazaar-logo-original.png` — **master asset**: the official ZB logo exactly as approved by Zahi Tech (1254×1254). Never edit it.
- `generated/` — variants made by `scripts/make_logo_assets.py` (no redesign: only the outer white background and the white inside the wheels are made transparent, then the logo is cropped, padded and resized; the white ZB lettering is kept).
  - `zahi-bazaar-logo-transparent.png`, `-square-1024.png`, `-512.webp`, `-256.png`, `-128.png`
  - `web/` favicon.ico (16/32/48), favicon-16/32, apple-touch-icon 180, PWA icon 192/512, maskable 512, header logo
  - `android/` legacy launcher `ic_launcher.png` (48–192), adaptive `ic_launcher_foreground.png`, Android 12+ `drawable-*/splash_icon.png`, Play Store icon 512×512, splash logos
- `android-res/` — adaptive icon XML (white background), colours, Android 12+ splash theme. Copied into the Flutter app's `android/app/src/main/res`.

Regenerate: `python3 -I scripts/make_logo_assets.py brand/source/zahi-bazaar-logo-original.png brand/generated`
Preview masks: `python3 -I scripts/preview_icon_masks.py brand/generated /tmp/preview.png`

Note: at 16×16 px the ZB letters are only a few pixels tall; the logo is not altered to compensate (the 32×32 and larger icons show them clearly).
