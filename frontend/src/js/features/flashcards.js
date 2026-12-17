/* ================= THẺ NHỚ ================= */
const FC = {deck:[], i:0, front:'hz', onlyNew:false};
function buildDeck(){
  let d = words(); if(FC.onlyNew) d = d.filter(w=>!S.known.has(w.id));
  FC.deck = shuffle(d); FC.i = 0;
}
function renderFC(){
  const card = $('#fc'); card.classList.remove('flip');
  const w = FC.deck[FC.i];
  if(!w){
    $('#fcFront').innerHTML = `<div class="vi-big">${ico('flag')} Hết thẻ!</div><div class="ex">${FC.onlyNew?'Bạn đã thuộc hết các từ trong phạm vi này.':'Không có từ nào trong phạm vi đã chọn.'}</div>`;
    $('#fcBack').innerHTML=''; $('#fcCount').textContent=''; return;
  }
  const known = S.known.has(w.id);
  const hzSide = `<div class="big">${esc(w.h)}</div>`;
  const viSide = `<div class="vi-big">${esc(w.v)}</div>`;
  const ex = w.ex ? `<div class="ex"><div class="hz">${esc(w.ex)}</div>${esc(w.exv)}</div>` : '';
  const tag = `<span class="tag">Bài ${w.l} · ${esc(LESSONS[w.l])}${known?' · đã thuộc':''}</span>`;
  if(FC.front==='hz'){
    $('#fcFront').innerHTML = tag+hzSide+`<span class="hint">Bấm vào thẻ hoặc nhấn Space để lật</span>`;
    $('#fcBack').innerHTML = tag+`<div class="big" style="font-size:54px">${esc(w.h)}</div><div class="py">${esc(w.p)}</div>`+viSide+ex;
  } else {
    $('#fcFront').innerHTML = tag+viSide+`<span class="hint">Nhớ ra chữ Hán chưa? Lật thẻ để kiểm tra</span>`;
    $('#fcBack').innerHTML = tag+hzSide+`<div class="py">${esc(w.p)}</div>`+ex;
  }
  $('#fcCount').textContent = `Thẻ ${FC.i+1} / ${FC.deck.length}`;
}
function fcFlip(){
  const c=$('#fc'); c.classList.toggle('flip');
  if(c.classList.contains('flip') && FC.deck[FC.i]) speak(FC.deck[FC.i].h);
}
function fcMove(d){ if(!FC.deck.length) return; FC.i = (FC.i+d+FC.deck.length)%FC.deck.length; renderFC(); }
function fcMark(yes){
  const w = FC.deck[FC.i]; if(!w) return;
  yes ? S.known.add(w.id) : S.known.delete(w.id); saveKnown(); renderStats();
  if(FC.onlyNew && yes){ FC.deck.splice(FC.i,1); if(FC.i>=FC.deck.length) FC.i=0; renderFC(); }
  else fcMove(1);
}
$('#fc').onclick = fcFlip;
$('#fcPrev').onclick = ()=>fcMove(-1);
$('#fcNext').onclick = ()=>fcMove(1);
$('#fcYes').onclick = ()=>fcMark(true);
$('#fcNo').onclick = ()=>fcMark(false);
$('#fcSpeak').onclick = ()=>{ const w=FC.deck[FC.i]; if(w) speak(w.h); };
$('#fcShuffle').onclick = ()=>{ buildDeck(); renderFC(); };
$('#fcOnlyNew').onclick = e => { FC.onlyNew=!FC.onlyNew; e.target.classList.toggle('on',FC.onlyNew); buildDeck(); renderFC(); };
$$('[data-front]').forEach(b=>b.onclick=()=>{ FC.front=b.dataset.front; $$('[data-front]').forEach(x=>x.classList.toggle('on',x===b)); renderFC(); });
