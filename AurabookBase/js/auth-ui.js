// Top bar: when a guest is logged in, show a round profile icon with a menu (My profile / Log out).
(function () {
  if (typeof SB === 'undefined') return;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var cacheKey = function (id) { return 'aura_avatar_' + id; };
  var getAv = function (id) { try { return sessionStorage.getItem(cacheKey(id)) || ''; } catch (e) { return ''; } };
  var setAv = function (id, v) { try { sessionStorage.setItem(cacheKey(id), v || ''); } catch (e) {} };
  var safeAv = function (v) { return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(v || '') ? v : ''; };
  var current = null;

  function paint(session) {
    current = session;
    if (!session || !session.user) return;
    var u = session.user, meta = u.user_metadata || {};
    var name = meta.name || u.email || 'Guest';
    var av = safeAv(getAv(u.id));
    var initial = esc(String(name).trim().charAt(0).toUpperCase() || '?');
    var btn = av ? '<img src="' + av + '" alt="">' : initial;
    [].forEach.call(document.querySelectorAll('.auth_slot'), function (slot) {
      if (slot.tagName === 'LI') {
        slot.innerHTML = '<a class="nav-link" href="my-bookings.html">My bookings</a><a class="nav-link" href="profile.html">My profile</a><a class="nav-link login_link" href="#" data-logout>Log out</a>';
      } else {
        slot.innerHTML = '<span class="av_wrap"><button type="button" class="av_btn" aria-haspopup="true" aria-expanded="false" aria-label="Account menu" title="' + esc(name) + '">' + btn + '</button>' +
          '<div class="av_menu" hidden><div class="av_who"><strong>' + esc(name) + '</strong><span>' + esc(u.email || '') + '</span></div>' +
          '<a href="my-bookings.html">My bookings</a><a href="profile.html">My profile</a><a href="#" data-logout>Log out</a></div></span>';
      }
    });
  }

  // Load the saved profile photo from the database once, then repaint with it.
  function loadAvatar(session) {
    if (!session || !session.user) return;
    SB.from('profiles').select('avatar').eq('id', session.user.id).maybeSingle().then(function (r) {
      var v = r && r.data && r.data.avatar;
      if (v !== undefined && v !== null && v !== getAv(session.user.id)) { setAv(session.user.id, v); paint(current || session); }
    }, function () {});
  }

  sessionReady.then(function (s) { paint(s); loadAvatar(s); });
  SB.auth.onAuthStateChange(function (event, session) { paint(session); });

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var logout = t.closest('[data-logout]');
    if (logout) {
      e.preventDefault();
      hardSignOut().then(function () { location.href = 'index.html'; });
      return;
    }
    var btn = t.closest('.av_btn');
    [].forEach.call(document.querySelectorAll('.av_menu'), function (m) {
      var mine = btn && m.parentNode.contains(btn);
      m.hidden = mine ? !m.hidden : true;
      var b = m.parentNode.querySelector('.av_btn'); if (b) b.setAttribute('aria-expanded', String(!m.hidden));
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    [].forEach.call(document.querySelectorAll('.av_menu'), function (m) { m.hidden = true; });
  });
})();
