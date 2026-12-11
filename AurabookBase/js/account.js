const A = { mode: new URLSearchParams(location.search).get('mode') === 'register' ? 'register' : 'login', sentTo: null, resetTo: null, recovered: false, busy: false };
const nextPage = (() => { const n = new URLSearchParams(location.search).get('next') || ''; return /^[a-z-]+\.html$/.test(n) ? n : 'index.html'; })();
const tk = { em: 0, ph: 0 };
const optVal = id => { const e = $('#' + id); return e ? e.value : ''; };

function renderAccount() {
  const u = currentUser(), title = $('#login-title');
  if (u) {
    title.textContent = 'My Account';
    $('#app').innerHTML = `<div class="card"><h2>You are logged in</h2><p>Signed in as <strong>${esc(u.name || u.email)}</strong> (${esc(u.email)}).</p>
      <div class="row" style="margin-top:14px"><a class="btn" href="${nextPage}">Continue</a><a class="btn ghost" href="profile.html">My profile</a><button class="ghost" onclick="accountLogout()">Log out</button></div></div>`;
    return;
  }
  const errBox = '<div class="err" id="formerr" role="alert" style="display:none"></div>';
  let body;
  if (A.sentTo) {
    title.textContent = 'Verify your email';
    body = `<h2>Enter your 6-digit code</h2><p class="mute">We emailed a 6-digit code to <strong>${esc(A.sentTo)}</strong>. It can take a minute to arrive. Check your spam folder too.</p>
      <label for="code">Verification code</label><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="123456" style="letter-spacing:6px;font-size:22px;text-align:center">
      <div class="row" style="margin-top:14px"><button onclick="verify()">Verify</button><button class="ghost" onclick="resend()">Resend code</button><button class="ghost" onclick="A.sentTo=null;A.mode='login';renderAccount()">Back</button></div>${errBox}`;
  } else if (A.mode === 'forgot' && !A.resetTo) {
    title.textContent = 'Forgot password';
    body = `<h2>Reset your password</h2><p class="mute">Enter the email you signed up with. We will email you a 6-digit code.</p>
      <label for="em">Email</label><input id="em" type="email" autocomplete="username" oninput="setFe('em','');showErr('')"><div class="fe" id="fe-em"></div>
      <div class="row" style="margin-top:14px"><button onclick="sendReset()">Send code</button><button class="ghost" onclick="A.mode='login';renderAccount()">Back to log in</button></div>${errBox}`;
  } else if (A.mode === 'forgot') {
    title.textContent = 'Reset password';
    body = `<h2>Enter your code and a new password</h2><p class="mute">If an account exists for <strong>${esc(A.resetTo)}</strong>, we emailed it a 6-digit code. It can take a minute to arrive. Check your spam folder too.</p>
      <label for="code">Verification code</label><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="123456" style="letter-spacing:6px;font-size:22px;text-align:center">
      <label for="pw">New password</label><input id="pw" type="password" autocomplete="new-password" oninput="vPw()"><div class="fe" id="fe-pw"></div>
      <p class="mute" style="margin:4px 0 0">At least 8 characters with a letter and a number. Avoid common passwords.</p>
      <label for="pw2">Confirm new password</label><input id="pw2" type="password" autocomplete="new-password" oninput="vPw2()"><div class="fe" id="fe-pw2"></div>
      <div class="row" style="margin-top:14px"><button onclick="doReset()">Reset password</button><button class="ghost" onclick="sendReset(true)">Resend code</button><button class="ghost" onclick="A.resetTo=null;A.recovered=false;renderAccount()">Back</button></div>${errBox}`;
  } else if (A.mode === 'register') {
    title.textContent = 'Create account';
    body = `<h2>Create your account</h2>
      <label for="fn">First name</label><input id="fn" autocomplete="given-name" maxlength="26" oninput="vFirst()"><div class="fe" id="fe-fn"></div>
      <label for="mn">Middle name <span class="mute">(optional)</span></label><input id="mn" autocomplete="additional-name" maxlength="26" oninput="vMid()"><div class="fe" id="fe-mn"></div>
      <label for="ln">Last name</label><input id="ln" autocomplete="family-name" maxlength="26" oninput="vLast()"><div class="fe" id="fe-ln"></div>
      <label for="em">Email</label><input id="em" type="email" autocomplete="email" onblur="vEmail()" oninput="setFe('em','')"><div class="fe" id="fe-em"></div>
      <label for="ph">Phone number</label><input id="ph" type="tel" autocomplete="tel" placeholder="09171234567" onblur="vPhone()" oninput="setFe('ph','')"><div class="fe" id="fe-ph"></div>
      <label for="pw">Password</label><input id="pw" type="password" autocomplete="new-password" oninput="vPw()"><div class="fe" id="fe-pw"></div>
      <p class="mute" style="margin:4px 0 0">At least 8 characters with a letter and a number. Avoid common passwords.</p>
      <label for="pw2">Confirm password</label><input id="pw2" type="password" autocomplete="new-password" oninput="vPw2()"><div class="fe" id="fe-pw2"></div>
      <label class="chk" for="agree" style="align-items:flex-start;margin-top:16px"><input type="checkbox" id="agree" onchange="vAgree()"><span>I have read and agree to the <a href="terms.html" target="_blank" rel="noopener">Terms &amp; Conditions</a> and the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>. I consent to Aura Book Hotel Services collecting and using my personal information to manage my account and bookings, as described there (Data Privacy Act of 2012).</span></label><div class="fe" id="fe-agree"></div>
      <div class="row" style="margin-top:14px"><button onclick="register()">Create account</button></div>${errBox}
      <p class="mute" style="margin-top:14px">Already have an account? <a href="#" onclick="A.mode='login';renderAccount();return false">Log in</a></p>`;
  } else {
    title.textContent = 'Log in';
    body = `<h2>Welcome back</h2><label for="em">Email</label><input id="em" type="email" autocomplete="username" oninput="setFe('em','');showErr('')"><div class="fe" id="fe-em"></div>
      <label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" oninput="setFe('pw','');showErr('')"><div class="fe" id="fe-pw"></div>
      <p class="mute" style="margin:6px 0 0"><a href="#" onclick="A.mode='forgot';A.resetTo=null;A.recovered=false;renderAccount();return false">Forgot password?</a></p>
      <div class="row" style="margin-top:14px"><button onclick="login()">Log in</button></div>${errBox}
      <p class="mute" style="margin-top:14px">New here? <a href="#" onclick="A.mode='register';renderAccount();return false">Create an account</a></p>`;
  }
  $('#app').innerHTML = `<div class="card" style="max-width:520px;margin-left:auto;margin-right:auto">${body}</div>`;
  const first = document.querySelector('#app input'); if (first) first.focus();
}

