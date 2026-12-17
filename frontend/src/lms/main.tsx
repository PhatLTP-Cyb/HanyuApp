import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, AudioLines, BookOpen, ClipboardCheck, GraduationCap, LayoutDashboard, LibraryBig, LogOut, PenLine, Presentation, UsersRound, UserRound } from 'lucide-react';
import { DataProvider, formatDate, pathForRole, roleName, useApp, useResource, type Course } from './data';
import { ActionForm, Brand, Empty, Page, Panel, Speak, Status, Tile, str } from './ui';
import { Classes, ClassDetail, AssignmentView, QuestionBank, Admin } from './classroom';
import { Courses, CourseDetail, LessonView, LessonEditor } from './curriculum';
import './styles.css';

function Landing() {
  const { actor } = useApp();
  const library = useResource<Course[]>('/courses');
  const samples = [
    { zh:'你好', py:'nǐ hǎo', vi:'Xin chào', audio:'/audio/7eca689f0d33.mp3', example:'你好！我是学生。', translation:'Xin chào! Tôi là học sinh.' },
    { zh:'谢谢', py:'xièxie', vi:'Cảm ơn', example:'谢谢老师！', translation:'Em cảm ơn thầy cô!' },
    { zh:'再见', py:'zàijiàn', vi:'Tạm biệt', example:'老师，再见！', translation:'Tạm biệt thầy cô!' },
  ];
  const [index,setIndex] = useState(0);
  const item = samples[index];
  return <><header className="site-header"><div className="site-wrap header-inner"><Brand/>
    <nav aria-label="Điều hướng chính"><a href="#hoc-lieu">Học liệu</a><a href="/on-tap-hsk1.html">Tự luyện HSK 1</a></nav>
    <Link className="button secondary" to={actor ? pathForRole[actor.role] : '/login'}>{actor ? 'Vào hệ thống' : 'Đăng nhập'}</Link>
  </div></header>
  <main>
    <section className="hero site-wrap">
      <div className="hero-copy"><h1>Dạy và học<br /><em>tiếng Trung.</em></h1>
        <p>Soạn bài, trình chiếu và giao bài tập cho lớp. Học viên có thể luyện chữ Hán, nghe phát âm và xem kết quả ngay trên web.</p>
        <div className="actions"><Link className="button" to={actor ? pathForRole[actor.role] : '/register'}>{actor ? 'Vào lớp học' : 'Bắt đầu sử dụng'} <ArrowRight size={17}/></Link><a className="button secondary" href="/on-tap-hsk1.html">Học thử HSK 1</a></div>
      </div>
      <div className="hero-demo">
        <div className="demo-top"><span><Presentation size={17}/> Bài 1 · Chào hỏi</span><span>{index+1} / {samples.length}</span></div>
        <div className="demo-body"><div lang="zh" className="demo-hanzi">{item.zh}</div><div className="demo-pinyin">{item.py}</div><div className="demo-meaning">{item.vi}</div>
          <Speak text={item.zh} src={item.audio}/><div className="demo-example"><strong lang="zh">{item.example}</strong><br/><small>{item.translation}</small></div>
        </div>
        <div className="demo-bottom"><button className="plain-button" disabled={index===0} onClick={()=>setIndex(index-1)}>‹ Trước</button><span className="demo-dots" aria-hidden="true">{samples.map((s,i)=><span key={s.zh} data-active={i===index}/>)}</span><button className="plain-button" disabled={index===samples.length-1} onClick={()=>setIndex(index+1)}>Sau ›</button></div>
      </div>
    </section>
    <section className="library-strip" id="hoc-lieu"><div className="site-wrap"><h2>Học liệu tiếng Trung</h2>
      <div className="feature-grid">
        <a className="tile" href="/on-tap-hsk1.html"><span className="tile-icon"><BookOpen size={21}/></span><span><strong>Ôn tập HSK 1</strong><small>5 bài · Từ vựng, ngữ pháp và hội thoại</small></span><ArrowRight size={19}/></a>
        <a className="tile" href="/on-tap-hsk1.html#tab-write"><span className="tile-icon"><PenLine size={21}/></span><span><strong>Luyện viết chữ Hán</strong><small>Xem thứ tự nét và luyện viết</small></span><ArrowRight size={19}/></a>
        {library.data?.map(course=><Tile key={course.id} to={'/courses/'+course.id} title={course.title} sub={course.description}/>)}
      </div>
    </div></section>
  </main><footer className="site-wrap site-footer"><Brand/><span>Dạy và học tiếng Trung</span></footer></>;
}

