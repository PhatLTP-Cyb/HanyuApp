/* ================= TRẠNG THÁI ================= */
const store = {
  get(k,d){ try{ const v=localStorage.getItem('hsk1.'+k); return v?JSON.parse(v):d; }catch(e){ return d; } },
  set(k,v){ try{ localStorage.setItem('hsk1.'+k, JSON.stringify(v)); }catch(e){} }
};
const S = {
  lessons: new Set(store.get('lessons',[1,2,3,4,5])),
  known: new Set(store.get('known',[])),
  best: store.get('best',{}),
  rate: +store.get('rate',0.8),
  tab: 'vocab'
};
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/g,'d');
const shuffle = a => { a=[...a]; for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; };
const inL = x => S.lessons.has(x.l);
const words = () => VOCAB.filter(inL);
const saveKnown = () => store.set('known',[...S.known]);
const ico = (name, cls='') => `<svg class="i ${cls}"><use href="#i-${name}"/></svg>`;
const sayBtn = text => `<button class="ic" data-say="${esc(text)}" title="Nghe">${ico('sound')}</button>`;
const marks = html => html.replace(/❌\s*/g,'<em class="mark no">Sai</em>').replace(/✅\s*/g,'<em class="mark yes">Đúng</em>');
