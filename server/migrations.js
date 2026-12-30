import { RecordDoc, User, Child, nextSeq } from './models.js';

/**
 * The remedial teacher used to share the classroom teacher's family chat ('contact-teacher'). They now have their own
 * ('contact-remedial'). Old messages are moved so each teacher keeps their history:
 *  - every message a remedial teacher wrote in the shared chat moves to the remedial chat;
 *  - the family's side of the shared chat moves too, but only for a child with a remedial teacher and no classroom
 *    teacher, where it is certain who the family was writing to. Otherwise it stays with the classroom teacher.
 * Each moved message gets a new change number, so devices that already hold it pick up the move. Safe to run again.
 * Run before the server accepts requests (change numbers are handed out here without the request queue).
 */
export async function splitRemedialThread() {
  const shared = await RecordDoc.find({ col: 'messages', deleted: false, 'data.contactId': 'contact-teacher' }).lean();
  if (!shared.length) return 0;

  const childIds = [...new Set(shared.map((d) => d.childId))];
  const children = await Child.find({ _id: { $in: childIds } }, { centerId: 1 }).lean();
  const centreOf = new Map(children.map((c) => [String(c._id), c.centerId ? String(c.centerId) : null]));
  const teachers = await User.find({ role: { $in: ['teacher', 'remedial'] } }, { role: 1, childIds: 1, scope: 1, centerId: 1 }).lean();
  const has = (role, childId) => teachers.some((u) => u.role === role && (
    (u.childIds || []).includes(childId)
    || u.scope === 'all'
    || (u.scope === 'center' && u.centerId && String(u.centerId) === centreOf.get(childId))
  ));
  const remedialOnly = new Set(childIds.filter((id) => has('remedial', id) && !has('teacher', id)));

  let moved = 0;
  for (const doc of shared) {
    const fromRemedial = doc.data?.senderRole === 'remedial';
    if (!fromRemedial && !remedialOnly.has(doc.childId)) continue;
    const seq = await nextSeq();
    await RecordDoc.updateOne({ _id: doc._id }, { $set: { 'data.contactId': 'contact-remedial', seq, updatedAt: new Date() } });
    moved += 1;
  }
  return moved;
}
