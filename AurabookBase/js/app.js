const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso=n=>'₱'+Number(n).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const addDays=(d,n)=>{const x=new Date(d+'T00:00');x.setDate(x.getDate()+n);return ymd(x)};
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'});   // hotel date (Philippines), same clock as the database
const hhmm=t=>String(t||'').slice(0,5);
const fromTime=()=>hhmm(SETTINGS.checkin_from)||'14:00';
const h12=t=>{const[h,m]=t.split(':').map(Number);return(h%12||12)+':'+String(m).padStart(2,'0')+' '+(h<12?'AM':'PM')};
// Returns a message if the arrival time is not allowed, or '' if it is. The database checks the same rules again.
function timeProblem(date,time){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time||''))return 'Pick a valid check-in time.';
 if(time<fromTime())return `Check-in starts at ${h12(fromTime())}. Pick that time or later. For a late-night arrival, book the previous night.`;
 const lead=Number(SETTINGS.min_lead_hours)||0;
 if(new Date(date+'T'+time+':00+08:00').getTime()<Date.now()+lead*36e5)return `Please book at least ${lead} hour(s) before you arrive. Pick a later time or date.`;
 return ''}
function toast(m,ms=6000){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(toast.h);toast.h=setTimeout(()=>t.style.display='none',ms)}
// How many of a "custom quantity" add-on the guest picked (1 up to the limit set by the hotel).
const qtyOf=a=>Math.min(a.max||10,Math.max(1,parseInt((S.qty||{})[a.id],10)||1));
const MAXROOMS=3;
// Add-ons charged per guest are added to every room (each room's own guests). The others (once, per night, custom quantity) go on the first room only.
const perRoomAddon=a=>a.per==='g'||a.per==='gn';
function price(S){
  const n=S.q.days,lines=[],rows=[];let sub=0,total=0;
  S.rooms.forEach((r,i)=>{
    const t=TYPES.find(x=>x.id===r.type);if(!t)return;
    const multi=S.rooms.length>1;
    let rs=t.price*n;
    lines.push([`${t.name}${multi?` (room ${i+1})`:''} × ${n} night(s)`,t.price*n]);
    const ids=S.addons.filter(id=>{const a=ADDONS.find(x=>x.id===id);return a&&(i===0||perRoomAddon(a))});
    ids.forEach(id=>{const a=ADDONS.find(x=>x.id===id);
      if(a.per==='q'){const k=qtyOf(a),c=a.price*k;rs+=c;lines.push([`${a.name} × ${k}`,c]);return}
      const c=a.price*(a.per==='g'||a.per==='gn'?r.guests:1)*(a.per==='n'||a.per==='gn'?n:1);
      rs+=c;lines.push([a.name+(multi&&perRoomAddon(a)?` (room ${i+1}, ${r.guests} guest${r.guests>1?'s':''})`:''),c])});
    const rt=Math.round(rs*(1+VAT)*100)/100;
    sub+=rs;total+=rt;rows.push({ids,total:rt});
  });
  return{lines,sub,tax:total-sub,total,rows};
}

let S={step:1,q:{loc:LOCS[0],date:addDays(today(),1),time:'',days:1,guests:2},rooms:[],addons:[],qty:{},avail:{},err:'',pay:'card',ref:null,tries:0};
const STEPS=['Search','Rooms','Review','Payment','Done'];

