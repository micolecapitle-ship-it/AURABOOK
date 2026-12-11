// Fills the room-rate cards on the home and rooms pages from the database (js/data.js), so prices are edited in one place.
(function(){
  const el=document.querySelectorAll('[data-rooms]');
  if(!el.length||typeof TYPES==='undefined')return;
  const peso=n=>'₱'+Number(n).toLocaleString('en-PH');
  const blurb={std:['Queen bed, air-conditioning, Wi-Fi','Private bathroom with hot shower'],dlx:['King bed with city or garden view','Seating area and work desk'],fam:['Two bedrooms with a shared living area','Best for families and small groups']};
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  ready.then(()=>{
    const html=TYPES.map(t=>`<div class="col-md-4"><div class="room_card">
      ${roomPhoto(t)?`<div class="room_img"><img src="${esc(roomPhoto(t))}" alt="${esc(t.name)}" loading="lazy" width="600" height="600" data-d="${DEFAULT_PHOTO[t.id]||''}" onerror="this.onerror=null;if(this.dataset.d)this.src=this.dataset.d;else this.parentNode.style.display='none'"></div>`:''}
      <div class="room_body">
        <span class="room_name">${esc(t.name)}</span>
        <div class="room_price">${peso(t.price)}<small> / night</small></div>
        <p class="room_guests">Up to ${t.max} guests</p>
        <ul>${(blurb[t.id]||[]).map(x=>`<li>${x}</li>`).join('')}</ul>
        <a class="read_more" href="book.html">Book Now</a>
      </div></div></div>`).join('');
    el.forEach(e=>e.innerHTML=html);
    document.querySelectorAll('[data-locs]').forEach(e=>e.textContent=LOCS.join(', '));
  });
})();
