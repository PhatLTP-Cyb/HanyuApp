import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ArrowLeft, BookOpen, Volume2 } from 'lucide-react';

export function Brand() {
  return <Link className="brand" to="/" aria-label="HanyuApp, trang chủ"><span lang="zh">汉</span>Hanyu<span className="brand-app">App</span></Link>;
}
export function Page({ title, subtitle, back, action }: { title: string; subtitle?: string; back?: string; action?: ReactNode }) {
  return <header className="page-heading"><div>{back && <Link className="back" to={back}><ArrowLeft size={16}/> Quay lại</Link>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</header>;
}
export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  return <section className="panel">{title && <h2>{title}</h2>}{children}</section>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty"><BookOpen size={18}/> {children}</p>;
}
export function Status({ error }: { error?: string }) {
  return error ? <p className="notice error" role="alert">{error}</p> : <p className="notice" role="status">Đang tải…</p>;
}
export function Tile({ to, title, sub, icon }: { to: string; title: string; sub?: string; icon?: ReactNode }) {
  return <Link className="tile" to={to}><span className="tile-icon">{icon ?? <BookOpen size={21}/>}</span><span><strong>{title}</strong>{sub && <small>{sub}</small>}</span><ArrowUpRight size={19} className="tilt-arrow"/></Link>;
}
export const str = (data: FormData, name: string) => String(data.get(name) ?? '').trim();
export function ActionForm({ run, children, label, secondary = false, inline = false, reset = false }: {
  run: (data: FormData) => Promise<unknown>; children?: ReactNode; label: string; secondary?: boolean; inline?: boolean; reset?: boolean;
}) {
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState<{ error: boolean; text: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setMessage(undefined);
    setBusy(true);
    try {
      await run(data);
      if (reset) form.reset();
      setMessage({ error:false,text:'Đã lưu.' });
    } catch (problem) {
      setMessage({ error:true,text:problem instanceof Error ? problem.message : 'Thao tác thất bại.' });
    } finally { setBusy(false); }
  }
  return <form className={inline ? 'inline-form' : 'form'} onSubmit={submit}>
    {children}<button className={secondary ? 'button secondary' : 'button'} disabled={busy}>{busy ? 'Đang xử lý…' : label}</button>
    {message && <small className={message.error ? 'form-error' : 'form-success'} role={message.error ? 'alert' : 'status'}>{message.text}</small>}
  </form>;
}
export function Speak({ text, src }: { text: string; src?: string }) {
  const [error,setError] = useState(false);
  function play() {
    setError(false);
    window.speechSynthesis?.cancel();
    const fallback = () => {
      if (!('speechSynthesis' in window) || !text) { setError(true); return; }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.onerror = () => setError(true);
      speechSynthesis.speak(utterance);
    };
    if (src) void new Audio(src).play().catch(fallback);
    else fallback();
  }
  return <span className="speak"><button type="button" className="icon-button" onClick={play} aria-label="Nghe phát âm"><Volume2 size={20}/></button>{error && <small role="status">Không phát được âm thanh.</small>}</span>;
}