// Login comes first: nobody can search or book without an account.
const DRAFT='aura_book_draft';
// Login is asked only when the guest reaches the Review step. The search is saved so they come back to the same place.
const needLogin=()=>{try{sessionStorage.setItem(DRAFT,JSON.stringify({q:S.q,sg:S.sg,rooms:S.rooms,addons:S.addons,qty:S.qty,at:Date.now()}))}catch(e){}location.replace('login.html?next=book.html')};
function restoreDraft(){
  let d=null;try{d=JSON.parse(sessionStorage.getItem(DRAFT)||'null');sessionStorage.removeItem(DRAFT)}catch(e){}
  if(!d||!currentUser()||Date.now()-d.at>36e5||!d.q||d.q.date<today())return;   // ignore old or empty drafts
  const rooms=(d.rooms||[]).filter(r=>TYPES.some(t=>t.id===r.type)).slice(0,MAXROOMS);
  S.q=d.q;S.sg=d.sg;S.rooms=rooms;S.addons=(d.addons||[]).filter(id=>ADDONS.some(a=>a.id===id));S.qty=d.qty||{};
  if(!rooms.length){S.step=1;return}
  const types=[...new Set(rooms.map(r=>r.type))],to=addDays(S.q.date,S.q.days);
  Promise.all(types.map(id=>free(S.q.loc,id,S.q.date,to))).then(c=>{
    S.avail={};types.forEach((id,i)=>S.avail[id]=c[i]);
    if(types.some((id,i)=>c[i]<rooms.filter(r=>r.type===id).length)){S.err='A room you chose was just taken. Please search again.';S.step=1;S.rooms=[]}else S.step=3;
    render()},()=>{S.step=1;render()});
}
function linkLabels(){document.querySelectorAll('#app label:not([for])').forEach(l=>{const f=l.querySelector('input,select,textarea')||l.nextElementSibling;if(!f||l.contains(f)||!/^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)||!f.id)return;l.setAttribute('for',f.id)})}
function render(){renderBook();linkLabels()}
function renderBook(){
  const bar=`<div class="steps">${STEPS.map((n,i)=>`<div class="${i+1===S.step?'on':i+1<S.step?'done':''}">${i+1}.<span class="sl"> ${n}</span></div>`).join('')}</div>`;
  const err=S.err?`<div class="err" role="alert">${esc(S.err)}</div>`:'';
  if(S.step>=3&&!currentUser())return needLogin();
  if(!SETTINGS.bookings_open&&S.step<5){$('#app').innerHTML=`<div class="card"><h2>Booking is paused</h2><p>${esc(SETTINGS.closed_message)}</p><p class="mute">You can still <a href="my-bookings.html">view your bookings</a>.</p></div>`;return}
  $('#app').innerHTML=bar+[,step1,step2,step3,step4,step5][S.step]()+'';
  if(S.err){const c=document.querySelector('.card');if(c)c.insertAdjacentHTML('beforeend',err)}
}
const setStep=n=>{S.step=n;S.err='';render();scrollTo(0,0)};
const val=id=>$('#'+id).value;

function step1(){const q=S.q;return `<div class="card"><h2>Find your stay</h2>
 <div class="grid">
 <div><label>Hotel location</label><select id="loc">${LOCS.map(l=>`<option ${l===q.loc?'selected':''}>${l}</option>`).join('')}</select></div>
 <div><label>Check-in date</label><input type="date" id="date" min="${today()}" value="${q.date}" onchange="syncOut()"></div>
 <div><label>Check-in time</label><input type="time" id="time" min="${fromTime()}" value="${q.time||fromTime()}"></div>
 <div><label>Check-out date</label><input type="date" id="out" min="${addDays(q.date,1)}" max="${addDays(q.date,SETTINGS.max_nights)}" value="${addDays(q.date,q.days)}" onchange="nightsHint()"></div>
 <div><label>Number of guests</label><input type="number" id="guests" min="1" max="${MAXOCC*MAXROOMS}" value="${q.guests}" oninput="guestHint()"></div></div>
 <p class="mute">Check-in starts at ${h12(fromTime())} (Philippine time).</p>
 <p class="mute" id="nights">${nightsText(q.date,addDays(q.date,q.days))}</p>
 <p class="mute" id="occnote">${occText(q.guests)}</p>
 <button id="searchbtn" onclick="search()">Search rooms</button></div>`}
