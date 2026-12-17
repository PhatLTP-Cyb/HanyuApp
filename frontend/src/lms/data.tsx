import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

export type Actor = { id: string; name: string; role: 'student' | 'teacher' | 'admin'; request?: string };
export type Course = { id: string; title: string; description: string; is_public: boolean; owner_id?: string };
export type Section = { type: 'text' | 'vocabulary' | 'grammar' | 'dialogue'; title: string; body: string; chinese?: string; pinyin?: string; audio?: string };
export type Question = { kind: 'choice' | 'exact' | 'written'; prompt: string; options?: string[]; correct?: number; accepted?: string[]; audio?: string };
export type ClassSummary = { id: string; name: string; description: string; archived: boolean; status?: string; invite_code?: string };
export type AssignmentSummary = { id: string; title: string; due_at: string; opens_at: string; submitted_at?: string; published_at?: string };
export type Member = { id: string; name: string; status: string };
export type Classroom = ClassSummary & { manager: boolean; requires_approval: boolean; members: Member[]; courses: Course[]; assignments: AssignmentSummary[]; announcements: { id: string; body: string; created_at: string }[] };
export type LessonSummary = { id: string; title: string; position: number; published_at?: string; completed_at?: string };
export type Lesson = { id: string; lesson_id: string; title: string; sections: Section[]; published_at?: string; completed_at?: string; course: Course & { manager: boolean } };
export type Answers = Record<string, string | number>;
export type Submission = { user_id: string; name: string; answers: Answers | null; objective_score: number | null; manual_score: number | null; feedback: string | null; submitted_at: string | null; published_at: string | null; deadline_at: string | null };
export type Assignment = AssignmentSummary & { class_id: string; manager: boolean; questions: Question[]; submissions: Submission[]; max_manual: number; max_score: number; duration_minutes: number | null; server_time: string };

async function request<T>(path: string, token?: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/v1' + path, {
    method, signal,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.details?.[0]?.message ? result.error + ' ' + result.details[0].field + ' · ' + result.details[0].message : result.error);
  return result;
}

const Context = createContext<{
  client: SupabaseClient | null; session: Session | null; actor?: Actor; loading: boolean; error?: string; revision: number; files: boolean;
  refresh: () => void; send: <T = unknown>(path: string, method: string, body?: unknown) => Promise<T>;
  upload: (path: string, file: File) => Promise<void>;
} | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [actor, setActor] = useState<Actor>();
  const [ready, setReady] = useState(false);
  const [files, setFiles] = useState(false);
  const [error, setError] = useState<string>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void request<{ url: string; key: string; files: boolean } | null>('/config').then(async config => {
      if (disposed) return;
      if (!config) { setReady(true); return; }
      const {createClient}=await import('@supabase/supabase-js');
      if (disposed) return;
      setFiles(config.files);
      const instance = createClient(config.url, config.key);
      setClient(instance);
      const { data } = instance.auth.onAuthStateChange((_event, current) => {
        setSession(current);
        if (!current) setActor(undefined);
        setReady(true);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    }).catch(problem => { if (!disposed) { setError(problem.message); setReady(true); } });
    return () => { disposed = true; unsubscribe?.(); };
  }, []);
  useEffect(() => {
    if (!session?.access_token) return;
    const controller = new AbortController();
    void request<Actor>('/me',session.access_token,'GET',undefined,controller.signal)
      .then(profile => { setActor(profile); setError(undefined); })
      .catch(problem => { if (!controller.signal.aborted) { setActor(undefined); setError(problem.message); } });
    return () => controller.abort();
  }, [session?.access_token, revision]);
  const refresh = () => setRevision(value => value + 1);
  const send = async <T,>(path: string, method: string, body?: unknown) => {
    const result = await request<T>(path,session?.access_token,method,body);
    refresh();
    return result;
  };
  const upload = async (path: string, file: File) => {
    if (!session || !file.size || file.size > 10_485_760) throw new Error('Chọn tệp có dung lượng tối đa 10 MB.');
    const response=await fetch('/api/v1'+path,{method:'POST',headers:{
      Authorization:'Bearer '+session.access_token,'Content-Type':'application/octet-stream','X-Filename':encodeURIComponent(file.name),
    },body:file});
    if (!response.ok) throw new Error((await response.json()).error);
    refresh();
  };
  return <Context.Provider value={{ client,session,actor,loading:!ready || (!!session && !actor && !error),error,revision,refresh,send,files,upload }}>{children}</Context.Provider>;
}

export function useApp() { return useContext(Context)!; }
export function useResource<T>(path: string): { data?: T; error?: string } {
  const { revision,session } = useApp();
  const [state,setState] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void request<T>(path,session?.access_token,'GET',undefined,controller.signal)
      .then(data => setState({ path,data }))
      .catch(error => { if (!controller.signal.aborted) setState({ path,error:error.message }); });
    return () => controller.abort();
  }, [path,session?.access_token,revision]);
  return state?.path === path ? state : {};
}
export const pathForRole = { student: '/student', teacher: '/teacher', admin: '/admin' };
export const roleName = { student: 'Học viên', teacher: 'Giáo viên', admin: 'Quản trị viên' };
export const formatDate = (value: string) => new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