function AuthPage({ mode }: { mode:'login'|'register'|'reset'|'password' }) {
  const { client, actor, session, loading, error } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const teacher = new URLSearchParams(location.search).get('role') === 'teacher';
  const heading = { login:'Đăng nhập',register:'Tạo tài khoản',reset:'Quên mật khẩu',password:'Đặt lại mật khẩu' }[mode];
  const next = new URLSearchParams(location.search).get('next');
  const joinPath = next && /^\/student\/classes\?join=[0-9A-F]{12}$/i.test(next) ? next : null;
  const nextSearch = joinPath ? '?next='+encodeURIComponent(joinPath) : '';
  if (actor && mode !== 'password') return <Navigate to={actor.role==='student' && joinPath ? joinPath : pathForRole[actor.role]} replace/>;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    const form = new FormData(event.currentTarget);
    const email = str(form,'email');
    const password = String(form.get('password') ?? '');
    setBusy(true);
    setMessage('');
    try {
      const result = mode === 'login' ? await client.auth.signInWithPassword({email,password})
        : mode === 'register' ? await client.auth.signUp({email,password,options:{data:{name:str(form,'name')},emailRedirectTo:locationOrigin()+'/login'+nextSearch}})
        : mode === 'reset' ? await client.auth.resetPasswordForEmail(email,{redirectTo:locationOrigin()+'/auth/password'})
        : await client.auth.updateUser({password});
      if (result.error) throw result.error;
      if (mode === 'register' && !(result.data && 'session' in result.data && result.data.session)) setMessage('Hãy kiểm tra email để xác nhận tài khoản. Sau khi đăng nhập, bạn có thể gửi yêu cầu cấp quyền giáo viên.');
      if (mode === 'reset') setMessage('Nếu email có tài khoản, hướng dẫn đặt lại mật khẩu sẽ được gửi đến hộp thư.');
      if (mode === 'password') { await client.auth.signOut(); navigate('/login'); }
    } catch (problem) { setMessage(problem instanceof Error ? problem.message : 'Không thể xử lý yêu cầu.'); }
    finally { setBusy(false); }
  }
  const locationOrigin = () => window.location.origin;
  return <main className="auth-page"><Brand/><Panel title={heading}>
    {(error || (!loading && !client)) && <p className="notice error" role="alert">{error ?? 'Máy chủ chưa kết nối Supabase. Bạn có thể học thử HSK 1.'}</p>}
    {teacher && <p>Tạo tài khoản rồi gửi yêu cầu cấp quyền giáo viên trong Hồ sơ.</p>}
    {mode==='password' && !loading && !session && <p className="notice">Mở liên kết đặt lại mật khẩu trong email để tiếp tục.</p>}
    <form className="form" onSubmit={submit}>
      {mode==='register' && <label>Họ tên<input name="name" required maxLength={120} autoComplete="name"/></label>}
      {mode!=='password' && <label>Email<input name="email" required type="email" autoComplete="email"/></label>}
      {mode!=='reset' && <label>Mật khẩu<input name="password" required type="password" minLength={mode==='login'?undefined:8} autoComplete={mode==='login'?'current-password':'new-password'}/></label>}
      <button className="button" disabled={!client || busy || (mode==='password' && !session)}>{busy?'Đang xử lý…':heading}</button>
    </form>
    {message && <p role="status" className="notice">{message}</p>}
    {mode==='login' && <><button className="button secondary" disabled={!client} onClick={async()=>{
      const result = await client?.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin+'/login'+nextSearch}});
      if (result?.error) setMessage(result.error.message);
    }}>Đăng nhập bằng Google</button><div className="auth-links"><Link to={'/register'+nextSearch}>Tạo tài khoản</Link><Link to="/reset">Quên mật khẩu</Link></div></>}
    {mode==='register' && !teacher && <p><Link to="/register?role=teacher">Đăng ký làm giáo viên</Link></p>}
    {mode!=='login' && <Link to="/login">Về trang đăng nhập</Link>}
  </Panel><a href="/on-tap-hsk1.html">Học thử HSK 1</a></main>;
}

