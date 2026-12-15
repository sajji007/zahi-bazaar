'use strict';
const $ = (id) => document.getElementById(id);
let url = '';
async function load() {
  const s = await window.zbDesktop.shopStatus();
  if (!s.ok) { $('addr').textContent = 'The shop server is not running.'; return; }
  const [first, ...rest] = s.addresses || [];
  url = first ? `http://${first}:${s.port}` : '';
  $('addr').textContent = url || 'No WiFi address';
  $('qr').hidden = !first; $('noip').hidden = !!first;
  if (first) $('qr').src = s.qr[first];
  $('more').textContent = rest.length ? `Other addresses of this computer: ${rest.map((a) => `http://${a}:${s.port}`).join(', ')}` : '';
  const c = s.counts || {};
  $('counts').textContent = `On this server now: ${Math.max(0, (c.sellers || 1) - 1)} shops (plus the Official Store), ${c.products || 0} products, ${c.orders || 0} orders, ${c.users || 0} accounts.`;
}
$('copy').addEventListener('click', () => { if (url) window.zbDesktop.copy(url + '/'); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy'; }, 1500); });
$('refresh').addEventListener('click', load);
$('admin').addEventListener('click', () => window.zbDesktop.open('/admin'));
$('site').addEventListener('click', () => window.zbDesktop.open('/'));
$('seller').addEventListener('click', () => window.zbDesktop.open('/seller'));
$('data').addEventListener('click', () => window.zbDesktop.openDataFolder());
load();
