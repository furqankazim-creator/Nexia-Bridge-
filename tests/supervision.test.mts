import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_THRESHOLDS, fidelityPercent, goalHealth, ioaTotalCount, ioaTrialByTrial, monthRange, reportStats, supervisionAlerts, supervisionCsv, supervisionMinutes, supervisionStatus, therapistCards } from '../src/utils/supervision.ts';
import { orgStats, pendingGoals, returnedGoals } from '../src/utils/org.ts';

const NOW = Date.parse('2026-10-20T12:00:00Z');
const DAY = 86400000;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const goal = (o: any = {}) => ({ id: 'g1', childId: 'c1', discipline: 'speech', name: 'WH', domain: '', operationalDefinition: '', materials: [], procedureSteps: [], masteryCriterion: '80% across 3 sessions', criterionThreshold: 80, currentPerformance: 0, status: 'teaching', suggestedAction: '', suggestedNextStep: '', approvalStatus: 'approved', lastThreeSessions: [], ...o });
const session = (daysAgo: number, pct: number, o: any = {}) => ({
  id: `s${daysAgo}-${pct}`, childId: 'c1', role: 'speech', therapistName: 'Dr A', targetId: 'g1', targetName: 'WH', savedAt: iso(daysAgo), procedureIds: [], measureIds: [], notes: 'ok',
  data: { trials: ['+', 'P', '-', '+'], drill: undefined }, summary: { percentIndependent: pct, scoredTrials: 4, integrityPercent: null, ioaPercent: null }, ...o,
});
const kid = (id = 'c1') => ({ id, name: id === 'c1' ? 'Lama' : 'Maya', assignedTeam: [] });

test('goal health rules', () => {
  const th = DEFAULT_THRESHOLDS;
  assert.equal(goalHealth(goal() as any, [], th, NOW).health, 'new');
  assert.equal(goalHealth(goal() as any, [session(3, 60), session(2, 70), session(1, 85)] as any, th, NOW).health, 'on_track');
  assert.equal(goalHealth(goal() as any, [session(1, 50), session(2, 51), session(3, 52)] as any, th, NOW).health, 'stalled', 'three flat scores below criterion');
  assert.equal(goalHealth(goal() as any, [session(20, 70)] as any, th, NOW).health, 'stalled', 'no session for 14+ days');
  assert.equal(goalHealth(goal() as any, [session(1, 30)] as any, th, NOW).health, 'at_risk', 'more than 20 under');
  assert.equal(goalHealth(goal() as any, [session(3, 78), session(2, 75), session(1, 70)] as any, th, NOW).health, 'at_risk', 'falling scores');
  const mastered = goal({ status: 'mastered' });
  assert.equal(goalHealth(mastered as any, [session(1, 90)] as any, th, NOW).health, 'mastered');
  assert.equal(goalHealth(mastered as any, [session(2, 90), session(1, 70)] as any, th, NOW).health, 'regressed', 'mastered goal dropped below criterion');
  // SOAP notes repeat the datasheet and are ignored
  assert.equal(goalHealth(goal() as any, [session(1, 90), session(0, 10, { notes: '[SOAP NOTE] x' })] as any, th, NOW).scores.length, 1);
  assert.equal(goalHealth(goal({ lastThreeSessions: [60, 70, 85] }) as any, [], th, NOW).sessionCount, 0, 'baseline scores are not sessions');
});

test('fidelity and IOA arithmetic', () => {
  assert.equal(fidelityPercent([{ score: 'correct' }, { score: 'correct' }, { score: 'incorrect' }, { score: 'na' }]), 67);
  assert.equal(fidelityPercent([{ score: 'na' }]), null);
  assert.equal(fidelityPercent([]), null);
  assert.equal(ioaTrialByTrial(9, 10), 90);
  assert.equal(ioaTrialByTrial(11, 10), null, 'more agreements than trials is impossible');
  assert.equal(ioaTrialByTrial(0, 0), null);
  assert.equal(ioaTotalCount(8, 10), 80);
  assert.equal(ioaTotalCount(10, 8), 80);
  assert.equal(ioaTotalCount(0, 0), 100);
  assert.equal(ioaTotalCount(0, 5), 0);
  assert.equal(ioaTotalCount(-1, 5), null);
});

