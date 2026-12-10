import React, { useMemo, useState } from 'react';
import { tr, uiLocale } from '../../i18n/tr';
import { AlertTriangle, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { FidelityScore, Observation } from '../../types';
import { DISCIPLINE_LABEL } from '../../utils/org';
import { fidelityPercent, formatOf, ioaTotalCount, ioaTrialByTrial, supervisionAlerts, supervisionCsv, supervisionMinutes, supervisionStatus, SUPERVISION_TARGET, therapistCards } from '../../utils/supervision';
import { saveTextFile } from '../../utils/phoneBridge';
import { stepsFor } from '../../data/fidelityChecklists';
import { BTN, BTN_GHOST, CARD, Chip, Empty, Field, INPUT, Pill, Sheet } from './ui';

const disc = (r: string) => tr(DISCIPLINE_LABEL[r]?.en ?? r);
const COMPETENCIES = ['Prompt fading', 'Data accuracy', 'Reinforcement', 'Session pacing', 'Parent communication', 'Task analysis'];
const TYPE_LABEL: Record<Observation['type'], string> = { live: 'Live observation', video: 'Video review', meeting: 'Meeting', training: 'Training' };
const hrs = (m: number) => (m < 60 ? tr(`${m} min`) : m % 60 ? tr(`${Math.floor(m / 60)} h ${m % 60} min`) : tr(`${Math.floor(m / 60)} h`));
const dateOf = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString(uiLocale('en-GB'), { day: 'numeric', month: 'short', year: 'numeric' });

export const StaffTab: React.FC = () => {
  const app = useApp();
  const { childrenList, savedSessions, fidelityObservations, thresholds } = app;
  const [form, setForm] = useState<{ therapist?: string } | null>(null);
  const [log, setLog] = useState<string>('');

  // One roster for everyone: all active staff in the supervisor's centre/organisation, plus anyone on a child's team or session.
  const { roster, assigned } = useMemo(() => {
    const roster: { name: string; role: string; id?: string }[] = [];
    const assigned: Record<string, string[]> = {};
    const addMember = (m: { name: string; role: string; id?: string }, childId?: string) => {
      if (m.role === 'parent' || m.role === 'supervisor' || m.role === 'admin') return; // the people being supervised
      if (!roster.some((r) => (m.id && r.id ? r.id === m.id : r.name === m.name))) {
        roster.push({ name: m.name, role: m.role, id: m.id });
      }
      if (childId) {
        const list = (assigned[m.name] ??= []);
        if (!list.includes(childId)) list.push(childId);
      }
    };
    for (const s of app.supervisedStaff) {
      addMember(s);
      for (const cid of s.childIds) addMember(s, cid);
    }
    for (const c of childrenList) for (const m of c.assignedTeam) {
      addMember(m, c.id);
    }
    return { roster, assigned };
  }, [childrenList, app.supervisedStaff]);

  const cards = useMemo(() => therapistCards({ roster, assigned, sessions: savedSessions, observations: fidelityObservations }), [roster, assigned, savedSessions, fidelityObservations]);
  const alerts = useMemo(() => supervisionAlerts(cards, fidelityObservations, thresholds), [cards, fidelityObservations, thresholds]);
  const ym = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState(ym);
  const shownLog = fidelityObservations.filter((o) => !log || o.therapistName === log).sort((a, b) => b.date.localeCompare(a.date));
  const childName = (id: string) => childrenList.find((c) => c.id === id)?.name ?? '';

  return (
    <div className="space-y-4 pb-28 md:pb-12 animate-in fade-in">
      <div className="flex items-start justify-between gap-2">
        <div><h2 className="font-heading text-2xl font-bold text-[#1F1B3A] dark:text-white">{tr("Staff Fidelity & Supervision")}</h2></div>
        <button type="button" className={`${BTN} flex items-center gap-1 shrink-0`} onClick={() => setForm({})} data-testid="record-observation"><Plus className="w-4 h-4" /> {tr(" Observe")}</button>
      </div>
      <div className={`${CARD} space-y-1`}>
        <p className="text-xs text-[#6B6785]"><b>{tr("Treatment integrity")}</b> {tr(" = correct steps ÷ scored steps, scored by you while observing. ")} <b>{tr("IOA")}</b> {tr(` = how closely two observers’ data match. Flags use your organisation’s limits: integrity ${thresholds.integrityMin}%, IOA ${thresholds.ioaMin}%, an observation at least every ${thresholds.observationDays} days.`)}</p>
      </div>

      {alerts.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 p-4 space-y-1.5" data-testid="supervision-alerts">
          <p className="text-sm font-bold text-rose-900 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {tr(`${alerts.length} alert${alerts.length === 1 ? '' : 's'}`)}</p>
          {alerts.map((a, i) => <p key={i} className="text-xs text-rose-900" data-testid="alert-row"><b>{a.therapist}</b>: {tr(a.text)}</p>)}
        </div>
      )}

      {cards.length === 0 && <Empty>{tr("No staff yet. Staff appear here once they are on a child’s team.")}</Empty>}
      <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
      {cards.map((c) => (
        <article key={c.name} className={`${CARD} space-y-2.5`} data-testid="staff-card">
          <div className="flex items-start justify-between gap-2">
            <div><h4 className="font-heading font-bold text-sm">{c.name}</h4><p className="text-xs text-[#6B6785]">{c.roles.map(disc).join(' · ')}</p></div>
            <button type="button" className={BTN_GHOST} onClick={() => setForm({ therapist: c.name })}>{tr("Observe")}</button>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            {[['Sessions', c.sessions], ['Caseload', c.caseload], ['Notes pending', c.notesPending], ['Integrity', c.integrity === null ? '—' : `${c.integrity}%`]].map(([l, v]) => (
              <div key={String(l)} className="rounded-xl bg-[#FAF6F0] dark:bg-[#252044] py-2"><b className="text-base font-heading tabular-nums block">{v}</b><span className="text-[10px] text-[#6B6785]">{tr(String(l))}</span></div>
            ))}
          </div>
          <p className="text-xs text-[#6B6785]">{tr("IOA ")} <b>{c.ioa === null ? '—' : `${c.ioa}%`}</b> {tr(" · last observed ")} <b>{c.lastObserved ? dateOf(c.lastObserved) : tr('never')}</b> {tr(" · this month ")} <b>{hrs(c.minutesThisMonth)}</b>{c.integritySource === 'self' ? tr(' · figures are self-recorded') : ''}</p>
          <div className="flex flex-wrap gap-1.5">
            {c.integrity !== null && c.integrity < thresholds.integrityMin && <Pill tone="red">{tr("Integrity low")}</Pill>}
            {c.ioa !== null && c.ioa < thresholds.ioaMin && <Pill tone="red">{tr("IOA low")}</Pill>}
            {c.openFeedback > 0 && <Pill tone="amber">{tr(`${c.openFeedback} feedback not acknowledged`)}</Pill>}
            {c.oldestPendingDays !== null && c.oldestPendingDays > 7 && <Pill tone="amber">{tr(`oldest note ${c.oldestPendingDays} days`)}</Pill>}
          </div>
        </article>
      ))}
      </div>

      <section className={`${CARD} space-y-2.5`} data-testid="hours-tally">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold">{tr("Supervision hours")}</p>
          <input type="month" aria-label={tr("Month")} value={month} max={ym} onChange={(e) => e.target.value && setMonth(e.target.value)} className={`${INPUT} !w-auto !text-xs !py-1.5`} />
        </div>
        <p className="text-[11px] text-[#6B6785]">{tr(`Each person should have at least ${SUPERVISION_TARGET.minutes} minutes, ${SUPERVISION_TARGET.contacts} contacts and ${SUPERVISION_TARGET.individual} individual contact a month. These are the app’s defaults: check them against your own board or employer.`)}</p>
        {cards.map((c) => {
          const st = supervisionStatus(fidelityObservations, month, c.name);
          return (
            <div key={c.name} className="rounded-xl bg-[#FAF6F0] dark:bg-[#252044] p-2.5 space-y-1" data-testid="hours-row">
              <div className="flex items-center justify-between gap-2"><b className="text-xs">{c.name}</b>{st.met ? <Pill tone="green">{tr("Met")}</Pill> : <Pill tone="amber">{tr("Behind")}</Pill>}</div>
              <p className="text-[11px] tabular-nums text-[#6B6785]">
                <span className={st.metMinutes ? 'text-emerald-700' : ''}>{tr(`${st.minutes} of ${st.needMinutes} min`)}</span> · <span className={st.metContacts ? 'text-emerald-700' : ''}>{tr(`${st.contacts} of ${st.needContacts} contacts`)}</span> · <span className={st.metIndividual ? 'text-emerald-700' : ''}>{tr(`${st.individual} of ${st.needIndividual} individual`)}</span>
              </p>
            </div>
          );
        })}
        <div className="flex justify-between text-xs border-t border-[#E8E2D9] dark:border-[#38325E] pt-1.5"><span>{tr("Total")}</span><b className="tabular-nums" data-testid="hours-total">{hrs(supervisionMinutes(fidelityObservations, month))}</b></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN_GHOST} data-testid="export-hours" onClick={() => {
            saveTextFile(`supervision-${month}.csv`, supervisionCsv(fidelityObservations, month, childName), 'text/csv;charset=utf-8');
          }}>{tr("Export CSV")}</button>
          <button type="button" className={BTN_GHOST} onClick={async () => { try { await navigator.clipboard.writeText(supervisionCsv(fidelityObservations, month, childName)); app.showNotification(tr('Log copied.')); } catch { app.showNotification(tr('Copy is not available here.')); } }}>{tr("Copy log")}</button>
        </div>
      </section>

      <section className="space-y-2" aria-label={tr("Supervision log")}>
        <div className="flex items-center justify-between gap-2"><h3 className="font-heading font-bold text-base">{tr("Supervision log")}</h3>
          <select aria-label={tr("Filter log by therapist")} value={log} onChange={(e) => setLog(e.target.value)} className={`${INPUT} !w-auto !text-xs !py-1.5`}><option value="">{tr("Everyone")}</option>{cards.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</select></div>
        {shownLog.length === 0 && <Empty>{tr("Nothing logged yet.")}</Empty>}
        <div className="space-y-2 md:space-y-0 md:grid md:grid-cols-2 md:gap-4">
        {shownLog.map((o) => (
          <article key={o.id} className={`${CARD} !p-3 space-y-1`} data-testid="log-entry">
            <div className="flex items-start justify-between gap-2"><div><b className="text-sm">{o.therapistName}</b><p className="text-xs text-[#6B6785]">{tr(`${TYPE_LABEL[o.type]} · ${dateOf(o.date)} · ${o.durationMin} min${o.childId && childName(o.childId) ? ` · ${childName(o.childId)}` : ''}`)} · {tr(formatOf(o) === 'group' ? 'Group' : 'Individual')}</p><p className="text-[11px] text-[#6B6785]">{tr(`Recorded by ${o.observer}${o.observerCredential ? `, ${o.observerCredential}` : ''}`)}</p></div>
              <span className="flex flex-col items-end gap-1">{o.fidelity !== null && <Pill tone={o.fidelity < thresholds.integrityMin ? 'red' : 'green'}>{tr(`Integrity ${o.fidelity}%`)}</Pill>}{o.ioa && <Pill tone={o.ioa.percent < thresholds.ioaMin ? 'red' : 'green'}>{tr(`IOA ${o.ioa.percent}%`)}</Pill>}</span></div>
            {o.goalName && <p className="text-xs" dir="auto">{tr(`Goal: ${o.goalName}`)}</p>}
            {o.feedback && <p className="text-xs" dir="auto"><b>{tr("Feedback:")}</b> {o.feedback}</p>}
            {o.actionItems && <p className="text-xs" dir="auto"><b>{tr("Action:")}</b> {o.actionItems}</p>}
            {o.competencies?.length ? <p className="text-[11px] text-[#6B6785]">{tr(`Competencies: ${o.competencies.join(', ')}`)}</p> : null}
            <p className="text-[11px]">{o.recheckDate && <span className="text-indigo-700 font-semibold">{tr(`Re-check ${dateOf(o.recheckDate)} · `)} </span>}{o.feedback || o.actionItems ? (o.ackAt ? <span className="text-emerald-700 font-semibold">{tr("✓ Therapist acknowledged")}</span> : <span className="text-amber-700 font-semibold">{tr("Waiting for acknowledgement")}</span>) : null}</p>
          </article>
        ))}
        </div>
      </section>

      {form && <ObservationForm initialTherapist={form.therapist} roster={cards.map((c) => ({ name: c.name, role: c.roles[0], id: roster.find((r) => r.name === c.name)?.id }))} onClose={() => setForm(null)} />}
    </div>
  );
};

