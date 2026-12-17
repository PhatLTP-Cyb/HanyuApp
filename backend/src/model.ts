import { Pool, type PoolClient } from 'pg';
import { z } from 'zod';

export type Actor = { id: string; name: string; role: 'student' | 'teacher' | 'admin' };
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  max: Number(process.env.DATABASE_POOL_SIZE ?? 10),
});
export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

export const id = z.uuid();
export const title = z.string().trim().min(1).max(160);
export const note = z.string().trim().min(1).max(5000);
const audio = z.string().regex(/^\/audio\/[a-f0-9]{12}\.mp3$/).optional();
export const section = z.object({
  type: z.enum(['text', 'vocabulary', 'grammar', 'dialogue']),
  title, chinese: z.string().max(4000).optional(), pinyin: z.string().max(4000).optional(),
  body: note, audio,
});
export const lesson = z.object({ title, sections: z.array(section).min(1).max(200) });
export const question = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('choice'), prompt: note, options: z.array(title).min(2).max(6), correct: z.number().int().min(0).max(5), audio }),
  z.object({ kind: z.literal('exact'), prompt: note, accepted: z.array(title).min(1).max(20), audio }),
  z.object({ kind: z.literal('written'), prompt: note, audio }),
]).refine(q => q.kind !== 'choice' || q.correct < q.options.length, 'Đáp án nằm ngoài danh sách lựa chọn.');
export type Question = z.infer<typeof question>;
export const answersSchema = z.record(z.string().regex(/^\d{1,2}$/), z.union([z.string().max(5000), z.number().int().min(0).max(5)]));
export type Answers = z.infer<typeof answersSchema>;

export function publicQuestions(questions: Question[]) {
  return questions.map(q => ({ kind: q.kind, prompt: q.prompt, audio: q.audio, options: q.kind === 'choice' ? q.options : undefined }));
}

export function score(questions: Question[], answers: Answers) {
  const normalize = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  return questions.reduce((total, q, index) => {
    const answer = answers[index];
    if (q.kind === 'choice') return total + Number(q.correct === answer);
    if (q.kind === 'exact' && typeof answer === 'string') return total + Number(q.accepted.some(value => normalize(value) === normalize(answer)));
    return total;
  }, 0);
}

export function requireRole(actor: Actor, ...roles: Actor['role'][]) {
  if (!roles.includes(actor.role)) throw new HttpError(403, 'Bạn không có quyền thực hiện thao tác này.');
}

export async function classroom(actor: Actor, classId: string, manage = false) {
  const { rows } = await pool.query(
    `select c.*, m.status as membership from hanyu.classes c
     left join hanyu.class_members m on m.class_id=c.id and m.user_id=$2 where c.id=$1`,
    [classId, actor.id],
  );
  const row = rows[0];
  const manager = actor.role === 'admin' || (actor.role === 'teacher' && row?.owner_id === actor.id);
  if (!row || !(manager || (!manage && !row.archived && row.membership === 'active'))) throw new HttpError(404, 'Không tìm thấy lớp học.');
  return { ...row, invite_code: manager ? row.invite_code : undefined, manager };
}

export async function course(actor: Actor | undefined, courseId: string, manage = false) {
  const { rows } = await pool.query(
    `select c.*, exists(select 1 from hanyu.class_courses cc join hanyu.classes cl on cl.id=cc.class_id
      left join hanyu.class_members m on m.class_id=cl.id and m.user_id=$2
      where cc.course_id=c.id and not cl.archived and (cl.owner_id=$2 or m.status='active')) as shared
     from hanyu.courses c where c.id=$1`, [courseId, actor?.id ?? null],
  );
  const row = rows[0];
  const manager = !!actor && (actor.role === 'admin' || (actor.role === 'teacher' && row?.owner_id === actor.id));
  if (!row || !(manager || (!manage && (row.is_public || row.shared)))) throw new HttpError(404, 'Không tìm thấy giáo trình.');
  return { ...row, manager };
}