// ---- live checks (red text under each field) ----
// The name is typed as first, middle (optional) and last name, and saved as one full name ("First Middle Last").
const NAME_OK = /^[\p{L}][\p{L} .'\u2019-]*$/u;
const namePart = id => optVal(id).trim().replace(/\s+/g, ' ');
const nameProblem = (v, required, what) => !v ? (required ? 'Enter your ' + what + '.' : '') : v.length > 26 ? 'That is too long.' : !NAME_OK.test(v) ? 'Use letters only (spaces, hyphens and apostrophes are fine).' : '';
const vFirst = () => setFe('fn', nameProblem(namePart('fn'), true, 'first name'));
const vMid = () => setFe('mn', nameProblem(namePart('mn'), false));
const vLast = () => setFe('ln', nameProblem(namePart('ln'), true, 'last name'));
const vName = () => { vFirst(); vMid(); vLast(); };
const fullName = () => ['fn', 'mn', 'ln'].map(namePart).filter(Boolean).join(' ');
async function vEmail() {
  const e = val('em').trim().toLowerCase(), t = ++tk.em;
  if (setFe('em', emailProblem(e))) return true;
  if (A.mode !== 'register') return false;
  const taken = await emailTaken(e);
  if (t !== tk.em) return false;
  return setFe('em', taken ? 'This email is already registered. Please log in instead.' : '');
}
async function vPhone() {
  const p = val('ph'), t = ++tk.ph;
  if (setFe('ph', phoneProblem(p))) return true;
  const taken = await phoneTaken(normPhone(p));
  if (t !== tk.ph) return false;
  return setFe('ph', taken ? 'This phone number is already registered to another account.' : '');
}
function vPw(final) {
  const pw = val('pw');
  const bad = !pw ? setFe('pw', final ? 'Choose a password.' : '') : setFe('pw', passwordProblem(pw, { email: A.resetTo || optVal('em'), name: fullName() }));
  if ($('#pw2') && val('pw2')) vPw2();
  return bad;
}
function vAgree(final) {
  return setFe('agree', $('#agree').checked ? '' : (final ? 'Please tick this box to agree to the Terms & Conditions and the Privacy Policy. You need to agree to create an account.' : ''));
}
function vPw2(final) {
  const a = val('pw'), b = val('pw2');
  if (!b) return setFe('pw2', final ? 'Confirm your password.' : '');
  return setFe('pw2', a !== b ? 'Passwords do not match.' : '');
}

async function login() {
  if (A.busy) return;
  showErr('');
  const email = val('em').trim().toLowerCase(), pw = val('pw');
  const b1 = setFe('em', emailProblem(email)), b2 = setFe('pw', pw ? '' : 'Enter your password.');
  if (b1 || b2) return;
  A.busy = true;
  const { error } = await SB.auth.signInWithPassword({ email, password: pw });
  if (!error && await isAdminSession()) { await hardSignOut(); A.busy = false; return showErr('Admin accounts cannot log in here. Please use the admin website.'); }
  A.busy = false;
  if (error) {
    if (/not confirmed/i.test(error.message)) { await SB.auth.resend({ type: 'signup', email }); A.sentTo = email; renderAccount(); toast('Your email is not verified yet. We sent you a new 6-digit code.', 8000); return; }
    showErr(/invalid login/i.test(error.message) ? 'Wrong email or password.' : 'Could not log in: ' + error.message);
    return;
  }
  location.href = nextPage;
}

async function register() {
  if (A.busy) return;
  showErr('');
  vName(); vPw(true); vPw2(true); vAgree(true);
  await Promise.all([vEmail(), vPhone()]);
  const firstBad = ['fn', 'mn', 'ln', 'em', 'ph', 'pw', 'pw2', 'agree'].find(id => $('#' + id).classList.contains('bad'));
  if (firstBad) { $('#' + firstBad).focus(); return; }
  const name = fullName(), email = val('em').trim().toLowerCase(), phone = normPhone(val('ph')), pw = val('pw');
  A.busy = true;
  const { data, error } = await SB.auth.signUp({ email, password: pw, options: { data: { name, phone, privacy_consent: true } } });
  A.busy = false;
  if (error) {
    const m = error.message || '';
    if (error.status === 429 || /rate limit/i.test(m)) return showErr('Too many attempts. Please wait a minute and try again.');
    if (/already registered/i.test(m)) return setFe('em', 'This email is already registered. Please log in instead.');
    if (error.code === 'weak_password' || /password/i.test(m)) return setFe('pw', m);
    if (/database error/i.test(m)) {
      if (await phoneTaken(phone)) return setFe('ph', 'This phone number is already registered to another account.');
      return showErr('We could not create your account. Please try again in a moment.');
    }
    return showErr('Could not create account: ' + m);
  }
  // Supabase returns a user with no identities when the email is already registered.
  if (data.user && data.user.identities && data.user.identities.length === 0) { setFe('em', 'This email is already registered. Please log in instead.'); return; }
  if (data.session) { location.href = nextPage; return; }
  A.sentTo = email; renderAccount();
}

async function verify() {
  if (A.busy) return;
  showErr('');
  const token = val('code').replace(/\s/g, '');
  if (!/^\d{6}$/.test(token)) return showErr('Enter the 6-digit code from your email.');
  A.busy = true;
  const { error } = await SB.auth.verifyOtp({ email: A.sentTo, token, type: 'signup' });
  A.busy = false;
  if (error) return showErr(/expired|invalid/i.test(error.message) ? 'That code is wrong or has expired. Check it again, or tap Resend code.' : 'Could not verify: ' + error.message);
  location.href = nextPage;
}

async function resend() {
  const { error } = await SB.auth.resend({ type: 'signup', email: A.sentTo });
  toast(error ? 'Could not resend: ' + error.message : 'A new 6-digit code was sent.', 8000);
}

// ---- forgot password: email a 6-digit code, check it, then set a new password ----
async function sendReset(isResend) {
  if (A.busy) return;
  showErr('');
  const email = isResend ? A.resetTo : val('em').trim().toLowerCase();
  if (!isResend && setFe('em', emailProblem(email))) return;
  A.busy = true;
  const { error } = await SB.auth.resetPasswordForEmail(email);
  A.busy = false;
  if (error) {
    if (error.status === 429 || /rate limit|only request this after|seconds/i.test(error.message || '')) return showErr('Please wait a minute before asking for another code.');
    return showErr('Could not send the code: ' + error.message);
  }
  A.resetTo = email;
  if (isResend) { toast('A new code was sent.', 8000); return; }
  renderAccount();
}

async function doReset() {
  if (A.busy) return;
  showErr('');
  const token = val('code').replace(/\s/g, ''), pw = val('pw');
  if (!A.recovered && !/^\d{6}$/.test(token)) return showErr('Enter the 6-digit code from your email.');
  const b1 = vPw(true), b2 = vPw2(true);
  if (b1 || b2) return;
  A.busy = true;
  if (!A.recovered) {
    const v = await SB.auth.verifyOtp({ email: A.resetTo, token, type: 'recovery' });
    if (v.error) { A.busy = false; return showErr(/expired|invalid/i.test(v.error.message) ? 'That code is wrong or has expired. Check it again, or tap Resend code.' : 'Could not verify: ' + v.error.message); }
    A.recovered = true;   // the code is used up; if the new password is refused, the guest can fix it and try again
  }
  const u = await SB.auth.updateUser({ password: pw });
  A.busy = false;
  if (u.error) {
    const m = u.error.message || '';
    if (u.error.code === 'same_password' || /different from the old/i.test(m)) return setFe('pw', 'Choose a password you have not used before.');
    if (u.error.code === 'weak_password' || /password/i.test(m)) return setFe('pw', m);
    return showErr('Could not change the password: ' + m);
  }
  toast('Password updated. You are logged in.', 4000);
  setTimeout(() => { location.href = nextPage; }, 1200);
}

async function accountLogout() { await hardSignOut(); location.href = 'index.html'; }
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.closest('#app input')) return; const b = document.querySelector('#app .card button:not(.ghost)'); if (b) b.click(); });
authReady.then(renderAccount);
