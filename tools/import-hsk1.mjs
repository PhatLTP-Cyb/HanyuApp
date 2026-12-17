import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import pg from 'pg';

const root = new URL('../',import.meta.url);
export async function loadHsk1() {
  const source = await readFile(new URL('frontend/src/data/hsk1.js',root),'utf8');
  const manifest = await readFile(new URL('audio/manifest.js',root),'utf8');
  const { LESSONS,VOCAB,GRAMMAR,GQ,SENT,DIALOGS } = runInNewContext(source+'\n;({LESSONS,VOCAB,GRAMMAR,GQ,SENT,DIALOGS})');
  const audioFiles = runInNewContext(manifest+'\n;window.AUDIO_FILES',{window:{}});
  const audio = text => audioFiles[text] && '/audio/'+audioFiles[text];
  const plain = text => String(text ?? '').replace(/<[^>]*>/g,'').trim();
  const blocks = Object.entries(LESSONS).map(([key,title])=>{
    const l = Number(key);
    const vocabulary=VOCAB.filter(word=>word.l===l).map(word=>({
      type:'vocabulary', title:word.h,chinese:word.h,pinyin:word.p,
      body:[word.v,word.ex,word.exv].filter(Boolean).join('\n'),audio:audio(word.h),
    }));
    const grammar=GRAMMAR.filter(point=>point.l===l).map(point=>({
      type:'grammar',title:plain(point.t),body:[...point.f.map(plain),...point.e.map(line=>line.join(' · ')),plain(point.w)].filter(Boolean).join('\n'),
    }));
    const dialogues=DIALOGS.filter(dialogue=>dialogue.l===l).flatMap(dialogue=>dialogue.lines.map(([speaker,chinese,pinyin,body])=>({
      type:'dialogue',title:dialogue.t+' · '+speaker,chinese,pinyin,body,audio:audio(chinese),
    })));
    return {position:l,title,sections:[...vocabulary,...grammar,...dialogues]};
  });
  const questions=[
    ...GQ.map((q,i)=>({key:'hsk1-grammar-'+i,content:{kind:'choice',prompt:[q.q,q.h].filter(Boolean).join('\n'),options:q.o,correct:q.a}})),
    ...SENT.map((q,i)=>({key:'hsk1-sentence-'+i,content:{kind:'exact',prompt:'Viết câu tiếng Trung\n'+q.v,accepted:[q.t.join(''),...(q.alt??[])]}})),
  ];
  return {blocks,questions};
}
export async function importHsk1(db) {
  const {blocks,questions}=await loadHsk1();
  await db.query('begin');
  try {
    await db.query(`insert into hanyu.courses(title,description,is_public,source_key)
      values('HSK 1 · Bài 1–5','Từ vựng, ngữ pháp và hội thoại từ bộ học liệu HanyuApp.',true,'hsk1-original')
      on conflict(source_key) do nothing`);
    const {rows:[course]}=await db.query("select id from hanyu.courses where source_key='hsk1-original' for update");
    for (const block of blocks) {
      const {rows:[lesson]}=await db.query(`insert into hanyu.lessons(course_id,position) values($1,$2)
        on conflict(course_id,position) do nothing returning id`,[course.id,block.position]);
      if (lesson) await db.query('insert into hanyu.lesson_versions(lesson_id,title,sections,published_at) values($1,$2,$3,now())',[lesson.id,block.title,JSON.stringify(block.sections)]);
    }
    for (const item of questions) {
      await db.query('insert into hanyu.questions(source_key,content) values($1,$2) on conflict(source_key) do nothing',[item.key,JSON.stringify(item.content)]);
    }
    await db.query('commit');
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
  return { lessons:blocks.length, questions:questions.length };
}

if (process.argv[1] && (await import('node:url')).pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.env.DATABASE_URL) throw new Error('Thiếu DATABASE_URL.');
  const db = new pg.Client({connectionString:process.env.DATABASE_URL});
  await db.connect();
  try { console.log(await importHsk1(db)); }
  finally { await db.end(); }
}
