// Shared form checks: password strength, phone/email format, and "already taken" lookups.
const val = id => $('#' + id).value;
const COMMON = new Set(('123456 password 12345678 qwerty 123456789 12345 1234 111111 1234567 dragon 123123 baseball abc123 football monkey letmein ' +
  '696969 shadow master 666666 qwertyuiop 123321 mustang 1234567890 michael 654321 superman 1qaz2wsx 7777777 121212 000000 qazwsx 123qwe killer trustno1 ' +
  'jordan jennifer zxcvbnm asdfgh hunter buster soccer harley batman andrew tigger sunshine iloveyou charlie robert thomas hockey ranger daniel starwars ' +
  '112233 george computer michelle jessica pepper zxcvbn 555555 11111111 131313 freedom 777777 pass maggie 159753 aaaaaa ginger princess joshua cheese ' +
  'amanda summer ashley nicole chelsea biteme matthew access yankees 987654321 dallas austin thunder taylor matrix password1 password123 admin welcome login ' +
  'qwerty123 qwerty1 abcd1234 iloveyou1 admin123 passw0rd p@ssw0rd 1q2w3e4r 1q2w3e 12341234 00000000 88888888 11223344 123456a a123456 hotel123 aurabook ' +
  'aura1234 manila cebu philippines pogiako maganda mahalkita 09123456789 12345678910 qwertyui asdfghjk 1234qwer 4321 abcdefgh').split(' '));

function isSequence(s) {
  if (s.length < 4) return false;
  let up = true, down = true;
  for (let i = 1; i < s.length; i++) { const d = s.charCodeAt(i) - s.charCodeAt(i - 1); if (d !== 1) up = false; if (d !== -1) down = false; }
  return up || down;
}
function passwordProblem(pw, ctx) {
  ctx = ctx || {};
  if (pw.length < 8) return 'Too short. Use at least 8 characters.';
  const low = pw.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(pw) || isSequence(low) || /password|qwerty|123456|iloveyou|letmein/.test(low)) return 'That password is too common and easy to guess. Choose a different one.';
  const local = String(ctx.email || '').split('@')[0].toLowerCase();
  const names = String(ctx.name || '').toLowerCase().split(/\s+/).filter(w => w.length >= 4);
  if ((local.length >= 4 && low.includes(local)) || names.some(n => low.includes(n))) return 'Your password should not contain your name or email.';
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return 'Add at least one letter and one number.';
  return '';
}
// 09171234567 and +639171234567 become the same +639171234567
function normPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (!d) return '';
  return /^0\d{10}$/.test(d) ? '+63' + d.slice(1) : '+' + d;
}
function phoneProblem(p) {
  const n = normPhone(p);
  if (!n) return 'Enter your phone number.';
  if (!/^\+\d{10,15}$/.test(n)) return 'Enter a valid phone number, for example 09171234567.';
  return '';
}
const emailProblem = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? '' : 'Enter a valid email address.';

async function emailTaken(e) { try { const { data } = await SB.rpc('email_taken', { p_email: e }); return data === true; } catch (x) { return false; } }
async function phoneTaken(p) { try { const { data } = await SB.rpc('phone_taken', { p_phone: p }); return data === true; } catch (x) { return false; } }

// Red text under a field. Returns true when there is a problem.
function setFe(id, msg) {
  const f = $('#fe-' + id), i = $('#' + id);
  if (f) f.textContent = msg || '';
  if (i) { i.classList.toggle('bad', !!msg); if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
  return !!msg;
}
function showErr(m) { const e = $('#formerr'); if (e) { e.textContent = m || ''; e.style.display = m ? 'block' : 'none'; } }
