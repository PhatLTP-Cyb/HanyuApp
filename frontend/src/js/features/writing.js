/* ================= LUYỆN VIẾT (thứ tự nét) =================
   Hanzi Writer (MIT) + dữ liệu nét Make Me a Hanzi, lưu sẵn trong vendor/; thiếu thì tải từ jsDelivr. */
const HW_SRC = 'https://cdn.jsdelivr.net/npm/hanzi-writer@3.7/dist/hanzi-writer.min.js';
const W = { list:[], i:0, ch:null, mode:'watch', speed:1, writer:null, data:null, loading:null, step:0, looping:false,
  done:new Set(store.get('wrDone',[])), rulesDone:false };
const WR_RULES = [
  ['先横后竖','Ngang trước, sổ sau','十干'],
  ['先撇后捺','Phẩy trước, mác sau','人八大'],
  ['从上到下','Trên trước, dưới sau','三字爸'],
  ['从左到右','Trái trước, phải sau','你明妈'],
  ['从外到内','Ngoài trước, trong sau','月同问'],
  ['先里头后封口','Vào nhà rồi mới đóng cửa','日四国'],
  ['先中间后两边','Giữa trước, hai bên sau','小水'],
  ['点最后写','Nét chấm góc trên phải viết sau cùng','我书'],
  ['辶 最后写','Bộ 辶 bao dưới trái viết sau cùng','这还'],
];
const WR_STROKES = [['横','一','ngang'],['竖','丨','sổ'],['撇','丿','phẩy'],['捺','㇏','mác'],['点','丶','chấm'],['提','㇀','hất'],['折','𠃍','gập'],['钩','亅','móc']];
function hwLoad(){
  if(window.HanziWriter) return Promise.resolve();
  if(W.loading) return W.loading;
  return W.loading = new Promise((ok,no)=>{
    const sc = document.createElement('script'); sc.src = HW_SRC; sc.onload = ok;
    sc.onerror = ()=>{ W.loading = null; sc.remove(); no(new Error('net')); };
    document.head.appendChild(sc);
  });
}
function wrNet(show){
  const n = $('#wrNet'); n.hidden = !show;
  if(show) n.innerHTML = `${ico('alert','fb-ic')}Không tải được dữ liệu nét chữ. Chữ này không có trong dữ liệu lưu sẵn (thư mục <b>vendor</b>) nên cần <b>kết nối Internet</b> để tải. Kiểm tra mạng rồi bấm lại chữ cần xem.`;
}
function wrChars(){
  const seen = new Map();
  words().forEach(w=>{ for(const c of w.h) if(/\p{Script=Han}/u.test(c) && !seen.has(c)) seen.set(c,{c,w}); });
  return [...seen.values()];
}
function wrRender(){
  W.list = wrChars();
  const idx = W.list.findIndex(x=>x.c===W.ch);
  W.i = idx<0 ? 0 : idx;
  $('#wrPick').innerHTML = [1,2,3,4,5].filter(l=>S.lessons.has(l)).map(l=>{
    const items = W.list.map((x,i)=>[x,i]).filter(([x])=>x.w.l===l);
    if(!items.length) return '';
    return `<h4>Bài ${l} · ${items.length} chữ mới</h4><div class="wr-chars">${items.map(([x,i])=>
      `<button class="hz${W.done.has(x.c)?' done':''}" data-wi="${i}" title="${esc(x.w.h+' · '+x.w.p)}">${esc(x.c)}</button>`).join('')}</div>`;
  }).join('') + `<p class="small muted" style="margin:12px 0 0">Gạch xanh dưới chữ: đã tự viết đúng. Chữ đã xuất hiện ở bài trước không lặp lại.</p>`;
  $('#wrPick').querySelectorAll('[data-wi]').forEach(b=>b.onclick=()=>wrGo(+b.dataset.wi));
  if(!W.rulesDone){
    W.rulesDone = true;
    $('#wrRules').innerHTML = WR_RULES.map(([z,v,ex])=>`<div class="rule"><span class="rz">${z}</span>${v}<div class="ex">${[...ex].map(c=>`<button class="hz" data-wc="${c}" title="Xem cách viết">${c}</button>`).join('')}</div></div>`).join('')
      + `<div class="rule" style="grid-column:1/-1"><b>8 nét cơ bản:</b> ${WR_STROKES.map(([z,f,v])=>`<span style="white-space:nowrap;margin-right:14px"><span class="rz">${f}</span>${z} – ${v}</span>`).join('')}</div>`;
    $('#wrRules').querySelectorAll('[data-wc]').forEach(b=>b.onclick=()=>{ wrGo(-1, b.dataset.wc); $('#tab-write').scrollIntoView({behavior:'smooth'}); });
  }
  if(W.list.length || W.ch) wrGo(idx<0 && W.ch ? -1 : W.i, idx<0 ? W.ch : null);
}
function wrGo(i, free){
  // free: một chữ bất kỳ (ví dụ trong bảng quy tắc) không nằm trong danh sách bài
  if(free){ const k = W.list.findIndex(x=>x.c===free); if(k>=0){ i=k; free=null; } }
  if(!free){ if(!W.list.length) return; W.i = (i+W.list.length)%W.list.length; W.ch = W.list[W.i].c; }
  else W.ch = free;
  const item = free ? null : W.list[W.i];
  $$('#wrPick [data-wi]').forEach(b=>b.classList.toggle('on', !free && +b.dataset.wi===W.i));
  $('#wrHead').innerHTML = item
    ? `<span class="w">${[...item.w.h].map(c=>c===W.ch?`<span style="color:var(--red)">${esc(c)}</span>`:esc(c)).join('')}</span>
       <span><span class="p">${esc(item.w.p)}</span> ${sayBtn(item.w.h)}<br><span class="v">${esc(item.w.v)} · Bài ${item.w.l}</span></span>`
    : `<span class="w">${esc(W.ch)}</span><span class="v">Chữ ví dụ cho quy tắc viết (ngoài bài học)</span> ${sayBtn(W.ch)}`;
  $('#wrFb').innerHTML = ''; $('#wrInfo').textContent = 'Đang tải nét chữ…'; $('#wrSteps').innerHTML = '';
  hwLoad().then(()=>{ wrNet(false); wrMake(); }).catch(()=>{ wrNet(true); $('#wrInfo').textContent=''; });
}
function wrMake(){
  const box = $('#wrTarget'); box.innerHTML = '';
  if(W.writer && W.writer.cancelQuiz) try{ W.writer.cancelQuiz(); }catch(e){}
  W.looping = false; W.step = 0; W.data = null;
  const size = box.clientWidth || 300, ch = W.ch;
  const quiz = W.mode!=='watch';
  W.writer = HanziWriter.create(box, ch, {
    width:size, height:size, padding:Math.round(size*.07),
    showCharacter: false, showOutline: W.mode!=='recall',
    strokeColor:'#2a211d', outlineColor:'#ece2d2', drawingColor:'#b3322a', drawingWidth:5,
    highlightColor:'#c9902a', radicalColor:null,
    charDataLoader: (c, ok, err) => {
      if(window.HZ_DATA && HZ_DATA[c]) return ok(HZ_DATA[c]);
      fetch('https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/'+encodeURIComponent(c)+'.json').then(r=>r.ok?r.json():Promise.reject()).then(ok).catch(err);
    },
    strokeAnimationSpeed:W.speed, delayBetweenStrokes:Math.round(380/W.speed),
    showHintAfterMisses: W.mode==='recall' ? 3 : 2, highlightOnComplete:true,
    onLoadCharDataSuccess: d=>{ if(ch!==W.ch) return; W.data=d; wrSteps(); wrInfo(); if(!quiz) W.writer.animateCharacter(); else wrQuiz(); },
    onLoadCharDataError: ()=>{ wrNet(true); $('#wrInfo').textContent=''; }
  });
  wrControls();
}
function wrInfo(extra){
  if(!W.data) return;
  const n = W.data.strokes.length;
  $('#wrInfo').innerHTML = `Số nét: <b>${n}</b>${extra?` · ${extra}`:''}`;
}
function wrControls(){
  const c = $('#wrCtrl');
  if(W.mode==='watch'){
    c.innerHTML = `<button class="btn pri" id="wrPlay">${ico('play')}Phát lại</button>
      <button class="btn" id="wrStep">${ico('skip')}Từng nét</button>
      <button class="btn" id="wrLoop">${ico('redo')}Lặp liên tục</button>
      <select id="wrSpeed" title="Tốc độ"><option value=".5">Chậm</option><option value="1">Vừa</option><option value="2">Nhanh</option></select>`;
    $('#wrSpeed').value = String(W.speed).replace(/^0/,'');
    $('#wrSpeed').onchange = e=>{ W.speed = +e.target.value; wrMake(); };
    $('#wrPlay').onclick = ()=>{ W.step=0; if(W.looping){ W.looping=false; return wrMake(); } W.writer.hideCharacter(); W.writer.animateCharacter(); wrInfo(); };
    $('#wrLoop').onclick = e=>{ if(W.looping){ wrMake(); return; } W.looping=true; e.currentTarget.classList.add('playing'); W.writer.loopCharacterAnimation(); };
    $('#wrStep').onclick = ()=>{
      if(!W.data) return;
      const n = W.data.strokes.length;
      if(W.looping) { W.looping=false; W.writer.pauseAnimation(); }
      if(W.step===0 || W.step>=n){ W.step=0; W.writer.hideCharacter(); }
      W.writer.animateStroke(W.step);
      W.step++;
      wrInfo(`đang ở nét <b style="color:var(--red)">${W.step}</b>/${n}`);
      wrSteps(W.step-1);
    };
  } else {
    c.innerHTML = `<button class="btn" id="wrRestart">${ico('redo')}Viết lại</button>`
      + (W.mode==='recall' ? `<button class="btn" id="wrHint">${ico('bulb')}Hiện nét mờ</button>` : '');
    $('#wrRestart').onclick = ()=>wrMake();
    const h = $('#wrHint'); if(h) h.onclick = ()=>{ W.writer.showOutline(); h.disabled = true; };
  }
}
function wrQuiz(){
  const n = W.data.strokes.length;
  $('#wrFb').innerHTML = `<div class="feedback" style="background:var(--gold-soft)">${ico('brush','fb-ic')}${W.mode==='trace'?'Dùng chuột hoặc ngón tay tô lần lượt từng nét theo chữ mờ.':'Tự viết chữ theo đúng thứ tự nét. Sai 3 lần, nét đúng sẽ nhấp nháy gợi ý.'}</div>`;
  W.writer.quiz({
    onCorrectStroke: d=> wrInfo(`đúng nét <b style="color:var(--green)">${d.strokeNum+1}</b>/${n}`),
    onMistake: d=> wrInfo(`nét ${d.strokeNum+1} chưa đúng (sai ${d.mistakesOnStroke} lần)`),
    onComplete: d=>{
      const m = d.totalMistakes, good = m<=2;
      if(good){ W.done.add(W.ch); store.set('wrDone',[...W.done]); const b=$(`#wrPick [data-wi="${W.i}"]`); if(b && W.list[W.i] && W.list[W.i].c===W.ch) b.classList.add('done'); }
      $('#wrFb').innerHTML = `<div class="feedback" style="background:var(${good?'--green-soft':'--red-soft'})">${ico(good?'check':'alert','fb-ic')}${m===0?'Tuyệt vời! Viết đúng hết thứ tự nét.':good?`Hoàn thành, sai ${m} lần. Khá tốt!`:`Hoàn thành nhưng sai ${m} lần. Xem lại cách viết rồi thử lại nhé.`}</div>`;
    }
  });
}
function wrSteps(cur){
  if(!W.data) return;
  const st = W.data.strokes, sz = 58, t = HanziWriter.getScalingTransform(sz, sz, 5).transform;
  const grid = `<g stroke="#f0cfcb" stroke-width="1" stroke-dasharray="2 2"><path d="M29 0V58M0 29H58"/></g>`;
  $('#wrSteps').innerHTML = `<div class="small muted" style="width:100%">Thứ tự nét (nét đỏ là nét viết ở bước đó):</div>` + st.map((_,k)=>
    `<figure><svg viewBox="0 0 ${sz} ${sz}" style="${cur===k?'border-color:var(--red);box-shadow:0 0 0 2px var(--red-soft)':''}">${grid}<g transform="${t}">${
      st.map((p,j)=>`<path d="${p}" fill="${j<k?'#2a211d':j===k?'#b3322a':'#ece2d2'}"/>`).join('')}</g></svg><figcaption>${k+1}</figcaption></figure>`).join('');
}
$$('[data-wm]').forEach(b=>b.onclick=()=>{
  W.mode = b.dataset.wm; $$('[data-wm]').forEach(x=>x.classList.toggle('on',x===b));
  $('#wrFb').innerHTML=''; if(window.HanziWriter && W.ch) wrMake();
});
$('#wrPrev').onclick = ()=>wrGo(W.i-1);
$('#wrNext').onclick = ()=>wrGo(W.i+1);
