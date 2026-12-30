import mongoose from 'mongoose';

const { Schema } = mongoose;

export const FIRST_OWNER_ID = '000000000000000000000001';

export const ROLES = ['parent', 'behavior', 'speech', 'ot', 'remedial', 'teacher', 'supervisor', 'admin'];
export const STAFF_ROLES = ROLES.filter((r) => r !== 'parent');

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    setupOrganisationName: { type: String, trim: true, maxlength: 80 },
    passwordHash: { type: String, required: true },
    mustChangePassword: { type: Boolean, default: false },
    role: { type: String, enum: ROLES, required: true },
    childIds: { type: [String], default: [] },
    // Staff who register themselves wait until an administrator approves them. Accounts made before this existed are approved.
    pending: { type: Boolean, default: false },
    // False only while a new registration has not entered the code sent to its address.
    emailVerified: { type: Boolean, default: true },
    // Emailed codes waiting to be entered, by purpose (see codes.js).
    codes: { type: Schema.Types.Mixed },
    // Raised on every password change; sessions carrying an older number are refused.
    tokenVersion: { type: Number, default: 0 },
    // An administrator can switch an account off: it can no longer sign in or use an existing session.
    disabled: { type: Boolean, default: false },
    // The centre a staff member works in. For an administrator it is the admin's own scope:
    // none = the whole organisation, a centre id = that centre only.
    // Shown on the person's own profile, set by the administrator.
    title: { type: String, default: '', maxlength: 80 },
    phone: { type: String, default: '', maxlength: 30 },
    avatar: { type: String, default: '' },
    specialty: { type: String, trim: true, maxlength: 100 },
    registrationNumber: { type: String, trim: true, maxlength: 60 },
    registrationAuthority: { type: String, trim: true, maxlength: 100 },
    centerId: { type: String, default: null },
    // Visibility: 'assigned' = only the children an administrator linked; 'center' = every child in the centre.
    scope: { type: String, enum: ['assigned', 'center', 'all'], default: 'assigned' }, // 'all': a supervisor without a centre who oversees every child
    // The person's own bell list. Kept on the account, so deleting the account removes it.
    notifications: { type: [Schema.Types.Mixed], default: [] },
    // Made by the server for this person (a goal approved, a message, an appointment ...) and not yet taken into the
    // device's own list. See notify.js.
    alerts: { type: [Schema.Types.Mixed], default: [] },
    // Expo push tokens of this person's phones (at most 5); a token the push service rejects is removed.
    pushTokens: { type: [String], default: [] },
    // The person's choices for phone alerts: on/off, language and quiet hours (local time in their time zone).
    prefs: {
      push: { type: Boolean, default: true },
      language: { type: String, enum: ['en', 'ar'], default: 'en' },
      quietHours: {
        on: { type: Boolean, default: false },
        start: { type: String, default: '21:00' },
        end: { type: String, default: '07:00' },
        timeZone: { type: String, default: '' },
      },
    },
  },
  { timestamps: true }
);

export const CHILD_GENDERS = ['', 'male', 'female', 'other'];
export const CHILD_SUPPORT_LEVELS = ['', 'level_1', 'level_2', 'level_3'];

const childSchema = new Schema({
  _id: { type: String }, // e.g. "child-lama": matches the id used by the app
  name: { type: String, required: true },
  preferredName: { type: String, trim: true, maxlength: 80 },
  dateOfBirth: { type: String },
  enrolmentDate: { type: String },
  gender: { type: String, enum: CHILD_GENDERS },
  nationalId: { type: String, trim: true, maxlength: 40 },
  primaryLanguage: { type: String, trim: true, maxlength: 60 },
  diagnosis: { type: String, trim: true, maxlength: 160 },
  supportLevel: { type: String, enum: CHILD_SUPPORT_LEVELS },
  medicalAlerts: { type: String, trim: true, maxlength: 240 },
  intakeNotes: { type: String, trim: true, maxlength: 1000 },
  guardianName: { type: String, trim: true, maxlength: 80 },
  guardianRelation: { type: String, trim: true, maxlength: 40 },
  guardianPhone: { type: String, trim: true, maxlength: 40 },
  emergencyContact: { type: String, trim: true, maxlength: 120 },
  school: { type: String, trim: true, maxlength: 120 },
  classroom: { type: String, trim: true, maxlength: 80 },
  inviteCode: { type: String, required: true, unique: true }, // parents enter this to join their child
  centerId: { type: String, default: null },
  archived: { type: Boolean, default: false }, // closed case: read-only, hidden from the clinical team
  archivedAt: { type: Date },
});