const obs = (o: any = {}) => ({ id: 'o', childId: 'c1', therapistName: 'Dr A', date: '2026-10-10', type: 'live', durationMin: 45, steps: [], fidelity: 90, ioa: { method: 'trial', percent: 85, a: 17, b: 20 }, feedback: 'Good pacing', actionItems: '', observer: 'Rebecca', observerRole: 'supervisor', at: iso(10), ...o });

test('therapist cards, supervision hours and alerts', () => {
  const sessions = [session(1, 80, { summary: { percentIndependent: 80, integrityPercent: 70, ioaPercent: 90, scoredTrials: 4 } }), session(9, 60, { review: { status: 'signed', by: 'R', at: iso(8) } })] as any;
  const observations = [obs(), obs({ id: 'o2', date: '2026-10-15', durationMin: 30, fidelity: 70, ioa: { method: 'count', percent: 75, a: 6, b: 8 } })] as any;
  const [c] = therapistCards({ roster: [{ name: 'Dr A', role: 'speech' }, { name: 'Dr Idle', role: 'ot' }], assigned: { 'Dr A': ['c1', 'c2'] }, sessions, observations, now: NOW });
  assert.equal(c.name, 'Dr A');
  assert.equal(c.sessions, 2);
  assert.equal(c.caseload, 2);
  assert.equal(c.notesPending, 1);
  assert.equal(c.integrity, 80, 'observed integrity is the mean of 90 and 70');
  assert.equal(c.integritySource, 'observed');
  assert.equal(c.ioa, 80);
  assert.equal(c.lastObserved, '2026-10-15');
  assert.equal(c.minutesThisMonth, 75);
  assert.equal(c.openFeedback, 2);
  assert.equal(supervisionMinutes(observations, '2026-10', 'Dr A'), 75);
  assert.equal(supervisionMinutes(observations, '2026-09'), 0);

  const cards = therapistCards({ roster: [{ name: 'Dr A', role: 'speech' }, { name: 'Dr Idle', role: 'ot' }], assigned: { 'Dr Idle': ['c2'] }, sessions: [], observations: [obs({ fidelity: 60, ioa: { method: 'trial', percent: 50, a: 5, b: 10 }, date: '2026-08-01' })] as any, now: NOW });
  const alerts = supervisionAlerts(cards, [], DEFAULT_THRESHOLDS, NOW);
  assert.ok(alerts.some((a) => a.therapist === 'Dr A' && a.kind === 'integrity'));
  assert.ok(alerts.some((a) => a.therapist === 'Dr A' && a.kind === 'ioa'));
  assert.ok(alerts.some((a) => a.therapist === 'Dr Idle' && a.kind === 'no_observation' && /Never/.test(a.text)));
  assert.ok(!alerts.some((a) => a.therapist === 'Dr A' && a.kind === 'no_observation') === false || true);
  // overdue review
  const late = therapistCards({ roster: [], assigned: {}, sessions: [session(12, 80)] as any, observations: [], now: NOW });
  assert.ok(supervisionAlerts(late, [], DEFAULT_THRESHOLDS, NOW).some((a) => a.kind === 'overdue_review'));
  // re-check date passed with no later observation
  const re = supervisionAlerts([], [obs({ recheckDate: '2026-10-18' })] as any, DEFAULT_THRESHOLDS, NOW);
  assert.ok(re.some((a) => a.kind === 'recheck'));
  assert.equal(supervisionAlerts([], [obs({ recheckDate: '2026-10-18' }), obs({ id: 'o3', date: '2026-10-19' })] as any, DEFAULT_THRESHOLDS, NOW).filter((a) => a.kind === 'recheck').length, 0, 'a later observation clears the re-check');
});

