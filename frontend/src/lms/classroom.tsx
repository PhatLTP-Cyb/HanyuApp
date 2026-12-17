import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ClipboardCheck, UsersRound } from 'lucide-react';
import { formatDate, pathForRole, roleName, useApp, useResource, type Answers, type Assignment, type Classroom, type ClassSummary, type Course, type Question } from './data';
import { ActionForm, Empty, Page, Panel, Speak, Status, Tile, str } from './ui';

export function Classes() {
  const {actor,send}=useApp();
  const {data,error}=useResource<ClassSummary[]>('/classes');
  const navigate=useNavigate();
  const [params]=useSearchParams();
  const home=actor?pathForRole[actor.role]:'';
  return <><Page title={actor?.role==='teacher'?'Lớp đang dạy':'Lớp học'}/>
    {!data?<Status error={error}/>:data.length ? <div className="feature-grid">{data.map(item=>item.status==='pending'?
      <div className="tile" key={item.id}><span className="tile-icon"><UsersRound/></span><span><strong>{item.name}</strong><small>Đang chờ giáo viên duyệt</small></span></div>:
      <Tile key={item.id} to={home+'/classes/'+item.id} icon={<UsersRound/>} title={item.name} sub={item.archived?'Đã lưu trữ':item.description}/>)}</div>:<Empty>Chưa có lớp học.</Empty>}
    {actor?.role==='student'? <Panel title="Tham gia lớp">
      <ActionForm label="Tham gia" run={async form=>{
        const result=await send<{class_id:string;status:string}>('/classes/join','POST',{code:str(form,'code')});
        if (result.status==='active') navigate(home+'/classes/'+result.class_id);
      }}><label>Mã lớp<input name="code" defaultValue={params.get('join')??''} minLength={12} maxLength={12} required/></label></ActionForm>
    </Panel> : <Panel title="Tạo lớp học"><ActionForm label="Tạo lớp" run={async form=>{
      const row=await send<{id:string}>('/classes','POST',{name:str(form,'name'),description:str(form,'description'),requires_approval:form.has('approval')});
      navigate(home+'/classes/'+row.id);
    }}><label>Tên lớp<input name="name" required maxLength={160}/></label><label>Mô tả<textarea name="description" maxLength={5000}/></label>
      <label className="check"><input type="checkbox" name="approval" defaultChecked/> Duyệt học viên trước khi vào lớp</label></ActionForm></Panel>}
  </>;
}

