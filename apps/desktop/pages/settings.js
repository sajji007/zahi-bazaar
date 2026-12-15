'use strict';
const input = document.getElementById('url');
const err = document.getElementById('err');
window.zbDesktop.getServer().then((u) => { if (u) input.value = u; });
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  const r = await window.zbDesktop.saveServer(input.value);
  if (!r.ok) err.textContent = r.error;
});
document.getElementById('demo').addEventListener('click', () => window.zbDesktop.startDemo());
document.getElementById('shop').addEventListener('click', () => window.zbDesktop.startShop());
