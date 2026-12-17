import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import express, { type Request } from 'express';
import { createClient } from '@supabase/supabase-js';
import { z, ZodError } from 'zod';
import { answersSchema, classroom, course, HttpError, id, lesson, note, pool, publicQuestions, question, requireRole, score, title, transaction, type Actor, type Question } from './model';
import { gradebookFile, vocabularyRows } from './spreadsheets';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const auth = url && key && process.env.DATABASE_URL
  ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;
const storageKey = process.env.SUPABASE_STORAGE_SECRET_KEY;
const fileStore = url && storageKey ? createClient(url,storageKey,{auth:{persistSession:false,autoRefreshToken:false}}).storage.from('hanyu-private') : null;
const api = express.Router();
app.use('/api/v1', api);
api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
api.get('/config', (_req, res) => res.json(auth ? { url, key, files:!!fileStore } : null));

async function actorFor(req: Request, optional = false): Promise<Actor | undefined> {
  const header = req.get('Authorization');
  if (!header && optional) return undefined;
  if (!auth) throw new HttpError(503, 'Máy chủ chưa kết nối Supabase.');
  const token = /^Bearer (\S+)$/i.exec(header ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Vui lòng đăng nhập.');
  const { data, error } = await auth.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Phiên đăng nhập không còn hợp lệ.');
  const user = data.user;
  const name = typeof user.user_metadata.name === 'string' ? user.user_metadata.name.trim().slice(0, 120) : '';
  const { rows } = await pool.query(
    `insert into hanyu.profiles(id,name) values($1,$2)
     on conflict(id) do nothing returning id,name,role`, [user.id, name || user.email?.split('@')[0] || 'Học viên'],
  );
  return rows[0] ?? (await pool.query('select id,name,role from hanyu.profiles where id=$1', [user.id])).rows[0];
}

function route(method: 'get' | 'post' | 'put' | 'patch', path: string, handler: (req: Request, actor: Actor) => unknown) {
  api[method](path, async (req, res) => res.json(await handler(req, (await actorFor(req))!)));
}
const param = (req: Request, name = 'id') => id.parse(req.params[name]);
const audit = (db: Pick<typeof pool, 'query'>, actor: Actor, action: string, subject: string, details = {}) =>
  db.query('insert into hanyu.audit_logs(actor_id,action,subject,details) values($1,$2,$3,$4)', [actor.id, action, subject, details]);

route('get', '/me', async (_req, actor) => ({
  ...actor, request: (await pool.query('select status from hanyu.teacher_requests where user_id=$1', [actor.id])).rows[0]?.status,
}));
route('patch', '/me', async (req, actor) => {
  const name = title.parse(req.body?.name);
  await pool.query('update hanyu.profiles set name=$1 where id=$2', [name, actor.id]);
  return { ...actor, name };
});
route('get', '/legacy-progress', async (_req, actor) => (await pool.query(
  'select snapshot,imported_at from hanyu.legacy_progress where user_id=$1',[actor.id],
)).rows[0] ?? null);
route('put', '/legacy-progress', async (req, actor) => {
  const data=z.object({
    known:z.array(z.string().max(120)).max(1000),
    best:z.record(z.string().max(30),z.number().int().min(0).max(100)),
    wrDone:z.array(z.string().max(24)).max(1000),
  }).parse(req.body);
  await pool.query(`insert into hanyu.legacy_progress(user_id,snapshot) values($1,$2)
    on conflict(user_id) do update set snapshot=excluded.snapshot,imported_at=now()`,[actor.id,data]);
  return {ok:true};
});
route('post', '/teacher-requests', async (req, actor) => {
  requireRole(actor, 'student');
  const message = note.parse(req.body?.note);
  await pool.query(`insert into hanyu.teacher_requests(user_id,note) values($1,$2)
    on conflict(user_id) do update set note=excluded.note,status='pending',created_at=now()
    where hanyu.teacher_requests.status='rejected'`, [actor.id, message]);
  return { ok: true };
});
route('get', '/admin', async (_req, actor) => {
  requireRole(actor, 'admin');
  const [requests, users, classes, logs] = await Promise.all([
    pool.query('select r.*,p.name from hanyu.teacher_requests r join hanyu.profiles p on p.id=r.user_id order by r.created_at desc limit 100'),
    pool.query('select id,name,role from hanyu.profiles order by created_at desc limit 100'),
    pool.query('select id,name,archived from hanyu.classes order by created_at desc limit 100'),
    pool.query('select l.*,p.name from hanyu.audit_logs l join hanyu.profiles p on p.id=l.actor_id order by l.id desc limit 30'),
  ]);
  return { requests: requests.rows, users: users.rows, classes: classes.rows, logs: logs.rows };
});
route('patch', '/admin/teacher-requests/:id', async (req, actor) => {
  requireRole(actor, 'admin');
  const user = param(req);
  const status = z.enum(['approved', 'rejected']).parse(req.body?.status);
  return transaction(async db => {
    const result = await db.query("update hanyu.teacher_requests set status=$2 where user_id=$1 and status='pending' returning user_id", [user, status]);
    if (!result.rowCount) throw new HttpError(409, 'Yêu cầu đã được xử lý.');
    if (status === 'approved') await db.query("update hanyu.profiles set role='teacher' where id=$1 and role='student'", [user]);
    await audit(db, actor, 'teacher.' + status, user);
    return { ok: true };
  });
});
route('get', '/classes', async (_req, actor) => (await pool.query(
  `select c.id,c.name,c.description,c.archived,m.status,
   case when $2='admin' or c.owner_id=$1 then c.invite_code end as invite_code
   from hanyu.classes c left join hanyu.class_members m on m.class_id=c.id and m.user_id=$1
   where $2='admin' or c.owner_id=$1 or (m.status in ('active','pending') and not c.archived)
   order by c.created_at desc`, [actor.id, actor.role],
)).rows);
route('get','/dashboard',async (_req,actor)=>{
  if (actor.role==='student') {
    const upcoming=await pool.query(`select a.id,a.title,a.due_at,c.name as class_name from hanyu.assignment_recipients r
      join hanyu.assignments a on a.id=r.assignment_id join hanyu.classes c on c.id=a.class_id
      join hanyu.class_members m on m.class_id=c.id and m.user_id=r.user_id and m.status='active'
      left join hanyu.submissions s on s.assignment_id=a.id and s.user_id=r.user_id
      where r.user_id=$1 and not c.archived and a.due_at>now() and s.submitted_at is null
      order by a.due_at limit 8`,[actor.id]);
    const recent=await pool.query(`select a.id,a.title,s.published_at,c.name as class_name from hanyu.submissions s
      join hanyu.assignments a on a.id=s.assignment_id join hanyu.classes c on c.id=a.class_id
      join hanyu.class_members m on m.class_id=c.id and m.user_id=s.user_id and m.status='active'
      where s.user_id=$1 and not c.archived and s.published_at is not null order by s.published_at desc limit 8`,[actor.id]);
    return {upcoming:upcoming.rows,recent:recent.rows};
  }
  const {rows}=await pool.query(`select a.id,a.title,c.name as class_name,count(*)::int as count
    from hanyu.submissions s join hanyu.assignments a on a.id=s.assignment_id join hanyu.classes c on c.id=a.class_id
    where ($2='admin' or c.owner_id=$1) and s.submitted_at is not null and s.published_at is null
    group by a.id,a.title,c.name order by max(s.submitted_at) desc limit 8`,[actor.id,actor.role]);
  return {upcoming:[],recent:rows};
});
route('post', '/classes', async (req, actor) => {
  requireRole(actor, 'teacher', 'admin');
  const input = z.object({ name: title, description: z.string().max(5000).default(''), requires_approval: z.boolean().default(true) }).parse(req.body);
  const { rows } = await pool.query('insert into hanyu.classes(owner_id,name,description,invite_code,requires_approval) values($1,$2,$3,$4,$5) returning id',
    [actor.id,input.name,input.description,randomBytes(6).toString('hex').toUpperCase(),input.requires_approval]);
  return rows[0];
});
route('post', '/classes/join', async (req, actor) => {
  requireRole(actor, 'student');
  const code = z.string().trim().toUpperCase().regex(/^[0-9A-F]{12}$/).parse(req.body?.code);
  const { rows } = await pool.query(
    `insert into hanyu.class_members(class_id,user_id,status)
     select id,$2,case when requires_approval then 'pending' else 'active' end from hanyu.classes where invite_code=$1 and not archived
     on conflict(class_id,user_id) do update set status=hanyu.class_members.status returning class_id,status`, [code,actor.id],
  );
  if (!rows[0]) throw new HttpError(404, 'Mã lớp không hợp lệ.');
  if (rows[0].status === 'removed') throw new HttpError(403, 'Liên hệ giáo viên để vào lại lớp.');
  return rows[0];
});
route('get', '/classes/:id', async (req, actor) => {
  const classId = param(req);
  const info = await classroom(actor,classId);
  const [members, courses, assignments, announcements] = await Promise.all([
    info.manager ? pool.query('select p.id,p.name,m.status from hanyu.class_members m join hanyu.profiles p on p.id=m.user_id where m.class_id=$1 order by p.name',[classId]) : { rows: [] },
    pool.query('select c.id,c.title from hanyu.class_courses cc join hanyu.courses c on c.id=cc.course_id where cc.class_id=$1 order by c.title',[classId]),
    pool.query(`select a.id,a.title,a.due_at,a.opens_at,s.submitted_at,s.published_at
      from hanyu.assignments a left join hanyu.assignment_recipients ar on ar.assignment_id=a.id and ar.user_id=$2
      left join hanyu.submissions s on s.assignment_id=a.id and s.user_id=$2
      where a.class_id=$1 and ($3 or ar.user_id is not null) order by a.due_at`,[classId,actor.id,info.manager]),
    pool.query('select id,body,created_at from hanyu.announcements where class_id=$1 order by created_at desc limit 50',[classId]),
  ]);
  return { ...info, members: members.rows, courses: courses.rows, assignments: assignments.rows, announcements: announcements.rows };
});
route('patch', '/classes/:id', async (req, actor) => {
  const classId = param(req);
  const row = await classroom(actor,classId,true);
  const input = z.object({ name: title.optional(), description: z.string().max(5000).optional(), archived: z.boolean().optional(), requires_approval: z.boolean().optional() }).parse(req.body);
  await pool.query('update hanyu.classes set name=$2,description=$3,archived=$4,requires_approval=$5 where id=$1',
    [classId,input.name ?? row.name,input.description ?? row.description,input.archived ?? row.archived,input.requires_approval ?? row.requires_approval]);
  return { ok: true };
});
route('patch', '/classes/:id/members/:member', async (req, actor) => {
  const classId = param(req);
  await classroom(actor,classId,true);
  const status = z.enum(['active','removed']).parse(req.body?.status);
  await pool.query('update hanyu.class_members set status=$3 where class_id=$1 and user_id=$2',[classId,param(req,'member'),status]);
  return { ok: true };
});
route('post', '/classes/:id/announcements', async (req, actor) => {
  const classId = param(req);
  await classroom(actor,classId,true);
  await pool.query('insert into hanyu.announcements(class_id,body) values($1,$2)',[classId,note.parse(req.body?.body)]);
  return { ok: true };
});
route('post', '/classes/:id/courses', async (req, actor) => {
  const classId = param(req);
  const courseId = id.parse(req.body?.course_id);
  const cl = await classroom(actor,classId,true);
  const content = await course(actor,courseId);
  if (cl.archived || !(content.manager || content.is_public)) throw new HttpError(403,'Không thể gán giáo trình cho lớp này.');
  await pool.query('insert into hanyu.class_courses(class_id,course_id) values($1,$2) on conflict do nothing',[classId,courseId]);
  return { ok: true };
});
route('get', '/classes/:id/sessions', async (req, actor) => {
  const classId=param(req);
  const cl=await classroom(actor,classId);
  return (await pool.query(`select s.*,coalesce((select jsonb_object_agg(a.user_id,a.status) from hanyu.attendance a
    where a.session_id=s.id and ($2 or a.user_id=$3)),'{}'::jsonb) as attendance
    from hanyu.class_sessions s where s.class_id=$1 order by s.starts_at desc`,[classId,cl.manager,actor.id])).rows;
});
route('post', '/classes/:id/sessions', async (req, actor) => {
  const classId=param(req);
  const cl=await classroom(actor,classId,true);
  const input=z.object({title,starts_at:z.iso.datetime(),ends_at:z.iso.datetime()}).parse(req.body);
  if (cl.archived || new Date(input.ends_at)<=new Date(input.starts_at)) throw new HttpError(400,'Lớp đã lưu trữ hoặc giờ kết thúc không hợp lệ.');
  await pool.query('insert into hanyu.class_sessions(class_id,title,starts_at,ends_at) values($1,$2,$3,$4)',[classId,input.title,input.starts_at,input.ends_at]);
  return {ok:true};
});
route('put', '/classes/:id/sessions/:session/attendance/:member', async (req, actor) => {
  const classId=param(req);
  const cl=await classroom(actor,classId,true);
  const status=z.enum(['present','late','absent']).parse(req.body?.status);
  if (cl.archived) throw new HttpError(409,'Lớp đã lưu trữ.');
  const result=await pool.query(`insert into hanyu.attendance(session_id,user_id,status)
    select s.id,m.user_id,$4 from hanyu.class_sessions s join hanyu.class_members m on m.class_id=s.class_id
    where s.id=$1 and s.class_id=$2 and m.user_id=$3 and m.status='active'
    on conflict(session_id,user_id) do update set status=excluded.status`,[param(req,'session'),classId,param(req,'member'),status]);
  if (!result.rowCount) throw new HttpError(404,'Không tìm thấy buổi học hoặc học viên.');
  return {ok:true};
});
async function readGradebook(req: Request,actor: Actor) {
  const classId=param(req);
  await classroom(actor,classId,true);
  return (await pool.query(`select p.id,p.name,count(ar.assignment_id)::int as assigned,
    count(s.submitted_at)::int as submitted, count(s.published_at)::int as graded,
    round(avg(case when s.published_at is not null then
      (s.objective_score+coalesce(s.manual_score,0))::numeric*100/nullif(jsonb_array_length(a.questions),0) end),1)::float as average
    from hanyu.class_members m join hanyu.profiles p on p.id=m.user_id
    left join hanyu.assignments a on a.class_id=m.class_id
    left join hanyu.assignment_recipients ar on ar.assignment_id=a.id and ar.user_id=p.id
    left join hanyu.submissions s on s.assignment_id=ar.assignment_id and s.user_id=ar.user_id
    where m.class_id=$1 and m.status='active' group by p.id,p.name order by p.name`,[classId])).rows;
}
route('get','/classes/:id/gradebook',readGradebook);
api.get('/classes/:id/gradebook.xlsx',async (req,res) => {
  const rows=await readGradebook(req,(await actorFor(req))!);
  res.attachment('bang-diem.xlsx').send(await gradebookFile(rows));
});

api.get('/courses', async (req,res) => {
  const actor = await actorFor(req,true);
  if (!auth) return res.json([]);
  const { rows } = await pool.query(`select c.id,c.title,c.description,c.is_public,c.owner_id from hanyu.courses c
    where c.is_public or ($2 in ('teacher','admin') and (c.owner_id=$1 or $2='admin')) or exists(
      select 1 from hanyu.class_courses cc join hanyu.classes cl on cl.id=cc.class_id
      join hanyu.class_members m on m.class_id=cl.id where cc.course_id=c.id and not cl.archived and m.user_id=$1 and m.status='active')
    order by c.title`, [actor?.id ?? null,actor?.role ?? null]);
  res.json(rows);
});
route('post', '/courses', async (req, actor) => {
  requireRole(actor,'teacher','admin');
  const input = z.object({ title, description: z.string().max(5000).default('') }).parse(req.body);
  return (await pool.query('insert into hanyu.courses(owner_id,title,description) values($1,$2,$3) returning id',[actor.id,input.title,input.description])).rows[0];
});
route('patch', '/courses/:id', async (req, actor) => {
  const courseId = param(req);
  const content = await course(actor,courseId,true);
  const input = z.object({ title: title.optional(), description: z.string().max(5000).optional(), is_public: z.boolean().optional() }).parse(req.body);
  if (input.is_public !== undefined) requireRole(actor,'admin');
  await pool.query('update hanyu.courses set title=$2,description=$3,is_public=$4 where id=$1',
    [courseId,input.title ?? content.title,input.description ?? content.description,input.is_public ?? content.is_public]);
  return { ok: true };
});
api.get('/courses/:id', async (req,res) => {
  const actor = await actorFor(req,true);
  if (!auth) throw new HttpError(503,'Máy chủ chưa kết nối Supabase.');
  const content = await course(actor,param(req));
  const { rows } = await pool.query(`select l.id,l.position,v.title,v.published_at,p.completed_at
    from hanyu.lessons l join lateral (select title,published_at from hanyu.lesson_versions
      where lesson_id=l.id and ($2 or published_at is not null) order by published_at desc nulls first limit 1) v on true
    left join hanyu.lesson_progress p on p.lesson_id=l.id and p.user_id=$3
    where l.course_id=$1 order by l.position`,[content.id,content.manager,actor?.id ?? null]);
  res.json({ ...content, lessons: rows });
});
route('post', '/courses/:id/lessons', async (req, actor) => {
  const courseId = param(req);
  await course(actor,courseId,true);
  const input = lesson.parse(req.body);
  return transaction(async db => {
    await db.query('select id from hanyu.courses where id=$1 for update',[courseId]);
    const { rows } = await db.query(`insert into hanyu.lessons(course_id,position)
      select $1,coalesce(max(position),0)+1 from hanyu.lessons where course_id=$1 returning id`,[courseId]);
    await db.query('insert into hanyu.lesson_versions(lesson_id,title,sections) values($1,$2,$3)',[rows[0].id,input.title,JSON.stringify(input.sections)]);
    return rows[0];
  });
});

async function lessonAccess(req: Request, actor: Actor | undefined, manage = false) {
  const lessonId = param(req);
  const { rows } = await pool.query('select * from hanyu.lessons where id=$1',[lessonId]);
  if (!rows[0]) throw new HttpError(404,'Không tìm thấy bài học.');
  return { lessonId, content: await course(actor,rows[0].course_id,manage) };
}
api.get('/lessons/:id', async (req,res) => {
  const actor = await actorFor(req,true);
  if (!auth) throw new HttpError(503,'Máy chủ chưa kết nối Supabase.');
  const { lessonId,content } = await lessonAccess(req,actor);
  const draft = content.manager && req.query.draft === 'true';
  const { rows } = await pool.query(`select v.*,p.completed_at from hanyu.lesson_versions v
    left join hanyu.lesson_progress p on p.lesson_id=v.lesson_id and p.user_id=$3
    where v.lesson_id=$1 and ($2 or v.published_at is not null)
    order by v.published_at desc nulls first limit 1`,[lessonId,draft,actor?.id ?? null]);
  if (!rows[0]) throw new HttpError(404,'Bài học chưa xuất bản.');
  res.json({ ...rows[0], course: content });
});
route('put', '/lessons/:id', async (req, actor) => {
  const { lessonId } = await lessonAccess(req,actor,true);
  const input = lesson.parse(req.body);
  await pool.query(`insert into hanyu.lesson_versions(lesson_id,title,sections) values($1,$2,$3)
    on conflict(lesson_id) where published_at is null do update set title=excluded.title,sections=excluded.sections`,
    [lessonId,input.title,JSON.stringify(input.sections)]);
  return { ok: true };
});
route('post', '/lessons/:id/publish', async (req, actor) => {
  const { lessonId } = await lessonAccess(req,actor,true);
  const {rowCount} = await pool.query('update hanyu.lesson_versions set published_at=now() where lesson_id=$1 and published_at is null',[lessonId]);
  if (!rowCount) throw new HttpError(409,'Bài này chưa có bản nháp mới.');
  return { ok: true };
});
route('put', '/progress/:id', async (req, actor) => {
  const { lessonId } = await lessonAccess(req,actor);
  const { rowCount } = await pool.query(`insert into hanyu.lesson_progress(user_id,lesson_id)
    select $1,$2 where exists(select 1 from hanyu.lesson_versions where lesson_id=$2 and published_at is not null)
    on conflict(user_id,lesson_id) do update set completed_at=hanyu.lesson_progress.completed_at`,[actor.id,lessonId]);
  if (!rowCount) throw new HttpError(404,'Bài học chưa xuất bản.');
  return { ok: true };
});

route('get', '/questions', async (_req, actor) => {
  requireRole(actor,'teacher','admin');
  return (await pool.query('select id,content, (owner_id=$1 or $2) as editable from hanyu.questions where owner_id=$1 or owner_id is null or $2 order by owner_id nulls last,created_at desc limit 200',[actor.id,actor.role==='admin'])).rows;
});
route('post', '/questions', async (req,actor) => {
  requireRole(actor,'teacher','admin');
  return (await pool.query('insert into hanyu.questions(owner_id,content) values($1,$2) returning id',[actor.id,question.parse(req.body)])).rows[0];
});
route('put', '/questions/:id', async (req,actor) => {
  requireRole(actor,'teacher','admin');
  const result = await pool.query('update hanyu.questions set content=$2 where id=$1 and (owner_id=$3 or $4)',[param(req),question.parse(req.body),actor.id,actor.role==='admin']);
  if (!result.rowCount) throw new HttpError(404,'Không tìm thấy câu hỏi.');
  return { ok:true };
});

route('post','/assignments',async (req,actor) => {
  const input = z.object({title,class_id:id,due_at:z.iso.datetime(),opens_at:z.iso.datetime().optional(),
    duration_minutes:z.number().int().min(1).max(240).optional(),
    question_ids:z.array(id).min(1).max(50),recipients:z.array(id).max(1000).optional() }).parse(req.body);
  const cl = await classroom(actor,input.class_id,true);
  if (cl.archived) throw new HttpError(409,'Lớp đã lưu trữ.');
  if (new Date(input.due_at) <= (input.opens_at ? new Date(input.opens_at) : new Date())) throw new HttpError(400,'Hạn nộp phải sau thời điểm mở bài.');
  return transaction(async db => {
    const {rows} = await db.query('select id,content from hanyu.questions where id=any($1::uuid[]) and (owner_id=$2 or owner_id is null or $3)',[input.question_ids,actor.id,actor.role==='admin']);
    const indexed = new Map(rows.map(row => [row.id,row.content]));
    if (indexed.size !== input.question_ids.length) throw new HttpError(400,'Danh sách câu hỏi không hợp lệ.');
    const questions = input.question_ids.map(key => indexed.get(key));
    const result = await db.query(`insert into hanyu.assignments(class_id,title,questions,due_at,opens_at,duration_minutes)
      values($1,$2,$3,$4,coalesce($5,now()),$6) returning id`,[input.class_id,input.title,JSON.stringify(questions),input.due_at,input.opens_at ?? null,input.duration_minutes ?? null]);
    const assignment = result.rows[0];
    const enrolled = await db.query(`insert into hanyu.assignment_recipients(assignment_id,user_id)
      select $1,user_id from hanyu.class_members where class_id=$2 and status='active' and ($3::uuid[] is null or user_id=any($3))`,
      [assignment.id,input.class_id,input.recipients ?? null]);
    if (!enrolled.rowCount || (input.recipients && enrolled.rowCount !== input.recipients.length)) throw new HttpError(400,'Chọn học viên đang hoạt động trong lớp.');
    return assignment;
  });
});
async function assignmentAccess(req: Request, actor: Actor) {
  const {rows} = await pool.query(`select a.*,exists(select 1 from hanyu.assignment_recipients where assignment_id=a.id and user_id=$2) as recipient
    from hanyu.assignments a where a.id=$1`,[param(req),actor.id]);
  const assignment = rows[0];
  if (!assignment) throw new HttpError(404,'Không tìm thấy bài tập.');
  const cl = await classroom(actor,assignment.class_id);
  if (!cl.manager && !assignment.recipient) throw new HttpError(404,'Không tìm thấy bài tập.');
  return { assignment, manager: cl.manager as boolean };
}
async function finalizeExpired(assignmentId: string|null=null) {
  await transaction(async db=>{
    const {rows}=await db.query(`select s.assignment_id,s.user_id,s.answers,s.deadline_at,a.questions
      from hanyu.submissions s join hanyu.assignments a on a.id=s.assignment_id
      where s.submitted_at is null and s.deadline_at<=clock_timestamp() and ($1::uuid is null or a.id=$1)
      order by s.deadline_at limit 100 for update of s skip locked`,[assignmentId]);
    for (const item of rows) await db.query(`update hanyu.submissions set submitted_at=$3,objective_score=$4
      where assignment_id=$1 and user_id=$2`,[item.assignment_id,item.user_id,item.deadline_at,score(item.questions,item.answers)]);
  });
}
route('get','/assignments/:id',async (req,actor) => {
  const {assignment,manager} = await assignmentAccess(req,actor);
  if (assignment.duration_minutes) await finalizeExpired(assignment.id);
  const questions = assignment.questions as Question[];
  const db = await pool.query(
    `select ar.user_id,p.name,s.answers,s.deadline_at,s.submitted_at,s.published_at,
     case when $2 or s.published_at is not null then s.objective_score end as objective_score,
     case when $2 or s.published_at is not null then s.manual_score end as manual_score,
     case when $2 or s.published_at is not null then s.feedback end as feedback
     from hanyu.assignment_recipients ar join hanyu.profiles p on p.id=ar.user_id
     left join hanyu.submissions s on s.assignment_id=ar.assignment_id and s.user_id=ar.user_id
     where ar.assignment_id=$1 and ($2 or ar.user_id=$3) order by p.name`,[assignment.id,manager,actor.id]);
  const open = new Date(assignment.opens_at) <= new Date();
  const started=!!db.rows[0]?.deadline_at;
  return { id:assignment.id,title:assignment.title,class_id:assignment.class_id,opens_at:assignment.opens_at,due_at:assignment.due_at,manager,
    duration_minutes:assignment.duration_minutes,server_time:new Date().toISOString(),
    questions: manager ? questions : open && (!assignment.duration_minutes||started) ? publicQuestions(questions) : [], submissions:db.rows,
    max_manual:questions.filter(q=>q.kind==='written').length, max_score:questions.length };
});
route('post','/assignments/:id/start',async (req,actor)=>{
  requireRole(actor,'student');
  const {assignment}=await assignmentAccess(req,actor);
  if (!assignment.duration_minutes) throw new HttpError(400,'Bài này không có đồng hồ.');
  const result=await pool.query(`insert into hanyu.submissions(assignment_id,user_id,deadline_at)
    select id,$2,least(due_at,now()+make_interval(mins=>duration_minutes)) from hanyu.assignments
    where id=$1 and opens_at<=now() and now()<due_at
    on conflict(assignment_id,user_id) do update set deadline_at=hanyu.submissions.deadline_at returning deadline_at`,
    [assignment.id,actor.id]);
  if (!result.rowCount) throw new HttpError(409,'Bài chưa mở hoặc đã hết hạn.');
  return result.rows[0];
});
route('put','/assignments/:id/submission',async (req,actor) => {
  requireRole(actor,'student');
  const {assignment} = await assignmentAccess(req,actor);
  const input = z.object({answers:answersSchema,submit:z.boolean().default(false)}).parse(req.body);
  const questions = assignment.questions as Question[];
  for (const [index,answer] of Object.entries(input.answers)) {
    const q = questions[Number(index)];
    if (!q || String(Number(index)) !== index || (q.kind === 'choice' ? typeof answer !== 'number' || answer >= q.options.length : typeof answer !== 'string'))
      throw new HttpError(400,'Có câu trả lời không hợp lệ.');
  }
  return transaction(async db => {
    const {rows} = await db.query('select opens_at,due_at,clock_timestamp() as now from hanyu.assignments where id=$1 for update',[assignment.id]);
    const previous = (await db.query('select submitted_at,deadline_at from hanyu.submissions where assignment_id=$1 and user_id=$2 for update',[assignment.id,actor.id])).rows[0];
    if (previous?.submitted_at) {
      if (input.submit) return { submitted: true };
      throw new HttpError(409,'Bài đã nộp.');
    }
    if (rows[0].opens_at > rows[0].now || rows[0].due_at <= rows[0].now) throw new HttpError(409,'Bài chưa mở hoặc đã hết hạn.');
    if (assignment.duration_minutes && (!previous?.deadline_at || previous.deadline_at<=rows[0].now))
      throw new HttpError(409,'Hãy bắt đầu bài kiểm tra hoặc tải lại để xem kết quả khi hết giờ.');
    await db.query(`insert into hanyu.submissions(assignment_id,user_id,answers,submitted_at,objective_score) values($1,$2,$3,$4,$5)
      on conflict(assignment_id,user_id) do update set answers=excluded.answers,submitted_at=excluded.submitted_at,objective_score=excluded.objective_score`,
      [assignment.id,actor.id,input.answers,input.submit ? rows[0].now : null,input.submit ? score(questions,input.answers) : null]);
    return { submitted:input.submit };
  });
});
route('put','/assignments/:id/grades/:student',async (req,actor) => {
  const {assignment,manager} = await assignmentAccess(req,actor);
  if (!manager) throw new HttpError(403,'Bạn không có quyền chấm bài.');
  const student = param(req,'student');
  const max = (assignment.questions as Question[]).filter(q=>q.kind==='written').length;
  const input = z.object({ score:z.number().int().min(0).max(max),feedback:z.string().max(5000).default(''),publish:z.boolean().default(false) }).parse(req.body);
  return transaction(async db => {
    const result = await db.query(`update hanyu.submissions set manual_score=$3,feedback=$4,published_at=case when $5 then now() else published_at end
      where assignment_id=$1 and user_id=$2 and submitted_at is not null returning objective_score`,
      [assignment.id,student,input.score,input.feedback,input.publish]);
    if (!result.rowCount) throw new HttpError(404,'Học viên chưa nộp bài.');
    await audit(db,actor,'grade.updated',assignment.id,{student,...input});
    return {ok:true};
  });
});

const rawFile=express.raw({type:'application/octet-stream',limit:'10mb'});
function assertStorage() {
  if (!fileStore) throw new HttpError(503,'Máy chủ chưa cấu hình kho tài liệu.');
  return fileStore;
}
api.get('/classes/:id/files',async (req,res) => {
  const actor=(await actorFor(req))!;
  const classId=param(req);
  await classroom(actor,classId);
  const result=await pool.query('select id,filename,created_at from hanyu.media_assets where class_id=$1 and assignment_id is null order by created_at desc',[classId]);
  res.json(result.rows);
});
api.get('/assignments/:id/files',async (req,res) => {
  const actor=(await actorFor(req))!;
  const {assignment,manager}=await assignmentAccess(req,actor);
  const result=await pool.query(`select id,filename,owner_id,created_at from hanyu.media_assets where assignment_id=$1
    and (owner_id=$2 or ($3 and exists(select 1 from hanyu.submissions s where s.assignment_id=$1
    and s.user_id=hanyu.media_assets.owner_id and s.submitted_at is not null))) order by created_at desc`,[assignment.id,actor.id,manager]);
  res.json(result.rows);
});
function upload(assignmentFile: boolean) {
  return async (req: Request,res: express.Response) => {
    const actor=(await actorFor(req))!;
    const storage=assertStorage();
    const info=assignmentFile?await assignmentAccess(req,actor):null;
    const classId=info?info.assignment.class_id:param(req);
    if (info) {
      requireRole(actor,'student');
      if (Date.parse(info.assignment.opens_at)>Date.now() || Date.parse(info.assignment.due_at)<=Date.now()) throw new HttpError(409,'Bài chưa mở hoặc đã hết hạn.');
    } else if ((await classroom(actor,classId,true)).archived) throw new HttpError(409,'Lớp đã lưu trữ.');
    let name: string;
    try { name=decodeURIComponent(req.get('X-Filename') ?? ''); }
    catch { throw new HttpError(400,'Tên tệp không hợp lệ.'); }
    if (!/^[^/\\\u0000-\u001f]{1,160}\.(?:pdf|docx|xlsx|csv|txt|jpg|jpeg|png|webp|mp3|m4a|wav|ogg|webm)$/iu.test(name) || !Buffer.isBuffer(req.body) || !req.body.length)
      throw new HttpError(400,'Chọn một tệp tài liệu, ảnh hoặc âm thanh hợp lệ.');
    const mediaId=randomUUID();
    const object=classId+'/'+mediaId;
    const {error}=await storage.upload(object,req.body,{contentType:'application/octet-stream'});
    if (error) throw new HttpError(502,'Không tải tệp lên được.');
    try {
      await transaction(async db=>{
        if (info) {
          const {rows}=await db.query('select due_at,clock_timestamp() as now from hanyu.assignments where id=$1 for update',[info.assignment.id]);
          const submission=(await db.query('select submitted_at from hanyu.submissions where assignment_id=$1 and user_id=$2',[info.assignment.id,actor.id])).rows[0];
          if (submission?.submitted_at || rows[0].due_at<=rows[0].now) throw new HttpError(409,'Bài đã nộp hoặc hết hạn.');
        }
        await db.query('insert into hanyu.media_assets(id,class_id,assignment_id,owner_id,object_path,filename) values($1,$2,$3,$4,$5,$6)',
          [mediaId,classId,info?.assignment.id??null,actor.id,object,name]);
      });
    } catch (problem) {
      const cleanup=await storage.remove([object]);
      if (cleanup.error) console.error('Không dọn được tệp tải lên:',object);
      throw problem;
    }
    res.json({id:mediaId});
  };
}
api.post('/classes/:id/files',rawFile,upload(false));
api.post('/assignments/:id/files',rawFile,upload(true));
api.post('/vocabulary/preview',express.raw({type:'application/octet-stream',limit:'1mb'}),async (req,res) => {
  requireRole((await actorFor(req))!,'teacher','admin');
  if (!Buffer.isBuffer(req.body)) throw new HttpError(400,'Chọn một tệp CSV hoặc Excel.');
  res.json(await vocabularyRows(req.body,String(req.query.format)));
});
route('get','/media/:id',async (req,actor) => {
  const storage=assertStorage();
  const {rows}=await pool.query(`select f.*,s.submitted_at from hanyu.media_assets f
    left join hanyu.submissions s on s.assignment_id=f.assignment_id and s.user_id=f.owner_id where f.id=$1`,[param(req)]);
  const file=rows[0];
  if (!file) throw new HttpError(404,'Không tìm thấy tệp.');
  const cl=await classroom(actor,file.class_id);
  if (file.assignment_id && file.owner_id!==actor.id && !(cl.manager && file.submitted_at))
    throw new HttpError(404,'Không tìm thấy tệp.');
  const {data,error}=await storage.createSignedUrl(file.object_path,60,{download:file.filename});
  if (error) throw new HttpError(502,'Không mở được tệp.');
  return {url:data.signedUrl};
});

api.use((_req,res) => res.status(404).json({error:'Không tìm thấy API.'}));
const root = resolve(import.meta.dirname,'../..');
for (const directory of ['audio','vendor','frontend/src/css','frontend/src/data','frontend/src/js']) {
  app.use('/'+directory,express.static(resolve(root,directory),{ index:false }));
}
app.get('/on-tap-hsk1.html',(_req,res)=>res.sendFile(resolve(root,'on-tap-hsk1.html')));
const dist = resolve(root,'frontend/dist');
if (existsSync(resolve(dist,'index.html'))) {
  app.use(express.static(dist));
  app.get(/^\/(?!api(?:\/|$))[^.]*$/,(_req,res)=>res.sendFile(resolve(dist,'index.html')));
} else {
  app.get('/',(_req,res)=>res.redirect('/on-tap-hsk1.html'));
}
app.use((_req,res)=>res.status(404).json({error:'Không tìm thấy trang.'}));
app.use((error: unknown,_req: express.Request,res: express.Response,_next: express.NextFunction) => {
  if (error instanceof ZodError) return res.status(400).json({error:'Dữ liệu nhập chưa hợp lệ.',details:error.issues.map(issue=>({field:issue.path.join('.'),message:issue.message}))});
  if (error instanceof HttpError) return res.status(error.status).json({error:error.message});
  if (error instanceof Error && 'status' in error && error.status===413) return res.status(413).json({error:'Tệp hoặc dữ liệu vượt quá dung lượng cho phép.'});
  if (error instanceof SyntaxError && 'status' in error && error.status === 400) return res.status(400).json({error:'JSON không hợp lệ.'});
  console.error(error instanceof Error ? error.message : error);
  res.status(500).json({error:'Máy chủ gặp lỗi. Vui lòng thử lại.'});
});
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port,host,()=>console.log('HanyuApp http://'+host+':'+(server.address() as import('node:net').AddressInfo).port));
if (auth) setInterval(()=>void finalizeExpired().catch(error=>console.error('Không thể tự nộp bài hết giờ:',error.message)),15_000).unref();
