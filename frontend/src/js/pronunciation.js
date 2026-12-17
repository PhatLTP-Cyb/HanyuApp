/* ================= PHÁT ÂM =================
   Ưu tiên 1: file MP3 giọng Xiaoxiao (thư mục audio/, tạo bằng tools/tao-am-thanh.py)
   Ưu tiên 2: giọng tốt nhất trình duyệt có (Edge: Xiaoxiao Online Natural, Chrome: Google 普通话) */
const FILES = window.AUDIO_FILES || {};
const hasFiles = Object.keys(FILES).length > 0;
const HAS_TTS = 'speechSynthesis' in window;
const voiceRank = v => {
  const n = v.name;
  if(/(Xiaoxiao|Xiaoyi|Yunxi|Yunjian|Yunyang|Xiaochen|Xiaohan|Xiaomo|Xiaoxuan)/i.test(n) && /(Natural|Neural|Online)/i.test(n)) return 100;
  if(/(Natural|Neural)/i.test(n)) return 90;
  if(/Google/i.test(n)) return 80;
  if(/(Tingting|Ting-Ting|Lili|Yu-shu|Meijia)/i.test(n)) return 70;
  if(/Online/i.test(n)) return 60;
  if(/(Huihui|Yaoyao|Kangkang)/i.test(n)) return 10;
  return 30;
};
let voices = [], voiceSel = store.get('voice', hasFiles ? 'file' : '');
function loadVoices(){
  if(HAS_TTS){
    const all = speechSynthesis.getVoices();
    voices = all.filter(v=>/^(zh|cmn)/i.test(v.lang) && !/(TW|HK|Hant|yue)/i.test(v.lang));
    voices.sort((a,b)=>voiceRank(b)-voiceRank(a));
  }
  const sel = $('#voice');
  let h = hasFiles ? `<option value="file">Xiaoxiao (thu sẵn, chuẩn nhất)</option>` : '';
  h += voices.map(v=>`<option value="${esc(v.name)}">${esc(v.name.replace(/^Microsoft |\s*-\s*Chinese.*$/g,''))}${voiceRank(v)<=10?' (giọng cũ)':''}</option>`).join('');
  if(!h) h = '<option value="">Không có giọng tiếng Trung</option>';
  sel.innerHTML = h;
  const valid = [...sel.options].some(o=>o.value===voiceSel);
  if(!valid) voiceSel = sel.options[0].value;
  // nếu chưa có file mà có giọng tốt hơn giọng cũ, tự chọn giọng tốt nhất
  sel.value = voiceSel;
  const note = $('#voiceNote');
  const best = voices[0];
  if(hasFiles){ note.hidden = true; }
  else if(!best){
    note.hidden=false;
    note.innerHTML = `${ico('alert','fb-ic')}Trình duyệt chưa có giọng tiếng Trung. Hãy tạo file âm thanh bằng <b>tools/tao-am-thanh.py</b> hoặc mở trang bằng <b>Microsoft Edge</b> khi có mạng.`;
  } else if(voiceRank(best)<=10){
    note.hidden=false;
    note.innerHTML = `${ico('alert','fb-ic')}Máy chỉ có giọng đọc đời cũ của Windows nên nghe hơi máy móc. Mở trang bằng <b>Microsoft Edge</b> khi có mạng để dùng giọng tự nhiên <b>Xiaoxiao</b>, hoặc tạo file âm thanh bằng <b>tools/tao-am-thanh.py</b>.`;
  } else note.hidden = true;
}
if(HAS_TTS) speechSynthesis.onvoiceschanged = loadVoices;
loadVoices(); setTimeout(loadVoices, 1000);
$('#voice').onchange = e => { voiceSel = e.target.value; store.set('voice',voiceSel); speak('你好'); };
$('#rate').value = String(S.rate);
$('#rate').onchange = e => { S.rate=+e.target.value; store.set('rate',S.rate); };

let curAudio = null, playingBtn = null;
function setPlaying(btn){ if(playingBtn) playingBtn.classList.remove('playing'); playingBtn = btn||null; if(playingBtn) playingBtn.classList.add('playing'); }
function stopAll(){
  if(HAS_TTS) speechSynthesis.cancel();
  if(curAudio){ curAudio.onended=null; curAudio.pause(); curAudio=null; }
}
function utter(text){
  const u = new SpeechSynthesisUtterance(text);
  u.lang='zh-CN'; u.rate=S.rate;
  const v = voices.find(x=>x.name===voiceSel) || voices[0];
  if(v) u.voice=v;
  return u;
}
// phát 1 câu, gọi done() khi xong
function playOne(text, done){
  const f = voiceSel==='file' && FILES[text];
  if(f){
    const a = new Audio('audio/'+f);
    a.playbackRate = {0.6:0.75, 0.8:0.9, 1:1}[S.rate] || 1;
    curAudio = a;
    a.onended = done;
    a.play().catch(()=>{ curAudio=null; ttsOne(text, done); });
  } else ttsOne(text, done);
}
function ttsOne(text, done){
  if(!HAS_TTS){ done&&done(); return; }
  const u = utter(text); u.onend = done; u.onerror = done;
  speechSynthesis.speak(u);
}
function speak(text, btn){
  stopAll(); setPlaying(btn);
  playOne(text, ()=>setPlaying(null));
}
function speakAll(list, btn){
  stopAll(); setPlaying(btn);
  let i = 0;
  const next = () => { if(i>=list.length){ setPlaying(null); return; } playOne(list[i++], ()=>setTimeout(next,350)); };
  next();
}
document.addEventListener('click',e=>{
  const b = e.target.closest('[data-say]');
  if(b){ e.stopPropagation(); speak(b.dataset.say, b); }
});
