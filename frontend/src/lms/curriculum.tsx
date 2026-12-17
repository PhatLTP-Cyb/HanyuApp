import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Maximize, Plus, Presentation, Trash2 } from 'lucide-react';
import { pathForRole, useApp, useResource, type Course, type Lesson, type LessonSummary, type Section } from './data';
import { ActionForm, Empty, Page, Panel, Speak, Status, Tile, str } from './ui';
import { StrokePractice,VocabularyPractice } from './practice';

export function Courses() {
  const { actor,send } = useApp();
  const courses = useResource<Course[]>('/courses');
  const navigate = useNavigate();
  const home = actor ? pathForRole[actor.role] : '';
  return <><Page title={actor?.role==='student'?'Học liệu':'Kho học liệu'}/>
    {!courses.data ? <Status error={courses.error}/> : courses.data.length ? <div className="feature-grid">{courses.data.map(course=><Tile key={course.id} to={home+'/courses/'+course.id} title={course.title} sub={course.description}/>)}</div> : <Empty>Chưa có giáo trình.</Empty>}
    {actor?.role!=='student' && <Panel title="Tạo giáo trình"><ActionForm label="Tạo giáo trình" run={async form=>{
      const result = await send<{id:string}>('/courses','POST',{title:str(form,'title'),description:str(form,'description')});
      navigate(home+'/courses/'+result.id);
    }}><label>Tên giáo trình<input name="title" required maxLength={160}/></label><label>Mô tả<textarea name="description" maxLength={5000}/></label></ActionForm></Panel>}
  </>;
}

export function CourseDetail({ publicView = false }: { publicView?: boolean }) {
  const {id} = useParams();
  const {actor,send} = useApp();
  const resource = useResource<Course & { manager:boolean; lessons:LessonSummary[] }>('/courses/'+id);
  const result = resource.data;
  if (!result) return <Status error={resource.error}/>;
  const home = !publicView && actor ? pathForRole[actor.role] : '';
  const manager = result.manager && !publicView;
  return <><Page title={result.title} subtitle={result.description} back={home ? home+'/courses' : '/'} action={manager && <Link className="button" to={home+'/courses/'+id+'/create'}><Plus size={17}/> Thêm bài học</Link>}/>
    <Panel title="Bài học">{result.lessons.length ? result.lessons.map(lesson=><Tile key={lesson.id} to={home+'/lessons/'+lesson.id+(manager?'?draft=true':'')} title={lesson.position+'. '+lesson.title} sub={lesson.completed_at?'Đã hoàn thành':lesson.published_at?'':'Bản nháp'}/>) : <Empty>Chưa có bài học.</Empty>}</Panel>
    {manager && <Panel title="Cài đặt giáo trình"><ActionForm label="Lưu thay đổi" run={form=>send('/courses/'+id,'PATCH',{
      title:str(form,'title'),description:str(form,'description'),...(actor?.role==='admin'?{is_public:form.has('public')}:{})
    })}><label>Tên giáo trình<input name="title" defaultValue={result.title} required maxLength={160}/></label>
      <label>Mô tả<textarea name="description" defaultValue={result.description}/></label>
      {actor?.role==='admin' && <label className="check"><input type="checkbox" name="public" defaultChecked={result.is_public}/> Hiển thị công khai</label>}
    </ActionForm></Panel>}
  </>;
}

