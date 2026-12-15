'use strict';
const shop = new URLSearchParams(location.search).get('mode') === 'shop';
const T = shop
  ? { h: 'Starting the shop server…', p: 'Zahi Bazaar is starting on this computer with your own data. The first start takes about a minute.', ur: 'دکان کا سرور شروع ہو رہا ہے۔' }
  : { h: 'Starting the demo…', p: 'The first start sets up the test shops and products on this computer. This can take a minute; later starts are quicker.', ur: 'ڈیمو شروع ہو رہا ہے۔ پہلی بار ایک منٹ لگ سکتا ہے۔' };
document.getElementById('h').textContent = T.h;
document.getElementById('p').textContent = T.p;
document.getElementById('ur').textContent = T.ur;
const STEPS = { database: shop ? 'Starting the database…' : 'Starting the demo database…', 'demo-data': 'Adding test shops, products, pictures and orders…', web: 'Starting the website…' };
window.zbDesktop.onDemoStatus((m) => {
  if (m.step) document.getElementById('step').textContent = STEPS[m.step] || m.step;
  if (m.error) {
    document.getElementById('spin').hidden = true;
    document.getElementById('err').textContent = m.error;
    document.getElementById('actions').hidden = false;
  }
});
document.getElementById('retry').addEventListener('click', () => window.zbDesktop.retryLocal());
document.getElementById('settings').addEventListener('click', () => window.zbDesktop.openSettings());
