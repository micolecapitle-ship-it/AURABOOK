const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(m, ms = 6000) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', ms); }

// Show/hide toggle for every password field, including ones drawn later by renderAccount() or the profile page.
(function () {
  function addToggle(inp) {
    if (inp.dataset.pwToggle) return;
    inp.dataset.pwToggle = '1';
    const wrap = document.createElement('span'); wrap.className = 'pw-wrap';
    inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pw-toggle'; b.setAttribute('aria-label', 'Show password'); b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<i class="fa fa-eye" aria-hidden="true"></i>';
    b.addEventListener('click', function () {
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); b.setAttribute('aria-pressed', String(show));
      b.firstChild.className = 'fa ' + (show ? 'fa-eye-slash' : 'fa-eye');
      inp.focus();
    });
    wrap.appendChild(b);
  }
  function scan() { document.querySelectorAll('input[type="password"]:not([data-pw-toggle])').forEach(addToggle); }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
