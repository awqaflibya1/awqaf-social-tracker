'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { Empty } from '../ui';
import { api, canDo, dayText, Field, useAct, WorkGate, type Me } from './Gate';

const ROLES: Record<string, string> = { lead: 'قائد المهمة', gear: 'مسؤول المعدات', archive: 'مسؤول الأرشفة', photo: 'مصور', video: 'مصور فيديو', edit: 'مونتاج', design: 'مصمم', live: 'بث مباشر' };
type Member = { user_id: number; name?: string; roles: string[] };
export type Task = {
  id: number; title: string; kind: 'single' | 'team'; place: string; starts_on: string; ends_on: string; gear_due: string; notes: string; status: 'open' | 'closed' | 'cancelled';
  archive_ok_at: string | null; archive_ok_by: string | null; members: Member[];
  gear: { loan_id: number; code: string; name: string; holder: string; in_at: string | null; in_condition: string | null }[]; booked: { id: number; code: string; name: string }[];
};
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });

function Editor({ task, users, busy, onSave, onCancel }: { task?: Task; users: { id: number; name: string }[]; busy: boolean; onSave: (b: object) => void; onCancel: () => void }) {
  const [f, setF] = useState({ title: task?.title || '', kind: task?.kind || 'single', place: task?.place || '', starts_on: task?.starts_on || today(), ends_on: task?.ends_on || today(), gear_due: task?.gear_due || today(), notes: task?.notes || '' });
  const [members, setMembers] = useState<Member[]>(task?.members || []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const team = f.kind === 'team';
  const toggle = (id: number) => setMembers(m => m.some(x => x.user_id === id) ? m.filter(x => x.user_id !== id) : team ? [...m, { user_id: id, roles: [] }] : [{ user_id: id, roles: [] }]);
  const role = (id: number, r: string) => setMembers(m => m.map(x => x.user_id === id ? { ...x, roles: x.roles.includes(r) ? x.roles.filter(y => y !== r) : [...x.roles, r] } : x));
  return (
    <div className="card wform wide">
      <h3><span className="bubble"><Icon name="list" /></span>{task ? 'تعديل المهمة' : 'مهمة جديدة'}</h3>
      <Field label="اسم المهمة"><input value={f.title} onChange={set('title')} /></Field>
      <div className="wgrid">
        <Field label="المكان"><input value={f.place} onChange={set('place')} /></Field>
        <Field label="الخروج"><input type="date" value={f.starts_on} onChange={set('starts_on')} /></Field>
        <Field label="العودة"><input type="date" value={f.ends_on} onChange={set('ends_on')} /></Field>
        <Field label="إرجاع المعدات"><input type="date" value={f.gear_due} onChange={set('gear_due')} /></Field>
      </div>
      <div className="seg">
        {([['single', 'فردية', 'user'], ['team', 'فريق', 'users']] as const).map(([k, t, i]) => <button key={k} className={f.kind === k ? 'on' : ''} onClick={() => { setF({ ...f, kind: k }); if (k === 'single') setMembers(m => m.slice(0, 1)); }}><Icon name={i} />{t}</button>)}
      </div>
      <div className="lbl2">{team ? `الفريق: ${members.length}` : 'الموظف'}</div>
      <div className="wpick">{users.map(u => <button key={u.id} className={`chip ${members.some(m => m.user_id === u.id) ? 'up' : ''}`} onClick={() => toggle(u.id)}>{members.some(m => m.user_id === u.id) && <Icon name="check" />}{u.name}</button>)}</div>
      {team && members.map(m => (
        <div className="wrow" key={m.user_id}><b>{users.find(u => u.id === m.user_id)?.name || m.name}</b>
          <div className="wpick">{Object.entries(ROLES).map(([k, t]) => <button key={k} className={`chip ${m.roles.includes(k) ? 'up' : ''}`} onClick={() => role(m.user_id, k)}>{t}</button>)}</div></div>
      ))}
      {team && <p className="note">حدد شخصاً واحداً مسؤولاً عن المعدات، وشخصاً واحداً مسؤولاً عن الأرشفة.</p>}
      <Field label="المواد المطلوبة وملاحظات"><textarea rows={3} value={f.notes} onChange={set('notes')} /></Field>
      <div className="wacts"><button className="btn" disabled={busy} onClick={() => onSave({ ...f, members })}><Icon name="check" />حفظ</button><button className="btn ghost" onClick={onCancel}>إلغاء</button></div>
    </div>
  );
}

function Board({ me }: { me: Me }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [users, setUsers] = useState<{ id: number; name: string }[]>([]);
  const [edit, setEdit] = useState<number | 'new' | null>(null);
  const boss = canDo(me, 'tasks');
  const load = useCallback(async () => { setTasks((await api('/api/tasks')).tasks); if (boss) setUsers((await api('/api/users')).users); }, [boss]);
  const { busy, act, note } = useAct(load);
  useEffect(() => { act(load, '').catch(() => {}); /* eslint-disable-next-line */ }, [load]);
  const post = (b: object, done?: string) => act(() => api('/api/tasks', b), done);
  return (
    <>
      {note}
      {boss && edit !== 'new' && <div><button className="btn" onClick={() => setEdit('new')}><Icon name="list" />مهمة جديدة</button></div>}
      {edit === 'new' && <Editor users={users.filter((u: any) => u.active !== false)} busy={busy} onCancel={() => setEdit(null)} onSave={async b => { if (await post({ action: 'create', ...b }, 'أُنشئت المهمة')) setEdit(null); }} />}
      {tasks && !tasks.length && <Empty>لا توجد مهام.</Empty>}
      {tasks?.map(t => {
        if (edit === t.id) return <Editor key={t.id} task={t} users={users} busy={busy} onCancel={() => setEdit(null)} onSave={async b => { if (await post({ action: 'update', id: t.id, ...b }, 'حُفظ التعديل')) setEdit(null); }} />;
        const out = t.gear.filter(g => !g.in_at), open = t.status === 'open';
        const mineArchive = t.members.some(m => m.user_id === me.id && m.roles.includes('archive'));
        return (
          <div className="card wcard" key={t.id}>
            <h3><span className="bubble"><Icon name={t.kind === 'team' ? 'users' : 'user'} /></span>{t.title}
              <span className={`chip ${open ? 'up' : ''}`}>{open ? (t.starts_on > today() ? 'قادمة' : 'جارية') : t.status === 'closed' ? 'مغلقة' : 'ملغاة'}</span></h3>
            <p className="wline">{t.place && <span>{t.place}</span>}<span>{dayText(t.starts_on)} إلى {dayText(t.ends_on)}</span><span>إرجاع المعدات: {dayText(t.gear_due)}</span></p>
            <p className="wline">{t.members.map(m => <span key={m.user_id}><b>{m.name}</b>{t.kind === 'team' && m.roles.length ? ` (${m.roles.map(r => ROLES[r]).join('، ')})` : ''}</span>)}</p>
            {t.notes && <p className="wnotes">{t.notes}</p>}
            {!!t.gear.length && <div className="wpick">{t.gear.map(g => <span key={g.loan_id} className={`chip ${!g.in_at ? 'st-unclear' : g.in_condition === 'ok' ? 'up' : 'down'}`}>{g.code} {g.name}{g.in_at ? (g.in_condition === 'ok' ? ': رجعت سليمة' : ': رجعت غير سليمة') : ': خارج المخزن'}</span>)}</div>}
            {!!t.booked.length && <div className="wpick">{t.booked.map(g => <span key={g.id} className="chip">محجوز: {g.code} {g.name}</span>)}</div>}
            {open && <>
              <p className="wline"><span className={out.length ? 'wbad' : 'wgood'}><Icon name={out.length ? 'alert' : 'check'} />{out.length ? `${out.length} من المعدات لم ترجع` : 'لا معدات خارج المخزن'}</span>
                <span className={t.archive_ok_at ? 'wgood' : 'wbad'}><Icon name={t.archive_ok_at ? 'check' : 'alert'} />{t.archive_ok_at ? `الأرشيف مكتمل (${t.archive_ok_by})` : 'الأرشيف لم يُؤكد'}</span></p>
              <div className="wacts">
                {(mineArchive || boss) && !t.archive_ok_at && <button className="btn" disabled={busy} onClick={() => post({ action: 'archive_ok', id: t.id }, 'أُكد اكتمال الأرشيف')}><Icon name="check" />المواد مكتملة في الأرشيف</button>}
                {boss && <button className="btn" disabled={busy || !!out.length || !t.archive_ok_at} onClick={() => post({ action: 'close', id: t.id }, 'أُغلقت المهمة')}><Icon name="lock" />إغلاق المهمة</button>}
                {boss && <button className="btn ghost" onClick={() => setEdit(t.id)}><Icon name="pen" />تعديل</button>}
                {boss && <button className="btn ghost" disabled={busy} onClick={() => confirm(`إلغاء مهمة «${t.title}»؟`) && post({ action: 'cancel', id: t.id }, 'أُلغيت المهمة')}>إلغاء المهمة</button>}
              </div></>}
          </div>
        );
      })}
    </>
  );
}
export const Tasks = () => <WorkGate>{me => <Board me={me} />}</WorkGate>;
