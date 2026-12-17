/* ================= GHÉP CÂU ================= */
const B = {list:[], i:0, pool:[], ans:[], done:false, score:0};
function buildStart(){
  B.list = shuffle(SENT.filter(inL)); B.i=0; B.score=0; buildLoad();
}
function buildLoad(){
  const s = B.list[B.i];
  if(!s){ return buildRender(); }
  let order;
  do { order = shuffle(s.t.map((_,i)=>i)); } while(s.t.length>1 && order.every((v,i)=>v===i));
  B.pool = order; B.ans=[]; B.done=false; buildRender();
}
function buildRender(){
  const s = B.list[B.i];
  const box = $('#buildPanel');
  if(!s){
    box.innerHTML = `<div class="result"><div class="score">${B.score}/${B.list.length}</div><p>câu ghép đúng ngay lần đầu</p><button class="btn pri" id="bAgain">Làm lại</button></div>`;
    $('#bAgain').onclick = buildStart; return;
  }
  const cur = B.ans.map(i=>s.t[i]).join('');
  const okSet = [s.t.join(''), ...(s.alt||[])];
  const state = B.done ? (okSet.includes(cur)?'good':'bad') : '';
  box.innerHTML = `
    <div class="qhead"><span>Câu ${B.i+1} / ${B.list.length} · Bài ${s.l}</span><span>Đúng: ${B.score}</span></div>
    <div class="sb-vi">${esc(s.v)}</div>
    <div class="slot ${state}" id="slot">${B.ans.length?B.ans.map((i,k)=>`<button class="tile" data-k="${k}">${esc(s.t[i])}</button>`).join(''):'<span class="muted small">Bấm vào các từ bên dưới theo đúng thứ tự</span>'}</div>
    <div class="tiles" id="pool">${B.pool.map((i,k)=>`<button class="tile" data-p="${k}">${esc(s.t[i])}</button>`).join('')}</div>
    <div id="bFb"></div>
    <div class="qfoot" style="gap:8px">
      <button class="btn" id="bSkip">${ico('skip')}Bỏ qua</button>
      <button class="btn" id="bHint">${ico('bulb')}Gợi ý</button>
      <span class="spacer"></span>
      ${B.done && state==='good' ? `<button class="btn pri" id="bNext">Câu tiếp${ico('right','r')}</button>` : `<button class="btn pri" id="bCheck" ${B.pool.length?'disabled':''}>Kiểm tra</button>`}
    </div>`;
  if(B.done){
    $('#bFb').innerHTML = state==='good'
      ? `<div class="feedback good">${ico('check','fb-ic')}<b>Chính xác!</b> <span class="hz" style="font-size:22px">${esc(s.t.join(''))}</span> ${sayBtn(s.t.join(''))}<br><span style="color:var(--red)">${esc(s.p)}</span></div>`
      : `<div class="feedback bad">${ico('x','fb-ic')}<b>Chưa đúng thứ tự.</b> Bấm vào từ trong ô trên để gỡ ra và thử lại.</div>`;
  }
  box.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{ if(B.done&&state==='good')return; B.done=false; B.ans.push(B.pool.splice(+b.dataset.p,1)[0]); buildRender(); });
  box.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{ if(B.done&&state==='good')return; B.done=false; B.pool.push(B.ans.splice(+b.dataset.k,1)[0]); buildRender(); });
  const chk = $('#bCheck'); if(chk) chk.onclick=()=>{
    B.done=true;
    const ok = okSet.includes(B.ans.map(i=>s.t[i]).join(''));
    if(ok && !s._missed) B.score++;
    if(!ok) s._missed=true;
    if(ok) speak(s.t.join(''));
    buildRender();
  };
  const nx = $('#bNext'); if(nx){ nx.onclick=()=>{ B.i++; buildLoad(); }; nx.focus(); }
  $('#bSkip').onclick = ()=>{ s._missed=true; B.i++; buildLoad(); };
  $('#bHint').onclick = ()=>{ s._missed=true; $('#bFb').innerHTML = `<div class="feedback" style="background:var(--gold-soft)">${ico('bulb','fb-ic')}Pinyin: <b>${esc(s.p)}</b> ${sayBtn(s.t.join(''))}</div>`; };
}
