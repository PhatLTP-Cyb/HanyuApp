/* ================= PHẢN XẠ ================= */
const RX = { cards:[], show:new Set(store.get('rxShow',['h'])), mode:store.get('rxMode','say'), auto:store.get('rxAuto',true) };
// mỗi thẻ: {w, down, open:Set(thuộc tính đã lộ), res:null|'ok'|'bad'|'half', t0, sec}
function rxBuild(){ RX.cards = words().map(w=>({w, down:false, open:new Set(), res:null, t0:0, sec:null, typed:''})); rxRender(); }
const TONE = {a:'āáǎà',e:'ēéěè',i:'īíǐì',o:'ōóǒò',u:'ūúǔù','ü':'ǖǘǚǜ'};
function pyNum2Mark(str){ // "ni3hao3", "nv3er2" -> "nǐhǎo", "nǚér"
  return str.replace(/v/g,'ü').replace(/([a-zü]+)([0-5])/g,(m,syl,t)=>{
    t=+t; if(!t||t===5) return syl;
    let i = syl.search(/[ae]/); if(i<0) i = syl.indexOf('ou'); if(i<0){ const vs=[...syl].map((c,k)=>TONE[c]?k:-1).filter(k=>k>=0); i = vs.length?vs[vs.length-1]:-1; }
    return i<0 ? syl : syl.slice(0,i)+TONE[syl[i]][t-1]+syl.slice(i+1);
  });
}
const pyNorm = s => pyNum2Mark(s.toLowerCase().normalize('NFC').replace(/[\s'’·\-]/g,'')).normalize('NFC');
const pyBare = s => s.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ü/g,'u').replace(/v/g,'u');
function rxCheck(c, input){
  const a = pyNorm(input), b = pyNorm(c.w.p);
  if(!a) return null;
  return a===b ? 'ok' : pyBare(a)===pyBare(b) ? 'half' : 'bad';
}
function rxScore(){
  const n=RX.cards.length, ok=RX.cards.filter(c=>c.res==='ok').length, half=RX.cards.filter(c=>c.res==='half').length, bad=RX.cards.filter(c=>c.res==='bad').length;
  const times=RX.cards.filter(c=>c.sec!=null).map(c=>c.sec), avg = times.length ? (times.reduce((a,b)=>a+b,0)/times.length).toFixed(1) : '–';
  $('#rxScore').innerHTML = `<span>Thẻ: <b>${n}</b></span><span>Đang úp: <b>${RX.cards.filter(c=>c.down).length}</b></span><span style="color:var(--green)">Đúng: <b>${ok}</b></span>${half?`<span style="color:var(--gold)">Sai thanh: <b>${half}</b></span>`:''}<span style="color:var(--red)">Sai: <b>${bad}</b></span><span>Phản xạ TB: <b>${avg}</b> giây</span>`;
}
function rxFace(c,i){
  const w=c.w, all = c.res!=null || c.open.has('all');
  const vis = k => RX.show.has(k) || c.open.has(k) || all;
  const slot = (k,lbl) => `<button class="rx-slot" data-rxo="${k}">${lbl}</button>`;
  let py;
  if(vis('p')) py = `<div class="rx-p">${esc(w.p)}</div>`;
  else if(RX.mode==='type') py = `<input data-rxi="${i}" placeholder="gõ pinyin, vd: ni3hao3" value="${esc(c.typed)}" autocomplete="off" spellcheck="false">`;
  else py = slot('p','Pinyin ?');
  const msg = c.res==='ok'?`<span style="color:var(--green)">Chính xác!</span>`:c.res==='half'?`<span style="color:var(--gold)">Đúng âm, sai thanh điệu</span>`:c.res==='bad'?`<span style="color:var(--red)">${c.typed?'Bạn gõ: '+esc(c.typed):'Chưa nhớ'}</span>`:'';
  const act = c.res!=null
    ? `<span class="rx-t">${c.sec!=null?c.sec.toFixed(1)+' giây':''}</span>${sayBtn(w.h)}<button class="ic" data-rxd="${i}" title="Úp lại">${ico('redo')}</button>`
    : RX.mode==='type' && !vis('p')
      ? `<button class="btn ok" data-rxc="${i}">${ico('check')}Kiểm tra</button>`
      : `<button class="btn" data-rxm="${i}" data-r="bad" title="Chưa nhớ">${ico('x')}</button><button class="btn" data-rxa="${i}">Đáp án</button><button class="btn ok" data-rxm="${i}" data-r="ok" title="Nhớ đúng">${ico('check')}</button>`;
  return `<div class="rx-h">${vis('h')?esc(w.h):slot('h','Chữ Hán ?')}</div>${py}
    <div class="rx-v">${vis('v')?esc(w.v):slot('v','Nghĩa ?')}</div><div class="rx-msg">${msg}</div><div class="rx-act">${act}</div>`;
}
function rxRender(){
  $$('[data-rxs]').forEach(b=>b.classList.toggle('on',RX.show.has(b.dataset.rxs)));
  $('#rxMode').value = RX.mode; $('#rxAuto').classList.toggle('on',RX.auto);
  $('#rxGrid').innerHTML = RX.cards.map((c,i)=>`<div class="rx${c.down?' down':''}${c.res==='ok'?' ok':c.res==='bad'||c.res==='half'?' bad':''}" data-i="${i}">
    <div class="rx-in"><div class="rx-f">${c.down?'':rxFace(c,i)}</div><div class="rx-b" data-rxflip="${i}"><span class="n">${i+1}</span></div></div></div>`).join('');
  rxScore();
}
function rxCard(i){ const el=$(`#rxGrid .rx[data-i="${i}"]`), c=RX.cards[i]; if(!el) return;
  el.className = `rx${c.down?' down':''}${c.res==='ok'?' ok':c.res==='bad'||c.res==='half'?' bad':''}`;
  if(!c.down) el.querySelector('.rx-f').innerHTML = rxFace(c,i);
  rxScore();
}
function rxFinish(i,res){
  const c=RX.cards[i]; c.res=res; c.sec = c.t0 ? (performance.now()-c.t0)/1000 : null; c.open.add('all');
  rxCard(i); if(RX.auto) speak(c.w.h);
}
$('#rxGrid').addEventListener('click',e=>{
  const t = e.target.closest('[data-rxflip],[data-rxo],[data-rxm],[data-rxa],[data-rxc],[data-rxd]'); if(!t) return;
  const card = t.closest('.rx'), i = +card.dataset.i, c = RX.cards[i];
  if(t.dataset.rxflip!=null){ c.down=false; c.open=new Set(); c.res=null; c.typed=''; c.t0=performance.now(); c.sec=null; rxCard(i);
    const inp = card.querySelector('input'); if(inp) setTimeout(()=>inp.focus(),350); return; }
  if(t.dataset.rxo){ c.open.add(t.dataset.rxo); rxCard(i); return; }
  if(t.dataset.rxa!=null){ c.open.add('all'); c.res=null; const f=card.querySelector('.rx-f');
    f.innerHTML = rxFace({...c, open:new Set(['h','p','v'])},i).replace(/<button class="btn" data-rxa[^>]*>Đáp án<\/button>/,''); if(RX.auto) speak(c.w.h); return; }
  if(t.dataset.rxm!=null){ rxFinish(i, t.dataset.r); return; }
  if(t.dataset.rxc!=null){ const v=card.querySelector('input').value; c.typed=v; const r=rxCheck(c,v); if(r) rxFinish(i,r); else card.querySelector('input').focus(); return; }
  if(t.dataset.rxd!=null){ c.down=true; c.res=null; c.sec=null; c.typed=''; rxCard(i); }
});
$('#rxGrid').addEventListener('keydown',e=>{
  const inp = e.target.closest('[data-rxi]'); if(!inp) return;
  if(e.key==='Enter'){ e.preventDefault(); const i=+inp.dataset.rxi, c=RX.cards[i]; c.typed=inp.value; const r=rxCheck(c,inp.value); if(!r) return; rxFinish(i,r);
    const nx = RX.cards.findIndex((x,k)=>k>i && x.down); // nhảy sang thẻ úp kế tiếp
    if(nx>=0) $(`#rxGrid .rx[data-i="${nx}"]`).scrollIntoView({block:'nearest',behavior:'smooth'}); }
});
$('#rxGrid').addEventListener('input',e=>{ const inp=e.target.closest('[data-rxi]'); if(inp) RX.cards[+inp.dataset.rxi].typed = inp.value; });
$$('[data-rxs]').forEach(b=>b.onclick=()=>{ const k=b.dataset.rxs; RX.show.has(k)?RX.show.delete(k):RX.show.add(k); store.set('rxShow',[...RX.show]); rxRender(); });
$('#rxMode').onchange = e=>{ RX.mode=e.target.value; store.set('rxMode',RX.mode); rxRender(); };
$('#rxAuto').onclick = ()=>{ RX.auto=!RX.auto; store.set('rxAuto',RX.auto); rxRender(); };
$('#rxDown').onclick = ()=>{ RX.cards.forEach(c=>{ c.down=true; c.res=null; c.sec=null; c.typed=''; c.open=new Set(); }); rxRender(); };
$('#rxUp').onclick = ()=>{ RX.cards.forEach(c=>{ if(c.down){ c.down=false; c.open=new Set(); c.t0=performance.now(); } }); rxRender(); };
$('#rxWrong').onclick = ()=>{ let n=0; RX.cards.forEach(c=>{ if(c.res==='bad'||c.res==='half'){ c.down=true; c.res=null; c.sec=null; c.typed=''; c.open=new Set(); n++; } }); rxRender(); if(!n) $('#rxScore').insertAdjacentHTML('beforeend','<span>Chưa có thẻ sai nào.</span>'); };
$('#rxShuf').onclick = ()=>{ RX.cards = shuffle(RX.cards); rxRender(); const g=$('#rxGrid'); g.classList.remove('shuffling'); void g.offsetWidth; g.classList.add('shuffling'); setTimeout(()=>g.classList.remove('shuffling'),600); };
