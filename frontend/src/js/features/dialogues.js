/* ================= HỘI THOẠI ================= */
$('#dPy').onclick = e => { e.target.classList.toggle('on'); $('#dWrap').classList.toggle('no-py'); };
$('#dVi').onclick = e => { e.target.classList.toggle('on'); $('#dWrap').classList.toggle('no-vi'); };
function renderDialogs(){
  $('#dWrap').innerHTML = DIALOGS.filter(inL).map((d,di)=>`
    <div class="dlg">
      <div class="dlg-h"><span class="lesson-h" style="margin:0;border:0;padding:0"><span class="n">Bài ${d.l}</span></span><span class="t">${esc(LESSONS[d.l])}</span><span class="muted small">${esc(d.t)}</span><span class="spacer"></span><button class="btn" data-all="${DIALOGS.indexOf(d)}">${ico('play')}Nghe cả bài</button></div>
      ${d.lines.map(([who,z,y,v])=>`<div class="line ${who}"><div class="who">${who}</div><div class="bubble"><div class="z">${esc(z)} ${sayBtn(z)}</div><div class="y">${esc(y)}</div><div class="v">${esc(v)}</div></div></div>`).join('')}
    </div>`).join('');
  $('#dWrap').querySelectorAll('[data-all]').forEach(b=>b.onclick=()=>speakAll(DIALOGS[+b.dataset.all].lines.map(x=>x[1]), b));
}
