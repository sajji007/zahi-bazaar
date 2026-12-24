'use strict';
// Shown from the first moment and whenever the internet goes away. The app itself keeps trying; nothing has to be typed or set again.
const set = (h, p, ur, btn) => { document.getElementById('h').textContent = h; document.getElementById('p').textContent = p; document.getElementById('ur').textContent = ur; document.getElementById('actions').hidden = !btn; };
if (new URLSearchParams(location.search).get('offline')) set('Internet nahi mil raha', 'WiFi ya data check karein. Net aate hi Zahi Bazaar khud khul jayega, kuch dobara set nahi karna.', 'انٹرنیٹ آتے ہی یہ خود کھل جائے گا', true);
else setTimeout(() => set('Zahi Bazaar khul raha hai', 'Internet thora slow hai, intezar karein.', 'انٹرنیٹ سست ہے، انتظار کریں', true), 12000);
document.getElementById('retry').addEventListener('click', () => window.zbDesktop.retry(''));
window.addEventListener('online', () => window.zbDesktop.retry(''));