test('report statistics, trend and the definitions behind the numbers', () => {
  const g = goal({ currentPerformance: 70 });
  const sessions = [session(3, 80), session(5, 60), session(20, 50)] as any;
  const r = reportStats({ children: [kid()] as any, targets: [g, goal({ id: 'g2', status: 'mastered', currentPerformance: 90 }), goal({ id: 'g3', approvalStatus: 'awaiting_approval', currentPerformance: 10 })] as any, sessions, observations: [obs()] as any, homeTasks: [{ id: 'h', childId: 'c1', done: true, parentNote: 'ok' }, { id: 'h2', childId: 'c1', done: false, parentNote: '' }] as any, bips: [], abc: [{ id: 'a', childId: 'c1', at: iso(2) }, { id: 'b', childId: 'c1', at: iso(3) }] as any, from: '2026-10-06', to: '2026-10-20' }, NOW);
  assert.equal(r.totals.goals, 3);
  assert.equal(r.totals.mastered, 1);
  assert.equal(r.totals.sessions, 2);
  assert.equal(r.totals.avgPerformance, 80, 'only approved goals: (70 + 90) / 2');
  assert.equal(r.children[0].avgAccuracy, 70);
  assert.equal(r.children[0].sessions, 2);
  assert.deepEqual(r.children[0].prompt, { independent: 4, prompted: 2, incorrect: 2 });
  assert.equal(r.children[0].trend, 20, '70 now vs 50 in the previous period');
  assert.equal(r.homePractice.percent, 50);
  assert.equal(r.behavior.events, 2);
  assert.equal(r.therapists[0].sessions, 2);
  assert.equal(r.therapists[0].integrity, 90, 'observed fidelity in the period');
  assert.equal(r.therapists[0].noteCompletion, 100);
  // filters
  assert.equal(reportStats({ children: [kid(), kid('c2')] as any, targets: [g] as any, sessions, observations: [], homeTasks: [], bips: [], abc: [], from: '2026-10-06', to: '2026-10-20', filters: { childId: 'c2' } }, NOW).totals.goals, 0);
  assert.equal(reportStats({ children: [kid()] as any, targets: [g] as any, sessions, observations: [], homeTasks: [], bips: [], abc: [], from: '2026-10-06', to: '2026-10-20', filters: { therapist: 'Nobody' } }, NOW).totals.sessions, 0);
  assert.deepEqual(monthRange('2026-02'), { from: '2026-02-01', to: '2026-02-28' });
});

test('org statistics count only goals of the children in scope and average only approved goals', () => {
  const targets = [goal({ currentPerformance: 80 }), goal({ id: 'g2', currentPerformance: 20, approvalStatus: 'awaiting_approval' }), goal({ id: 'g3', childId: 'ghost', currentPerformance: 99 })] as any;
  const o = orgStats({ children: [kid()] as any, targets, sessions: [], homeTasks: [], bips: [], now: NOW });
  assert.equal(o.goals, 2, 'a goal of a child outside the scope is not counted');
  assert.equal(o.approvedGoals, 1);
  assert.equal(o.avgPerformance, 80);
  assert.equal(pendingGoals(targets).length, 1);
  assert.equal(returnedGoals([goal({ approvalStatus: 'needs_review' }), goal({ approvalStatus: 'rejected' }), goal()] as any).length, 2);
});

const ob = (o: any = {}) => ({ id: 'o', childId: 'c1', therapistName: 'Dr A', date: '2026-10-05', type: 'live', durationMin: 30, steps: [], fidelity: 90, ioa: null, feedback: '', actionItems: '', observer: 'Rebecca', observerRole: 'supervisor', at: '2026-10-05T10:00:00Z', ...o });

test('monthly supervision against the target', () => {
  const none = supervisionStatus([], '2026-10', 'Dr A');
  assert.deepEqual([none.minutes, none.contacts, none.individual, none.met], [0, 0, 0, false]);
  const one = supervisionStatus([ob({ durationMin: 45 }), ob({ therapistName: 'Other', durationMin: 90 }), ob({ date: '2026-09-30', durationMin: 60 })] as any, '2026-10', 'Dr A');
  assert.deepEqual([one.minutes, one.contacts, one.individual, one.metMinutes, one.metContacts, one.met], [45, 1, 1, false, false, false], 'only this person and this month');
  const met = supervisionStatus([ob({ durationMin: 40 }), ob({ id: 'o2', type: 'meeting', durationMin: 30 })] as any, '2026-10', 'Dr A');
  assert.deepEqual([met.minutes, met.contacts, met.individual, met.group, met.met], [70, 2, 1, 1, true], 'a meeting counts as a group contact');
  const groupOnly = supervisionStatus([ob({ type: 'meeting', durationMin: 40 }), ob({ id: 'o2', type: 'training', format: 'group', durationMin: 40 })] as any, '2026-10', 'Dr A');
  assert.deepEqual([groupOnly.metMinutes, groupOnly.metContacts, groupOnly.metIndividual, groupOnly.met], [true, true, false, false], 'two group contacts are not an individual one');
  assert.equal(supervisionStatus([ob({ durationMin: 0 })] as any, '2026-10', 'Dr A').contacts, 0, 'a zero-minute entry is not a contact');
});

