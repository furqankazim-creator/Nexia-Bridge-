import { User, Child, RecordDoc } from './models.js';
import { THREAD_OWNER, normalizeSharing, SHARE_ROLES } from './policy.js';
import { getSettings, invoiceMoney, settingsForChild } from './settings.js';

/**
 * Notifications made by the server when something happens in a module (a goal is approved, a session is signed
 * off, a family message arrives, an appointment is booked ...). Each one is saved on the account of every person
 * who should know, so it is waiting even if their app was closed, and it is sent to their phone when they allow it.
 *
 * They are kept in `alerts` on the account until the person's device has taken them into its own list
 * (GET /api/me/notifications hands them over, the next PUT removes the ones the device now holds).
 * Every notification has a fixed id, so the same event never shows twice, even if a device made it too.
 */

const MAX_ALERTS = 60;
/** The record types that can tell someone something. Saves of any other type cost nothing extra. */
const NOTIFYING = new Set(['targets', 'savedSessions', 'homeTasks', 'messages', 'medicalRecords', 'observations', 'teamRequests', 'bips', 'audioClips', 'classroomNotes', 'homePractice']);
const CLINICAL = ['behavior', 'speech', 'ot', 'remedial', 'teacher', 'supervisor'];
const ROLE_FOR_THREAD = Object.fromEntries(Object.entries(THREAD_OWNER).map(([role, thread]) => [thread, role]));
const active = { disabled: { $ne: true }, pending: { $ne: true } };
const clip = (s, n = 140) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/** "HH:MM" in a time zone, for quiet hours. An unknown zone falls back to the server's clock. */
const localMinutes = (date, timeZone) => {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timeZone || undefined }).formatToParts(date);
    const get = (t) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    return get('hour') * 60 + get('minute');
  } catch {
    return date.getHours() * 60 + date.getMinutes();
  }
};
const toMinutes = (hhmm) => {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** fallbackZone: the clinic's time zone, used when the person has not chosen their own. */
export const inQuietHours = (prefs, now = new Date(), fallbackZone = '') => {
  const q = prefs?.quietHours;
  if (!q?.on) return false;
  const start = toMinutes(q.start);
  const end = toMinutes(q.end);
  if (start === null || end === null || start === end) return false;
  const t = localMinutes(now, q.timeZone || fallbackZone);
  return start < end ? t >= start && t < end : t >= start || t < end; // e.g. 21:00 → 07:00 spans midnight
};

/** Expo's push service. Tokens that Expo reports as no longer registered are dropped from the account. */
export const expoPushSender = async (messages) => {
  if (!messages.length) return [];
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(messages),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => ({}));
  return Array.isArray(body?.data) ? body.data : [];
};