function Workspace() {
  const { actor, client, loading, error } = useApp();
  const location = useLocation();
  if (loading) return <Status/>;
  if (error) return <main className="site-wrap"><Status error={error}/><button className="button secondary" onClick={()=>void client?.auth.signOut()}>Đăng xuất</button></main>;
  if (!actor) return <Navigate to={'/login?next='+encodeURIComponent(location.pathname+location.search)} replace/>;
  const home = pathForRole[actor.role];
  const otherRole = /^\/(student|teacher|admin)(?:\/|$)/.exec(location.pathname)?.[1];
  if (otherRole && otherRole!==actor.role) return <Navigate to={home} replace/>;
  return <div className="workspace">
    <aside className="sidebar"><Brand/><div className="sidebar-menu">
      <NavLink end to={home}><LayoutDashboard size={19}/> Tổng quan</NavLink>
      <NavLink to={home+'/classes'}><UsersRound size={19}/> Lớp học</NavLink>
      <NavLink to={home+'/courses'}><LibraryBig size={19}/> {actor.role==='student'?'Học liệu':'Kho học liệu'}</NavLink>
      {actor.role!=='student' && <NavLink to={home+'/questions'}><ClipboardCheck size={19}/> Ngân hàng câu hỏi</NavLink>}
      <a href="/on-tap-hsk1.html"><BookOpen size={19}/> Tự luyện</a>
      <NavLink to={home+'/profile'}><UserRound size={19}/> Hồ sơ</NavLink>
    </div><div className="sidebar-account"><span className="avatar">{actor.name.slice(0,1)}</span><div><strong>{actor.name}</strong><small>{roleName[actor.role]}</small></div><button type="button" className="icon-button" aria-label="Đăng xuất" onClick={()=>void client?.auth.signOut()}><LogOut size={17}/></button></div></aside>
    <main className="workspace-main"><Outlet/></main>
  </div>;
}

function Dashboard() {
  const { actor } = useApp();
  if (!actor) return null;
  if (actor.role==='admin') return <Admin/>;
  return <LearningDashboard role={actor.role} name={actor.name}/>;
}
function LearningDashboard({role,name}: {role:'student'|'teacher';name:string}) {
  const state=useResource<{upcoming:{id:string;title:string;due_at:string;class_name:string}[];
    recent:{id:string;title:string;published_at?:string;count?:number;class_name:string}[]}>('/dashboard');
  const home = pathForRole[role];
  const teacher = role==='teacher';
  return <><Page title={teacher?'Tổng quan giảng dạy':'Tổng quan học tập'} subtitle={'Chào '+name+'!'} />
    <div className="feature-grid"><Tile icon={<UsersRound/>} to={home+'/classes'} title={teacher?'Lớp đang dạy':'Lớp của tôi'} sub={teacher?'Quản lý lớp, giao bài và chấm điểm':'Xem bài giảng, nhiệm vụ và kết quả'}/><Tile icon={<GraduationCap/>} to={home+'/courses'} title="Học liệu tiếng Trung" sub={teacher?'Soạn bài và mở chế độ trình chiếu':'Từ vựng, ngữ pháp và hội thoại'}/>
      {teacher && <Tile icon={<ClipboardCheck/>} to={home+'/questions'} title="Ngân hàng câu hỏi" sub="Soạn câu hỏi cho lớp"/>}
      <a className="tile" href="/on-tap-hsk1.html"><span className="tile-icon"><AudioLines/></span><span><strong>Tự luyện HSK 1</strong><small>Nghe, viết, thẻ nhớ và ghép câu</small></span><ArrowRight size={18}/></a>
    </div>
    {!state.data ? <Status error={state.error}/> : <div className={teacher?'':'two-col'}>
      {!teacher && <Panel title="Bài tập sắp đến hạn">{state.data.upcoming.length ? state.data.upcoming.map(item=><Tile key={item.id} to={home+'/assignments/'+item.id} title={item.title} sub={item.class_name+' · '+formatDate(item.due_at)}/>) : <Empty>Chưa có bài tập đến hạn.</Empty>}</Panel>}
      <Panel title={teacher?'Bài nộp chờ công bố':'Kết quả mới'}>{state.data.recent.length ? state.data.recent.map(item=><Tile key={item.id} to={home+'/assignments/'+item.id} title={item.title} sub={item.class_name+(teacher?' · '+item.count+' bài':item.published_at?' · '+formatDate(item.published_at):'')}/>) : <Empty>{teacher?'Chưa có bài nộp chờ công bố.':'Chưa có kết quả mới.'}</Empty>}</Panel>
    </div>}</>;
}
function Profile() {
  const { actor,send } = useApp();
  const imported=useResource<{snapshot:{known:string[];best:Record<string,number>;wrDone:string[]}}|null>('/legacy-progress');
  if (!actor) return null;
  return <><Page title="Hồ sơ cá nhân" subtitle={roleName[actor.role]}/><Panel title="Thông tin tài khoản">
    <ActionForm label="Lưu tên" run={form=>send('/me','PATCH',{name:str(form,'name')})}><label>Họ tên<input name="name" required maxLength={160} defaultValue={actor.name}/></label></ActionForm>
  </Panel>{actor.role==='student' && <Panel title="Quyền giáo viên">{actor.request==='pending' ? <p>Yêu cầu đang chờ quản trị viên duyệt.</p> : <ActionForm label="Gửi yêu cầu" run={form=>send('/teacher-requests','POST',{note:str(form,'note')})}><label>Giới thiệu kinh nghiệm giảng dạy<textarea name="note" required maxLength={5000}/></label></ActionForm>}</Panel>}
    <Panel title="Tiến độ ôn HSK 1">
      {imported.data && <p>Đã lưu {imported.data.snapshot.known.length} từ đã thuộc và {imported.data.snapshot.wrDone.length} chữ đã luyện.</p>}
      {imported.error && <Status error={imported.error}/>}
      <ActionForm label="Lưu tiến độ vào tài khoản" run={async form=>{
        const file=form.get('snapshot');
        if (file instanceof File && file.size) {
          if (file.size>200000) throw new Error('Tệp tiến độ quá lớn.');
          return send('/legacy-progress','PUT',JSON.parse(await file.text()));
        }
        const get=(key:string,fallback:unknown)=>JSON.parse(window.localStorage.getItem('hsk1.'+key)??JSON.stringify(fallback));
        const snapshot={known:get('known',[]),best:get('best',{}),wrDone:get('wrDone',[])};
        if (!snapshot.known.length && !Object.keys(snapshot.best).length && !snapshot.wrDone.length) throw new Error('Chưa có tiến độ trên trình duyệt này.');
        return send('/legacy-progress','PUT',snapshot);
      }}><label>Tệp tiến độ đã xuất (nếu dùng thiết bị hoặc địa chỉ khác)<input name="snapshot" type="file" accept=".json,application/json"/></label></ActionForm>
    </Panel></>;
}

