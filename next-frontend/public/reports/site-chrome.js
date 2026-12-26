/* Header menu, theme switch and signed-in links for the standalone report pages. */
(function () {
  var root = document.documentElement;
  var header = document.querySelector('[data-site-header]');
  if (!header) return;

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  // Signed-in visitors get Home, My Trips and Profile, as in the site header
  if (read('token')) {
    document.querySelectorAll('[data-signed-in]').forEach(function (el) { el.hidden = false; });
    document.querySelectorAll('[data-signed-out]').forEach(function (el) { el.hidden = true; });
  }

  // More menu
  var button = header.querySelector('[data-more-button]');
  var menu = document.getElementById('site-more-menu');
  function setMenu(open) {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }
  button.addEventListener('click', function () { setMenu(menu.hidden); });
  document.addEventListener('click', function (event) {
    if (!event.target.closest('.site-more')) setMenu(false);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || menu.hidden) return;
    setMenu(false);
    button.focus();
  });

  // Theme, saved the way the site saves it (context/ThemeContext.jsx, lib/themeCookie.js)
  var choices = header.querySelectorAll('[data-theme-choice]');
  function saved() {
    var theme = read('theme');
    return theme === 'light' || theme === 'dark' ? theme : 'system';
  }
  function show() {
    var theme = saved();
    choices.forEach(function (choice) {
      choice.setAttribute('aria-checked', String(choice.dataset.themeChoice === theme));
    });
  }
  choices.forEach(function (choice) {
    choice.addEventListener('click', function () {
      var theme = choice.dataset.themeChoice;
      try { localStorage.setItem('theme', theme); } catch (e) { return; }
      var secure = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = 'theme=' + theme + '; path=/; max-age=31536000; SameSite=Lax' + secure;
      show();
      var dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      // The charts pick their colors when the page loads, so a real change loads it again
      if (dark !== root.classList.contains('dark-mode')) location.reload();
    });
  });
  show();

  // Rows that swipe fade at the edge while more is hidden (the same as hooks/useSwipeHint.js)
  document.querySelectorAll('.qp-chips, .cal-grid-wrap').forEach(function (row) {
    function update() {
      row.toggleAttribute('data-more', row.scrollWidth - row.clientWidth - row.scrollLeft > 8);
    }
    row.addEventListener('scroll', update, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(update).observe(row);
    update();
  });

  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();
