'use strict';
const STEPS = { database: 'Starting the demo database…', 'demo-data': 'Adding test shops, products and orders…', web: 'Opening the demo website…' };
window.zbDesktop.onDemoStatus((m) => {
  if (m.step) document.getElementById('step').textContent = STEPS[m.step] || m.step;
  if (m.error) {
    document.getElementById('spin').hidden = true;
    document.getElementById('err').textContent = m.error;
    document.getElementById('actions').hidden = false;
  }
});
document.getElementById('retry').addEventListener('click', () => window.zbDesktop.startDemo());
document.getElementById('settings').addEventListener('click', () => window.zbDesktop.openSettings());
