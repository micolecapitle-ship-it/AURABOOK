// Data layer: every place the site reads or saves data goes through Supabase (see js/supabase.js).

// Everything below has a built-in default and is replaced by the live values the hotel admin sets in Supabase
// (tables: settings, locations, addons, room_types). If Supabase can't be reached the defaults are used.
let LOCS=['Manila','Cebu','Tagaytay'];
let ADDONS=[{id:'bf',name:'Breakfast (per guest / night)',price:2000,per:'gn'},{id:'ap',name:'Airport pickup',price:3000,per:'once'},{id:'spa',name:'Spa session',price:1000,per:'once'}];
let SETTINGS={vat:.12,free_cancel_hours:48,max_nights:30,bookings_open:true,checkin_from:'14:00',min_lead_hours:2,closed_message:'Online booking is paused right now. Please check back soon.',banner_on:false,banner_text:''};
let VAT=SETTINGS.vat;
let LEGAL={};   // Terms and Privacy text written by the admin (table legal_pages)

// Room types: start with these defaults, then replace them with the live list from the database (table room_types).
let TYPES=[{id:'std',name:'Standard Room',max:2,price:2500,stock:5},{id:'dlx',name:'Deluxe Room',max:3,price:4200,stock:3},{id:'fam',name:'Family Suite',max:5,price:7000,stock:2}];
let MAXOCC=Math.max(...TYPES.map(t=>t.max));
const DEFAULT_PHOTO={std:'images/room-standard.jpg?v=2',dlx:'images/room-deluxe.jpg',fam:'images/room-family.jpg'};   // pictures built into the website
const roomPhoto=t=>t.img||DEFAULT_PHOTO[t.id]||'';   // a photo uploaded by the admin wins over the built-in one
const loadPart=(q,apply,what)=>Promise.resolve(q).then(({data,error})=>{if(error)throw error;apply(data)}).catch(e=>console.warn('Could not load '+what+' from Supabase, using defaults.',e));
const ready=Promise.all([
  loadPart(SB.from('room_types').select('id,name,max_guests,price,stock,image_url').order('price').then(r=>r.error?SB.from('room_types').select('id,name,max_guests,price,stock').order('price'):r),data=>{
    if(data&&data.length){TYPES=data.map(r=>({id:r.id,name:r.name,max:r.max_guests,price:Number(r.price),stock:r.stock,img:/^https:\/\//i.test(r.image_url||'')?r.image_url:''}));MAXOCC=Math.max(...TYPES.map(t=>t.max))}},'room types'),
  loadPart(SB.from('settings').select('*').eq('id',1).maybeSingle(),data=>{
    if(data){SETTINGS={...SETTINGS,...data,vat:Number(data.vat)};VAT=SETTINGS.vat}},'settings'),
  loadPart(SB.from('locations').select('name').eq('active',true).order('sort'),data=>{if(data&&data.length)LOCS=data.map(r=>r.name)},'locations'),
  loadPart(SB.from('addons').select('*').eq('active',true).order('sort'),data=>{if(data)ADDONS=data.map(r=>({id:r.id,name:r.name,price:Number(r.price),per:r.per,max:Number(r.max_qty)||10}))},'add-ons'),
  loadPart(document.querySelector('[data-legal]')?SB.from('legal_pages').select('id,body,updated_at'):Promise.resolve({data:null}),data=>{if(data)data.forEach(r=>{LEGAL[r.id]=r})},'legal pages')
]).then(()=>{applySiteSettings();applyLegal()});

// Banner message and the cancellation / VAT wording in the footers, controlled by the admin.
function applySiteSettings(){
  document.querySelectorAll('[data-cancel]').forEach(e=>e.textContent=SETTINGS.free_cancel_hours);
  document.querySelectorAll('[data-vat]').forEach(e=>e.textContent=Math.round(SETTINGS.vat*10000)/100);
  // Note under the room cards (Rooms & Rates page), written by the admin. {vat} and {locations} fill in automatically.
  const rn=document.querySelector('[data-rates-note]');
  if(rn&&typeof SETTINGS.rates_note==='string'){
    const t=SETTINGS.rates_note.trim();
    if(!t)rn.hidden=true;
    else rn.textContent=t.replace(/\{vat\}/gi,Math.round(SETTINGS.vat*10000)/100).replace(/\{locations\}/gi,LOCS.join(', '));
  }
  applySitePictures();
  applyOffer();
  if(SETTINGS.banner_on&&SETTINGS.banner_text&&!document.querySelector('.site_banner')){
    const b=document.createElement('div');b.className='site_banner';b.setAttribute('role','status');b.textContent=SETTINGS.banner_text;
    document.body.insertBefore(b,document.body.firstChild);
  }
}

// Pictures the admin can replace (admin > Website > Website pictures): the home banner ("hero") and About Us ("about").
// The last pictures seen are remembered in the browser so a returning visitor does not first see the built-in one.
function paintSitePictures(p){
  document.querySelectorAll('img[data-site-img]').forEach(img=>{
    if(!img.dataset.def)img.dataset.def=img.getAttribute('src');
    const u=p&&p[img.dataset.siteImg],want=(u&&/^https:\/\//i.test(u))?u:img.dataset.def;
    if(img.getAttribute('src')!==want)img.src=want;
    img.classList.toggle('custom_pic',want!==img.dataset.def);
  });
}
function applySitePictures(){
  if(!('hero_image_url' in SETTINGS)&&!('about_image_url' in SETTINGS))return;   // step 10 not run yet: keep the built-in pictures
  const p={hero:SETTINGS.hero_image_url||'',about:SETTINGS.about_image_url||''};
  paintSitePictures(p);
  try{localStorage.setItem('aura.sitepics',JSON.stringify(p))}catch(e){}
}
try{paintSitePictures(JSON.parse(localStorage.getItem('aura.sitepics')||'null'))}catch(e){}

// "What We Offer" (home and Services pages): heading and the four cards' titles and descriptions, written by the admin
// (admin > Website controls). Plain text only. Remembered in the browser like the pictures, so there is no flash of the old text.
function paintOffer(o){
  document.querySelectorAll('.we_do[data-offer]').forEach(sec=>{
    const set=(el,v,max)=>{if(!el)return;if(el.dataset.def===undefined)el.dataset.def=el.textContent;
      el.textContent=(typeof v==='string'&&v.trim())?v.trim().slice(0,max):el.dataset.def};
    set(sec.querySelector('.titlepage h2'),o&&o.heading,60);
    const boxes=sec.querySelectorAll('.we_box'),items=o&&Array.isArray(o.items)?o.items:[];
    boxes.forEach((b,i)=>{const it=items[i]||{};set(b.querySelector('h3'),it.title,40);
      const p=b.querySelector('p');if(p){if(p.dataset.def===undefined)p.dataset.def=p.textContent;
        p.textContent=(typeof it.text==='string'&&it.text.trim())?it.text.trim().slice(0,200):p.dataset.def}});
  });
}
function applyOffer(){
  if(!('offer_content' in SETTINGS))return;   // step 11 not run yet: keep the built-in text
  const o=SETTINGS.offer_content&&typeof SETTINGS.offer_content==='object'?SETTINGS.offer_content:null;
  paintOffer(o);
  try{localStorage.setItem('aura.offer',JSON.stringify(o))}catch(e){}
}
try{paintOffer(JSON.parse(localStorage.getItem('aura.offer')||'null'))}catch(e){}

// Terms and Privacy pages: the admin writes the text in a few simple marks (## heading, - bullet, > notice, **bold**,
// *italic*, [link](url), {vat}, {cancel_hours}). Everything is escaped first, so the text can never run code.
function legalHtml(src){
  const e=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const vat=Math.round(SETTINGS.vat*10000)/100,hrs=SETTINGS.free_cancel_hours;
  const inl=t=>e(t).replace(/\{vat\}/gi,vat).replace(/\{cancel_hours\}/gi,hrs)
    .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\*(.+?)\*/g,'<em>$1</em>')
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:|tel:|[a-z0-9-]+\.html)[^)\s]*)\)/gi,(m,tx,u)=>'<a href="'+u+'"'+(/^https?:/i.test(u)?' target="_blank" rel="noopener"':'')+'>'+tx+'</a>');
  const out=[];let list=null,para=[];
  const flushP=()=>{if(para.length){out.push('<p>'+inl(para.join(' '))+'</p>');para=[]}};
  const flushL=()=>{if(list){out.push('<ul>'+list.map(x=>'<li>'+inl(x)+'</li>').join('')+'</ul>');list=null}};
  String(src).replace(/\r/g,'').split('\n').forEach(raw=>{
    const l=raw.trim();let m;
    if(!l){flushP();flushL();return}
    if((m=l.match(/^##\s+(.*)$/))){flushP();flushL();out.push('<h3>'+inl(m[1])+'</h3>')}
    else if((m=l.match(/^-\s+(.*)$/))){flushP();(list=list||[]).push(m[1])}
    else if((m=l.match(/^>\s?(.*)$/))){flushP();flushL();out.push('<div class="demo_note">'+inl(m[1])+'</div>')}
    else{flushL();para.push(l)}
  });
  flushP();flushL();
  return out.join('\n');
}
function applyLegal(){
  const el=document.querySelector('[data-legal]');if(!el)return;
  const row=LEGAL[el.dataset.legal];
  if(!row||!String(row.body||'').trim())return;   // nothing saved yet: keep the text that is built into the page
  el.innerHTML=legalHtml(row.body);
  const d=document.querySelector('[data-legal-date]');
  if(d&&row.updated_at)d.textContent='Last updated: '+new Date(row.updated_at).toLocaleDateString('en-PH',{year:'numeric',month:'long',day:'numeric',timeZone:'Asia/Manila'});
}

// Logged-in guest (null when logged out). Kept in memory; Supabase keeps the real session.
let CUR=null;
const toUser=s=>{
  if(!s||!s.user)return null;
  const m=s.user.user_metadata||{};
  return{id:s.user.id,email:s.user.email,name:m.name||'',phone:m.phone||''};
};
const authReady=sessionReady.then(s=>{CUR=toUser(s)});
SB.auth.onAuthStateChange((event,session)=>{CUR=toUser(session)});
const currentUser=()=>CUR;

// Rooms still free for a hotel location, room type and dates (counts everyone's bookings, shows none of them).
async function free(loc,type,from,to){
  const {data,error}=await SB.rpc('rooms_left',{p_loc:loc,p_type:type,p_from:from,p_to:to});
  if(error)throw error;
  return Number(data);
}

// Save a booking for the logged-in guest. The database checks everything again: it sets the guest id, the status (always
// 'received'), the final price and availability, so the total sent here is only a placeholder.
async function addBooking(b){
  const {data,error}=await SB.from('bookings').insert({
    ref:b.ref,guest:b.guest,phone:b.phone,loc:b.loc,type:b.type,
    check_in:b.from,check_out:b.to,check_in_time:b.time,guests:b.guests,
    addons:b.addons,total:b.total,pay:b.pay,
    ...(b.qty&&Object.keys(b.qty).length?{addon_qty:b.qty}:{})   // only sent when a Custom quantity add-on was chosen (needs step15)
  }).select('total').single();
  if(error)throw error;
  return data||{};
}

// Several rooms in one go (all saved together or not at all). Needs supabase/step16-multi-room.sql.
async function addBookingGroup(rows){
  const {data,error}=await SB.rpc('create_booking_group',{p_rows:rows.map(b=>({
    ref:b.ref,group_ref:b.group_ref,guest:b.guest,phone:b.phone,loc:b.loc,type:b.type,
    check_in:b.from,check_out:b.to,check_in_time:b.time,guests:b.guests,addons:b.addons,
    total:b.total,pay:b.pay,addon_qty:b.qty&&Object.keys(b.qty).length?b.qty:{}}))});
  if(error)throw error;
  return (data||[]).map(r=>({ref:r.out_ref,total:r.out_total}));
}

// The logged-in guest's own bookings (Row Level Security returns only their rows), newest first.
async function myBookings(){
  const cols='ref,loc,type,check_in,check_out,check_in_time,guests,addons,total,status,created_at,room_no,cancelled_by';
  let r=await SB.from('bookings').select(cols+',pay_status,addon_qty,group_ref').order('created_at',{ascending:false});
  if(r.error)r=await SB.from('bookings').select(cols+',pay_status,addon_qty').order('created_at',{ascending:false});   // rooms not grouped yet (step16)
  if(r.error)r=await SB.from('bookings').select(cols+',pay_status').order('created_at',{ascending:false});   // quantities not set up yet (step15)
  if(r.error)r=await SB.from('bookings').select(cols).order('created_at',{ascending:false});   // payment status not set up yet (step6)
  if(r.error)throw r.error;
  return r.data||[];
}
// Cancel one of the guest's own bookings. The database enforces the free-cancellation window.
async function cancelBooking(ref){
  const {error}=await SB.rpc('cancel_my_booking',{p_ref:ref});
  if(error)throw error;
}