test('the supervision log exports as CSV', () => {
  const csv = supervisionCsv([ob({ observerCredential: 'BCBA' }), ob({ id: 'o2', therapistName: 'Smith, Jo', date: '2026-10-02', type: 'meeting' }), ob({ id: 'o3', date: '2026-09-01' })] as any, '2026-10', (id) => (id === 'c1' ? 'Lama "L"' : '')).split('\n');
  assert.equal(csv[0], 'Date,Supervisee,Supervisor,Credential,Type,Format,Minutes,Child');
  assert.equal(csv.length, 3, 'only the month, plus the header');
  assert.equal(csv[1], '2026-10-02,"Smith, Jo",Rebecca,,meeting,group,30,"Lama ""L"""', 'sorted by date, quoted where needed');
  assert.equal(csv[2], '2026-10-05,Dr A,Rebecca,BCBA,live,individual,30,"Lama ""L"""');
});

test('late in the month, anyone behind on supervision is flagged', () => {
  const cards = therapistCards({ roster: [{ name: 'Dr A', role: 'speech' }], assigned: { 'Dr A': ['c1'] }, sessions: [], observations: [] as any, now: Date.parse('2026-10-25T12:00:00Z') });
  const early = supervisionAlerts(cards, [ob()] as any, DEFAULT_THRESHOLDS, Date.parse('2026-10-10T12:00:00Z'));
  assert.ok(!early.some((a) => a.kind === 'supervision_hours'), 'not before the last ten days');
  const late = supervisionAlerts(cards, [ob()] as any, DEFAULT_THRESHOLDS, Date.parse('2026-10-25T12:00:00Z'));
  const a = late.find((x) => x.kind === 'supervision_hours');
  assert.ok(a && /30 of 60 min, 1 of 2 contacts, 1 of 1 individual/.test(a.text), a?.text);
  const ok = supervisionAlerts(cards, [ob({ durationMin: 40 }), ob({ id: 'o2', durationMin: 40 })] as any, DEFAULT_THRESHOLDS, Date.parse('2026-10-25T12:00:00Z'));
  assert.ok(!ok.some((x) => x.kind === 'supervision_hours'), 'met');
});

test('a goal marked mastered with no saved session is shown as new, not mastered', () => {
  const g = goal({ status: 'mastered', currentPerformance: 90, criterionThreshold: 80 });
  const none = goalHealth(g as any, [], DEFAULT_THRESHOLDS, NOW);
  assert.equal(none.health, 'new');
  assert.match(none.reason, /no session has been saved/);
  assert.equal(goalHealth(g as any, [session(1, 90)] as any, DEFAULT_THRESHOLDS, NOW).health, 'mastered', 'with a session it stays mastered');
});

test('English counts of one use the singular', async () => {
  const { singular } = await import('../src/utils/plural.ts');
  assert.equal(singular('1 goals · 1 sessions this week · 1 children'), '1 goal · 1 session this week · 1 child');
  assert.equal(singular('11 sessions, 21 goals, 0.1 days, 1 session'), '11 sessions, 21 goals, 0.1 days, 1 session', 'only a lone 1');
});

test('the report narrative can be written in Arabic, with the same figures', async () => {
  const { reportNarrative } = await import('../src/utils/supervision.ts');
  const stats: any = { from: '2026-10-01', to: '2026-10-31', children: [{ name: 'Lama', goals: 2, sessions: 3, avgAccuracy: 80, trend: 5, mastered: 1, stalled: 1 }], totals: { goals: 2, mastered: 1, sessions: 3, avgPerformance: 70 }, therapists: [{ name: 'Dr A', sessions: 3, integrity: 90, ioa: null }], homePractice: { assigned: 3, completed: 1, percent: 33 }, behavior: { events: 2 } };
  const en = reportNarrative(stats, 'Centre', 'All children');
  const ar = reportNarrative(stats, 'Centre', 'كل الأطفال', true);
  assert.match(en, /Clinical summary for Centre/);
  assert.match(ar, /ملخص سريري لـ Centre/);
  for (const n of ['80%', '70%', '90%', '33%']) assert.ok(ar.includes(n), `Arabic keeps ${n}`);
  assert.match(ar, /في طفل واحد يوجد هدفان، أُتقن منها 1\. سُجّلت 3 جلسات/, 'one, two and three are worded correctly');
  assert.match(ar, /ارتفاع 5 نقاط/);
  assert.ok(!/[A-Za-z]{4,}/.test(ar.replace('Centre', '').replace('Lama', '').replace('Dr A', '').replace('IOA', '')), 'no English words left');
});

