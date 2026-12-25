// The newest version of each Android app. Every app asks once in a while and offers the update; raise the number in the same
// change that raises versionCode in the app (a test compares them). When an app is on the Play Store, put its Play link here.
const FILES = 'https://github.com/sajji007/zahi-bazaar/releases/download/app-preview/';
export const APPS = {
  customer: { code: 19, name: '1.7.0', url: `${FILES}zahi-bazaar-app.apk` },
  admin: { code: 2, name: '1.1.0', url: `${FILES}Zahi-Bazaar-Admin.apk` },
  seller: { code: 1, name: '1.0.0', url: `${FILES}Zahi-Bazaar-Seller.apk` },
  rider: { code: 1, name: '1.0.0', url: `${FILES}Zahi-Rider.apk` },
} as const;