const nightsBetween=(a,b)=>Math.round((new Date(b+'T00:00Z')-new Date(a+'T00:00Z'))/864e5);
function nightsText(a,b){const n=nightsBetween(a,b);return n>=1&&n<=SETTINGS.max_nights?`${n} night${n>1?'s':''} (longest stay: ${SETTINGS.max_nights} nights).`:`Check-out must be 1 to ${SETTINGS.max_nights} nights after check-in.`}
// When check-in changes, keep check-out valid (at least 1 night, at most the longest stay).
function syncOut(){
  const d=val('date'),o=$('#out');if(!d||!o)return;
  o.min=addDays(d,1);o.max=addDays(d,SETTINGS.max_nights);
  if(!o.value||o.value<=d)o.value=addDays(d,1);else if(o.value>o.max)o.value=o.max;
  nightsHint();
}
function nightsHint(){const n=$('#nights'),d=val('date'),o=val('out');if(n&&d&&o)n.textContent=nightsText(d,o)}
function occText(g){
  const all=TYPES.map(t=>`${esc(t.name)}: up to ${t.max}`).join(' · ');
  const need=g>=1?Math.ceil(g/MAXOCC):0;
  const now=!(g>=1)?'':need>MAXROOMS?` <strong>${g} guests is too many for one booking (up to ${MAXROOMS} rooms, ${MAXOCC*MAXROOMS} guests).</strong>`:need>1?` ${g} guests need at least ${need} rooms. You can add more than one room on the next step.`:'';
  return `Guests per room depends on the room. ${all}. You can book up to ${MAXROOMS} rooms at once.${now}`;
}
function guestHint(){const n=$('#occnote'),g=+val('guests');if(n)n.innerHTML=occText(g)}
async function search(){
  const q={loc:val('loc'),date:val('date'),time:val('time'),days:0,guests:+val('guests')};
  q.days=(q.date&&val('out'))?nightsBetween(q.date,val('out')):0;
  S.q=q;S.sg=q.guests;
  if(!q.date||q.date<today()){S.err='Pick a valid check-in date.';return render()}
  const tp=timeProblem(q.date,q.time);if(tp){S.err=tp;return render()}
  if(!(q.days>=1)||q.days>SETTINGS.max_nights){S.err=`Check-out must be 1 to ${SETTINGS.max_nights} nights after check-in. Pick a later check-out date.`;return render()}
  if(!(q.guests>=1)||q.guests>MAXOCC*MAXROOMS){S.err=`Number of guests must be between 1 and ${MAXOCC*MAXROOMS} (up to ${MAXROOMS} rooms per booking). Please re-enter.`;return render()}
  const to=addDays(q.date,q.days);
  const b=$('#searchbtn');if(b){b.disabled=true;b.textContent='Checking rooms...'}
  try{
    const fit=TYPES;
    const counts=await Promise.all(fit.map(t=>free(q.loc,t.id,q.date,to)));
    S.avail={};fit.forEach((t,i)=>S.avail[t.id]=counts[i]);
  }catch(e){S.err='Could not check room availability. Please try again.';return render()}
  const ok=Object.values(S.avail).some(n=>n>0);
  if(!ok){S.err='No rooms available for those dates. Try different days of stay or another date.';return render()}
  S.rooms=[];S.addons=[];S.qty={};setStep(2);
}

const sumGuests=()=>S.rooms.reduce((a,r)=>a+r.guests,0);
const capacity=()=>S.rooms.reduce((a,r)=>a+((TYPES.find(t=>t.id===r.type)||{}).max||0),0);
const roomCount=id=>S.rooms.filter(r=>r.type===id).length;
function syncGuests(){if(S.rooms.length)S.q.guests=sumGuests()}
function addRoom(id){
  const t=TYPES.find(x=>x.id===id);
  if(!t||S.rooms.length>=MAXROOMS||roomCount(id)>=(S.avail[id]||0))return;
  const left=Math.max(1,(S.sg||S.q.guests)-sumGuests());
  S.rooms.push({type:id,guests:Math.min(t.max,left)});syncGuests();render()}
