'use strict';
const $ = (id) => document.getElementById(id);
$('open').addEventListener('change', () => { $('areas').disabled = !$('open').checked; });
$('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('err').textContent = '';
  if ($('pw').value !== $('pw2').value) { $('err').textContent = 'The two passwords are not the same.'; return; }
  if (!$('phone').value.trim() && !$('email').value.trim()) { $('err').textContent = 'Please enter your mobile number (or an email).'; return; }
  $('go').disabled = true;
  const r = await window.zbDesktop.createAdmin({ name: $('name').value, phone: $('phone').value, email: $('email').value,
    password: $('pw').value, openCity: $('open').checked, areas: $('areas').value });
  $('pw').value = ''; $('pw2').value = '';
  $('go').disabled = false;
  if (!r.ok) { $('err').textContent = r.error || 'Could not create the account.'; return; }
  location.href = 'phones.html';
});
