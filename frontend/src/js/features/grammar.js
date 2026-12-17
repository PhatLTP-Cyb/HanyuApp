/* ================= NGỮ PHÁP ================= */
function renderGrammar(){
  let h='';
  [...S.lessons].sort().forEach(l=>{
    const g = GRAMMAR.filter(x=>x.l===l);
    h += `<div class="lesson-h"><span class="n">Bài ${l}</span><span class="t">${esc(LESSONS[l])}</span><span class="muted small">${g.length} điểm</span></div><div class="gcards">`;
    g.forEach(x=>{
      h += `<div class="g"><h3>${x.t}</h3>${x.f.map(f=>`<span class="f">${f}</span>`).join('')}
        <ul class="exl">${x.e.map(([z,y,v])=>`<li>${sayBtn(z)}<div><div class="z">${esc(z)}</div><div class="y">${esc(y)}</div><div class="v">${esc(v)}</div></div></li>`).join('')}</ul>
        ${x.w?`<div class="warn">${ico('alert','fb-ic')}${marks(x.w)}</div>`:''}</div>`;
    });
    h += '</div>';
  });
  $('#gWrap').innerHTML = h;
}
