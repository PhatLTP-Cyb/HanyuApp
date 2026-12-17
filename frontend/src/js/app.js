/* ================= KHUNG CHUNG ================= */
function renderStats(){
  const all = VOCAB.length, k = VOCAB.filter(w=>S.known.has(w.id)).length;
  const bests = Object.values(S.best);
  const top = bests.length ? Math.max(...bests) : null;
  $('#stats').innerHTML =
    `<div class="stat"><b>${all}</b>từ vựng</div>`+
    `<div class="stat"><b>${GRAMMAR.length}</b>điểm ngữ pháp</div>`+
    `<div class="stat"><b>${k}</b>từ đã thuộc</div>`+
    (top!==null?`<div class="stat"><b>${top}%</b>điểm cao nhất</div>`:'');
}
function renderChips(){
  const allOn = S.lessons.size===5;
  let h = `<button class="chip ${allOn?'on':''}" data-l="all">Tất cả</button>`;
  for(let i=1;i<=5;i++) h += `<button class="chip ${S.lessons.has(i)&&!allOn?'on':''}" data-l="${i}" title="${esc(LESSONS[i])}">Bài ${i}</button>`;
  $('#lessonChips').innerHTML = h;
}
$('#lessonChips').onclick = e => {
  const b = e.target.closest('[data-l]'); if(!b) return;
  const v = b.dataset.l;
  if(v==='all') S.lessons = new Set([1,2,3,4,5]);
  else {
    const n=+v;
    if(S.lessons.size===5) S.lessons = new Set([n]);
    else if(S.lessons.has(n)){ S.lessons.delete(n); if(!S.lessons.size) S.lessons=new Set([1,2,3,4,5]); }
    else S.lessons.add(n);
  }
  store.set('lessons',[...S.lessons]);
  renderChips(); refresh(true);
};
$('#tabs').onclick = e => {
  const b = e.target.closest('button[data-tab]'); if(!b) return;
  S.tab = b.dataset.tab;
  $$('#tabs button[data-tab]').forEach(x=>x.setAttribute('aria-pressed', String(x===b)));
  $$('section[id^=tab-]').forEach(s=>s.hidden = s.id!=='tab-'+S.tab);
  refresh(false);
};
function refresh(lessonChanged){
  renderStats();
  if(S.tab==='vocab') renderVocab();
  if(S.tab==='flash'){ if(lessonChanged||!FC.deck.length) buildDeck(); renderFC(); }
  if(S.tab==='grammar') renderGrammar();
  if(S.tab==='quiz'){ if(lessonChanged||!Q.items) quizSetup(); }
  if(S.tab==='build'){ if(lessonChanged||!B.list.length) buildStart(); }
  if(S.tab==='dialog') renderDialogs();
  if(S.tab==='write') wrRender();
  if(S.tab==='react'){ if(lessonChanged||!RX.cards.length) rxBuild(); else rxRender(); }
}

/* ================= PHÍM TẮT ================= */
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,select,textarea')) return;
  if(e.key==='Enter' && e.target.closest('button')) return; // để nút tự xử lý, tránh bấm 2 lần
  if(S.tab==='flash'){
    if(e.code==='Space'){ e.preventDefault(); if(e.target.blur) e.target.blur(); fcFlip(); }
    else if(e.key==='ArrowRight') fcMove(1);
    else if(e.key==='ArrowLeft') fcMove(-1);
    else if(e.key==='1') fcMark(false);
    else if(e.key==='2') fcMark(true);
    else if(e.key.toLowerCase()==='s'){ const w=FC.deck[FC.i]; if(w) speak(w.h); }
  }
  if(S.tab==='write'){ if(e.key==='ArrowRight') wrGo(W.i+1); else if(e.key==='ArrowLeft') wrGo(W.i-1); }
  if(S.tab==='quiz' && Q.items){
    if(/^[1-4]$/.test(e.key) && !Q.answered){ const it=Q.items[Q.i]; if(it && +e.key<=it.opts.length) answerQ(+e.key-1); }
    else if(e.key==='Enter' && Q.answered){ e.preventDefault(); Q.i++; renderQ(); }
  }
});

renderChips(); refresh(true);
const linkedTab = $$('#tabs button[data-tab]').find(button => location.hash === '#tab-' + button.dataset.tab);
linkedTab?.click();
$('#exportProgress').addEventListener('click', () => {
  const snapshot = { known: store.get('known', []), best: store.get('best', {}), wrDone: store.get('wrDone', []) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hanyu-hsk1-progress.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
