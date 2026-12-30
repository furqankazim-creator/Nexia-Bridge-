import { STAFF_ROLES } from './models.js';

export const isStaff = (user) => STAFF_ROLES.includes(user.role);
export const isAdmin = (user) => user.role === 'admin';
/** Therapists, teachers and supervisors: the people who read and write clinical records. */
export const isClinical = (user) => isStaff(user) && !isAdmin(user);

/**
 * An administrator manages accounts and the organisation, so sees only what that needs:
 * goals, session summaries (never the note text), home-task completion and plan status.
 * Chats, ABC events, recordings and practice data are not shared with administrators.
 */
export const ADMIN_READ = new Set(['targets', 'savedSessions', 'homeTasks', 'bips', 'teamRequests']);

/** Chat threads. A thread belongs to one role: only that role may write to the family in it. */
export const THREAD_OWNER = {
  speech: 'contact-slp',
  ot: 'contact-ot',
  behavior: 'contact-bcba',
  teacher: 'contact-teacher',
  remedial: 'contact-remedial',
  supervisor: 'contact-circle',
};
export const THREAD_IDS = [...new Set(Object.values(THREAD_OWNER))];

/** Roles a parent can pick when sharing a medical record. */
export const SHARE_ROLES = ['behavior', 'speech', 'ot', 'remedial', 'teacher', 'supervisor'];
export const MEDICAL_CATEGORIES = ['diagnosis', 'doctor', 'neuro', 'medication', 'lab', 'therapy', 'school', 'vaccine', 'allergy', 'hospital', 'insurance', 'other'];

export const normalizeSharing = (s) => {
  const mode = s && ['private', 'team', 'roles'].includes(s.mode) ? s.mode : 'private';
  const roles = mode === 'roles' && Array.isArray(s.roles) ? [...new Set(s.roles.filter((r) => SHARE_ROLES.includes(r)))] : [];
  return mode === 'roles' && roles.length === 0 ? { mode: 'private', roles: [] } : { mode, roles };
};
const sharedWith = (d, role) => {
  const s = normalizeSharing(d && d.sharing);
  return s.mode === 'team' || (s.mode === 'roles' && s.roles.includes(role));
};

/** Which collections exist and who may read/write them. Everything not listed is rejected. */
export const POLICY = {
  // The tools and measures chosen for a child's datasheet, one record per child and discipline.
  sessionPlans: { read: 'staff', write: 'staff' },
  // Clinical, staff only (ABC events are raw clinical observations)
  abcRecords: { read: 'staff', write: 'staff' },
  // Parents may read these, only staff may change them
  bips: { read: 'all', write: 'staff', parentVisible: (d) => d && d.status !== 'draft' },
  reinforcers: { read: 'all', write: 'staff' },
  // Speech: weekly question sets and sentence-building tasks (parents may read them)
  weeklyQuestions: { read: 'all', write: 'staff' },
  sentenceTasks: { read: 'all', write: 'staff' },
  articulationLogs: { read: 'all', write: 'staff' },
  // Child samples stay with the clinical team; only spoken tips recorded for parents reach them.
  audioClips: { read: 'all', write: 'staff', parentVisible: (d) => d && d.kind === 'tip' },
  // OT skills checklist
  otChecklist: { read: 'all', write: 'staff' },
  otTasks: { read: 'all', write: 'staff' },
  otSensory: { read: 'all', write: 'staff' },
  // Families see a goal only once a supervisor has approved it, and never the review notes (see shapeData).
  targets: { read: 'all', write: 'staff', parentVisible: (d) => !!d && d.approvalStatus === 'approved' },
  // Supervision. Clinical team only; families never see any of it.
  // The team reads case notes; only a supervisor writes them.
  caseNotes: { read: 'staff', write: 'supervisor' },
  // A therapist sees only the observations about themselves, and may only mark them as read (see app.js).
  observations: { read: 'staff', write: 'supervisor', staffVisible: (d, user) => user.role === 'supervisor' || (!!d && (d.therapistId ? d.therapistId === String(user.id) : d.therapistName === user.name)) },
  // A supervisor asks the administrator to change a case's team. The administrator may only answer it.
  teamRequests: { read: 'staff', write: 'supervisor', adminFields: ['status', 'adminNote', 'resolvedAt', 'resolvedBy'] },
  // Organisation-wide libraries (childId is always "org"): templates and saved reports.
  templates: { read: 'staff', write: 'staff', org: true },
  reports: { read: 'staff', write: 'supervisor', org: true },
  // Families see each session's result figures only (see shapeData): no SOAP text, raw data or supervisor review.
  savedSessions: { read: 'all', write: 'staff' },
  // Parents read tasks and may only tick them off (done / doneAt / parentNote)
  homeTasks: { read: 'all', write: 'staff', parentFields: ['done', 'doneAt', 'parentNote'] },
  // One check-in per home task per day ("taskId:yyyy-mm-dd"): the parent says how it went (and may add a photo);
  // the therapist may only add a reply. Rules in app.js (buildHomePractice). Administrators never read them.
  homePractice: { read: 'all', write: 'all' },
  // Medical reports and history. Only a parent writes them; staff read only what the parent chose to share
  // (with the whole team or with chosen roles). Administrators never read them.
  medicalRecords: { read: 'all', write: 'parent', staffVisible: (d, user) => sharedWith(d, user.role) },
  // Classroom observations by the teacher: shared with the family and the team (the teacher screen says so).
  classroomNotes: { read: 'all', write: 'staff' },
  // Where each person left off in each chat: unread counts follow them to a new device, and the other side's
  // "read" ticks come from it. A mark holds no message text. Only its owner can write it (the server fixes the owner).
  readMarks: { read: 'all', write: 'all' },
  // Messages: anyone on the child's team, create-only. Parents never see audience:"staff".
  messages: { read: 'all', write: 'all', createOnly: true, parentVisible: (d) => d && d.audience !== 'staff' },
};

