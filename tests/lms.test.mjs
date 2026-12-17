import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { importHsk1 } from '../tools/import-hsk1.mjs';
import { score } from '../backend/src/model.ts';

const ids = {
  admin:'10000000-0000-4000-8000-000000000001',
  teacher:'10000000-0000-4000-8000-000000000002',
  student:'10000000-0000-4000-8000-000000000003',
  stranger:'10000000-0000-4000-8000-000000000004',
};
let database, socket, auth, server, base;
const read = path => readFile(new URL(path, import.meta.url),'utf8');
beforeAll(async () => {
  database=await PGlite.create();
  await database.exec('create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);');
  await database.exec(await read('../supabase/migrations/202612130001_lms.sql'));
  for (const [name,id] of Object.entries(ids)) await database.query('insert into auth.users values($1)',[id]);
  await database.query("insert into hanyu.profiles(id,name,role) values($1,'Admin','admin'),($2,'Giáo viên khác','teacher')",[ids.admin,ids.stranger]);
  const seed=await importHsk1(database);
  expect(seed).toEqual({lessons:5,questions:64});
  await importHsk1(database);
  expect((await database.query('select count(*)::int n from hanyu.lesson_versions')).rows[0].n).toBe(5);
  expect((await database.query('select count(*)::int n from hanyu.questions')).rows[0].n).toBe(64);
  socket=new PGLiteSocketServer({db:database,port:0,host:'127.0.0.1'});
  await socket.start();
  auth=createServer((req,res)=>{
    const name=req.headers.authorization?.slice('Bearer '.length);
    res.setHeader('content-type','application/json');
    if (req.url!=='/auth/v1/user' || !Object.hasOwn(ids,name??'')) { res.statusCode=401; res.end('{"message":"Invalid token"}'); return; }
    res.end(JSON.stringify({id:ids[name],email:name+'@example.test',user_metadata:{name}}));
  });
  auth.listen(0,'127.0.0.1');
  await once(auth,'listening');
  server=spawn(process.execPath,['--import','tsx','backend/src/server.ts'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',
    SUPABASE_URL:'http://127.0.0.1:'+auth.address().port,SUPABASE_PUBLISHABLE_KEY:'test-publishable',DATABASE_POOL_SIZE:'1',
    DATABASE_URL:'postgres://postgres:postgres@'+socket.getServerConn()+'/postgres'},
    stdio:['ignore','pipe','inherit'],windowsHide:true});
  const [message]=await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw new Error('API exited');})]);
  base=message.toString().trim().split(' ').at(-1);
},25000);
afterAll(async()=>{
  if (server && server.exitCode===null) { const exited=once(server,'exit'); server.kill(); await exited; }
  auth?.closeAllConnections();
  if (auth) await new Promise(resolve=>auth.close(resolve));
  await socket?.stop();
  await database?.close();
});
async function http(path, actor, method='GET', body, expected=200) {
  const response=await fetch(base+'/api/v1'+path,{
    method,headers:{...(actor?{Authorization:'Bearer '+actor}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:body===undefined?undefined:JSON.stringify(body),
  });
  const data=await response.json();
  expect(response.status,JSON.stringify({path,data})).toBe(expected);
  return data;
}
test('teacher approval, class isolation, lesson publishing and grading',async()=>{
  expect(await http('/courses')).toHaveLength(1);
  await http('/me',undefined,'GET',undefined,401);
  await http('/classes','teacher','POST',{name:'HSK 1'},403);
  await http('/teacher-requests','teacher','POST',{note:'Đang dạy HSK 1'});
  await http('/admin/teacher-requests/'+ids.teacher,'teacher','PATCH',{status:'approved'},403);
  await http('/admin/teacher-requests/'+ids.teacher,'admin','PATCH',{status:'approved'});
  expect((await http('/me','teacher')).role).toBe('teacher');
  const room=await http('/classes','teacher','POST',{name:'Lớp HSK 1'});
  const details=await http('/classes/'+room.id,'teacher');
  await http('/classes/'+room.id,'stranger','GET',undefined,404);
  const joined=await http('/classes/join','student','POST',{code:details.invite_code});
  expect(joined.status).toBe('pending');
  await http('/classes/'+room.id,'student','GET',undefined,404);
  await http('/classes/'+room.id+'/members/'+ids.student,'teacher','PATCH',{status:'active'});
  expect((await http('/classes/'+room.id,'student')).invite_code).toBeUndefined();
  const course=await http('/courses','teacher','POST',{title:'Giáo trình của lớp'});
  await http('/classes/'+room.id+'/courses','teacher','POST',{course_id:course.id});
  const lesson={title:'Chào hỏi',sections:[{type:'vocabulary',title:'Xin chào',chinese:'你好',body:'Xin chào'}]};
  const created=await http('/courses/'+course.id+'/lessons','teacher','POST',lesson);
  const lessonPath='/lessons/'+created.id;
  await http(lessonPath+'?draft=true','student','GET',undefined,404);
  await http(lessonPath+'/publish','teacher','POST');
  await http(lessonPath,'student');
  await http(lessonPath,'teacher','PUT',{...lesson,title:'Bản chỉnh sửa'});
  expect((await http(lessonPath+'?draft=true','student')).title).toBe(lesson.title);
  await http('/progress/'+created.id,'student','PUT');
  expect((await http(lessonPath,'student')).completed_at).toBeTruthy();

  const choice={kind:'choice',prompt:'你好 nghĩa là gì?',options:['Xin chào','Tạm biệt'],correct:0};
  const q1=await http('/questions','teacher','POST',choice);
  const q2=await http('/questions','teacher','POST',{kind:'written',prompt:'Viết một câu tiếng Trung.'});
  const work=await http('/assignments','teacher','POST',{title:'Bài chào hỏi',class_id:room.id,due_at:new Date(Date.now()+3600000).toISOString(),question_ids:[q1.id,q2.id]});
  const path='/assignments/'+work.id;
  await http('/questions/'+q1.id,'teacher','PUT',{...choice,correct:1});
  const student=await http(path,'student');
  expect(student.questions[0]).not.toHaveProperty('correct');
  await http(path,'stranger','GET',undefined,404);
  await http(path+'/submission','student','PUT',{answers:{0:0,1:'你好'},submit:false});
  expect((await http(path,'student')).submissions[0].answers).toEqual({0:0,1:'你好'});
  await http(path+'/submission','student','PUT',{answers:{0:0,1:'你好'},submit:true});
  await http(path+'/submission','student','PUT',{answers:{0:1},submit:true});
  expect((await http(path,'student')).submissions[0].objective_score).toBeNull();
  await http(path+'/grades/'+ids.student,'student','PUT',{score:1},403);
  await http(path+'/grades/'+ids.student,'teacher','PUT',{score:1,feedback:'Tốt',publish:true});
  const graded=(await http(path,'student')).submissions[0];
  expect(graded).toMatchObject({objective_score:1,manual_score:1,feedback:'Tốt'});
  expect((await http('/dashboard','student')).recent[0].id).toBe(work.id);
  expect((await http('/classes/'+room.id+'/gradebook','teacher'))[0].average).toBe(100);
  const workbook=await fetch(base+'/api/v1/classes/'+room.id+'/gradebook.xlsx',{headers:{Authorization:'Bearer teacher'}});
  expect(workbook.status).toBe(200);
  expect(Buffer.from(await workbook.arrayBuffer()).subarray(0,2).toString()).toBe('PK');
  const vocabulary=await fetch(base+'/api/v1/vocabulary/preview?format=csv',{method:'POST',
    headers:{Authorization:'Bearer teacher','Content-Type':'application/octet-stream'},body:'hanzi,pinyin,meaning\n你好,nǐ hǎo,Xin chào'});
  expect(vocabulary.status).toBe(200);
  expect(await vocabulary.json()).toMatchObject([{chinese:'你好',body:'Xin chào'}]);
  const timed=await http('/assignments','teacher','POST',{title:'Bài kiểm tra',class_id:room.id,question_ids:[q1.id],
    due_at:new Date(Date.now()+3600000).toISOString(),duration_minutes:1});
  const timedPath='/assignments/'+timed.id;
  expect((await http(timedPath,'student')).questions).toEqual([]);
  await http(timedPath+'/start','student','POST');
  await http(timedPath+'/submission','student','PUT',{answers:{0:1}});
  await database.query("update hanyu.submissions set deadline_at=now()-interval '1 second' where assignment_id=$1",[timed.id]);
  expect((await http(timedPath,'student')).submissions[0].submitted_at).toBeTruthy();
  expect((await http(timedPath,'teacher')).submissions[0].objective_score).toBe(1);
},25000);

test('client roles cannot read protected tables directly',async()=>{
  await database.exec('set role authenticated');
  try { await expect(database.query('select * from hanyu.profiles')).rejects.toThrow(/permission denied/); }
  finally { await database.exec('reset role'); }
});

test('exact answers preserve tone marks and permit Unicode canonical equivalents',()=>{
  const questions=[{kind:'exact',prompt:'Pinyin',accepted:['nǐ hǎo']}];
  expect(score(questions,{0:' NǏ   HǍO '})).toBe(1);
  expect(score(questions,{0:'ni hao'})).toBe(0);
});
