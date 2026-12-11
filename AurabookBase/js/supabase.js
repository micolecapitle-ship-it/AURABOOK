// Supabase connection. These two values are meant to be public (they ship to every visitor's browser).
// Security comes from the Row Level Security rules you created in Supabase, not from hiding these.
// NEVER put a "secret" or "service_role" key in this file.
const SUPABASE_URL = 'https://ovipfhogtpmgdgtlysse.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TTX6ZsEAWS2NQtN8bZMC_A_sRNrCBrI';
const SB = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: 'aura-guest-auth' } });
// Own storage key so the guest site and the admin site never share one login, even on the same domain.
// One shared session lookup, used by every script (several separate lookups at once can clash).
// Hard sign-out: ends the session on this browser even if the server cannot be reached.
async function hardSignOut() {
  try { await SB.auth.signOut({ scope: 'local' }); } catch (e) {}
  try { Object.keys(localStorage).filter(k => /^(sb-|aura-guest-auth)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) {}
}
// Admin accounts belong on the admin site only.
async function isAdminSession() { try { const r = await SB.rpc('is_admin'); return r.data === true; } catch (e) { return false; } }
// One shared session lookup, used by every script (several separate lookups at once can clash).
const sessionReady = SB.auth.getSession().then(async r => {
  const s = (r && r.data && r.data.session) || null;
  if (s && await isAdminSession()) { await hardSignOut(); return null; }
  return s;
}).catch(() => null);