export const CENTER_TYPES = ['special_education', 'speech_therapy', 'clinic'];
const centerSchema = new Schema(
  {
    _id: { type: String },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: CENTER_TYPES, required: true },
    city: { type: String, trim: true, maxlength: 80 },
    address: { type: String, trim: true, maxlength: 240 },
    contactRole: { type: String, enum: ['manager', 'supervisor'] },
    contactName: { type: String, trim: true, maxlength: 80 },
    contactEmail: { type: String, trim: true, maxlength: 160 },
    contactPhone: { type: String, trim: true, maxlength: 40 },
    // A centre's own rules; null = the organisation's (Settings). hours: { on, days, start, end } as in Settings → Opening hours.
    hours: { type: Schema.Types.Mixed, default: null },
    vatPercent: { type: Number, default: null, min: 0, max: 30 },
    timeZone: { type: String, default: null },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const INVOICE_STATUSES = ['draft', 'issued', 'paid', 'void'];
const invoiceSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    centerId: { type: String, default: null },
    childId: { type: String, default: null },
    description: { type: String, required: true, trim: true, maxlength: 200 },
    amount: { type: Number, required: true, min: 0 }, // whole currency units, two decimals
    currency: { type: String, default: 'SAR' },
    vatPercent: { type: Number, default: 0, min: 0, max: 30 }, // fixed when the invoice is made (Settings → General)
    status: { type: String, enum: INVOICE_STATUSES, default: 'draft' },
    dueDate: { type: String }, // YYYY-MM-DD
    issuedAt: { type: Date },
    paidAt: { type: Date },
    createdBy: { type: String },
  },
  { timestamps: true }
);

const appointmentSchema = new Schema({
  childId: { type: String, required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  startsAt: { type: Date, required: true, index: true },
  endsAt: { type: Date },
  location: { type: String, trim: true, maxlength: 160 },
  status: { type: String, enum: ['scheduled', 'cancelled'], default: 'scheduled' },
  createdBy: { type: String, required: true },
  // The therapist who runs the session (optional): they are told about changes and checked for double booking.
  providerId: { type: String, default: null, index: true },
  providerName: { type: String, default: '' },
  // When the day-before reminder went out, so it is sent once.
  reminderSentAt: { type: Date, default: null },
}, { timestamps: true });

/**
 * Every shared clinical item (tasks, plans, ABC events, messages ...) is one Record.
 * `seq` is a global, strictly increasing change counter, so clients can ask
 * "what changed since seq N" without clock-skew problems. Deleted items stay as tombstones.
 */
const recordSchema = new Schema({
  col: { type: String, required: true },
  rid: { type: String, required: true },
  childId: { type: String, required: true, index: true },
  data: { type: Schema.Types.Mixed, default: {} },
  deleted: { type: Boolean, default: false },
  seq: { type: Number, required: true, index: true },
  updatedBy: { type: String },
  updatedAt: { type: Date, default: Date.now },
});
recordSchema.index({ col: 1, rid: 1 }, { unique: true });
// The sync query: this person's children, changes after a number.
recordSchema.index({ childId: 1, seq: 1 });

/** Append-only trail of who did what (no clinical content is stored here). */
const auditSchema = new Schema({
  at: { type: Date, default: Date.now, index: true },
  userId: { type: String },
  userName: { type: String },
  role: { type: String },
  action: { type: String, required: true },
  details: { type: Schema.Types.Mixed, default: {} },
});

/** An uploaded medical report (PDF or photo). Kept apart from the synced records so large files never travel with them. */
const medicalFileSchema = new Schema({
  _id: { type: String },
  childId: { type: String, required: true, index: true },
  uploadedBy: { type: String },
  name: { type: String, required: true, maxlength: 160 },
  mime: { type: String, required: true },
  size: { type: Number, required: true },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now },
});

const counterSchema = new Schema({ _id: String, n: { type: Number, default: 0 } });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Child = mongoose.models.Child || mongoose.model('Child', childSchema);
export const RecordDoc = mongoose.models.Record || mongoose.model('Record', recordSchema);
export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditSchema);
const settingSchema = new Schema({ _id: String, data: { type: Schema.Types.Mixed, default: {} } });
export const Setting = mongoose.models.Setting || mongoose.model('Setting', settingSchema);
export const Center = mongoose.models.Center || mongoose.model('Center', centerSchema);
export const Invoice = mongoose.models.Invoice || mongoose.model('Invoice', invoiceSchema);
export const Appointment = mongoose.models.Appointment || mongoose.model('Appointment', appointmentSchema);
export const MedicalFile = mongoose.models.MedicalFile || mongoose.model('MedicalFile', medicalFileSchema);
// A photo or document sent in a chat. Kept apart from the synced messages, which only point to it.
const chatFileSchema = new Schema({
  _id: { type: String },
  childId: { type: String, required: true, index: true },
  contactId: { type: String, required: true },
  uploadedBy: { type: String, required: true },
  name: { type: String, required: true, maxlength: 160 },
  mime: { type: String, required: true },
  size: { type: Number, required: true },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now },
});
export const ChatFile = mongoose.models.ChatFile || mongoose.model('ChatFile', chatFileSchema);
export const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);

export const nextSeq = async (session) => (await Counter.findOneAndUpdate({ _id: 'seq' }, { $inc: { n: 1 } }, { upsert: true, returnDocument: 'after', session })).n;
