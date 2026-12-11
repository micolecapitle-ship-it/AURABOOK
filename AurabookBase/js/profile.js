// My profile page: photo, name, phone, date of birth and other optional details; change password.
const P = { avatar: '', loaded: null };
const today10 = () => new Date().toISOString().slice(0, 10);
const cacheAv = (id, v) => { try { sessionStorage.setItem('aura_avatar_' + id, v || ''); } catch (e) {} };

function avatarHtml(name, av) {
  const initial = esc(String(name || '?').trim().charAt(0).toUpperCase() || '?');
  return `<div class="avatar_big" id="avpreview">${av ? `<img src="${av}" alt="Profile photo">` : initial}</div>`;
}
function fileToAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Please choose an image file (JPG or PNG).'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('That image is too large. Choose one under 8 MB.'));
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 160, c = document.createElement('canvas'); c.width = c.height = S;
      const m = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
    img.src = url;
  });
}

async function initProfile() {
  const u = currentUser();
  if (!u) return location.replace('login.html?next=profile.html');
  let row = {};
  try { const r = await SB.from('profiles').select('*').eq('id', u.id).maybeSingle(); if (r.data) row = r.data; } catch (e) {}
  P.loaded = row; P.avatar = row.avatar || '';
  const v = k => esc(row[k] || '');
  $('#app').innerHTML = `
  <div class="card"><h2>My profile</h2>
    <div class="av_row">${avatarHtml(row.name || u.name, P.avatar)}
      <div><div class="row"><button type="button" onclick="$('#avfile').click()">Upload photo</button><button type="button" class="ghost" onclick="removeAvatar()">Remove</button></div>
      <input type="file" id="avfile" accept="image/*" style="display:none" onchange="pickAvatar(this)">
      <p class="mute" style="margin:8px 0 0">JPG or PNG. It will be cropped to a square.</p><div class="fe" id="fe-avfile"></div></div></div>
    <div class="grid">
      <div><label for="pf-nm">Full name</label><input id="pf-nm" value="${v('name')}" autocomplete="name" oninput="setFe('pf-nm','')"><div class="fe" id="fe-pf-nm"></div></div>
      <div><label for="pf-email">Email</label><input id="pf-email" value="${esc(u.email)}" disabled></div>
      <div><label for="pf-ph">Phone number</label><input id="pf-ph" type="tel" value="${v('phone')}" placeholder="09171234567" oninput="setFe('pf-ph','')"><div class="fe" id="fe-pf-ph"></div></div>
    </div>
    <h3 class="opt_head">Optional details</h3>
    <div class="grid">
      <div><label for="pf-dob">Date of birth</label><input id="pf-dob" type="date" min="1900-01-01" max="${today10()}" value="${v('dob')}" oninput="setFe('pf-dob','')"><div class="fe" id="fe-pf-dob"></div></div>
      <div><label for="pf-nat">Nationality</label><input id="pf-nat" value="${v('nationality')}"></div>
      <div><label for="pf-adr">Address / city</label><input id="pf-adr" value="${v('address')}" autocomplete="street-address"></div>
      <div><label for="pf-en">Emergency contact</label><input id="pf-en" value="${v('emergency_name')}" placeholder="Name"></div>
      <div><label for="pf-ep">Emergency phone</label><input id="pf-ep" type="tel" value="${v('emergency_phone')}" oninput="setFe('pf-ep','')"><div class="fe" id="fe-pf-ep"></div></div>
    </div>
    <label for="pf-notes">Booking preferences <span class="mute">(for example late check-in, ground floor)</span></label>
    <textarea id="pf-notes" rows="3" maxlength="500">${v('notes')}</textarea>
    <div class="row" style="margin-top:16px"><button id="savebtn" onclick="saveProfile()">Save changes</button></div>
    <div class="err" id="formerr" role="alert" style="display:none"></div></div>
  <div class="card"><h2>Change password</h2><div class="grid">
    <div><label for="cp-cur">Current password</label><input id="cp-cur" type="password" autocomplete="current-password" oninput="setFe('cp-cur','')"><div class="fe" id="fe-cp-cur"></div></div>
    <div></div>
    <div><label for="cp-new">New password</label><input id="cp-new" type="password" autocomplete="new-password" oninput="vNew()"><div class="fe" id="fe-cp-new"></div></div>
    <div><label for="cp-new2">Confirm new password</label><input id="cp-new2" type="password" autocomplete="new-password" oninput="vNew2()"><div class="fe" id="fe-cp-new2"></div></div></div>
    <p class="mute" style="margin:6px 0 0">At least 8 characters with a letter and a number. Avoid common passwords.</p>
    <div class="row" style="margin-top:16px"><button id="pwbtn" onclick="changePassword()">Update password</button></div>
    <div class="err" id="pwerr" role="alert" style="display:none"></div></div>`;
}