export function createNotifier({ pushSender = null, log = console } = {}) {
  /** Who works with a child: linked staff, plus supervisors who see the whole centre or every child. */
  const teamOf = async (childId, roles = CLINICAL) => {
    const child = await Child.findById(childId, { centerId: 1 }).lean();
    const or = [{ childIds: childId }];
    if (roles.includes('supervisor')) {
      or.push({ role: 'supervisor', scope: 'all', centerId: null });
      if (child?.centerId) or.push({ role: 'supervisor', centerId: child.centerId });
    }
    return User.find({ ...active, role: { $in: roles }, $or: or }, { _id: 1, role: 1, name: 1, prefs: 1, pushTokens: 1 }).lean();
  };
  const parentsOf = (childId) => User.find({ ...active, role: 'parent', childIds: childId }, { _id: 1, role: 1, name: 1, prefs: 1, pushTokens: 1 }).lean();
  const adminsFor = async (childId) => {
    const child = await Child.findById(childId, { centerId: 1 }).lean();
    const or = [{ centerId: null }];
    if (child?.centerId) or.push({ centerId: child.centerId });
    return User.find({ ...active, role: 'admin', $or: or }, { _id: 1, role: 1, name: 1, prefs: 1, pushTokens: 1 }).lean();
  };
  const childName = async (childId) => {
    const c = await Child.findById(childId, { name: 1, preferredName: 1 }).lean();
    return c?.preferredName || c?.name || '';
  };

  const push = async (users, n) => {
    if (!pushSender) return;
    const messages = [];
    const owners = [];
    // The clinic's time zone is read only when someone's quiet hours have no zone of their own.
    const zone = users.some((u) => u.prefs?.quietHours?.on && !u.prefs.quietHours.timeZone) ? (await getSettings()).general.timeZone : '';
    for (const u of users) {
      if (u.prefs?.push === false || inQuietHours(u.prefs, new Date(), zone)) continue;
      const ar = u.prefs?.language === 'ar';
      for (const token of u.pushTokens ?? []) {
        messages.push({ to: token, title: ar ? n.titleAr : n.title, body: ar ? n.descriptionAr : n.description, sound: 'default', data: { id: n.id, type: n.type, childId: n.childId ?? null, contactId: n.contactId ?? null } });
        owners.push({ userId: u._id, token });
      }
    }
    if (!messages.length) return;
    try {
      const tickets = await pushSender(messages);
      const dead = owners.filter((_, i) => tickets[i]?.details?.error === 'DeviceNotRegistered');
      for (const d of dead) await User.updateOne({ _id: d.userId }, { $pull: { pushTokens: d.token } });
    } catch (err) {
      log.warn?.(`Push: could not reach the push service (${err?.name ?? 'Error'}).`);
    }
  };

  /** Save one notification on each person's account (once per id) and send it to their phone. */
  const send = async (users, n, { except } = {}) => {
    const seen = new Set();
    const to = users.filter((u) => {
      const id = String(u._id);
      if (id === String(except ?? '') || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (!to.length) return 0;
    const alert = { ...n, at: n.at ?? new Date().toISOString(), timestamp: 'Just now', read: false };
    await User.updateMany(
      { _id: { $in: to.map((u) => u._id) }, 'alerts.id': { $ne: alert.id } },
      { $push: { alerts: { $each: [alert], $position: 0, $slice: MAX_ALERTS } } },
    );
    push(to, alert); // in the background: a slow push service never holds up the person who acted
    return to.length;
  };

  /** The named person if they are on the list, otherwise everyone on it (a renamed account still hears about it). */
  const byName = (users, name) => {
    const named = name ? users.filter((u) => u.name === name) : [];
    return named.length ? named : users;
  };
  const pct = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v)}%` : '');

  /**
   * What a saved record means for other people. `was` is the record before this save (null when new),
   * `next` what was saved, `actor` the account that saved it.
   */
  const onRecord = async ({ col, rid, childId, was, next, actor }) => {
    if (!childId || childId === 'org' || !NOTIFYING.has(col)) return;
    const except = actor._id;
    const kid = await childName(childId);
    const forKid = (en, ar) => ({ en: kid ? `${en} · ${kid}` : en, ar: kid ? `${ar} · ${kid}` : ar });

    if (col === 'targets') {
      const goal = clip(next.name, 100);
      const disciplineTeam = async () => byName(await teamOf(childId, [next.discipline]), next.therapistName);
      const became = (s) => next.approvalStatus === s && was?.approvalStatus !== s;
      if (became('awaiting_approval')) {
        const t = forKid('Goal waiting for your approval', 'هدف بانتظار اعتمادك');
        await send(await teamOf(childId, ['supervisor']), { id: `n-goal-sub-${rid}-${next.submittedAt ?? Date.now()}`, type: 'goal', childId, title: t.en, titleAr: t.ar, description: `${goal} — ${actor.name}`, descriptionAr: `${goal} — ${actor.name}` }, { except });
      }
      if (became('approved')) {
        const t = forKid('Goal approved', 'تم اعتماد الهدف');
        await send(await disciplineTeam(), { id: `n-goal-ok-${rid}`, type: 'goal', childId, title: t.en, titleAr: t.ar, description: goal, descriptionAr: goal }, { except });
        const p = forKid('New goal in the plan', 'هدف جديد في الخطة');
        await send(await parentsOf(childId), { id: `n-goal-new-${rid}`, type: 'goal', childId, title: p.en, titleAr: p.ar, description: goal, descriptionAr: goal }, { except });
      }
      if (became('needs_review') || became('rejected')) {
        const back = next.approvalStatus === 'needs_review';
        const t = forKid(back ? 'Goal returned for changes' : 'Goal not approved', back ? 'أُعيد الهدف للتعديل' : 'لم يُعتمد الهدف');
        const note = clip(next.reviewNote, 120);
        await send(await disciplineTeam(), { id: `n-goal-back-${rid}-${Date.now()}`, type: 'goal', childId, title: t.en, titleAr: t.ar, description: note ? `${goal}: ${note}` : goal, descriptionAr: note ? `${goal}: ${note}` : goal }, { except });
      }
      if (next.status === 'mastered' && was && was.status !== 'mastered' && next.approvalStatus === 'approved') {
        const t = forKid('Goal mastered 🎉', 'تم إتقان الهدف 🎉');
        await send([...await parentsOf(childId), ...await teamOf(childId, ['supervisor'])], { id: `n-goal-mastered-${rid}`, type: 'goal', childId, title: t.en, titleAr: t.ar, description: goal, descriptionAr: goal }, { except });
      }
      return;
    }

    if (col === 'savedSessions') {
      const what = clip(next.targetName, 90);
      const score = pct(next.summary?.percentIndependent);
      if (!was) {
        const p = forKid('New session result', 'نتيجة جلسة جديدة');
        const note = clip(next.familyNote, 120);
        const line = [score ? `${what}: ${score}` : what, note].filter(Boolean).join(' — ');
        await send(await parentsOf(childId), { id: `n-sess-${rid}`, type: 'session', childId, title: p.en, titleAr: p.ar, description: line, descriptionAr: line }, { except });
        const s = forKid('Session waiting for sign-off', 'جلسة بانتظار التوقيع');
        await send(await teamOf(childId, ['supervisor']), { id: `n-sess-rev-${rid}`, type: 'session', childId, title: s.en, titleAr: s.ar, description: `${what} — ${next.therapistName || actor.name}`, descriptionAr: `${what} — ${next.therapistName || actor.name}` }, { except });
      }
      if (was && next.familyNote && next.familyNote !== was.familyNote) {
        const t = forKid(`Note from ${next.therapistName || actor.name}`, `ملاحظة من ${next.therapistName || actor.name}`);
        const line = `${what}: ${clip(next.familyNote, 120)}`;
        await send(await parentsOf(childId), { id: `n-sess-note-${rid}-${clip(next.familyNote, 40)}`, type: 'session', childId, title: t.en, titleAr: t.ar, description: line, descriptionAr: line }, { except });
      }
      if (next.review?.status && next.review.status !== was?.review?.status) {
        const words = { signed: ['Session signed off', 'تم توقيع الجلسة'], changes: ['Changes requested on a session', 'مطلوب تعديل على الجلسة'], retrain: ['Retraining suggested for a session', 'يُقترح إعادة تدريب على الجلسة'] }[next.review.status];
        if (words) {
          const t = forKid(words[0], words[1]);
          const team = byName(await teamOf(childId, [next.role]), next.therapistName);
          const note = clip(next.review.note, 120);
          await send(team, { id: `n-sess-dec-${rid}-${next.review.status}`, type: 'session', childId, title: t.en, titleAr: t.ar, description: note ? `${what}: ${note}` : what, descriptionAr: note ? `${what}: ${note}` : what }, { except });
        }
      }
      return;
    }

    if (col === 'homeTasks') {
      const task = clip(next.title, 100);
      if (!was) {
        await send(await parentsOf(childId), { id: `n-task-${rid}`, type: 'session', childId, title: `New home task from ${next.assignedBy || actor.name}`, titleAr: `مهمة منزلية جديدة من ${next.assignedBy || actor.name}`, description: task, descriptionAr: task }, { except });
      } else if (next.done && !was.done) {
        const note = clip(next.parentNote, 100);
        const team = (await teamOf(childId)).filter((u) => u.name === next.assignedBy);
        const line = note ? `${task} — “${note}”` : task;
        await send(team, { id: `n-done-${rid}-${next.doneAt}`, type: 'session', childId, title: 'Home task completed', titleAr: 'تم إنجاز المهمة المنزلية', description: line, descriptionAr: line }, { except });
      }
      return;
    }

    if (col === 'messages') {
      if (was) return;
      const k = next.attachment?.kind;
      const doc = k === 'file' ? `📄 ${clip(next.attachment.name, 70) || 'Document'}` : '';
      const text = clip(next.contentEn, 90) || doc || (k === 'audio' ? '🎤 Voice message' : '📷 Photo');
      const textAr = clip(next.contentAr, 90) || doc || (k === 'audio' ? '🎤 رسالة صوتية' : '📷 صورة');
      const base = { id: `n-in-${rid}`, type: 'message', childId, contactId: next.contactId, title: `New message from ${actor.name}`, titleAr: `رسالة جديدة من ${actor.name}`, description: text, descriptionAr: textAr };
      if (actor.role === 'parent') {
        const owner = ROLE_FOR_THREAD[next.contactId];
        if (owner) await send(await teamOf(childId, [owner]), base, { except });
      } else if (next.audience === 'staff') {
        await send(await teamOf(childId), { ...base, title: `Team note from ${actor.name}`, titleAr: `ملاحظة للفريق من ${actor.name}` }, { except });
      } else {
        await send(await parentsOf(childId), base, { except });
      }
      return;
    }

    if (col === 'homePractice') {
      const task = await RecordDoc.findOne({ col: 'homeTasks', rid: next.taskId, childId, deleted: false }).lean();
      const title = clip(task?.data?.title, 80);
      if (actor.role === 'parent') {
        if (was && was.rating === next.rating && was.note === next.note && !!was.photo === !!next.photo) return;
        const words = { independent: ['did it on their own', 'نفّذها باستقلالية'], help: ['did it with help', 'نفّذها بمساعدة'], not_yet: ['could not do it yet', 'لم يتمكن بعد'] }[next.rating];
        const note = clip(next.note, 90);
        const en = `${title}: ${kid || 'Child'} ${words[0]}${next.photo ? ' 📷' : ''}${note ? ` — “${note}”` : ''}`;
        const ar = `${title}: ${kid || 'الطفل'} ${words[1]}${next.photo ? ' 📷' : ''}${note ? ` — “${note}”` : ''}`;
        const team = (await teamOf(childId)).filter((u) => u.name === task?.data?.assignedBy); // the therapist who set it
        await send(team, { id: `n-hp-${rid}`, type: 'session', childId, title: 'Home practice logged', titleAr: 'تم تسجيل تدريب منزلي', description: en, descriptionAr: ar }, { except });
      } else if (next.reply?.text && next.reply.at !== was?.reply?.at) {
        const line = `${title}: ${clip(next.reply.text, 110)}`;
        await send(await parentsOf(childId), { id: `n-hp-reply-${rid}-${next.reply.at}`, type: 'session', childId, title: `${next.reply.by} replied about home practice`, titleAr: `ردّ ${next.reply.by} على التدريب المنزلي`, description: line, descriptionAr: line }, { except });
      }
      return;
    }

    if (col === 'medicalRecords') {
      const rolesOf = (d) => {
        const s = normalizeSharing(d?.sharing);
        return s.mode === 'team' ? SHARE_ROLES : s.mode === 'roles' ? s.roles : [];
      };
      const before = new Set(rolesOf(was));
      const added = rolesOf(next).filter((r) => !before.has(r));
      if (!added.length) return;
      const t = forKid('A medical record was shared with you', 'تمت مشاركة سجل طبي معك');
      const title = clip(next.title, 100);
      await send(await teamOf(childId, added), { id: `n-med-${rid}-${added.sort().join('.')}`, type: 'consent', childId, title: t.en, titleAr: t.ar, description: `${title} — ${actor.name}`, descriptionAr: `${title} — ${actor.name}` }, { except });
      return;
    }

    if (col === 'observations' && !was && next.therapistId) {
      const t = forKid('New supervision feedback', 'ملاحظات إشراف جديدة');
      const therapist = await User.find({ _id: next.therapistId, ...active }, { _id: 1, role: 1, name: 1, prefs: 1, pushTokens: 1 }).lean().catch(() => []);
      await send(therapist, { id: `n-obs-${rid}`, type: 'system', childId, title: t.en, titleAr: t.ar, description: actor.name, descriptionAr: actor.name }, { except });
      return;
    }

    if (col === 'teamRequests') {
      if (!was) {
        const t = forKid('Team change request', 'طلب تغيير في الفريق');
        const line = `${next.kind} ${next.role}${next.staffName ? ` (${next.staffName})` : ''} — ${actor.name}`;
        await send(await adminsFor(childId), { id: `n-team-${rid}`, type: 'system', childId, title: t.en, titleAr: t.ar, description: line, descriptionAr: line }, { except });
      } else if (next.status !== was.status && next.status !== 'open') {
        const done = next.status === 'done';
        const t = forKid(done ? 'Team change request completed' : 'Team change request declined', done ? 'تم تنفيذ طلب تغيير الفريق' : 'تم رفض طلب تغيير الفريق');
        const note = clip(next.adminNote, 120) || `${next.kind} ${next.role}`;
        const asker = (await teamOf(childId, ['supervisor'])).filter((u) => u.name === next.requestedBy);
        await send(asker, { id: `n-team-${rid}-${next.status}`, type: 'system', childId, title: t.en, titleAr: t.ar, description: note, descriptionAr: note }, { except });
      }
      return;
    }

    // Things the family sees in the app as soon as they are shared.
    const familyNews = {
      bips: !!next.status && next.status !== 'draft' && (!was || was.status === 'draft') && ['Behavior plan shared', 'تمت مشاركة خطة السلوك'],
      audioClips: !was && next.kind === 'tip' && ['New voice tip', 'نصيحة صوتية جديدة'],
      classroomNotes: !was && ['New classroom note', 'ملاحظة صفية جديدة'],
    }[col];
    if (familyNews) {
      const t = forKid(familyNews[0], familyNews[1]);
      const line = clip(next.title || next.note || next.text || '', 100) || actor.name;
      await send(await parentsOf(childId), { id: `n-${col}-${rid}`, type: 'session', childId, title: t.en, titleAr: t.ar, description: line, descriptionAr: line }, { except });
    }
  };

  const when = (d) => new Date(d).toISOString();
  const appointmentPeople = async (a) => {
    const people = [...await parentsOf(a.childId)];
    if (a.providerId) people.push(...await User.find({ _id: a.providerId, ...active }, { _id: 1, role: 1, name: 1, prefs: 1, pushTokens: 1 }).lean().catch(() => []));
    return people;
  };
  /** kind: booked | moved | cancelled | reminder */
  const onAppointment = async (kind, a, actor) => {
    const kid = await childName(a.childId);
    const words = {
      booked: ['New appointment', 'موعد جديد'],
      moved: ['Appointment moved', 'تم تغيير موعد'],
      cancelled: ['Appointment cancelled', 'تم إلغاء موعد'],
      reminder: ['Appointment reminder', 'تذكير بموعد'],
    }[kind];
    // The time is written in the clinic's time zone, so a phone set elsewhere still reads the clinic's clock.
    const { timeZone } = (await settingsForChild(a.childId)).general; // the child's centre's clock
    const at = (loc) => { try { return new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(a.startsAt)); } catch { return ''; } };
    const who = `${a.title}${a.providerName ? ` — ${a.providerName}` : ''}`;
    const line = kind === 'cancelled' ? who : `${who} · ${at('en-GB')}`;
    const lineAr = kind === 'cancelled' ? who : `${who} · ${at('ar-SA-u-nu-latn-ca-gregory')}`;
    return send(await appointmentPeople(a), {
      id: `n-appt-${kind}-${a._id}-${kind === 'cancelled' ? '' : when(a.startsAt)}`,
      type: 'session', childId: a.childId, startsAt: when(a.startsAt),
      title: kid ? `${words[0]} · ${kid}` : words[0], titleAr: kid ? `${words[1]} · ${kid}` : words[1],
      description: line, descriptionAr: lineAr,
    }, { except: actor?._id });
  };

  const onInvoiceIssued = async (invoice, actor) => {
    if (!invoice.childId) return 0;
    const line = `${invoice.number} — ${invoiceMoney(invoice).total} ${invoice.currency}`;
    return send(await parentsOf(invoice.childId), { id: `n-inv-${invoice._id}`, type: 'system', childId: invoice.childId, title: 'New invoice', titleAr: 'فاتورة جديدة', description: line, descriptionAr: line }, { except: actor?._id });
  };

  /** Called safely: a notification problem never fails the save that caused it. */
  const safe = (fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      log.warn?.(`Notifications: skipped one (${err?.message ?? err}).`);
      return 0;
    }
  };

  return { onRecord: safe(onRecord), onAppointment: safe(onAppointment), onInvoiceIssued: safe(onInvoiceIssued), send: safe(send) };
}
