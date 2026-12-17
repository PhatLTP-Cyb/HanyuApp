import { createServer } from 'node:http';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { importHsk1 } from './import-hsk1.mjs';

const root = new URL('../',import.meta.url);
if (!existsSync(new URL('frontend/dist/index.html',root))) throw new Error('Chạy npm run build trước khi mở demo.');
const port = Number(process.env.DEMO_PORT ?? 3002);
const origin = 'http://127.0.0.1:'+port;
const password = 'HanyuDemo2026!';
const db = await PGlite.create();
const socket = new PGLiteSocketServer({ db,port:0,host:'127.0.0.1' });
const users = new Map();
const registering = new Set();
const tokens = new Map();
let child;

function account(email,name,secret) {
  const salt=randomBytes(16);
  return {
    user:{id:randomUUID(),email,user_metadata:{name},app_metadata:{},aud:'authenticated',created_at:new Date().toISOString()},
    salt,
    hash:scryptSync(secret,salt,32),
  };
}

function session(user) {
  const access=randomBytes(32).toString('hex');
  tokens.set(access,user);
  return {access_token:access,refresh_token:randomBytes(32).toString('hex'),token_type:'bearer',expires_in:43_200,user};
}

const auth = createServer(async (req,res)=>{
  if (req.headers.origin === origin) res.setHeader('Access-Control-Allow-Origin',origin);
  res.setHeader('Access-Control-Allow-Headers','authorization, apikey, content-type, x-client-info, x-supabase-api-version');
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  function json(status,data) { res.writeHead(status); res.end(JSON.stringify(data)); }
  if (req.method==='OPTIONS') { res.writeHead(204); res.end(); return; }
  const path = new URL(req.url,'http://127.0.0.1');
  const token = req.headers.authorization?.replace(/^Bearer /,'');
  if (path.pathname==='/auth/v1/user' && req.method==='GET') {
    if (tokens.has(token)) json(200,tokens.get(token));
    else json(401,{message:'Phiên demo không hợp lệ.'});
    return;
  }
  if (path.pathname==='/auth/v1/logout' && req.method==='POST') {
    tokens.delete(token);
    res.writeHead(204);
    res.end();
    return;
  }
  const signup=path.pathname==='/auth/v1/signup';
  const login=path.pathname==='/auth/v1/token' && path.searchParams.get('grant_type')==='password';
  if (req.method==='POST' && (signup || login)) {
    let input;
    try {
      let body='';
      for await (const chunk of req) {
        body+=chunk;
        if (body.length>4096) return json(413,{message:'Yêu cầu quá dài.'});
      }
      input=JSON.parse(body);
    } catch { return json(400,{message:'Yêu cầu xác thực chưa hợp lệ.'}); }
    const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
    const secret=input?.password;
    if (login) {
      const existing=users.get(email);
      if (!existing || typeof secret!=='string' || secret.length>128 || !timingSafeEqual(scryptSync(secret,existing.salt,32),existing.hash))
        return json(400,{message:'Email hoặc mật khẩu demo chưa đúng.'});
      return json(200,session(existing.user));
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || typeof secret!=='string' || secret.length<8 || secret.length>128)
      return json(400,{message:'Nhập email hợp lệ và mật khẩu từ 8 đến 128 ký tự.'});
    if (users.has(email) || registering.has(email)) return json(422,{message:'Email demo này đã được đăng ký.'});
    const name=typeof input.data?.name==='string'?input.data.name.trim().slice(0,120):'';
    registering.add(email);
    try {
      const created=account(email,name||email.split('@')[0],secret);
      await db.query('insert into auth.users values($1)',[created.user.id]);
      users.set(email,created);
      return json(200,session(created.user));
    } catch (error) {
      console.error('Không thể tạo tài khoản demo:',error);
      return json(500,{message:'Không tạo được tài khoản demo. Vui lòng thử lại.'});
    } finally {
      registering.delete(email);
    }
  }
  json(400,{message:'Demo hỗ trợ đăng ký và đăng nhập bằng email và mật khẩu.'});
});

async function shutdown() {
  if (child && child.exitCode===null && child.signalCode===null) {
    const exited=once(child,'exit');
    child.kill();
    await exited;
  }
  auth.closeAllConnections();
  if (auth.listening) await new Promise(resolve=>auth.close(resolve));
  await socket.stop();
  await db.close();
}

try {
  await db.exec('create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);');
  await db.exec(await readFile(new URL('supabase/migrations/202612130001_lms.sql',root),'utf8'));
  for (const [role,name] of [['student','Học viên demo'],['teacher','Giáo viên demo'],['admin','Quản trị viên demo']]) {
    const created=account(role+'@hanyu.test',name,password);
    const {user}=created;
    users.set(user.email,created);
    await db.query('insert into auth.users values($1)',[user.id]);
    await db.query('insert into hanyu.profiles(id,name,role) values($1,$2,$3)',[user.id,name,role]);
  }
  await importHsk1(db);
  const {rows:[room]}=await db.query(`insert into hanyu.classes(owner_id,name,description,invite_code,requires_approval)
    values($1,'Lớp HSK 1 demo','Lớp mẫu để thử bài giảng và bài tập.','DECAFBAD1234',false) returning id`,
    [users.get('teacher@hanyu.test').user.id]);
  await db.query("insert into hanyu.class_members values($1,$2,'active')",[room.id,users.get('student@hanyu.test').user.id]);
  await db.query("insert into hanyu.class_courses select $1,id from hanyu.courses where source_key='hsk1-original'",[room.id]);
  await socket.start();
  auth.listen(0,'127.0.0.1');
  await once(auth,'listening');
  child=spawn(process.execPath,['--import','tsx','backend/src/server.ts'],{
    cwd:fileURLToPath(root),stdio:'inherit',windowsHide:true,
    env:{...process.env,HOST:'127.0.0.1',PORT:String(port),SUPABASE_URL:'http://127.0.0.1:'+auth.address().port,
      SUPABASE_PUBLISHABLE_KEY:'hanyu-local-demo',SUPABASE_STORAGE_SECRET_KEY:'',
      DATABASE_URL:'postgres://postgres:postgres@'+socket.getServerConn()+'/postgres',DATABASE_POOL_SIZE:'1'},
  });
  console.log('Demo '+origin+' · student@hanyu.test / teacher@hanyu.test / admin@hanyu.test');
  const exit=await Promise.race([
    once(child,'exit').then(([code])=>code),
    once(process,'SIGINT').then(()=>0),
    once(process,'SIGTERM').then(()=>0),
  ]);
  process.exitCode=exit??1;
} finally {
  await shutdown();
}
