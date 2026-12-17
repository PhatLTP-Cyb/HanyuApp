/* ================= TRẮC NGHIỆM ================= */
const QTYPES = {
  meaning:{n:'Chữ Hán → Nghĩa',d:'Nhìn chữ Hán, chọn nghĩa tiếng Việt'},
  hanzi:{n:'Nghĩa → Chữ Hán',d:'Đọc nghĩa, chọn đúng chữ Hán'},
  pinyin:{n:'Chữ Hán → Pinyin',d:'Chọn cách đọc đúng (có thanh điệu)'},
  listen:{n:'Nghe → Chữ Hán',d:'Nghe phát âm, chọn chữ Hán'},
  grammar:{n:'Ngữ pháp',d:'Điền từ vào chỗ trống, chọn câu đúng'},
  mix:{n:'Tổng hợp',d:'Trộn tất cả các dạng'}
};
const Q = {type:'meaning', n:10, items:null, i:0, score:0, wrong:[], answered:false};
const normPy = s => strip(s.toLowerCase()).replace(/[\s']/g,'');
function pickDistractors(w, key, pool){
  const seen = new Set([w[key]]);
  const out = [];
  const tryAdd = c => {
    if(out.length>=3) return;
    if(seen.has(c[key])) return;
    if((key==='h'||key==='p') && normPy(c.p)===normPy(w.p)) return; // tránh từ đồng âm
    seen.add(c[key]); out.push(c[key]);
  };
  shuffle(pool).forEach(tryAdd);
  if(out.length<3) shuffle(VOCAB).forEach(tryAdd);
  return out;
}
function makeVocabQ(type, w, pool){
  const key = {meaning:'v',hanzi:'h',pinyin:'p',listen:'h'}[type];
  const opts = shuffle([w[key], ...pickDistractors(w,key,pool)]);
  return {kind:type, w, opts, a:opts.indexOf(w[key]), hzOpts: key==='h'};
}
function makeGrammarQ(g){
  const order = shuffle(g.o.map((o,i)=>i));
  return {kind:'grammar', g, opts:order.map(i=>g.o[i]), a:order.indexOf(g.a), hzOpts:true};
}
function quizSetup(){
  Q.items=null;
  const box = $('#quizPanel');
  box.innerHTML = `<div class="qsetup">
    <h2 style="margin:0">Chọn dạng bài</h2>
    <div class="qtypes">${Object.entries(QTYPES).map(([k,t])=>`<button class="qtype ${Q.type===k?'on':''}" data-qt="${k}"><b>${t.n}</b><span>${t.d}</span>${S.best[k]!=null?`<div class="best">Cao nhất: ${S.best[k]}%</div>`:''}</button>`).join('')}</div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <span class="small muted">Số câu:</span>
      <select id="qN">${[10,20,30].map(n=>`<option ${Q.n===n?'selected':''}>${n}</option>`).join('')}</select>
      <span class="small muted">Phạm vi: ${[...S.lessons].sort().map(l=>'Bài '+l).join(', ')}</span>
      <span class="spacer"></span>
      <button class="btn pri" id="qStart">Bắt đầu${ico('right','r')}</button>
    </div></div>`;
  box.querySelectorAll('[data-qt]').forEach(b=>b.onclick=()=>{ Q.type=b.dataset.qt; box.querySelectorAll('[data-qt]').forEach(x=>x.classList.toggle('on',x===b)); });
  $('#qN').onchange = e => Q.n = +e.target.value;
  $('#qStart').onclick = quizStart;
}
function quizStart(){
  const pool = words();
  const gq = GQ.filter(inL);
  let items = [];
  if(Q.type==='grammar'){
    items = shuffle(gq).slice(0,Q.n).map(makeGrammarQ);
  } else if(Q.type==='mix'){
    const types = ['meaning','hanzi','pinyin','listen','grammar'];
    const ws = shuffle(pool); const gs = shuffle(gq);
    for(let i=0;i<Q.n;i++){
      const t = types[i%types.length];
      if(t==='grammar' && gs.length) items.push(makeGrammarQ(gs.pop()));
      else if(ws.length){ const tt = t==='grammar'?'meaning':t; items.push(makeVocabQ(tt, ws.pop(), pool)); }
    }
    items = shuffle(items);
  } else {
    items = shuffle(pool).slice(0,Q.n).map(w=>makeVocabQ(Q.type,w,pool));
  }
  Object.assign(Q,{items, i:0, score:0, wrong:[], answered:false});
  renderQ();
}
function renderQ(){
  const it = Q.items[Q.i];
  if(!it){ return quizEnd(); }
  Q.answered=false;
  let prompt='';
  if(it.kind==='meaning') prompt = `<div class="ask">Nghĩa của từ này là gì?</div><div class="big">${esc(it.w.h)}</div>`;
  if(it.kind==='pinyin') prompt = `<div class="ask">Từ này đọc là gì?</div><div class="big">${esc(it.w.h)}</div>`;
  if(it.kind==='hanzi') prompt = `<div class="ask">Chữ Hán nào có nghĩa là:</div><div class="mid">${esc(it.w.v)}</div>`;
  if(it.kind==='listen') prompt = `<div class="ask">Nghe và chọn chữ Hán đúng</div><button class="btn pri" style="font-size:20px;padding:14px 26px" data-say="${esc(it.w.h)}">${ico('sound')}Nghe lại</button>`;
  if(it.kind==='grammar'){
    const q = esc(it.g.q).replace('___','<span class="blank"></span>');
    prompt = `<div class="ask">Bài ${it.g.l} · Ngữ pháp${it.g.h?' · <i>'+esc(it.g.h)+'</i>':''}</div><div class="${it.g.hz?'mid':'q'}">${it.g.hz?esc(it.g.q):q}</div>`;
  }
  $('#quizPanel').innerHTML = `
    <div class="qhead"><span>Câu ${Q.i+1} / ${Q.items.length}</span><span>Đúng: ${Q.score}</span></div>
    <div class="prog" style="max-width:none"><i style="width:${Q.i/Q.items.length*100}%"></i></div>
    <div class="qprompt">${prompt}</div>
    <div class="opts">${it.opts.map((o,i)=>`<button class="opt ${it.hzOpts?'hzopt':''}" data-i="${i}"><span class="k">${i+1}</span><span>${esc(o)}</span></button>`).join('')}</div>
    <div id="qFb"></div>
    <div class="qfoot"><button class="btn" id="qQuit">Dừng</button><span class="spacer"></span><button class="btn pri" id="qNext" hidden>${Q.i+1<Q.items.length?'Câu tiếp'+ico('right','r'):'Xem kết quả'}</button></div>`;
  $('#quizPanel').querySelectorAll('.opt').forEach(b=>b.onclick=()=>answerQ(+b.dataset.i));
  $('#qNext').onclick = ()=>{ Q.i++; renderQ(); };
  $('#qQuit').onclick = quizSetup;
  if(it.kind==='listen') setTimeout(()=>speak(it.w.h),250);
}
function answerQ(i){
  if(Q.answered) return; Q.answered=true;
  const it = Q.items[Q.i], ok = i===it.a;
  const btns = $('#quizPanel').querySelectorAll('.opt');
  btns.forEach((b,j)=>{ b.disabled=true; if(j===it.a) b.classList.add('right'); if(j===i&&!ok) b.classList.add('wrong'); });
  let info = '';
  if(it.kind==='grammar') info = esc(it.g.x);
  else info = `<span class="hz" style="font-size:22px">${esc(it.w.h)}</span> <b style="color:var(--red)">${esc(it.w.p)}</b> · ${esc(it.w.v)} ${sayBtn(it.w.h)}`;
  if(ok) Q.score++;
  else {
    Q.wrong.push(it);
    if(it.w){ S.known.delete(it.w.id); saveKnown(); }
  }
  $('#qFb').innerHTML = `<div class="feedback ${ok?'good':'bad'}">${ok?ico('check','fb-ic')+'<b>Chính xác!</b> ':ico('x','fb-ic')+'<b>Chưa đúng.</b> '}${info}</div>`;
  $('#qNext').hidden=false;
  if(it.w && it.kind!=='listen') speak(it.w.h);
}
function quizEnd(){
  const pct = Math.round(Q.score/Q.items.length*100);
  if(S.best[Q.type]==null || pct>S.best[Q.type]){ S.best[Q.type]=pct; store.set('best',S.best); }
  renderStats();
  const msg = pct===100?'Xuất sắc!':pct>=80?'Rất tốt!':pct>=60?'Khá ổn, cố thêm chút nữa nhé.':'Ôn lại thêm rồi làm lần nữa nhé.';
  $('#quizPanel').innerHTML = `<div class="result">
    <div class="muted">${esc(QTYPES[Q.type].n)}</div>
    <div class="score">${Q.score}/${Q.items.length}</div>
    <div style="font-size:18px">${pct}% · ${msg}</div>
    ${Q.wrong.length?`<div class="wronglist"><b>Các câu sai cần ôn lại:</b>${Q.wrong.map(it=>it.kind==='grammar'
      ?`<div><span class="hz" style="font-size:18px">${esc(it.g.q.replace('___','【'+it.g.o[it.g.a]+'】'))}</span><br><span class="muted">${esc(it.g.x)}</span></div>`
      :`<div>${sayBtn(it.w.h)}<span class="hz" style="font-size:22px">${esc(it.w.h)}</span> <b style="color:var(--red)">${esc(it.w.p)}</b> · ${esc(it.w.v)}</div>`).join('')}
      <p class="small muted">Các từ làm sai đã được chuyển về trạng thái "chưa thuộc" để ôn ở phần Thẻ nhớ.</p></div>`:''}
    <div style="display:flex;gap:10px;justify-content:center;margin-top:16px">
      <button class="btn" id="qBack">Chọn dạng khác</button>
      <button class="btn pri" id="qAgain">Làm lại</button>
    </div></div>`;
  $('#qBack').onclick = quizSetup;
  $('#qAgain').onclick = quizStart;
}
