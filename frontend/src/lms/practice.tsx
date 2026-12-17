import { useEffect, useRef, useState } from 'react';
import type { Section } from './data';
import { Empty, Speak } from './ui';

type Writer = { animateCharacter():void; quiz(options:{onComplete:()=>void}):void; cancelQuiz():void; hideCharacter():void };
type HanziWindow = Window & {
  HanziWriter?: {create(target: HTMLElement,ch:string,options: {
    width:number;height:number;padding:number;showCharacter:boolean;showOutline:boolean;drawingColor:string;
    charDataLoader:(ch:string,success:(data:unknown)=>void,failure:()=>void)=>void;
  }):Writer};
  HZ_DATA?: Record<string, unknown>;
};
let writerReady: Promise<void> | undefined;
function writerScripts() {
  const load=(path:string)=>new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=path;
    script.onload=()=>resolve();
    script.onerror=()=>{script.remove();reject(new Error('Không tải được thư viện nét chữ.'));};
    document.head.append(script);
  });
  const global=window as HanziWindow;
  return writerReady ??= Promise.all([
    global.HanziWriter?Promise.resolve():load('/vendor/hanzi-writer.min.js'),
    global.HZ_DATA?Promise.resolve():load('/vendor/hanzi-data.js'),
  ]).then(()=>undefined).catch(error=>{writerReady=undefined;throw error;});
}

export function StrokePractice({text}: {text:string}) {
  const chars=[...new Set([...text].filter(ch=>/\p{Script=Han}/u.test(ch)))];
  if (!chars.length) return null;
  return <details className="stroke"><summary>Thứ tự nét chữ</summary><StrokeCanvas key={text} chars={chars}/></details>;
}
function StrokeCanvas({chars}: {chars:string[]}) {
  const [character,setCharacter]=useState(chars[0]);
  const [mode,setMode]=useState<'watch'|'quiz'>('watch');
  const [active,setActive]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  const canvas=useRef<HTMLDivElement>(null);
  const writer=useRef<Writer>(null);
  useEffect(()=>{
    if (!active) return;
    const target=canvas.current;
    let disposed=false;
    setDone(false);
    setError('');
    void writerScripts().then(()=>{
      if (disposed || !target) return;
      const global=window as HanziWindow;
      if (!global.HanziWriter || !global.HZ_DATA?.[character]) {
        setError('Chữ này chưa có dữ liệu nét.'); return;
      }
      const current=global.HanziWriter.create(target,character,{
        width:180,height:180,padding:12,showCharacter:false,showOutline:true,drawingColor:'#b83b32',
        charDataLoader:(ch,ok,fail)=>global.HZ_DATA?.[ch]?ok(global.HZ_DATA[ch]):fail(),
      });
      writer.current=current;
      if (mode==='watch') current.animateCharacter();
      else current.quiz({onComplete:()=>{if(!disposed)setDone(true);}});
    }).catch(problem=>{if(!disposed)setError(problem.message);});
    return ()=>{
      disposed=true;
      writer.current?.cancelQuiz();
      writer.current=null;
      target?.replaceChildren();
    };
  },[active,character,mode]);
  return <div className="stroke-panel"><div className="actions">
    <label>Chữ Hán <select value={character} onChange={e=>{setCharacter(e.target.value);setActive(true);}}>{chars.map(ch=><option key={ch}>{ch}</option>)}</select></label>
    <button className="button secondary" onClick={()=>{if(active&&mode==='watch')writer.current?.animateCharacter();else{setMode('watch');setActive(true);}}}>Xem nét</button>
    <button className="button secondary" onClick={()=>{if(active&&mode==='quiz'){setDone(false);writer.current?.quiz({onComplete:()=>setDone(true)});}else{setMode('quiz');setActive(true);}}}>Tập viết</button>
  </div><div ref={canvas} className={active?'stroke-canvas':''}/>{error&&<p role="alert">{error}</p>}{done&&<p role="status">Đã viết đúng thứ tự nét.</p>}</div>;
}

function selectOptions(words:Section[],chosen:Section) {
  const alternatives=words.filter(word=>word.body.split('\n')[0]!==chosen.body.split('\n')[0]);
  const meanings=[...new Set(alternatives.map(word=>word.body.split('\n')[0]))];
  const options=meanings.slice(0,3);
  options.splice(Math.floor(Math.random()*(options.length+1)),0,chosen.body.split('\n')[0]);
  return options;
}
export function VocabularyPractice({sections}: {sections:Section[]}) {
  const words=sections.filter(section=>section.type==='vocabulary' && section.chinese);
  const [index,setIndex]=useState(0);
  const [mode,setMode]=useState<'flash'|'choice'|'listen'>('flash');
  const [revealed,setRevealed]=useState(false);
  const [answer,setAnswer]=useState<string>();
  const word=words[index];
  const [options,setOptions]=useState(()=>word?selectOptions(words,word):[]);
  if (!word) return <Empty>Bài này chưa có từ vựng.</Empty>;
  const change=(next:number)=>{
    const position=(next+words.length)%words.length;
    setIndex(position);setAnswer(undefined);setRevealed(false);setOptions(selectOptions(words,words[position]));
  };
  return <div className="practice"><div className="actions">{([['flash','Thẻ nhớ'],['choice','Chọn nghĩa'],['listen','Luyện nghe']] as const).map(([kind,label])=>
    <button key={kind} className={'button '+(mode===kind?'':'secondary')} aria-pressed={mode===kind} onClick={()=>{change(index);setMode(kind);}}>{label}</button>)}</div>
    <div className="practice-card">
      {mode!=='listen' && <p lang="zh" className="hanzi">{word.chinese}</p>}
      <Speak text={word.chinese!} src={word.audio}/>
      {mode==='flash'?<><button className="button secondary" aria-expanded={revealed} onClick={()=>setRevealed(!revealed)}>{revealed?'Ẩn đáp án':'Lật thẻ'}</button>{revealed&&<><p className="pinyin">{word.pinyin}</p><p className="preserve">{word.body}</p></>}</>:
        <div className="actions">{options.map(option=><button key={option} className="button secondary" disabled={answer!==undefined} onClick={()=>setAnswer(option)}>{option}</button>)}</div>}
      {answer!==undefined && <p role="status">{answer===word.body.split('\n')[0]?'Chính xác':'Đáp án đúng · '+word.body.split('\n')[0]}</p>}
    </div>
    <div className="actions"><button className="button secondary" onClick={()=>change(index-1)}>Từ trước</button><span>{index+1} / {words.length}</span><button className="button secondary" onClick={()=>change(index+1)}>Từ tiếp theo</button></div>
  </div>;
}
