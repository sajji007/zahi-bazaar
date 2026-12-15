'use strict';
const failed = new URLSearchParams(location.search).get('url') || '';
document.getElementById('retry').addEventListener('click', () => window.zbDesktop.retry(failed));
document.getElementById('settings').addEventListener('click', () => window.zbDesktop.openSettings());
document.getElementById('demo').addEventListener('click', () => window.zbDesktop.startDemo());
