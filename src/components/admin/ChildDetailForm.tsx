import React, { useState } from 'react';
import { AlertTriangle, GraduationCap, HeartPulse, Phone, UserRound } from 'lucide-react';
import { tr } from '../../i18n/tr';
import type { ChildGender, ChildProfile, ChildSupportLevel } from '../../api/client';
import { BTN, BTN_GHOST, Field, FormSection, INPUT, Pill, SheetFooter } from './adminUi';

export type ChildFormValues = Required<ChildProfile> & { name: string };

export const GENDER_LABEL: Record<Exclude<ChildGender, ''>, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
};

export const SUPPORT_LEVEL_LABEL: Record<Exclude<ChildSupportLevel, ''>, string> = {
  level_1: 'Level 1 — Requiring support',
  level_2: 'Level 2 — Requiring substantial support',
  level_3: 'Level 3 — Requiring very substantial support',
};

export const GUARDIAN_RELATIONS = ['Mother', 'Father', 'Legal guardian', 'Grandparent', 'Other'] as const;

function calcAgeYears(dob?: string): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const [y, m, d] = dob.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age >= 0 ? age : null;
}

export const ChildProfileSummary: React.FC<{ child: Partial<ChildProfile> & { name?: string; age?: number }; compact?: boolean }> = ({ child, compact }) => {
  const computedAge = calcAgeYears(child.dateOfBirth) ?? (child.age && child.age > 0 ? child.age : null);
  const dobDisplay = child.dateOfBirth
    ? (computedAge !== null ? `${child.dateOfBirth} (${tr(`${computedAge} yrs`)})` : child.dateOfBirth)
    : (computedAge !== null ? tr(`${computedAge} yrs`) : '');

  const identity = [
    ['Preferred name', child.preferredName],
    [child.dateOfBirth ? 'Date of birth' : 'Age', dobDisplay],
    ['Enrolment date', child.enrolmentDate],
    ['Gender', child.gender ? tr(GENDER_LABEL[child.gender]) : ''],
    ['National or file ID', child.nationalId],
    ['Primary language', child.primaryLanguage],
  ].filter(([, v]) => v) as [string, string][];

  const guardianDisplay = [
    child.guardianName ? (child.guardianRelation ? `${child.guardianName} (${tr(child.guardianRelation)})` : child.guardianName) : '',
    child.guardianPhone,
  ].filter(Boolean).join(' · ');

  const placement = [
    ['Diagnosis', child.diagnosis],
    ['Support level', child.supportLevel ? tr(SUPPORT_LEVEL_LABEL[child.supportLevel]) : ''],
    ['Guardian', guardianDisplay],
    ['Emergency contact', child.emergencyContact],
    ['School or nursery', child.school],
    ['Grade or classroom', child.classroom],
  ].filter(([, v]) => v) as [string, string][];

  const hasAny = identity.length > 0 || placement.length > 0 || !!child.medicalAlerts || !!child.intakeNotes;
  if (!hasAny) return null;

  return (
    <div className="space-y-2.5" data-testid="child-profile-summary">
      {child.medicalAlerts && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950 dark:border-amber-700/50 dark:bg-amber-400/10 dark:text-amber-200" data-testid="child-medical-alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
          <div className="min-w-0">
            <b className="block">{tr("Medical alerts & allergies")}</b>
            <span className="break-words" dir="auto">{child.medicalAlerts}</span>
          </div>
        </div>
      )}
      {(identity.length > 0 || placement.length > 0) && (
        <dl className={`grid gap-2 rounded-xl border border-[#E8E2D9] p-3 text-xs dark:border-[#38325E] ${compact ? 'grid-cols-2 sm:grid-cols-3' : 'sm:grid-cols-3'}`}>
          {[...identity, ...placement].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[11px] text-[#6B6785] dark:text-indigo-200">{tr(label)}</dt>
              <dd className="mt-0.5 break-words font-semibold text-[#1F1B3A] dark:text-white" dir="auto">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {child.intakeNotes && (
        <div className="rounded-xl border border-[#E8E2D9] bg-[#FAF6F0]/60 p-2.5 text-xs dark:border-[#38325E] dark:bg-[#252044]/60">
          <span className="block text-[11px] font-semibold text-[#6B6785] dark:text-indigo-200">{tr("Intake notes")}</span>
          <p className="mt-0.5 whitespace-pre-line break-words" dir="auto">{child.intakeNotes}</p>
        </div>
      )}
    </div>
  );
};

export function ChildProfileForm({ child, busy = false, centreField, teamField, isEditing, onSave, onCancel }: {
  child?: Partial<ChildProfile> & { name?: string };
  busy?: boolean;
  centreField?: React.ReactNode;
  teamField?: React.ReactNode;
  isEditing?: boolean;
  onSave: (values: ChildFormValues) => Promise<void>;
  onCancel: () => void;
}) {
  const editing = isEditing ?? !!child?.name;
  const [name, setName] = useState(child?.name ?? '');
  const [preferredName, setPreferredName] = useState(child?.preferredName ?? '');
  const [dateOfBirth, setDateOfBirth] = useState(child?.dateOfBirth ?? '');
  const [enrolmentDate, setEnrolmentDate] = useState(child?.enrolmentDate ?? '');
  const [gender, setGender] = useState<ChildGender>(child?.gender ?? '');
  const [nationalId, setNationalId] = useState(child?.nationalId ?? '');
  const [primaryLanguage, setPrimaryLanguage] = useState(child?.primaryLanguage ?? '');

  const [diagnosis, setDiagnosis] = useState(child?.diagnosis ?? '');
  const [supportLevel, setSupportLevel] = useState<ChildSupportLevel>(child?.supportLevel ?? '');
  const [medicalAlerts, setMedicalAlerts] = useState(child?.medicalAlerts ?? '');
  const [intakeNotes, setIntakeNotes] = useState(child?.intakeNotes ?? '');

  const [guardianName, setGuardianName] = useState(child?.guardianName ?? '');
  const [guardianRelation, setGuardianRelation] = useState(child?.guardianRelation ?? '');
  const [guardianPhone, setGuardianPhone] = useState(child?.guardianPhone ?? '');
  const [emergencyContact, setEmergencyContact] = useState(child?.emergencyContact ?? '');

  const [school, setSchool] = useState(child?.school ?? '');
  const [classroom, setClassroom] = useState(child?.classroom ?? '');

  const [tried, setTried] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const err = name.trim().length < 2 ? 'Enter the child’s full name.'
    : dateOfBirth > today ? 'Date of birth cannot be in the future.'
    : dateOfBirth && enrolmentDate && enrolmentDate < dateOfBirth ? 'Enrolment date cannot be before the date of birth.' : '';

  const customRelation = guardianRelation && !(GUARDIAN_RELATIONS as readonly string[]).includes(guardianRelation) ? guardianRelation : null;

  return (
    <form noValidate className="space-y-4" onSubmit={async (event) => {
      event.preventDefault();
      setTried(true);
      if (!err) {
        await onSave({
          name: name.trim(),
          preferredName: preferredName.trim(),
          dateOfBirth,
          enrolmentDate,
          gender,
          nationalId: nationalId.trim(),
          primaryLanguage: primaryLanguage.trim(),
          diagnosis: diagnosis.trim(),
          supportLevel,
          medicalAlerts: medicalAlerts.trim(),
          intakeNotes: intakeNotes.trim(),
          guardianName: guardianName.trim(),
          guardianRelation: guardianRelation.trim(),
          guardianPhone: guardianPhone.trim(),
          emergencyContact: emergencyContact.trim(),
          school: school.trim(),
          classroom: classroom.trim(),
        });
      }
    }}>
      <FormSection title="Personal & identity" icon={UserRound}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field label="Full name" hint="Used to identify the child’s case.">
            <input aria-label={tr("Child name")} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required className={INPUT} dir="auto" />
          </Field>
          <Field label="Preferred name (optional)" hint="The name the child prefers to be called.">
            <input aria-label={tr("Preferred name")} value={preferredName} onChange={(e) => setPreferredName(e.target.value)} maxLength={80} className={INPUT} dir="auto" />
          </Field>
          <Field label="Date of birth (optional)">
            <input aria-label={tr("Date of birth")} type="date" max={today} value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className={INPUT} />
          </Field>
          <Field label="Enrolment date (optional)" hint="When the child starts attending.">
            <input aria-label={tr("Enrolment date")} type="date" min={dateOfBirth || undefined} value={enrolmentDate} onChange={(e) => setEnrolmentDate(e.target.value)} className={INPUT} />
          </Field>
          <Field label="Gender">
            <select aria-label={tr("Gender")} value={gender} onChange={(e) => setGender(e.target.value as ChildGender)} className={INPUT}>
              <option value="">{tr("Not specified")}</option>
              {(Object.keys(GENDER_LABEL) as Exclude<ChildGender, ''>[]).map((g) => (
                <option key={g} value={g}>{tr(GENDER_LABEL[g])}</option>
              ))}
            </select>
          </Field>
          <Field label="National or file ID">
            <input aria-label={tr("National or file ID")} value={nationalId} onChange={(e) => setNationalId(e.target.value)} maxLength={40} placeholder={tr("ID or case file number")} className={INPUT} dir="auto" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Primary language">
              <input aria-label={tr("Primary language")} value={primaryLanguage} onChange={(e) => setPrimaryLanguage(e.target.value)} maxLength={60} placeholder={tr("e.g. Arabic, English")} className={INPUT} dir="auto" />
            </Field>
          </div>
        </div>
      </FormSection>

      <FormSection title="Clinical & intake" icon={HeartPulse} note="Optional">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field label="Primary diagnosis or condition">
            <input aria-label={tr("Primary diagnosis or condition")} value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} maxLength={160} placeholder={tr("e.g. Autism Spectrum Disorder, Speech Delay")} className={INPUT} dir="auto" />
          </Field>
          <Field label="Support level">
            <select aria-label={tr("Support level")} value={supportLevel} onChange={(e) => setSupportLevel(e.target.value as ChildSupportLevel)} className={INPUT}>
              <option value="">{tr("Not specified")}</option>
              {(Object.keys(SUPPORT_LEVEL_LABEL) as Exclude<ChildSupportLevel, ''>[]).map((lvl) => (
                <option key={lvl} value={lvl}>{tr(SUPPORT_LEVEL_LABEL[lvl])}</option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Medical alerts & allergies">
              <input aria-label={tr("Medical alerts & allergies")} value={medicalAlerts} onChange={(e) => setMedicalAlerts(e.target.value)} maxLength={240} placeholder={tr("Allergies, seizure precautions, or sensory alerts")} className={INPUT} dir="auto" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Intake notes">
              <textarea aria-label={tr("Intake notes")} rows={3} value={intakeNotes} onChange={(e) => setIntakeNotes(e.target.value)} maxLength={1000} placeholder={tr("Communication style, triggers, or key intake background")} className={INPUT} dir="auto" />
            </Field>
          </div>
        </div>
      </FormSection>

      <FormSection title="Parent & emergency contact" icon={Phone} note="Optional">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field label="Primary guardian name">
            <input aria-label={tr("Primary guardian name")} value={guardianName} onChange={(e) => setGuardianName(e.target.value)} maxLength={80} className={INPUT} dir="auto" />
          </Field>
          <Field label="Relationship">
            <select aria-label={tr("Relationship")} value={guardianRelation} onChange={(e) => setGuardianRelation(e.target.value)} className={INPUT}>
              <option value="">{tr("Not specified")}</option>
              {customRelation && <option value={customRelation}>{customRelation}</option>}
              {GUARDIAN_RELATIONS.map((rel) => (
                <option key={rel} value={rel}>{tr(rel)}</option>
              ))}
            </select>
          </Field>
          <Field label="Guardian phone">
            <input aria-label={tr("Guardian phone")} type="tel" value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} maxLength={40} className={INPUT} />
          </Field>
          <Field label="Emergency contact">
            <input aria-label={tr("Emergency contact")} value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} maxLength={120} placeholder={tr("Secondary contact name and phone")} className={INPUT} dir="auto" />
          </Field>
        </div>
      </FormSection>

      <FormSection title="School & placement" icon={GraduationCap} note="Optional">
        <div className="space-y-3">
          {centreField}
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Field label="School or nursery">
              <input aria-label={tr("School or nursery")} value={school} onChange={(e) => setSchool(e.target.value)} maxLength={120} className={INPUT} dir="auto" />
            </Field>
            <Field label="Grade or classroom">
              <input aria-label={tr("Grade or classroom")} value={classroom} onChange={(e) => setClassroom(e.target.value)} maxLength={80} className={INPUT} dir="auto" />
            </Field>
          </div>
          {teamField}
        </div>
      </FormSection>

      <SheetFooter error={tried ? err : ''}>
        <button type="button" onClick={onCancel} className={BTN_GHOST}>{editing ? tr('Back') : tr('Cancel')}</button>
        <button type="submit" disabled={busy} className={BTN}>{editing ? tr('Save details') : tr('Add child')}</button>
      </SheetFooter>
    </form>
  );
}

export const SupportLevelPill: React.FC<{ level?: ChildSupportLevel }> = ({ level }) => {
  if (!level) return null;
  const short: Record<Exclude<ChildSupportLevel, ''>, string> = {
    level_1: 'Support level 1',
    level_2: 'Support level 2',
    level_3: 'Support level 3',
  };
  return <Pill tone={level === 'level_3' ? 'red' : level === 'level_2' ? 'amber' : 'indigo'}>{short[level]}</Pill>;
};