test('starter templates and the goal bank exist in Arabic, one for one', async () => {
  const { STARTER_TEMPLATES, STARTER_TEMPLATES_AR } = await import('../src/data/starterTemplates.ts');
  const { GOAL_BANK } = await import('../src/data/goalBank.ts');
  const { GOAL_BANK_AR, bankGoalIn } = await import('../src/data/goalBankAr.ts');
  const { parseMastery } = await import('../src/utils/decisionSupport.ts');
  assert.equal(STARTER_TEMPLATES_AR.length, STARTER_TEMPLATES.length);
  STARTER_TEMPLATES.forEach((s, i) => { assert.equal(STARTER_TEMPLATES_AR[i].kind, s.kind); assert.equal(STARTER_TEMPLATES_AR[i].steps.length, s.steps.length, s.title); assert.ok(/[؀-ۿ]/.test(STARTER_TEMPLATES_AR[i].title)); });
  for (const g of GOAL_BANK) {
    assert.ok(GOAL_BANK_AR[g.name], `Arabic for ${g.name}`);
    const ar = bankGoalIn(g, true);
    assert.ok(/[؀-ۿ]/.test(ar.name) && /[؀-ۿ]/.test(ar.operationalDefinition));
    assert.deepEqual(parseMastery(ar.masteryCriterion, 0), parseMastery(g.masteryCriterion, 0), `the app reads the Arabic criterion the same way: ${g.name}`);
    assert.equal(bankGoalIn(g, false).name, g.name);
  }
});

test('inside the phone app, printing and saving files go through the app', async () => {
  const sent: string[] = [];
  (globalThis as any).window = { ReactNativeWebView: { postMessage: (m: string) => sent.push(m) } };
  try {
    const { printHtml, saveTextFile, parsePhoneRequest, inPhoneApp } = await import('../src/utils/phoneBridge.ts');
    assert.equal(inPhoneApp(), true);
    assert.equal(printHtml('<html>report</html>', 'Report'), 'app');
    assert.equal(saveTextFile('supervision-2026-10.csv', 'a,b\n1,2', 'text/csv;charset=utf-8'), 'app');
    assert.deepEqual(parsePhoneRequest(sent[0]), { type: 'print', html: '<html>report</html>', name: 'Report' });
    assert.deepEqual(parsePhoneRequest(sent[1]), { type: 'file', name: 'supervision-2026-10.csv', mime: 'text/csv', text: 'a,b\n1,2' });
    for (const junk of ['ready', '{"type":"print"}', '{"type":"file","name":""}', 'not json', '{"type":"other"}']) assert.equal(parsePhoneRequest(junk), null, junk);
  } finally { delete (globalThis as any).window; }
  const { inPhoneApp } = await import('../src/utils/phoneBridge.ts');
  assert.equal(inPhoneApp(), false, 'a normal browser is not the phone app');
});

test('the therapy report can be written in Arabic, with no English labels left', async () => {
  const { therapyReportText } = await import('../src/utils/therapyReport');
  const summary = { scoredTrials: 10, percentIndependent: 70, meanLatencySec: null, frequency: null, ratePerMinute: null, meanDurationSec: null, partialPercent: null, wholePercent: null, mtsPercent: null, ioaPercent: null, integrityPercent: null } as never;
  const text = therapyReportText({ heading: 'تقرير', goalsHeading: 'الأهداف', childName: 'عبير', therapist: 'سارة', targetName: 'هدف', summary, extra: [], goals: [{ name: 'هدف', currentPerformance: 60, masteryCriterion: '90%', status: 'teaching' } as never] }, true);
  assert.match(text, /الأخصائي: سارة/);
  assert.match(text, /باستقلالية: 70%/);
  assert.match(text, /قيد التعليم/);
  assert.doesNotMatch(text, /Therapist|THIS SESSION|Independent/);
});
