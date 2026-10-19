'use strict';
// Apply the preference before CSS loads, including the first frame after reload.
(() => {
  let saved;
  try { saved = localStorage.getItem('academy:theme'); } catch { /* Use the system preference. */ }
  const dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