async function pickAvatar(input) {
  setFe('avfile', '');
  try { P.avatar = await fileToAvatar(input.files[0]); $('#avpreview').outerHTML = avatarHtml(val('pf-nm'), P.avatar); }
  catch (e) { setFe('avfile', e.message); }
  input.value = '';
}
function removeAvatar() { P.avatar = ''; $('#avpreview').outerHTML = avatarHtml(val('pf-nm'), ''); }

async function saveProfile() {
  const u = currentUser(); if (!u) return location.replace('login.html?next=profile.html');
  showErr('');
  const name = val('pf-nm').trim(), phone = val('pf-ph'), dob = val('pf-dob'), ep = val('pf-ep').trim();
  const bad = [
    setFe('pf-nm', name.length < 2 ? 'Enter your full name.' : ''),
    setFe('pf-ph', phoneProblem(phone)),
    setFe('pf-dob', dob && (dob > today10() || dob < '1900-01-01') ? 'Enter a valid date of birth.' : ''),
    setFe('pf-ep', ep && phoneProblem(ep) ? 'Enter a valid phone number.' : '')
  ];
  if (!bad[1] && await phoneTaken(normPhone(phone))) bad[1] = setFe('pf-ph', 'This phone number is already registered to another account.');
  if (bad.some(Boolean)) return;
  const row = { id: u.id, name, phone: normPhone(phone), dob: dob || null, nationality: val('pf-nat').trim() || null, address: val('pf-adr').trim() || null,
    emergency_name: val('pf-en').trim() || null, emergency_phone: ep ? normPhone(ep) : null, notes: val('pf-notes').trim() || null, avatar: P.avatar || null };
  const b = $('#savebtn'); b.disabled = true; b.textContent = 'Saving...';
  const { error } = await SB.from('profiles').upsert(row);
  if (error) {
    b.disabled = false; b.textContent = 'Save changes';
    if (error.code === '23505') return setFe('pf-ph', 'This phone number is already registered to another account.');
    return showErr('Could not save your profile: ' + error.message);
  }
  cacheAv(u.id, P.avatar);
  await SB.auth.updateUser({ data: { name, phone: row.phone } });
  b.disabled = false; b.textContent = 'Save changes';
  $('#pf-ph').value = row.phone;
  toast('Profile saved.', 4000);
}

const vNew = () => {
  const p = val('cp-new');
  const bad = setFe('cp-new', p ? passwordProblem(p, { email: currentUser().email, name: val('pf-nm') }) : '');
  if (val('cp-new2')) vNew2();
  return bad;
};
const vNew2 = () => setFe('cp-new2', val('cp-new2') && val('cp-new') !== val('cp-new2') ? 'Passwords do not match.' : '');

async function changePassword() {
  const u = currentUser(), cur = val('cp-cur'), nw = val('cp-new'), n2 = val('cp-new2'), err = m => { const e = $('#pwerr'); e.textContent = m || ''; e.style.display = m ? 'block' : 'none'; };
  err('');
  const bad = [
    setFe('cp-cur', cur ? '' : 'Enter your current password.'),
    setFe('cp-new', nw ? passwordProblem(nw, { email: u.email, name: val('pf-nm') }) : 'Enter a new password.'),
    setFe('cp-new2', nw !== n2 ? 'Passwords do not match.' : '')
  ];
  if (!bad[1] && nw === cur) bad[1] = setFe('cp-new', 'Your new password must be different from the current one.');
  if (bad.some(Boolean)) return;
  const b = $('#pwbtn'); b.disabled = true;
  const chk = await SB.auth.signInWithPassword({ email: u.email, password: cur });
  if (chk.error) { b.disabled = false; return setFe('cp-cur', 'Current password is wrong.'); }
  const { error } = await SB.auth.updateUser({ password: nw });
  b.disabled = false;
  if (error) return err('Could not change password: ' + error.message);
  ['cp-cur', 'cp-new', 'cp-new2'].forEach(id => $('#' + id).value = '');
  toast('Password updated.', 4000);
}

authReady.then(initProfile);