export function ClassDetail() {
  const {id}=useParams();
  const {actor,send,files}=useApp();
  const {data,error}=useResource<Classroom>('/classes/'+id);
  const home=actor?pathForRole[actor.role]:'';
  if (!data) return <Status error={error}/>;
  const base='/classes/'+id;
  return <><Page title={data.name} subtitle={data.description} back={home+'/classes'}/>
    {data.manager && <Panel title="Mời học viên"><p>Mã lớp <strong className="code">{data.invite_code}</strong></p><ActionForm label="Sao chép liên kết" inline secondary run={()=>navigator.clipboard.writeText(window.location.origin+'/student/classes?join='+data.invite_code)}/></Panel>}
    <div className="two-col"><Panel title="Bài giảng">
      {data.courses.map(course=><Tile key={course.id} to={home+'/courses/'+course.id} title={course.title}/>)}
      {!data.courses.length && <Empty>Chưa có giáo trình.</Empty>}
      {data.manager && !data.archived && <CoursePicker classId={data.id} linked={data.courses}/>}
    </Panel><Panel title="Bài tập">
      {data.assignments.map(item=><Tile key={item.id} icon={<ClipboardCheck/>} to={home+'/assignments/'+item.id} title={item.title} sub={'Hạn '+formatDate(item.due_at)+(item.published_at?' · Đã có điểm':item.submitted_at?' · Đã nộp':'')}/>)}
      {!data.assignments.length && <Empty>Chưa có bài tập được giao.</Empty>}
    </Panel></div>
    {data.manager && !data.archived && <AssignForm room={data} home={home}/>}
    {files && <Files path={base+'/files'} canUpload={data.manager && !data.archived} title="Tài liệu lớp"/>}
    <Schedule room={data}/>
    {data.manager && <Gradebook id={data.id}/>}
    <Panel title="Bảng tin lớp">{data.announcements.map(item=><article className="row" key={item.id}><p className="preserve">{item.body}</p><small>{formatDate(item.created_at)}</small></article>)}
      {!data.announcements.length && <Empty>Chưa có thông báo.</Empty>}
      {data.manager && <ActionForm reset label="Đăng thông báo" run={form=>send(base+'/announcements','POST',{body:str(form,'body')})}><label>Nội dung<textarea name="body" required maxLength={5000}/></label></ActionForm>}
    </Panel>
    {data.manager && <><Panel title="Học viên">
      {!data.members.length && <Empty>Chưa có học viên.</Empty>}
      {data.members.map(member=><div className="row" key={member.id}><div><strong>{member.name}</strong><small>{({pending:'Chờ duyệt',active:'Đang học',removed:'Đã rời lớp'} as Record<string,string>)[member.status]}</small></div>
        <div className="actions">{member.status!=='active' && <ActionForm inline label="Duyệt" run={()=>send(base+'/members/'+member.id,'PATCH',{status:'active'})}/>}
          {member.status!=='removed' && <ActionForm inline secondary label="Gỡ khỏi lớp" run={()=>send(base+'/members/'+member.id,'PATCH',{status:'removed'})}/>}</div></div>)}
    </Panel><Panel title="Cài đặt lớp"><ActionForm label="Lưu cài đặt" run={form=>send(base,'PATCH',{
      name:str(form,'name'),description:str(form,'description'),requires_approval:form.has('approval'),archived:form.has('archived'),
    })}><label>Tên lớp<input name="name" required defaultValue={data.name}/></label><label>Mô tả<textarea name="description" defaultValue={data.description}/></label>
      <label className="check"><input type="checkbox" name="approval" defaultChecked={data.requires_approval}/> Yêu cầu duyệt học viên</label>
      <label className="check"><input type="checkbox" name="archived" defaultChecked={data.archived}/> Lưu trữ lớp</label>
    </ActionForm></Panel></>}
  </>;
}