function Card({ section, pinyin = true, meaning = true }: { section: Section; pinyin?: boolean; meaning?: boolean }) {
  return <><h2>{section.title}</h2>{section.chinese && <p className="hanzi" lang="zh">{section.chinese}</p>}
    {pinyin && section.pinyin && <p className="pinyin">{section.pinyin}</p>}
    {meaning && <p className="preserve">{section.body}</p>}
    {(section.chinese || section.audio) && <Speak text={section.chinese ?? ''} src={section.audio}/>}</>;
}
function SlideDeck({ lesson }: { lesson: Lesson }) {
  const [index,setIndex] = useState(0);
  const [pinyin,setPinyin] = useState(true);
  const [meaning,setMeaning] = useState(true);
  const [large,setLarge] = useState(false);
  const total = lesson.sections.length;
  useEffect(()=>{
    function onKey(event: KeyboardEvent) {
      if (event.target instanceof HTMLElement && event.target.closest('button,input,select,textarea')) return;
      if (event.key==='ArrowRight') setIndex(i=>Math.min(i+1,total-1));
      if (event.key==='ArrowLeft') setIndex(i=>Math.max(i-1,0));
    }
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[total]);
  const slide = lesson.sections[index];
  if (!slide) return <Empty>Bài chưa có nội dung.</Empty>;
  return <div className={'slides '+(large?'large':'')} id="slide-deck"><div className="slide-top"><strong>{lesson.title}</strong><span>{index+1} / {total}</span></div>
    <div className="slide-card"><Card section={slide} pinyin={pinyin} meaning={meaning}/>{slide.type==='vocabulary' && slide.chinese && <StrokePractice key={index} text={slide.chinese}/>}</div>
    <div className="slide-actions"><button className="icon-button" disabled={!index} onClick={()=>setIndex(index-1)} aria-label="Trang trước"><ChevronLeft/></button>
      <button className="button secondary" onClick={()=>setPinyin(!pinyin)}>{pinyin?'Ẩn':'Hiện'} pinyin</button><button className="button secondary" onClick={()=>setMeaning(!meaning)}>{meaning?'Ẩn':'Hiện'} nghĩa</button>
      <button className="button secondary" aria-pressed={large} onClick={()=>setLarge(!large)}>Chữ lớn</button>
      <button className="icon-button" aria-label="Toàn màn hình" onClick={()=>{const deck=document.getElementById('slide-deck'); if(document.fullscreenElement) void document.exitFullscreen(); else void deck?.requestFullscreen?.().catch(()=>setLarge(true));}}><Maximize size={19}/></button>
      <button className="icon-button" disabled={index===total-1} onClick={()=>setIndex(index+1)} aria-label="Trang sau"><ChevronRight/></button>
    </div></div>;
}

export function LessonView({publicView=false}: {publicView?:boolean}) {
  const {id}=useParams();
  const {actor,send}=useApp();
  const [params,setParams]=useSearchParams();
  const draft = params.get('draft')==='true' && !publicView;
  const resource=useResource<Lesson>('/lessons/'+id+(draft?'?draft=true':''));
  const lesson=resource.data;
  if (!lesson) return <Status error={resource.error}/>;
  const home=actor && !publicView ? pathForRole[actor.role] : '';
  const manager=!!home && lesson.course.manager;
  const presenting=manager && params.get('present')==='true';
  const toggle = () => {
    const copy=new URLSearchParams(params);
    if (presenting) copy.delete('present'); else copy.set('present','true');
    setParams(copy);
  };
  return <><Page title={lesson.title} subtitle={!lesson.published_at?'Bản nháp':lesson.course.title} back={home+'/courses/'+lesson.course.id} action={manager && <div className="actions"><Link className="button secondary" to={home+'/lessons/'+id+'/edit'}>Sửa bài</Link><button className="button" onClick={toggle}><Presentation size={17}/>{presenting?'Về bài học':'Trình chiếu'}</button></div>}/>
    {manager && !lesson.published_at && <ActionForm inline label="Xuất bản" run={()=>send('/lessons/'+id+'/publish','POST')}/>}
    {presenting ? <SlideDeck key={lesson.lesson_id} lesson={lesson}/> : <>
      <div className="lesson-grid">{lesson.sections.map((section,i)=><Panel key={i}><Card section={section}/>{section.type==='vocabulary' && section.chinese && <StrokePractice text={section.chinese}/>}</Panel>)}</div>
      {lesson.sections.some(section=>section.type==='vocabulary') && <Panel title="Bài tập tự luyện"><VocabularyPractice key={lesson.id} sections={lesson.sections}/></Panel>}
    </>}
    {actor && lesson.published_at && !presenting && <ActionForm inline label={lesson.completed_at?'Đã hoàn thành':'Đánh dấu đã học'} secondary run={()=>send('/progress/'+id,'PUT')}/>}
  </>;
}

const blank: Section = {type:'text',title:'',body:''};
const kindNames = {text:'Văn bản',vocabulary:'Từ vựng',grammar:'Ngữ pháp',dialogue:'Hội thoại'};
export function LessonEditor({edit=false}: {edit?:boolean}) {
  const {id}=useParams();
  const {actor}=useApp();
  const data=useResource<Lesson | Course & {manager:boolean}>(edit?'/lessons/'+id+'?draft=true':'/courses/'+id);
  if (!data.data) return <Status error={data.error}/>;
  const info=data.data;
  const course='course' in info?info.course:info;
  if (!course.manager || !actor) return <Status error="Bạn không có quyền soạn giáo trình này."/>;
  return <EditorForm key={id} course={course} original={'sections' in info?info:undefined} home={pathForRole[actor.role]}/>;
}
function EditorForm({original,course,home}: {original?:Lesson;course:Course;home:string}) {
  const {send,session}=useApp();
  const navigate=useNavigate();
  const [sections,setSections]=useState<Section[]>(original?.sections ?? [blank]);
  const [imported,setImported]=useState<Section[]>([]);
  const update=(i:number,data:Partial<Section>)=>setSections(previous=>previous.map((section,index)=>i===index?{...section,...data}:section));
  function move(index:number,delta:number) {
    setSections(previous=>{
      const next=[...previous];
      [next[index],next[index+delta]]=[next[index+delta],next[index]];
      return next;
    });
  }
  return <><Page title={original?'Sửa bài học':'Soạn bài học'} back={home+'/courses/'+course.id}/>
    <Panel title="Nhập từ vựng"><ActionForm label="Xem trước từ tệp" secondary run={async form=>{
      setImported([]);
      const file=form.get('vocabulary');
      if (!(file instanceof File) || !file.size || file.size>1_048_576) throw new Error('Chọn tệp tối đa 1 MB.');
      const format=file.name.split('.').at(-1)?.toLowerCase();
      const response=await fetch('/api/v1/vocabulary/preview?format='+encodeURIComponent(format??''),{method:'POST',
        headers:{Authorization:'Bearer '+session?.access_token,'Content-Type':'application/octet-stream'},body:file});
      const result=await response.json();
      if (!response.ok) throw new Error(result.error);
      setImported(result);
    }}><label>CSV hoặc Excel có cột hanzi, pinyin, meaning<input name="vocabulary" type="file" accept=".csv,.xlsx" required/></label></ActionForm>
      {!!imported.length && <><p>{imported.length} dòng · {imported.slice(0,3).map(row=>row.chinese+' '+row.body).join(' · ')}</p><div><button className="button" type="button" onClick={()=>{
        setSections(current=>[...current.filter(row=>row.title||row.body||row.chinese),...imported]);
        setImported([]);
      }}>Thêm vào bài</button></div></>}
    </Panel><Panel>
    <ActionForm label="Lưu bản nháp" run={async form=>{
      const body={title:str(form,'title'),sections:sections.map(section=>({...section,audio:section.audio||undefined}))};
      if (original) await send('/lessons/'+original.lesson_id,'PUT',body);
      const id=original?.lesson_id ?? (await send<{id:string}>('/courses/'+course.id+'/lessons','POST',body)).id;
      navigate(home+'/lessons/'+id+'?draft=true');
    }}><label>Tên bài học<input name="title" required defaultValue={original?.title} maxLength={160}/></label>
      {sections.map((section,i)=><fieldset className="form-block" key={i}><legend>Nội dung {i+1}</legend>
        <label>Loại nội dung<select value={section.type} onChange={e=>update(i,{type:e.target.value as Section['type']})}>{Object.entries(kindNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Tiêu đề<input required value={section.title} onChange={e=>update(i,{title:e.target.value})}/></label>
        <label>Chữ Hán<textarea lang="zh" value={section.chinese??''} onChange={e=>update(i,{chinese:e.target.value})}/></label>
        <label>Pinyin<textarea value={section.pinyin??''} onChange={e=>update(i,{pinyin:e.target.value})}/></label>
        <label>Nghĩa tiếng Việt hoặc nội dung bài<textarea required value={section.body} onChange={e=>update(i,{body:e.target.value})}/></label>
        <div className="actions"><button type="button" className="button secondary" disabled={!i} onClick={()=>move(i,-1)}>Lên</button><button type="button" className="button secondary" disabled={i===sections.length-1} onClick={()=>move(i,1)}>Xuống</button><button type="button" className="icon-button" aria-label={'Xóa khối '+(i+1)} disabled={sections.length===1} onClick={()=>setSections(s=>s.filter((_,index)=>index!==i))}><Trash2 size={17}/></button></div>
      </fieldset>)}
      <button type="button" className="button secondary" onClick={()=>setSections([...sections,blank])}><Plus size={17}/> Thêm nội dung</button>
    </ActionForm></Panel></>;
}
