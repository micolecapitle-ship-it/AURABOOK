// My bookings page: the guest's own bookings, their status, and a cancel button inside the free-cancellation window.
const peso=n=>"₱"+Number(n||0).toLocaleString("en-PH",{minimumFractionDigits:2,maximumFractionDigits:2});
const STATUS_TXT={received:'Waiting for hotel confirmation',confirmed:'Confirmed',checked_in:'Checked in',checked_out:'Completed',cancelled:'Cancelled',closed:'Closed'};
const PAY_TXT={paid:'Paid',unpaid:'Payment not received',refund_due:'Refund due. The hotel will return your payment.',refunded:'Refunded'};
const fmtDay=d=>new Date(d+'T00:00').toLocaleDateString('en-PH',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
// Free cancellation closes N hours before check-in (hotel time, Philippines UTC+8).
function cancelDeadline(b){return new Date(b.check_in+'T'+String(b.check_in_time||'14:00').slice(0,5)+':00+08:00').getTime()-SETTINGS.free_cancel_hours*36e5}
const canCancel=b=>['received','confirmed'].includes(b.status)&&Date.now()<=cancelDeadline(b);
let BK=[];

// Our own confirmation window (instead of the browser's plain "The page at ... says" box).
// askConfirm({title,message,yes,no}) resolves true if the guest presses the main button, false otherwise.
function askConfirm({title,message,yes='Yes',no='Go back'}){
  return new Promise(done=>{
    const prev=document.activeElement,o=document.createElement('div');
    o.className='dlg_back';
    o.innerHTML=`<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg_t" aria-describedby="dlg_m"><h3 id="dlg_t">${esc(title)}</h3><p id="dlg_m">${message}</p><div class="dlg_btns"><button type="button" class="dlg_no">${esc(no)}</button><button type="button" class="dlg_yes">${esc(yes)}</button></div></div>`;
    const close=v=>{document.removeEventListener('keydown',key,true);o.remove();document.body.classList.remove('dlg_open');if(prev&&prev.focus)prev.focus();done(v)};
    const key=e=>{
      if(e.key==='Escape'){e.preventDefault();close(false)}
      else if(e.key==='Tab'){const f=[...o.querySelectorAll('button')],i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}
    };
    o.addEventListener('mousedown',e=>{if(e.target===o)close(false)});
    o.querySelector('.dlg_no').onclick=()=>close(false);
    o.querySelector('.dlg_yes').onclick=()=>close(true);
    document.addEventListener('keydown',key,true);
    document.body.appendChild(o);document.body.classList.add('dlg_open');
    o.querySelector('.dlg_no').focus();   // the safe choice has focus, so Enter never cancels by accident
  });
}

function card(b){
  const t=TYPES.find(x=>x.id===b.type),nights=Math.max(1,Math.round((new Date(b.check_out)-new Date(b.check_in))/864e5));
  const adds=(b.addons||[]).map(a=>{const n=Number((b.addon_qty||{})[a]);return ((ADDONS.find(x=>x.id===a)||{}).name||a)+(n>1?' × '+n:'')}).join(', ')||'None';
  const live=['received','confirmed'].includes(b.status);
  const note=live?(canCancel(b)?`Free cancellation until ${new Date(cancelDeadline(b)).toLocaleString('en-PH',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}.`:'The free-cancellation window has closed. Please contact the hotel to change this booking.'):'';
  return `<div class="card bk_card"><div class="bk_head"><div><strong class="bk_ref">${esc(b.ref)}</strong><div class="mute">Booked ${new Date(b.created_at).toLocaleDateString('en-PH',{day:'numeric',month:'short',year:'numeric'})}</div>${b.group_ref?`<div class="mute">Part of booking ${esc(b.group_ref)} (${BK.filter(x=>x.group_ref===b.group_ref).length} rooms). Each room is cancelled separately.</div>`:''}</div><span class="bk_status s_${esc(b.status)}">${esc(STATUS_TXT[b.status]||b.status)}</span></div>
  <div class="bk_grid"><div><span class="mute">Hotel</span>${esc(b.loc)}</div><div><span class="mute">Room</span>${esc(t?t.name:b.type)} · ${esc(b.guests)} guest(s)</div>
  <div><span class="mute">Check-in</span>${fmtDay(b.check_in)} from ${esc(String(b.check_in_time||'14:00').slice(0,5))}</div><div><span class="mute">Check-out</span>${fmtDay(b.check_out)} (${nights} night${nights>1?'s':''})</div>
  <div><span class="mute">Add-ons</span>${esc(adds)}</div><div><span class="mute">Total</span><strong>${peso(b.total)}</strong>${b.room_no&&b.status!=='cancelled'?`<br><span class="mute">Room no. ${esc(b.room_no)}</span>`:''}</div></div>
  ${b.pay_status?`<p class="mute">Payment: <strong>${esc(PAY_TXT[b.pay_status]||b.pay_status)}</strong></p>`:''}
  ${b.status==='cancelled'?`<p class="mute">${b.cancelled_by==='admin'?'Cancelled by the hotel.':'Cancelled by you.'}</p>`:''}
  ${note?`<p class="mute">${note}</p>`:''}
  ${canCancel(b)?`<div class="row"><button class="ghost danger" data-cancel-ref="${esc(b.ref)}">Cancel booking</button></div>`:''}</div>`;
}
function draw(){
  const up=BK.filter(b=>['received','confirmed','checked_in'].includes(b.status)),past=BK.filter(b=>!up.includes(b));
  $('#app').innerHTML=!BK.length?`<div class="card"><h2>No bookings yet</h2><p class="mute">When you book a room it will show up here.</p><a class="btn" href="book.html">Book a room</a></div>`
   :(up.length?`<h2>Upcoming and current</h2>${up.map(card).join('')}`:'')+(past.length?`<h2 style="margin-top:26px">Past and cancelled</h2>${past.map(card).join('')}`:'');
}
async function init(){
  const u=currentUser();
  if(!u)return location.replace('login.html?next=my-bookings.html');
  $('#app').innerHTML='<div class="card"><p class="mute">Loading your bookings...</p></div>';
  try{BK=await myBookings()}catch(e){$('#app').innerHTML='<div class="card"><p class="err">Could not load your bookings. Please refresh the page.</p></div>';return}
  draw();
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-cancel-ref]');if(!b)return;
  const ref=b.dataset.cancelRef;
  const bk=BK.find(x=>x.ref===ref)||{};
  const ok=await askConfirm({title:'Cancel this booking?',
    message:`<strong>${esc(ref)}</strong>${bk.loc?` · ${esc(bk.loc)}`:''}${bk.check_in?`<br>${fmtDay(bk.check_in)} to ${fmtDay(bk.check_out)}`:''}<br><br>The room will be released and this cannot be undone.`,
    yes:'Yes, cancel booking',no:'Keep my booking'});
  if(!ok)return;
  b.disabled=true;b.textContent='Cancelling...';
  try{await cancelBooking(ref);toast('Booking '+ref+' cancelled.');BK=await myBookings();draw()}
  catch(err){toast(err.message||'Could not cancel. Please contact the hotel.');b.disabled=false;b.textContent='Cancel booking'}
});
Promise.all([ready,authReady]).then(init);
