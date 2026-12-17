/* ================= TỪ VỰNG ================= */
let vq = '';
$('#vSearch').oninput = e => { vq = e.target.value.trim().toLowerCase(); renderVocab(); };
$('#hidePy').onclick = e => { e.target.classList.toggle('on'); $('#vGrid').classList.toggle('hide-py'); };
$('#hideVi').onclick = e => { e.target.classList.toggle('on'); $('#vGrid').classList.toggle('hide-vi'); };
function renderVocab(){
  const list = words().filter(w=>{
    if(!vq) return true;
    const q = strip(vq);
    return w.h.includes(vq) || strip(w.p.toLowerCase()).replace(/\s/g,'').includes(q.replace(/\s/g,'')) || strip(w.v.toLowerCase()).includes(q);
  });
  const all = words(), k = all.filter(w=>S.known.has(w.id)).length;
  $('#vKnownTxt').textContent = `Đã thuộc ${k}/${all.length}`;
  $('#vProg').style.width = (all.length? k/all.length*100 : 0)+'%';
  $('#vGrid').innerHTML = list.length ? list.map(w=>`
    <div class="vcard ${S.known.has(w.id)?'known':''}" data-id="${esc(w.id)}">
      <span class="les">B${w.l}</span>
      <div class="h">${esc(w.h)}</div>
      <div class="p">${esc(w.p)}</div>
      <div class="m">${esc(w.v)}</div>
      <div class="acts">
        ${sayBtn(w.h)}
        <button class="tick">${S.known.has(w.id)?ico('check')+'Đã thuộc':'Đánh dấu thuộc'}</button>
      </div>
    </div>`).join('') : '<p class="muted">Không tìm thấy từ nào.</p>';
}
$('#vGrid').onclick = e => {
  const t = e.target.closest('.tick'); if(!t) return;
  const id = t.closest('.vcard').dataset.id;
  S.known.has(id) ? S.known.delete(id) : S.known.add(id);
  saveKnown(); renderVocab(); renderStats();
};