function PublicCourse() { return <main className="site-wrap public-content"><Brand/><CourseDetail publicView/></main>; }
function PublicLesson() { return <main className="site-wrap public-content"><Brand/><LessonView publicView/></main>; }
function App() { return <Routes>
  <Route path="/" element={<Landing/>}/>
  <Route path="/login" element={<AuthPage key="login" mode="login"/>}/>
  <Route path="/register" element={<AuthPage key="register" mode="register"/>}/>
  <Route path="/reset" element={<AuthPage key="reset" mode="reset"/>}/>
  <Route path="/auth/password" element={<AuthPage key="password" mode="password"/>}/>
  <Route path="/courses/:id" element={<PublicCourse/>}/><Route path="/lessons/:id" element={<PublicLesson/>}/>
  <Route element={<Workspace/>}>{(['student','teacher','admin'] as const).map(role=><Route path={role} key={role}>
    <Route index element={<Dashboard/>}/><Route path="profile" element={<Profile/>}/>
    <Route path="classes" element={<Classes/>}/><Route path="classes/:id" element={<ClassDetail/>}/>
    <Route path="courses" element={<Courses/>}/><Route path="courses/:id" element={<CourseDetail/>}/>
    <Route path="lessons/:id" element={<LessonView/>}/><Route path="courses/:id/create" element={<LessonEditor/>}/>
    <Route path="lessons/:id/edit" element={<LessonEditor edit/>}/><Route path="questions" element={<QuestionBank/>}/>
    <Route path="assignments/:id" element={<AssignmentView/>}/>
  </Route>)}</Route>
  <Route path="*" element={<main className="site-wrap public-content"><Brand/><Page title="Không tìm thấy trang"/><Empty><Link to="/">Về trang chủ</Link></Empty></main>}/>
</Routes>; }

createRoot(document.getElementById('root')!).render(<BrowserRouter><DataProvider><App/></DataProvider></BrowserRouter>);