const attendanceNames={present:'Có mặt',late:'Đi muộn',absent:'Vắng'};
function Schedule({room}: {room:Classroom}) {
  const {actor,send}=useApp();
  const path='/classes/'+room.id+'/sessions';
  const state=useResource<{id:string;title:string;starts_at:string;ends_at:string;attendance:Record<string,keyof typeof attendanceNames>}[]>(path);
  return <Panel title="Lịch học và điểm danh">
    {!state.data?<Status error={state.error}/>:state.data.length?state.data.map(item=><details key={item.id} className="record">
      <summary>{item.title} · {formatDate(item.starts_at)}</summary><small>Kết thúc {formatDate(item.ends_at)}</small>
      {room.manager ? room.members.filter(member=>member.status==='active').map(member=><div className="row" key={member.id}>
        <strong>{member.name}</strong><ActionForm inline secondary label="Lưu" run={form=>send(path+'/'+item.id+'/attendance/'+member.id,'PUT',{status:str(form,'status')})}>
          <label>Điểm danh<select name="status" defaultValue={item.attendance[member.id]??''} required><option value="" disabled>Chọn trạng thái</option>{Object.entries(attendanceNames).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
        </ActionForm></div>):actor && <p>{attendanceNames[item.attendance[actor.id]]??'Chưa điểm danh'}</p>}
    </details>):<Empty>Chưa có buổi học.</Empty>}
    {room.manager && !room.archived && <ActionForm reset label="Thêm buổi học" run={form=>send(path,'POST',{title:str(form,'title'),
      starts_at:new Date(str(form,'start')).toISOString(),ends_at:new Date(str(form,'end')).toISOString()})}>
      <label>Tên buổi học<input name="title" required maxLength={160}/></label>
      <div className="two-col"><label>Bắt đầu<input name="start" required type="datetime-local"/></label><label>Kết thúc<input name="end" required type="datetime-local"/></label></div>
    </ActionForm>}
  </Panel>;
}

function Gradebook({id}: {id:string}) {
  const {session}=useApp();
  const result=useResource<{id:string;name:string;assigned:number;submitted:number;graded:number;average:number|null}[]>('/classes/'+id+'/gradebook');
  return <Panel title="Bảng điểm lớp">{!result.data?<Status error={result.error}/>:result.data.length?
    <><div className="table-scroll"><table><thead><tr><th>Học viên</th><th>Đã giao</th><th>Đã nộp</th><th>Đã công bố</th><th>Trung bình</th></tr></thead>
      <tbody>{result.data.map(row=><tr key={row.id}><th scope="row">{row.name}</th><td>{row.assigned}</td><td>{row.submitted}</td><td>{row.graded}</td><td>{row.average===null?'—':row.average+'%'}</td></tr>)}</tbody></table></div>
      <ActionForm inline label="Xuất bảng điểm Excel" secondary run={async()=>{
        const response=await fetch('/api/v1/classes/'+id+'/gradebook.xlsx',{headers:{Authorization:'Bearer '+session?.access_token}});
        if (!response.ok) throw new Error('Không xuất được bảng điểm.');
        const url=URL.createObjectURL(await response.blob());
        const link=document.createElement('a');
        link.href=url; link.download='bang-diem.xlsx'; link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}/></>:
    <Empty>Chưa có học viên trong bảng điểm.</Empty>}</Panel>;
}

function CoursePicker({classId,linked}: {classId:string;linked:Course[]}) {
  const {actor,send}=useApp();
  const {data}=useResource<Course[]>('/courses');
  const available=data?.filter(item=>(item.is_public || item.owner_id===actor?.id || actor?.role==='admin') && !linked.some(row=>row.id===item.id));
  if (!available?.length) return null;
  return <ActionForm label="Gán cho lớp" run={form=>send('/classes/'+classId+'/courses','POST',{course_id:str(form,'course')})}>
    <label>Giáo trình<select name="course" required>{available.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label></ActionForm>;
}
type BankRow={id:string;content:Question;editable:boolean};
function AssignForm({room,home}: {room:Classroom;home:string}) {
  const bank=useResource<BankRow[]>('/questions');
  const {send}=useApp();
  const navigate=useNavigate();
  const active=room.members.filter(member=>member.status==='active');
  return <Panel title="Giao bài tập">
    {!bank.data?.length ? <Empty><Link to={home+'/questions'}>Tạo câu hỏi trong ngân hàng</Link></Empty> : !active.length ? <Empty>Duyệt ít nhất một học viên để giao bài.</Empty> :
    <ActionForm label="Giao bài" run={async form=>{
      const due=new Date(str(form,'due'));
      const opens=str(form,'opens');
      const duration=str(form,'duration');
      const recipients=form.getAll('recipient').map(String);
      if (!form.getAll('question').length) throw new Error('Chọn ít nhất một câu hỏi.');
      const result=await send<{id:string}>('/assignments','POST',{class_id:room.id,title:str(form,'title'),due_at:due.toISOString(),
        opens_at:opens?new Date(opens).toISOString():undefined,duration_minutes:duration?Number(duration):undefined,
        question_ids:form.getAll('question').map(String),recipients:recipients.length?recipients:undefined});
      navigate(home+'/assignments/'+result.id);
    }}><label>Tên bài tập<input name="title" required maxLength={160}/></label>
      <div className="two-col"><label>Mở bài lúc<input name="opens" type="datetime-local"/></label><label>Hạn nộp<input name="due" type="datetime-local" required/></label></div>
      <small>Nhập giờ theo múi giờ hiện tại của thiết bị.</small>
      <label>Giới hạn thời gian tính bằng phút<input name="duration" type="number" min="1" max="240" placeholder="Để trống cho bài tập thông thường"/></label>
      <fieldset className="form-block"><legend>Câu hỏi</legend>{bank.data.map(q=><label className="check" key={q.id}><input type="checkbox" name="question" value={q.id}/>{q.content.prompt}</label>)}</fieldset>
      <fieldset className="form-block"><legend>Học viên nhận bài</legend><small>Để trống để giao cho tất cả học viên đang học.</small>
        {active.map(item=><label className="check" key={item.id}><input type="checkbox" name="recipient" value={item.id}/>{item.name}</label>)}</fieldset>
    </ActionForm>}
  </Panel>;
}

const names={choice:'Trắc nghiệm',exact:'Nhập đáp án',written:'Tự luận'};
function QuestionForm({item}: {item?:BankRow}) {
  const {send}=useApp();
  const [kind,setKind]=useState<Question['kind']>(item?.content.kind??'choice');
  const current=item?.content;
  const lines=(text:string)=>text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  return <ActionForm label={item?'Lưu câu hỏi':'Thêm câu hỏi'} reset={!item} run={form=>{
    const body={kind,prompt:str(form,'prompt'),audio:str(form,'audio')||undefined,
      ...(kind==='choice'?{options:lines(str(form,'options')),correct:Number(str(form,'correct'))-1}:{}),
      ...(kind==='exact'?{accepted:lines(str(form,'accepted'))}:{})};
    return send('/questions'+(item?'/'+item.id:''),item?'PUT':'POST',body);
  }}><label>Dạng câu hỏi<select value={kind} onChange={event=>setKind(event.target.value as Question['kind'])}>{Object.entries(names).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>Câu hỏi<textarea name="prompt" required maxLength={5000} defaultValue={current?.prompt}/></label>
    <label>Đường dẫn MP3 có sẵn<input name="audio" placeholder="/audio/…mp3" defaultValue={current?.audio}/></label>
    {kind==='choice' && <><label>Lựa chọn, mỗi dòng một đáp án<textarea name="options" required defaultValue={current?.options?.join('\n')}/></label>
      <label>Số thứ tự đáp án đúng<input name="correct" type="number" min="1" max="6" required defaultValue={(current?.correct??0)+1}/></label></>}
    {kind==='exact' && <label>Đáp án được chấp nhận, mỗi dòng một đáp án<textarea name="accepted" required defaultValue={current?.accepted?.join('\n')}/></label>}
  </ActionForm>;
}
export function QuestionBank() {
  const bank=useResource<BankRow[]>('/questions');
  return <><Page title="Ngân hàng câu hỏi"/>{!bank.data?<Status error={bank.error}/>:<><Panel title="Tạo câu hỏi"><QuestionForm/></Panel>
    <Panel title="Câu hỏi đã lưu">{bank.data.length?bank.data.map(item=><details key={item.id} className="record"><summary>{item.content.prompt} · {names[item.content.kind]}</summary>{item.editable?<QuestionForm item={item}/>:<p>Câu hỏi dùng chung. Bạn có thể chọn câu này khi giao bài.</p>}</details>):<Empty>Chưa có câu hỏi.</Empty>}</Panel></>}</>;
}

function AnswerFields({assignment,initial,disabled=false}: {assignment:Assignment;initial:Answers;disabled?:boolean}) {
  return <>{assignment.questions.map((q,i)=><fieldset className="form-block" key={i} disabled={disabled}><legend>{i+1}. {q.prompt}</legend>
    {q.audio && <Speak text="" src={q.audio}/>}
    {q.kind==='choice'?q.options?.map((option,index)=><label className="check" key={index}><input name={'q-'+i} type="radio" value={index} defaultChecked={initial[i]===index}/>{option}</label>):
      <label>Câu trả lời<textarea name={'q-'+i} defaultValue={String(initial[i]??'')} maxLength={5000}/></label>}
  </fieldset>)}</>;
}
export function AssignmentView() {
  const {id}=useParams();
  const {actor,send,files}=useApp();
  const resource=useResource<Assignment>('/assignments/'+id);
  const assignment=resource.data;
  if (!assignment) return <Status error={resource.error}/>;
  const home=actor?pathForRole[actor.role]:'';
  const path='/assignments/'+id;
  const entry=assignment.submissions[0];
  const now=Date.now();
  const opened=now>=Date.parse(assignment.opens_at);
  const ended=now>=Date.parse(assignment.due_at);
  const begin=assignment.duration_minutes && !entry?.deadline_at;
  return <><Page title={assignment.title} subtitle={'Hạn nộp '+formatDate(assignment.due_at)} back={home+'/classes/'+assignment.class_id}/>
    {assignment.manager ? <Panel title="Bài nộp và bảng điểm">
      {assignment.submissions.map(s=><details className="record" key={s.user_id}><summary>{s.name} · {s.published_at?'Đã công bố':s.submitted_at?'Đã nộp':'Chưa nộp'}{s.objective_score!==null && ' · '+(s.objective_score+(s.manual_score??0))+'/'+assignment.max_score}</summary>
        {s.submitted_at && <><AnswerFields assignment={assignment} initial={s.answers??{}} disabled/>
          <ActionForm label="Lưu điểm và nhận xét" run={form=>send(path+'/grades/'+s.user_id,'PUT',{score:Number(str(form,'score')),feedback:str(form,'feedback'),publish:form.has('publish')})}>
            <label>Điểm phần tự luận (tối đa {assignment.max_manual})<input name="score" required type="number" min={0} max={assignment.max_manual} defaultValue={s.manual_score??0}/></label>
            <label>Nhận xét<textarea name="feedback" defaultValue={s.feedback??''}/></label>
            <label className="check"><input type="checkbox" name="publish" defaultChecked={!!s.published_at}/> Công bố cho học viên</label>
          </ActionForm></>}
      </details>)}
    </Panel> : <Panel title={entry?.submitted_at?'Bài đã nộp':'Bài làm'}>
      {!opened ? <p>Bài mở lúc {formatDate(assignment.opens_at)}.</p> : entry?.submitted_at || ended ?
        <>{entry?.published_at ? <p className="notice">Điểm {(entry.objective_score??0)+(entry.manual_score??0)}/{assignment.max_score}{entry.feedback && ' · '+entry.feedback}</p> : <p>{entry?.submitted_at?'Đang chờ giáo viên công bố kết quả.':'Đã hết hạn nộp.'}</p>}
          {entry?.answers && <AnswerFields assignment={assignment} initial={entry.answers} disabled/>}</>
        : begin ? <><p>Bài kiểm tra có {assignment.duration_minutes} phút và một lượt làm. Đồng hồ chạy từ lúc bạn bấm bắt đầu.</p>
          <ActionForm label="Bắt đầu bài kiểm tra" run={()=>send(path+'/start','POST')}/></>
        : <SubmissionForm key={id} assignment={assignment} initial={entry?.answers??{}} deadline={entry?.deadline_at}/>}
    </Panel>}
    {files && <Files path={path+'/files'} canUpload={!assignment.manager && !entry?.submitted_at && opened && !ended} title={assignment.manager?'Tệp học viên đã nộp':'Tệp bài làm'}/>}
  </>;
}

function Files({path,canUpload,title}: {path:string;canUpload:boolean;title:string}) {
  const result=useResource<{id:string;filename:string;created_at:string}[]>(path);
  const {send,upload}=useApp();
  return <Panel title={title}>
    {!result.data?<Status error={result.error}/>:result.data.length?result.data.map(file=><div className="row" key={file.id}>
      <div><strong>{file.filename}</strong><small>{formatDate(file.created_at)}</small></div>
      <ActionForm inline secondary label="Tải xuống" run={async()=>{
        const link=await send<{url:string}>('/media/'+file.id,'GET');
        window.location.assign(link.url);
      }}/></div>):<Empty>Chưa có tệp.</Empty>}
    {canUpload && <ActionForm label="Tải tệp lên" reset run={async form=>{
      const file=form.get('file');
      if (!(file instanceof File)) throw new Error('Chọn một tệp trước.');
      await upload(path,file);
    }}><label>Tệp đính kèm<input name="file" type="file" required accept=".pdf,.docx,.xlsx,.csv,.txt,.jpg,.jpeg,.png,.webp,.mp3,.m4a,.wav,.ogg,.webm"/></label></ActionForm>}
  </Panel>;
}
function SubmissionForm({assignment,initial,deadline}: {assignment:Assignment;initial:Answers;deadline?:string|null}) {
  const {send,refresh,actor}=useApp();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [remaining,setRemaining]=useState<number>();
  const localKey='hanyu.assignment.'+actor?.id+'.'+assignment.id;
  const [draft]=useState(()=>{
    try { return {...initial,...JSON.parse(localStorage.getItem(localKey)??'{}')}; }
    catch { return initial; }
  });
  const saveLocal=(answers:Answers|null)=>{
    try { if(answers) localStorage.setItem(localKey,JSON.stringify(answers)); else localStorage.removeItem(localKey); } catch { /* the server draft remains usable */ }
  };
  const readAnswers=(form:HTMLFormElement)=>{
    const values=new FormData(form);
    const answers:Answers={};
    assignment.questions.forEach((q,i)=>{
      const value=values.get('q-'+i);
      if (typeof value==='string') answers[i]=q.kind==='choice'?Number(value):value;
    });
    return answers;
  };
  useEffect(()=>{
    if(!deadline) return;
    const start=performance.now();
    const seconds=(Date.parse(deadline)-Date.parse(assignment.server_time))/1000;
    const update=()=>setRemaining(Math.max(0,Math.floor(seconds-(performance.now()-start)/1000)));
    update();
    const tick=window.setInterval(update,1000);
    const done=window.setTimeout(refresh,Math.max(0,seconds*1000)+1500);
    return ()=>{window.clearInterval(tick);window.clearTimeout(done);};
  },[deadline,assignment.server_time]);
  return <form className="form" onChange={e=>saveLocal(readAnswers(e.currentTarget))} onSubmit={async event=>{
    event.preventDefault();
    const submit=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='submit';
    const answers=readAnswers(event.currentTarget);
    setBusy(true);
    try { await send('/assignments/'+assignment.id+'/submission','PUT',{answers,submit}); saveLocal(null); setMessage(submit?'Đã nộp bài.':'Đã lưu nháp.'); }
    catch(error) { setMessage(error instanceof Error?error.message:'Không thể lưu bài.'); }
    finally { setBusy(false); }
  }}>
    {deadline && <p className="notice">Còn {remaining??'…'} giây · Khi hết giờ, hệ thống sẽ nộp bản nháp đã lưu trên máy chủ.</p>}
    <AnswerFields assignment={assignment} initial={draft} disabled={remaining===0}/>
    <div className="actions"><button className="button secondary" value="draft" disabled={busy||remaining===0}>Lưu nháp</button><button className="button" value="submit" disabled={busy||remaining===0}>Nộp bài</button></div>
    {message && <p role="status" className="notice">{message}</p>}
  </form>;
}

export function Admin() {
  const {send}=useApp();
  const state=useResource<{
    requests:{user_id:string;name:string;note:string;status:string}[];
    users:{id:string;name:string;role:keyof typeof roleName}[];
    classes:{id:string;name:string;archived:boolean}[];
    logs:{id:number;name:string;action:string;created_at:string}[];
  }>('/admin');
  const data=state.data;
  return <><Page title="Quản trị HanyuApp"/>{!data?<Status error={state.error}/>:<>
    <Panel title="Yêu cầu cấp quyền giáo viên">{!data.requests.length && <Empty>Chưa có yêu cầu.</Empty>}
      {data.requests.map(row=><div className="row" key={row.user_id}><div><strong>{row.name}</strong><p className="preserve">{row.note}</p><small>{({pending:'Chờ duyệt',approved:'Đã duyệt',rejected:'Đã từ chối'} as Record<string,string>)[row.status]}</small></div>
        {row.status==='pending' && <div className="actions"><ActionForm inline label="Phê duyệt" run={()=>send('/admin/teacher-requests/'+row.user_id,'PATCH',{status:'approved'})}/><ActionForm inline secondary label="Từ chối" run={()=>send('/admin/teacher-requests/'+row.user_id,'PATCH',{status:'rejected'})}/></div>}</div>)}
    </Panel><div className="two-col"><Panel title="Tài khoản">{data.users.map(user=><div className="row" key={user.id}><strong>{user.name}</strong><span>{roleName[user.role]}</span></div>)}</Panel>
      <Panel title="Lớp học">{data.classes.map(row=><Tile key={row.id} title={row.name} sub={row.archived?'Đã lưu trữ':undefined} to={'/admin/classes/'+row.id}/>)}</Panel></div>
    <Panel title="Nhật ký quản trị">{!data.logs.length && <Empty>Chưa có hoạt động.</Empty>}{data.logs.map(log=><div className="row" key={log.id}><span>{log.name} · {({'teacher.approved':'Duyệt giáo viên','teacher.rejected':'Từ chối yêu cầu','grade.updated':'Cập nhật điểm'} as Record<string,string>)[log.action] ?? log.action}</span><small>{formatDate(log.created_at)}</small></div>)}</Panel>
  </>}</>;
}