function removeRoom(i){S.rooms.splice(i,1);syncGuests();render()}
function setRoomGuests(i,n){const t=TYPES.find(x=>x.id===S.rooms[i].type);S.rooms[i].guests=Math.max(1,Math.min(n,t.max));syncGuests();render()}
function step2(){const q=S.q,to=addDays(q.date,q.days);
 const list=TYPES.map(t=>{const f=S.avail[t.id]||0,ph=roomPhoto(t),c=roomCount(t.id),full=S.rooms.length>=MAXROOMS||c>=f;
  return `<div class="room ${c?'sel':''}"><div class="room_info">${ph?`<img class="room_thumb" src="${esc(ph)}" alt="" loading="lazy" data-d="${DEFAULT_PHOTO[t.id]||''}" onerror="this.onerror=null;if(this.dataset.d)this.src=this.dataset.d;else this.remove()">`:''}<div><strong>${esc(t.name)}</strong><div class="mute">Up to ${t.max} guests · ${f} left${c?` · ${c} chosen`:''}</div></div></div>
  <div class="row" style="gap:14px"><strong>${peso(t.price)}<span class="mute"> /night</span></strong>
  <button ${full?'disabled':''} onclick="addRoom('${t.id}')">${f<1?'Sold out':c>=f?'None left':S.rooms.length>=MAXROOMS?'Room limit':c?'Add another':'Add room'}</button></div></div>`}).join('');
 const mine=S.rooms.length?`<h2 style="margin-top:18px">Your rooms</h2>${S.rooms.map((r,i)=>{const t=TYPES.find(x=>x.id===r.type);
  return `<div class="chk qty_row"><span><strong>Room ${i+1}:</strong> ${esc(t.name)}</span><label class="qty_pick" style="margin:0">Guests <select onchange="setRoomGuests(${i},+this.value)">${Array.from({length:t.max},(_,k)=>`<option ${r.guests===k+1?'selected':''}>${k+1}</option>`).join('')}</select></label><button type="button" class="ghost" onclick="removeRoom(${i})">Remove</button></div>`}).join('')}
  <p class="mute">Total guests: <strong>${sumGuests()}</strong>${S.rooms.length>1?'. Add-ons charged per guest are added to each room; the other add-ons are charged once.':''}</p>
  ${capacity()<(S.sg||q.guests)?`<div class="err" role="alert">These rooms hold ${capacity()} guests, but you searched for ${S.sg||q.guests}. Add another room${S.rooms.length>=MAXROOMS?' (or search again with fewer guests)':''}.</div>`:''}`:'<p class="mute">Choose one or more rooms. You can book up to '+MAXROOMS+' rooms at once.</p>';
 const ok=S.rooms.length&&capacity()>=(S.sg||q.guests);
 return `<div class="card"><h2>${esc(q.loc)} · ${q.date} to ${to}</h2>${list}${mine}
 <h2 style="margin-top:18px">Add-ons</h2>${ADDONS.map(a=>{const on=S.addons.includes(a.id);
  if(a.per==='q')return `<div class="chk qty_row"><label class="chk" style="margin:0"><input type="checkbox" ${on?'checked':''} onchange="toggleAdd('${a.id}')">${esc(a.name)}. ${peso(a.price)} each</label>${on?`<label class="qty_pick">How many <select onchange="S.qty['${a.id}']=+this.value;render()">${Array.from({length:a.max||10},(_,i)=>`<option ${qtyOf(a)===i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><strong>${peso(a.price*qtyOf(a))}</strong>`:''}</div>`;
  return `<label class="chk"><input type="checkbox" ${on?'checked':''} onchange="toggleAdd('${a.id}')">${esc(a.name)}. ${peso(a.price)}</label>`}).join('')}
 <div class="row" style="margin-top:14px"><button class="ghost" onclick="setStep(1)">Back</button><button ${ok?'':'disabled'} onclick="goReview()">Continue</button></div></div>`}
function goReview(){if(!currentUser())return needLogin();setStep(3)}
function toggleAdd(id){S.addons=S.addons.includes(id)?S.addons.filter(x=>x!==id):[...S.addons,id];const a=ADDONS.find(x=>x.id===id);if(a&&a.per==='q'){if(!S.addons.includes(id))delete S.qty[id];render()}}

function step3(){const u=currentUser(),p=price(S),q=S.q;
 return `<div class="card"><h2>Confirm guest details</h2><div class="grid">
 <div><label>Lead guest</label><input id="gn" value="${esc(u.name)}"></div><div><label>Phone</label><input id="gp" value="${esc(u.phone)}"></div></div>
 <p class="mute">${esc(q.loc)} · check-in ${q.date} ${q.time} · ${q.days} night(s) · ${S.rooms.length} room${S.rooms.length>1?'s':''} · ${q.guests} guest(s)</p></div>
 <div class="card"><h2>Price, taxes &amp; terms</h2><table class="tot">${p.lines.map(l=>`<tr><td>${esc(l[0])}</td><td style="text-align:right">${peso(l[1])}</td></tr>`).join('')}
 <tr><td>Subtotal</td><td style="text-align:right">${peso(p.sub)}</td></tr><tr><td>VAT (${Math.round(SETTINGS.vat*10000)/100}%)</td><td style="text-align:right">${peso(p.tax)}</td></tr><tr><td>Total</td><td style="text-align:right">${peso(p.total)}</td></tr></table>
 <label class="chk"><input type="checkbox" id="terms"><span>I accept the <a href="terms.html" target="_blank" rel="noopener">booking terms</a>: free cancellation up to ${SETTINGS.free_cancel_hours} hours before check-in; no-show is charged the first night.</span></label>
 <div class="row" style="margin-top:12px"><button class="ghost" onclick="setStep(2)">Back</button><button onclick="toPay()">Proceed to payment</button></div></div>`}
function toPay(){
  if(!val('gn').trim()||val('gp').trim().length<7){S.err='Guest name and phone are required.';return render()}
  if(!$('#terms').checked){S.err='Please accept the terms to continue.';return render()}
  S.guest={name:val('gn').trim(),phone:val('gp').trim()};setStep(4)}

function step4(){const p=price(S);
 return `<div class="card"><h2>Processing area · Pay ${peso(p.total)}</h2>
 <label>Payment method</label><select id="pm" onchange="S.pay=this.value;render()"><option value="card" ${S.pay==='card'?'selected':''}>Credit / debit card</option><option value="gcash" ${S.pay==='gcash'?'selected':''}>GCash</option></select>
 ${S.pay==='card'?`<label>Card number</label><input id="cn" inputmode="numeric" placeholder="4242 4242 4242 4242"><div class="grid"><div><label>Expiry (MM/YY)</label><input id="ex" placeholder="08/29"></div><div><label>CVV</label><input id="cv" inputmode="numeric" maxlength="4"></div></div>`
  :`<label>GCash mobile number</label><input id="gc" inputmode="numeric" placeholder="09XXXXXXXXX">`}
 <p class="mute">Demo only: no real payment is made, so do not enter real card details. A card or GCash number ending in 0000 is declined.</p>
 <div class="row" style="margin-top:12px"><button class="ghost" onclick="setStep(3)">Back</button><button id="paybtn" onclick="pay()">Pay now</button></div></div>`}
function validPay(){
  if(S.pay==='card'){
    const n=val('cn').replace(/\s/g,''),m=val('ex').match(/^(\d\d)\/(\d\d)$/),c=val('cv');
    if(!/^\d{16}$/.test(n))return'Card number must be 16 digits.';
    if(!m||+m[1]<1||+m[1]>12||new Date(2000+ +m[2],+m[1],0)<new Date())return'Card expiry is invalid or past.';
    if(!/^\d{3,4}$/.test(c))return'CVV must be 3 or 4 digits.';
    S.last=n.slice(-4);return''}
  const g=val('gc');if(!/^09\d{9}$/.test(g))return'Enter a valid 11-digit GCash number starting with 09.';
  S.last=g.slice(-4);return''}
function pay(){
  const e=validPay();if(e){S.err=e;return render()}
  const b=$('#paybtn');b.disabled=true;b.textContent='Contacting payment gateway...';
  setTimeout(()=>{
    if(S.last==='0000'){S.err='Payment declined. Choose a payment method and try again.';return render()}
    finish()},1400)}

async function finish(){
  const p=price(S),q=S.q,u=currentUser();
  if(!u)return needLogin();
  const to=addDays(q.date,q.days);
  const base='AB-'+Date.now().toString(36).toUpperCase().slice(-6);
  const refs=S.rooms.map((r,i)=>i?base+'BCDEF'[i-1]:base);   // first room keeps the plain reference
  let saved=[];
  try{
    const types=[...new Set(S.rooms.map(r=>r.type))];
    const left=await Promise.all(types.map(id=>free(q.loc,id,q.date,to)));
    if(types.some((id,i)=>left[i]<roomCount(id))){S.err='Sorry, a room you chose was just taken. Please search again for another room or date.';S.step=1;S.avail={};S.rooms=[];return render()}
    const rows=S.rooms.map((r,i)=>{
      const ids=p.rows[i].ids,qty=Object.fromEntries(ids.map(id=>ADDONS.find(x=>x.id===id)).filter(a=>a&&a.per==='q').map(a=>[a.id,qtyOf(a)]));
      return{ref:refs[i],group_ref:S.rooms.length>1?base:null,guest:S.guest.name,phone:S.guest.phone,loc:q.loc,type:r.type,from:q.date,to,time:q.time,guests:r.guests,addons:ids,qty,total:p.rows[i].total,pay:S.pay}});
    saved=rows.length>1?await addBookingGroup(rows):[await addBooking(rows[0])];
  }catch(e){const m=e.message||'please try again';
    if(/create_booking_group/i.test(m)&&/function|schema cache/i.test(m)){S.err='Booking several rooms is not switched on yet. Please book one room at a time for now.';return render()}
    if(/arrival time|Check-in starts|book at least/i.test(m)){S.err=m;S.step=1;S.rooms=[];return render()}
    S.err='We could not save your booking: '+m+'. You were not charged.';return render()}
  // Ask the server to email the confirmation for each room. The booking is already saved, so a failure here never loses it.
  let mailed=true;
  for(const ref of refs){try{const r=await SB.functions.invoke('send-booking-email',{body:{ref}});if(r.error||!(r.data&&r.data.ok))mailed=false}catch(e){mailed=false}}
  S.ref=base;S.refs=refs;S.total=saved.length&&saved.every(x=>x&&x.total!=null)?saved.reduce((a,x)=>a+Number(x.total),0):p.total;S.mailed=mailed;S.email=u.email;setStep(5);
  toast(mailed?`Booking ${base} received. Details were emailed to ${u.email}.`:`Booking ${base} received. We could not send the email.`,8000)}
function step5(){return `<div class="card"><h2 class="ok">Booking received</h2><p>Reference: <strong>${esc(S.ref)}</strong>${S.refs&&S.refs.length>1?`<br><span class="mute">${S.refs.length} rooms: ${S.refs.map(esc).join(', ')}. Each room is listed separately in My bookings.</span>`:''}</p><p>Total: ${peso(S.total)}</p>
 <p class="mute">The hotel will confirm your booking shortly. You can follow its status, or cancel it within the free-cancellation window, under <a href="my-bookings.html">My bookings</a>. ${S.mailed?`We emailed the details to ${esc(S.email)}.`:`We could not send the email, so please keep your reference.`}</p>
 <div class="row"><a class="btn" href="my-bookings.html">My bookings</a><button class="ghost" onclick="reset()">Make another booking</button></div></div>`}
function reset(){S={...S,step:1,rooms:[],refs:null,addons:[],qty:{},err:'',ref:null};render()}

Promise.all([ready,authReady]).then(()=>{restoreDraft();render()});