export const canRead = (user, col) => {
  const p = POLICY[col];
  if (!p) return false;
  if (isAdmin(user)) return ADMIN_READ.has(col);
  return p.read === 'all' || isStaff(user);
};

/** What a parent receives of a record. Clinical text and the supervisor's notes stay with the team. */
const shapeForFamily = (col, data) => {
  if (col === 'savedSessions') {
    const { id, childId, role, therapistName, targetId, targetName, savedAt, procedureIds, measureIds, summary, familyNote } = data;
    // familyNote is the therapist's plain-words note written for the family; the SOAP note stays with the team.
    return { id, childId, role, therapistName, targetId, targetName, savedAt, procedureIds: procedureIds ?? [], measureIds: measureIds ?? [], summary, notes: '', data: {}, ...(familyNote ? { familyNote } : {}) };
  }
  if (col === 'targets') {
    // eslint-disable-next-line no-unused-vars
    const { reviewNote, reviewAckAt, wasApproved, history, ...rest } = data;
    // Only the dates of approvals and edits are kept, which the "goal mastered" update needs.
    return { ...rest, history: (history ?? []).filter((e) => e.action === 'approved' || e.action === 'edited').map((e) => ({ at: e.at, by: '', action: e.action })) };
  }
  return data;
};

/** What an administrator receives of a record: figures and status, not clinical text. */
export const shapeData = (user, col, data) => {
  if (data && !isAdmin(user) && !isStaff(user)) return shapeForFamily(col, data);
  if (!data || !isAdmin(user)) return data;
  if (col === 'savedSessions') {
    const { id, childId, role, therapistName, targetId, targetName, savedAt, summary, review } = data;
    return { id, childId, role, therapistName, targetId, targetName, savedAt, summary, review };
  }
  if (col === 'bips') {
    const { childId, status, version, reviewDate, updatedAt } = data;
    return { childId, status, version, reviewDate, updatedAt };
  }
  return data;
};

/** Plain description of who can read and write each kind of record (shown to administrators). */
export const accessMatrix = () =>
  Object.entries(POLICY).map(([col, p]) => ({
    col,
    parentRead: p.read === 'all' && (p.parentVisible ? 'some' : 'yes') || 'no',
    parentWrite: p.parentFields ? 'limited' : p.write === 'all' || p.write === 'parent' ? 'yes' : 'no',
    clinicalRead: p.staffVisible ? 'some' : 'yes',
    clinicalWrite: p.write === 'parent' ? 'no' : p.write === 'supervisor' ? 'limited' : 'yes', // limited: supervisors only
    adminRead: ADMIN_READ.has(col) ? (col === 'savedSessions' || col === 'bips' ? 'summary' : 'yes') : 'no',
    adminWrite: p.adminFields ? 'limited' : 'no',
  }));

export const canSeeRecord = (user, col, data) => {
  if (!canRead(user, col)) return false;
  const p = POLICY[col];
  if (isStaff(user)) return p.staffVisible ? p.staffVisible(data, user) : true;
  return p.parentVisible ? p.parentVisible(data) : true;
};

export const hasChild = (user, childId) => user.childIds.includes(childId);