const ObservationForm: React.FC<{ initialTherapist?: string; roster: { name: string; role: string; id?: string }[]; onClose: () => void }> = ({ initialTherapist, roster, onClose }) => {
  const { childrenList, targets, addFidelityObservation } = useApp();
  const [therapist, setTherapist] = useState(initialTherapist ?? '');
  const kids = childrenList;
  const mineKids = childrenList.filter((c) => c.assignedTeam.some((m) => m.name === therapist));
  const [childId, setChildId] = useState('');
  const [goalId, setGoalId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [type, setType] = useState<Observation['type']>('live');
  const [minutes, setMinutes] = useState('45');
  const [format, setFormat] = useState<'individual' | 'group'>('individual');
  const [steps, setSteps] = useState<{ label: string; score: FidelityScore }[]>(() => stepsFor(roster.find((r) => r.name === initialTherapist)?.role).map((label) => ({ label, score: 'correct' })));
  const [touched, setTouched] = useState(false);
  const [newStep, setNewStep] = useState('');
  const [method, setMethod] = useState<'trial' | 'count'>('trial');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [trials, setTrials] = useState('');
  const [useIoa, setUseIoa] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [action, setAction] = useState('');
  const [recheck, setRecheck] = useState('');
  const [comps, setComps] = useState<string[]>([]);
  const [tried, setTried] = useState(false);

  // The checklist follows the therapist's discipline, or the chosen goal's own procedure steps, until you edit it.
  const discipline = roster.find((r) => r.name === therapist)?.role;
  const loadSteps = (disciplineName: string | undefined, gid: string) => {
    const g = targets.find((t) => t.id === gid);
    setSteps(stepsFor(g?.discipline ?? disciplineName, g?.procedureSteps).map((label) => ({ label, score: 'correct' as FidelityScore })));
    setTouched(false);
  };
  const training = type === 'training' || type === 'meeting';
  const fidelity = training ? null : fidelityPercent(steps);
  const ioaPercent = !useIoa ? null : method === 'trial' ? ioaTrialByTrial(Number(a), Number(trials)) : ioaTotalCount(Number(a), Number(b));
  const activeChildId = childId || mineKids[0]?.id || '';
  const goals = targets.filter((t) => t.childId === activeChildId);
  const mins = Number(minutes);
  const err = !therapist ? 'Choose the therapist.' : !(mins >= 5 && mins <= 480) ? 'Duration is 5 to 480 minutes.' : !training && fidelity === null ? 'Score at least one step (not all N/A).' : useIoa && ioaPercent === null ? (method === 'trial' ? 'Agreements cannot be more than the trials, and trials must be above zero.' : 'Enter two counts of zero or more.') : !feedback.trim() && !action.trim() && !training ? 'Add feedback or an action item for the therapist.' : training && !feedback.trim() ? 'Write the notes.' : recheck && recheck < date ? 'The re-check date is after the observation.' : '';

  return (
    <Sheet title={tr("Record an observation")} onClose={onClose}>
      <form noValidate className="space-y-3" onSubmit={(e) => {
        e.preventDefault(); setTried(true); if (err) return;
        addFidelityObservation({
          childId: activeChildId || childrenList[0]?.id || '',
          therapistName: therapist, format, therapistId: roster.find((r) => r.name === therapist)?.id, discipline: roster.find((r) => r.name === therapist)?.role, goalId: goalId || undefined, goalName: goals.find((g) => g.id === goalId)?.name,
          date, type, durationMin: mins, steps: training ? [] : steps, fidelity, competencies: comps.length ? comps : undefined,
          ioa: useIoa && ioaPercent !== null ? { method, percent: ioaPercent, a: Number(a), b: method === 'trial' ? Number(trials) : Number(b), ...(method === 'trial' ? { trials: Number(trials) } : {}) } : null,
          feedback: feedback.trim(), actionItems: action.trim(), recheckDate: recheck || undefined,
        });
        onClose();
      }}>
        <Field label="Therapist"><select aria-label={tr("Therapist")} value={therapist} onChange={(e) => { setTherapist(e.target.value); setChildId(''); setGoalId(''); if (!touched) loadSteps(roster.find((r) => r.name === e.target.value)?.role, ''); }} className={INPUT}><option value="">{tr("Choose…")}</option>{roster.map((n) => <option key={n.name} value={n.name}>{n.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Child"><select aria-label={tr("Child")} value={childId} onChange={(e) => { setChildId(e.target.value); setGoalId(''); }} className={INPUT}><option value="">{mineKids[0] ? tr(`${mineKids[0].name} (default)`) : tr('Choose…')}</option>{(mineKids.length ? mineKids : kids).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Goal"><select aria-label={tr("Goal")} value={goalId} onChange={(e) => { setGoalId(e.target.value); if (!touched) loadSteps(discipline, e.target.value); }} className={INPUT}><option value="">{tr("Not about one goal")}</option>{goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Date"><input aria-label={tr("Date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${INPUT} !px-2`} /></Field>
          <Field label="Minutes"><input aria-label={tr("Minutes")} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={INPUT} /></Field>
          <Field label="Re-check"><input aria-label={tr("Re-check date")} type="date" value={recheck} onChange={(e) => setRecheck(e.target.value)} className={`${INPUT} !px-2`} /></Field>
        </div>
        <Field label="Type"><div className="flex flex-wrap gap-2">{(Object.keys(TYPE_LABEL) as Observation['type'][]).map((t) => <Chip key={t} on={type === t} onClick={() => { setType(t); setFormat(t === 'meeting' ? 'group' : 'individual'); }}>{TYPE_LABEL[t]}</Chip>)}</div></Field>
        <Field label="Format"><div className="flex flex-wrap gap-2"><Chip on={format === 'individual'} onClick={() => setFormat('individual')}>Individual</Chip><Chip on={format === 'group'} onClick={() => setFormat('group')}>Group</Chip></div></Field>

        {!training && (
          <div className="space-y-2" data-testid="fidelity-checklist">
            <div className="flex items-center justify-between"><p className="text-xs font-bold" data-testid="checklist-title">{tr(`Fidelity checklist${discipline ? ` · ${disc(discipline)}` : ''}`)}</p><b className="text-sm tabular-nums" data-testid="fidelity-live">{fidelity === null ? '—' : `${fidelity}%`}</b></div>
            {steps.map((s, i) => (
              <div key={i} className="rounded-xl bg-[#FAF6F0] dark:bg-[#252044] p-2.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2"><p className="text-xs" dir="auto">{tr(s.label)}</p><button type="button" aria-label={tr(`Remove step ${i + 1}`)} className="text-[11px] text-rose-600 font-bold" onClick={() => { setTouched(true); setSteps(steps.filter((_, j) => j !== i)); }}>×</button></div>
                <div className="grid grid-cols-3 gap-1.5">{(['correct', 'incorrect', 'na'] as const).map((k) => <button key={k} type="button" aria-pressed={s.score === k} data-step={i} data-score={k} onClick={() => { setTouched(true); setSteps(steps.map((x, j) => (j === i ? { ...x, score: k } : x))); }} className={`py-1 rounded-lg text-[11px] font-bold border ${s.score === k ? (k === 'correct' ? 'bg-emerald-600 text-white border-emerald-600' : k === 'incorrect' ? 'bg-rose-600 text-white border-rose-600' : 'bg-gray-500 text-white border-gray-500') : 'bg-white dark:bg-transparent border-[#E8E2D9] dark:border-[#38325E] text-[#6B6785]'}`}>{k === 'na' ? 'N/A' : k === 'correct' ? tr('Correct') : tr('Incorrect')}</button>)}</div>
              </div>
            ))}
            <div className="flex gap-2"><input aria-label={tr("New step")} value={newStep} onChange={(e) => setNewStep(e.target.value)} placeholder={tr("Add a step")} className={INPUT} dir="auto" /><button type="button" className={BTN_GHOST} onClick={() => { if (newStep.trim()) { setTouched(true); setSteps([...steps, { label: newStep.trim(), score: 'correct' }]); setNewStep(''); } }}>{tr("Add")}</button></div>
          </div>
        )}

        {!training && (
          <div className="space-y-2" data-testid="ioa-block">
            <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={useIoa} onChange={(e) => setUseIoa(e.target.checked)} className="w-4 h-4 accent-[#4F46E5]" /> {tr(" Record a second set of data (IOA)")}</label>
            {useIoa && (
              <>
                <div className="flex gap-2"><Chip on={method === 'trial'} onClick={() => setMethod('trial')}>{tr("Trial-by-trial")}</Chip><Chip on={method === 'count'} onClick={() => setMethod('count')}>{tr("Total count")}</Chip></div>
                {method === 'trial' ? (
                  <div className="grid grid-cols-2 gap-3"><Field label="Trials where you agreed"><input aria-label={tr("Agreements")} inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} className={INPUT} /></Field><Field label="Total trials"><input aria-label={tr("Total trials")} inputMode="numeric" value={trials} onChange={(e) => setTrials(e.target.value)} className={INPUT} /></Field></div>
                ) : (
                  <div className="grid grid-cols-2 gap-3"><Field label="Therapist’s count"><input aria-label={tr("Therapist count")} inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} className={INPUT} /></Field><Field label="Your count"><input aria-label={tr("Observer count")} inputMode="numeric" value={b} onChange={(e) => setB(e.target.value)} className={INPUT} /></Field></div>
                )}
                <p className="text-xs">{tr("IOA: ")} <b data-testid="ioa-live">{ioaPercent === null ? '—' : `${ioaPercent}%`}</b> <span className="text-[#6B6785]">({method === 'trial' ? tr('agreements ÷ trials') : tr('smaller ÷ larger')} × 100)</span></p>
              </>
            )}
          </div>
        )}

        {training && <Field label="Competencies covered"><div className="flex flex-wrap gap-2">{COMPETENCIES.map((c) => <Chip key={c} on={comps.includes(c)} onClick={() => setComps(comps.includes(c) ? comps.filter((x) => x !== c) : [...comps, c])}>{c}</Chip>)}</div></Field>}
        <Field label={training ? 'Notes' : 'Feedback for the therapist'}><textarea aria-label={tr("Feedback")} rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} className={INPUT} dir="auto" /></Field>
        {!training && <Field label="Action items"><textarea aria-label={tr("Action items")} rows={2} value={action} onChange={(e) => setAction(e.target.value)} className={INPUT} dir="auto" /></Field>}
        {tried && err && <p role="alert" className="text-xs text-rose-700">{tr(err)}</p>}
        <div className="grid grid-cols-2 gap-3"><button type="button" onClick={onClose} className={BTN_GHOST}>{tr("Cancel")}</button><button type="submit" className={BTN}>{tr("Save observation")}</button></div>
      </form>
    </Sheet>
  );
};
