import { ROLE_TITLE } from '../../utils/threads';
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { api, getToken } from '../../api/client';
import { ChangePassword } from './ChangePassword';
import { NotificationPrefs } from './NotificationPrefs';
import { OWN_THREAD } from '../../utils/threads';
import { RoleType } from '../../types';
import {
  Settings,
  Users,
  Globe,
  Moon,
  Sun,
  Bell,
  Clock,
  ShieldCheck,
  Download,
  LogOut,
  X,
  Smartphone,
  Camera,
  Trash2,
  Loader2,
  Sparkles,
  Pencil,
  Check,
  Phone,
  Mail,
  Building2,
  GraduationCap,
  HeartPulse,
  BadgeCheck,
} from 'lucide-react';

const AVATAR_MAX_BYTES = 180_000;

/** Square center-cropped profile photo small enough to store cleanly on the account (<= 180 KB). */
async function shrinkProfilePhoto(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error('Choose a PNG, JPG or WebP image.');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That image could not be opened.'));
      i.src = url;
    });
    const crop = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.round((img.naturalWidth - crop) / 2);
    const sy = Math.round((img.naturalHeight - crop) / 2);
    for (const size of [256, 192, 144]) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas.getContext('2d')!.drawImage(img, sx, sy, crop, crop, 0, 0, size, size);
      for (const mime of ['image/webp', 'image/jpeg']) {
        const data = canvas.toDataURL(mime, 0.84);
        if (data.startsWith(`data:${mime}`) && data.length <= AVATAR_MAX_BYTES) return data;
      }
    }
    throw new Error('That photo is too large. Try a smaller image.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const SettingsModal: React.FC = () => {
  const {
    isSettingsOpen,
    setIsSettingsOpen,
    language,
    toggleLanguage,
    darkMode,
    toggleDarkMode,
    role,
    setRole,
    activeChild,
    childrenList,
    selectedChildId,
    setSelectedChildId,
    linkChildWithCode,
    logout,
    setActiveTab,
    setActiveContactId,
    showNotification,
  } = useApp();
  const { user: authUser, refreshMe } = useAuth();
  const isServerMode = !!authUser;
  const AVATAR: Record<string, string> = {
    speech: 'bg-[#EDE9FE] text-[#7C3AED]',
    ot: 'bg-[#D1FAE5] text-[#10B981]',
    behavior: 'bg-[#E0E7FF] text-[#4F46E5]',
    teacher: 'bg-[#FEF3C7] text-[#F59E0B]',
    remedial: 'bg-[#EDE9FE] text-[#7C3AED]',
    supervisor: 'bg-[#F1F5F9] text-[#334155]',
  };
  const realTeam = activeChild.assignedTeam.map((m) => ({
    id: OWN_THREAD[m.role] ?? 'contact-circle',
    name: m.name,
    role: m.title || m.role,
    initial: m.name.trim().charAt(0).toUpperCase(),
    bg: AVATAR[m.role] ?? AVATAR.supervisor,
    domains:
      ({
        speech: 'Speech & language',
        ot: 'Occupational therapy',
        behavior: 'Behavior support',
        teacher: 'Classroom',
        remedial: 'Remedial teaching',
        supervisor: 'Clinical supervision',
      } as Record<string, string>)[m.role] ?? m.role,
  }));
  const shownTeamCount = isServerMode ? realTeam.length : 5;

  const [pushEnabled, setPushEnabled] = useState(true);
  const [quietHours, setQuietHours] = useState(true);
  const [siblingCode, setSiblingCode] = useState('');
  const [linkingSibling, setLinkingSibling] = useState(false);
  const [showCloseAccount, setShowCloseAccount] = useState(false);
  const [closePassword, setClosePassword] = useState('');
  const [closingBusy, setClosingBusy] = useState(false);
  const [demoAvatar, setDemoAvatar] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const isAr = language === 'ar';

  if (!isSettingsOpen) return null;

  const activeAvatar = isServerMode ? (authUser?.avatar || '') : demoAvatar;

  const handleAvatarPick = async (file?: File) => {
    if (!file) return;
    setAvatarBusy(true);
    try {
      const dataUrl = await shrinkProfilePhoto(file);
      if (isServerMode) {
        await api('/api/me/avatar', { method: 'PATCH', token: getToken(), body: { avatar: dataUrl } });
        await refreshMe();
      } else {
        setDemoAvatar(dataUrl);
      }
      showNotification(isAr ? 'تم حفظ صورتك الشخصية بنجاح.' : 'Profile photo updated.');
    } catch (e) {
      showNotification(e instanceof Error ? e.message : (isAr ? 'تعذر حفظ الصورة.' : 'Could not update photo.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    setAvatarBusy(true);
    try {
      if (isServerMode) {
        await api('/api/me/avatar', { method: 'PATCH', token: getToken(), body: { avatar: '' } });
        await refreshMe();
      } else {
        setDemoAvatar('');
      }
      showNotification(isAr ? 'تمت إزالة الصورة الشخصية.' : 'Profile photo removed.');
    } catch (e) {
      showNotification(e instanceof Error ? e.message : (isAr ? 'تعذر إزالة الصورة.' : 'Could not remove photo.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const openEditProfile = () => {
    setEditName(authUser?.name || currentProfile.name);
    setEditPhone(authUser?.phone || '');
    setEditTitle(authUser?.title || '');
    setEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editName.trim().length < 2) {
      showNotification(isAr ? 'أدخل اسماً من حرفين على الأقل.' : 'Enter a name with at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      if (isServerMode) {
        await api('/api/me/profile', {
          method: 'PATCH',
          token: getToken(),
          body: { name: editName.trim(), phone: editPhone.trim(), title: editTitle.trim() },
        });
        await refreshMe();
      }
      setEditingProfile(false);
      showNotification(isAr ? 'تم تحديث بيانات ملفك الشخصي.' : 'Profile details saved.');
    } catch (err) {
      showNotification(err instanceof Error ? err.message : (isAr ? 'تعذر حفظ التعديلات.' : 'Could not save profile changes.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExportData = async () => {
    if (isServerMode) {
      try {
        const data = await api('/api/me/export', { token: getToken() });
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'nexia-my-data.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showNotification(isAr ? 'تم تنزيل ملف بياناتك.' : 'Your data file was downloaded.');
      } catch {
        showNotification(isAr ? 'تعذر تصدير البيانات. تحقق من الاتصال.' : 'Could not export your data. Check your connection.');
      }
      return;
    }
    showNotification(
      isAr
        ? 'تم تصدير ملف بيانات الطفل المشفرة بنجاح (JSON/PDF)'
        : "Exported child's encrypted clinical & school record (Saudi PDPL compliant)"
    );
  };

  const roleProfiles: Record<
    RoleType,
    { name: string; title: string; email: string; avatar: string; bg: string; text: string; detail: string }
  > = {
    parent: { name: 'Sarah Alharbi', title: 'Mother / Primary Guardian', email: 'sarah.alharbi@riyadh.edu.sa', avatar: 'S', bg: 'bg-[#FFE4DF]', text: 'text-[#FF6B57]', detail: `Custody & Legal Consent: ${activeChild.name}` },
    speech: { name: 'Dr. Sarah Alharbi', title: 'Speech-Language Pathologist (SLP)', email: 'dr.sarah.slp@nexiabridge.sa', avatar: 'س', bg: 'bg-[#EDE9FE]', text: 'text-[#7C3AED]', detail: 'Clinical Lic. #SLP-9482 • Pediatric Speech Dept.' },
    ot: { name: 'Reem Al-Ahmad', title: 'Occupational Therapist (OT)', email: 'reem.ot@nexiabridge.sa', avatar: 'ر', bg: 'bg-[#D1FAE5]', text: 'text-[#10B981]', detail: 'Clinical Lic. #OT-3841 • Sensory & ADL Rehabilitation' },
    behavior: { name: 'Dr. Tareq Hassan', title: 'Board Certified Behavior Analyst (BCBA)', email: 'tareq.bcba@nexiabridge.sa', avatar: 'ط', bg: 'bg-[#E0E7FF]', text: 'text-[#4F46E5]', detail: 'Cert. #BACB-1192 • Functional Behavior Clinic' },
    remedial: { name: 'Mr. Omar Khaled', title: 'Remedial & Special Education Specialist', email: 'omar.remedial@nexiabridge.sa', avatar: 'ع', bg: 'bg-[#EDE9FE]', text: 'text-[#7C3AED]', detail: 'Lic. #SE-5541 • Reading & Math Intervention' },
    teacher: { name: 'Ms. Layla Fahad', title: 'Inclusive Classroom Teacher', email: 'layla.teacher@riyadh.edu.sa', avatar: 'ل', bg: 'bg-[#FEF3C7]', text: 'text-[#F59E0B]', detail: 'Grade 1 • Inclusive Elementary School #42' },
    supervisor: { name: 'Dr. Rebecca Hall', title: 'Clinical Director & Supervisor (BCBA-D)', email: 'rebecca.director@nexiabridge.sa', avatar: 'R', bg: 'bg-[#F1F5F9]', text: 'text-[#334155]', detail: 'Multidisciplinary Governance & Mastery Review' },
    admin: { name: 'System Administrator', title: 'Clinic Operations & PDPL Officer', email: 'admin@nexiabridge.sa', avatar: 'A', bg: 'bg-[#E2E8F0]', text: 'text-[#0F172A]', detail: 'Nexia Bridge Healthcare Center • Riyadh HQ' },
  };
  const demoProfile = role ? roleProfiles[role] : roleProfiles.parent;
  const currentProfile = authUser
    ? {
        ...demoProfile,
        name: authUser.name,
        email: authUser.email,
        avatar: authUser.name.trim().charAt(0).toUpperCase() || '?',
        title: authUser.title || ROLE_TITLE[authUser.role]?.en || (authUser.role === 'admin' ? 'Administrator' : 'Parent'),
        detail: [authUser.centerName, authUser.phone].filter(Boolean).join(' · ') || (authUser.role === 'parent' ? `Parent of ${activeChild.name}` : 'Nexia Bridge'),
      }
    : demoProfile;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-[#141129]/60 backdrop-blur-[2px] flex items-end md:items-center justify-center md:p-4"
      onClick={() => setIsSettingsOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'الإعدادات والملف الشخصي' : 'Settings & Preferences'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#FAF8F5] dark:bg-[#17142C] border border-[#EAE5DC] dark:border-[#2E294D] rounded-t-[28px] md:rounded-[28px] max-w-md w-full max-h-[90dvh] flex flex-col shadow-float overflow-hidden animate-in fade-in zoom-in-95"
      >
        {/* Mobile Drag Handle */}
        <div className="md:hidden pt-2.5 pb-0.5 flex justify-center bg-white dark:bg-[#1B1833]">
          <span className="w-10 h-1 rounded-full bg-[#D9D3C7] dark:bg-[#3A355B]" />
        </div>

        {/* Sticky Header */}
        <div className="px-5 py-3.5 bg-white dark:bg-[#1B1833] border-b border-[#EFECE6] dark:border-[#2E294D] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] flex items-center justify-center text-[#4F46E5] dark:text-[#A5B4FC] shrink-0">
              <Settings className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-heading font-extrabold text-base text-[#17152B] dark:text-white truncate">
                {isAr ? 'الإعدادات والملف الشخصي' : 'Settings & Profile'}
              </h3>
              <p className="text-[11px] text-[#6B6785] dark:text-[#9D99B8] truncate">
                {isAr ? 'الصورة الشخصية، التفضيلات والخصوصية' : 'Profile photo, preferences & privacy'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(false)}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-9 h-9 rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#E0E7FF] flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {/* Indigo Gradient Profile Hero Card with Photo Upload */}
          <div className="relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#4F46E5] via-[#4338CA] to-[#312E81] text-white p-4 sm:p-5 shadow-md">
            <div className="absolute -top-10 -end-10 w-32 h-32 rounded-full bg-white/10 blur-2xl pointer-events-none" />
            <div className="relative flex items-center gap-3.5">
              {/* Interactive Avatar with Camera Badge */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => fileRef.current?.click()}
                  aria-label={isAr ? 'تغيير الصورة الشخصية' : 'Change profile photo'}
                  className="relative w-16 h-16 rounded-full overflow-hidden ring-2 ring-white/40 bg-white/15 backdrop-blur-xs flex items-center justify-center text-white font-heading font-extrabold text-xl shadow-md hover:ring-white transition active:scale-95"
                >
                  {activeAvatar ? (
                    <img src={activeAvatar} alt={currentProfile.name} data-testid="settings-avatar-img" className="w-full h-full object-cover" />
                  ) : (
                    <span>{currentProfile.avatar}</span>
                  )}
                  {avatarBusy && (
                    <span className="absolute inset-0 bg-black/45 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-white" />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => fileRef.current?.click()}
                  aria-label={isAr ? 'رفع صورة' : 'Upload photo'}
                  className="absolute -bottom-0.5 -end-0.5 w-6 h-6 rounded-full bg-white text-[#4F46E5] shadow-md flex items-center justify-center hover:scale-105 transition"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  data-testid="settings-avatar-input"
                  hidden
                  onChange={(e) => {
                    void handleAvatarPick(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="font-heading font-extrabold text-[15px] text-white truncate">
                    {currentProfile.name}
                  </h4>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/15 text-indigo-50 backdrop-blur-xs shrink-0">
                    {currentProfile.title.split(' ')[0]}
                  </span>
                </div>
                <p className="text-[11px] text-indigo-100/90 truncate mt-0.5">{currentProfile.email}</p>
                <p className="text-[10.5px] text-emerald-200 font-semibold mt-1 truncate flex items-center gap-1">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span className="truncate">{currentProfile.detail}</span>
                </p>
              </div>
            </div>

            {/* Quick Photo & Profile Edit Action Pills */}
            <div className="relative flex flex-wrap items-center gap-2 mt-3.5 pt-3 border-t border-white/15">
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => fileRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white text-[#4338CA] text-[11px] font-bold shadow-xs hover:bg-indigo-50 active:scale-95 transition inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{activeAvatar ? (isAr ? 'تغيير الصورة' : 'Change photo') : (isAr ? 'إضافة صورة' : 'Add photo')}</span>
              </button>
              <button
                type="button"
                onClick={() => (editingProfile ? setEditingProfile(false) : openEditProfile())}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold transition inline-flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{editingProfile ? (isAr ? 'إغلاق التعديل' : 'Close edit') : (isAr ? 'تعديل البيانات' : 'Edit details')}</span>
              </button>
              {activeAvatar && (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={handleAvatarRemove}
                  className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-rose-500/80 text-white text-[11px] font-bold transition inline-flex items-center gap-1 disabled:opacity-60 ms-auto"
                  title={isAr ? 'إزالة الصورة' : 'Remove photo'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Inline Editable Profile Form */}
          {editingProfile && (
            <form
              onSubmit={handleSaveProfile}
              className="p-4 rounded-[20px] bg-white dark:bg-[#1B1833] border border-[#4F46E5]/40 shadow-card space-y-3 animate-in fade-in"
            >
              <div className="flex items-center justify-between">
                <h5 className="font-heading font-bold text-xs text-[#17152B] dark:text-white">
                  {isAr ? 'تعديل بيانات الحساب' : 'Edit Your Account Details'}
                </h5>
                <span className="text-[10px] font-semibold text-[#4F46E5] dark:text-[#A5B4FC]">
                  {isAr ? 'يُحفظ مباشرة' : 'Saves to account'}
                </span>
              </div>
              <div className="space-y-2.5">
                <label className="block">
                  <span className="text-[11px] font-bold text-[#5C5975] dark:text-[#B9B5D6] block mb-1">
                    {isAr ? 'الاسم الكامل' : 'Full Name'}
                  </span>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder={isAr ? 'الاسم الكامل' : 'Your full name'}
                    maxLength={80}
                    className="w-full px-3 py-2 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-xs font-semibold text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-bold text-[#5C5975] dark:text-[#B9B5D6] block mb-1">
                      {role === 'parent' ? (isAr ? 'صلة القرابة' : 'Relation') : (isAr ? 'المسمى الوظيفي' : 'Title / Role')}
                    </span>
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder={role === 'parent' ? 'e.g. Father / Mother' : 'e.g. Classroom Teacher'}
                      maxLength={80}
                      className="w-full px-3 py-2 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-xs font-semibold text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-bold text-[#5C5975] dark:text-[#B9B5D6] block mb-1">
                      {isAr ? 'رقم الجوال' : 'Phone Number'}
                    </span>
                    <input
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="e.g. +966 5x xxx xxxx"
                      maxLength={30}
                      className="w-full px-3 py-2 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-xs font-semibold text-[#17152B] dark:text-white outline-none focus:border-[#4F46E5]"
                    />
                  </label>
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="flex-1 py-2 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] text-xs font-bold text-[#5C5975] dark:text-gray-300"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingProfile || editName.trim().length < 2}
                  className="flex-1 py-2 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {savingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{isAr ? 'حفظ التغييرات' : 'Save changes'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Full Account & Active Child Details Summary */}
          <div className="space-y-2">
            <h5 className="font-bold uppercase tracking-wider text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] px-1">
              {isAr ? 'تفاصيل الحساب والطفل' : 'Full Account & Child Details'}
            </h5>
            <div className="rounded-[20px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] p-3.5 shadow-card space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF8F5] dark:bg-[#231F3D] min-w-0">
                  <Mail className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9.5px] text-[#6B6785] block">{isAr ? 'البريد الإلكتروني' : 'Email'}</span>
                    <span className="font-semibold text-[#17152B] dark:text-white truncate block">{currentProfile.email}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF8F5] dark:bg-[#231F3D] min-w-0">
                  <Phone className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9.5px] text-[#6B6785] block">{isAr ? 'رقم التواصل' : 'Phone'}</span>
                    <span className="font-semibold text-[#17152B] dark:text-white truncate block">
                      {authUser?.phone || (isAr ? 'غير مضاف' : 'Not added')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF8F5] dark:bg-[#231F3D] min-w-0">
                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9.5px] text-[#6B6785] block">{isAr ? 'الصفة / الدور' : 'Role & Title'}</span>
                    <span className="font-semibold text-[#17152B] dark:text-white truncate block">{currentProfile.title}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF8F5] dark:bg-[#231F3D] min-w-0">
                  <Building2 className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[9.5px] text-[#6B6785] block">{isAr ? 'المركز / الجهة' : 'Organisation'}</span>
                    <span className="font-semibold text-[#17152B] dark:text-white truncate block">
                      {authUser?.centerName || 'Hope Bridge Digital'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Active Child Details Row */}
              <div className="pt-2.5 border-t border-[#EFECE6] dark:border-[#2E294D] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold text-[#4F46E5] dark:text-[#A5B4FC] flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span>{isAr ? 'ملف الطفل النشط' : 'Active Child Profile'}</span>
                  </span>
                  {activeChild.age !== undefined && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC]">
                      {activeChild.age} {isAr ? 'سنوات' : 'yrs'}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-[#17152B] dark:text-white">{activeChild.name}</p>
                <div className="flex flex-wrap gap-1.5 text-[10.5px] text-[#5C5975] dark:text-[#B9B5D6]">
                  {activeChild.school && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE6] dark:border-[#2E294D]">
                      {activeChild.school}{activeChild.classroom ? ` · ${activeChild.classroom}` : ''}
                    </span>
                  )}
                  {activeChild.diagnosis && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EFECE6] dark:border-[#2E294D]">
                      {activeChild.diagnosis}
                    </span>
                  )}
                </div>
                {activeChild.medicalAlerts && (
                  <p className="text-[10.5px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5">
                    <HeartPulse className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span className="truncate">{activeChild.medicalAlerts}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Preferences Group */}
          <div className="space-y-2">
            <h5 className="font-bold uppercase tracking-wider text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] px-1">
              {isAr ? 'التفضيلات العامة' : 'App Preferences'}
            </h5>

            <div className="rounded-[20px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] divide-y divide-[#EFECE6] dark:divide-[#2E294D] shadow-card overflow-hidden">
              {/* Language */}
              <div className="p-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </span>
                  <span className="font-bold text-[#17152B] dark:text-white truncate">
                    {isAr ? 'لغة التطبيق' : 'Application Language'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={toggleLanguage}
                  className="px-3 py-1.5 rounded-xl bg-[#EEF2FF] dark:bg-[#272252] text-xs font-bold text-[#4F46E5] dark:text-[#A5B4FC] hover:bg-[#E0E7FF] transition shrink-0"
                >
                  {language === 'en' ? 'العربية (RTL)' : 'English (LTR)'}
                </button>
              </div>

              {/* Theme */}
              <div className="p-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-500 flex items-center justify-center shrink-0">
                    {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                  </span>
                  <span className="font-bold text-[#17152B] dark:text-white truncate">
                    {isAr ? 'المظهر (ليلي / نهاري)' : 'Dark / Light Theme'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] dark:bg-[#231F3D] border border-[#EAE5DC] dark:border-[#2E294D] text-xs font-bold text-[#17152B] dark:text-white hover:border-[#4F46E5]/50 transition shrink-0"
                >
                  {darkMode ? '🌙 Dark' : '☀️ Light'}
                </button>
              </div>

              {/* Push Notifications & Quiet Hours (Demo only; server mode renders live NotificationPrefs below) */}
              {!isServerMode && (
                <>
                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Bell className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <span className="font-bold text-[#17152B] dark:text-white block truncate">
                          {isAr ? 'الإشعارات الفورية' : 'Push Notifications'}
                        </span>
                        <span className="text-[10px] text-[#6B6785] block truncate">
                          {isAr ? 'تنبيهات عند إتمام الأهداف' : 'Alerts on goal mastery and messages'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPushEnabled(!pushEnabled)}
                      className={`w-11 h-6 rounded-full transition p-1 flex items-center shrink-0 ${
                        pushEnabled ? 'bg-[#4F46E5] justify-end' : 'bg-gray-300 dark:bg-gray-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </button>
                  </div>

                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-500 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <span className="font-bold text-[#17152B] dark:text-white block truncate">
                          {isAr ? 'ساعات الهدوء' : 'Quiet Hours (9 PM - 7 AM)'}
                        </span>
                        <span className="text-[10px] text-[#6B6785] block truncate">
                          {isAr ? 'كتم الإشعارات غير الطارئة ليلاً' : 'Mute non-urgent notifications at night'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setQuietHours(!quietHours)}
                      className={`w-11 h-6 rounded-full transition p-1 flex items-center shrink-0 ${
                        quietHours ? 'bg-[#4F46E5] justify-end' : 'bg-gray-300 dark:bg-gray-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </button>
                  </div>
                </>
              )}
            </div>

            {isServerMode && <NotificationPrefs isAr={isAr} />}
          </div>

          {/* Parent: Linked Children & Link Sibling by Family Code */}
          {role === 'parent' && (
            <div className="space-y-2" data-testid="settings-parent-children">
              <h5 className="font-bold uppercase tracking-wider text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] px-1">
                {isAr ? 'الأطفال المرتبطون بحسابك' : 'Your Linked Children'}
              </h5>
              <div className="p-3.5 rounded-[20px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] shadow-card space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {childrenList.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedChildId(c.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                        selectedChildId === c.id
                          ? 'bg-[#4F46E5] text-white border-[#4F46E5] shadow-xs'
                          : 'bg-[#FAF8F5] dark:bg-[#231F3D] text-[#17152B] dark:text-gray-200 border-[#EAE5DC] dark:border-[#2E294D]'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
                <form
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setLinkingSibling(true);
                    try {
                      await linkChildWithCode(siblingCode);
                      setSiblingCode('');
                    } catch (err) {
                      showNotification(err instanceof Error ? err.message : 'Invalid code.');
                    } finally {
                      setLinkingSibling(false);
                    }
                  }}
                >
                  <input
                    aria-label={isAr ? 'رمز الأسرة لطفل آخر' : 'Family code for another child'}
                    value={siblingCode}
                    onChange={(e) => setSiblingCode(e.target.value.toUpperCase())}
                    placeholder={isAr ? 'أدخل رمز الأسرة لربط طفل آخر' : 'Enter Family Code to link another child'}
                    maxLength={16}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] bg-[#FAF8F5] dark:bg-[#231F3D] text-xs font-mono tracking-wider outline-none focus:border-[#4F46E5]"
                  />
                  <button
                    type="submit"
                    disabled={linkingSibling || !siblingCode.trim()}
                    className="px-3.5 py-2 rounded-xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold disabled:opacity-50 shrink-0 transition"
                  >
                    {isAr ? 'ربط' : 'Link'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Care Team Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h5 className="font-bold uppercase tracking-wider text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#4F46E5]" />
                <span>
                  {isAr
                    ? `فريق رعاية ${activeChild.name} (${shownTeamCount} مختصين)`
                    : `${activeChild.name}'s Care Team (${shownTeamCount} ${shownTeamCount === 1 ? 'Specialist' : 'Specialists'})`}
                </span>
              </h5>
              {!isServerMode && (
                <button
                  type="button"
                  onClick={() => showNotification(isAr ? 'تم فتح نموذج دعوة ممارس صحي جديد' : 'Invite new practitioner link generated')}
                  className="text-[11px] font-bold text-[#4F46E5] dark:text-[#A5B4FC] hover:underline"
                >
                  + {isAr ? 'دعوة مختص' : 'Invite Specialist'}
                </button>
              )}
            </div>

            {isServerMode && realTeam.length === 0 && (
              <p className="text-[11px] text-[#6B6785] px-1">
                {isAr ? 'لم يُعيَّن مختصون بعد. يضيفهم مدير النظام.' : 'No specialists assigned yet. Your administrator adds them.'}
              </p>
            )}
            <div className="space-y-2">
              {(isServerMode
                ? realTeam
                : [
                    { id: 'contact-slp', name: 'Dr. Sarah Alharbi (Lead SLP)', role: 'Speech-Language Pathologist', initial: 'س', bg: 'bg-[#EDE9FE] text-[#7C3AED]', domains: 'Speech & Communication, Attention' },
                    { id: 'contact-ot', name: 'Reem Al-Ahmad (OT Specialist)', role: 'Occupational Therapist', initial: 'ر', bg: 'bg-[#D1FAE5] text-[#10B981]', domains: 'Fine Motor, Dressing & ADL' },
                    { id: 'contact-bcba', name: 'Dr. Tareq Hassan (BCBA)', role: 'Board Certified Behavior Analyst', initial: 'ط', bg: 'bg-[#E0E7FF] text-[#4F46E5]', domains: 'Functional Behavior, Requesting' },
                    { id: 'contact-teacher', name: 'Ms. Layla Fahad (Special Educator)', role: 'Inclusive Classroom Teacher', initial: 'ل', bg: 'bg-[#FEF3C7] text-[#F59E0B]', domains: 'Classroom Inclusion, Science' },
                    { id: 'contact-circle', name: 'Dr. Rebecca Hall', role: 'Clinical Director & Supervisor', initial: 'R', bg: 'bg-[#F1F5F9] text-[#334155]', domains: 'Mastery Approval & Governance' },
                  ]
              ).map((specialist) => (
                <div
                  key={specialist.id}
                  className="p-3.5 rounded-[20px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] space-y-2 shadow-card"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-9 h-9 rounded-2xl ${specialist.bg} font-bold text-sm flex items-center justify-center shrink-0`}>
                        {specialist.initial}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-heading font-bold text-xs sm:text-sm text-[#17152B] dark:text-white leading-tight truncate">
                          {specialist.name}
                        </h4>
                        <p className="text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] truncate">{specialist.role}</p>
                      </div>
                    </div>

                    <span className="text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full shrink-0">
                      Verified
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#EFECE6] dark:border-[#2E294D] text-[10.5px] gap-2">
                    <span className="text-[#6B6785] dark:text-[#9D99B8] truncate">
                      {isServerMode ? specialist.domains : `Access: ${specialist.domains}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSettingsOpen(false);
                        setActiveTab('Messages');
                        setActiveContactId(specialist.id);
                      }}
                      className="px-3 py-1 rounded-xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] font-bold hover:bg-[#E0E7FF] transition shrink-0"
                    >
                      {isAr ? 'رسالة' : 'Message'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Security & Password */}
          {isServerMode && (
            <div className="space-y-2">
              <h5 className="font-bold uppercase tracking-wider text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] px-1">
                {isAr ? 'أمان الحساب' : 'Account Security'}
              </h5>
              <ChangePassword isAr={isAr} />
            </div>
          )}

          {/* Privacy & Compliance Section */}
          <div className="space-y-2">
            <h5 className="font-bold uppercase tracking-wider text-[10.5px] text-[#6B6785] dark:text-[#9D99B8] px-1">
              {isAr ? 'الخصوصية والأمان (نظام حماية البيانات السعودي)' : 'Saudi PDPL Privacy & Data'}
            </h5>

            <div className="p-3.5 rounded-[20px] bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-emerald-900 dark:text-emerald-200 truncate">PDPL Certified Vault</p>
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-300 truncate">
                    Consent ledger active & immutable
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportData}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shadow-xs shrink-0 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير' : 'Export'}</span>
              </button>
            </div>
          </div>

          {/* Sign Out / Close Parent Account */}
          <div className="pt-1 space-y-2.5">
            <button
              type="button"
              onClick={() => {
                if (isServerMode) logout();
                else setRole(null);
                setIsSettingsOpen(false);
              }}
              className="w-full py-3 px-4 rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-[#1B1833] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-bold flex items-center justify-center gap-2 transition"
            >
              {isServerMode ? <LogOut className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
              <span>
                {isServerMode
                  ? isAr
                    ? 'تسجيل الخروج'
                    : 'Sign Out'
                  : isAr
                  ? 'الرجوع إلى شاشة البداية'
                  : 'Return to Launch Screen'}
              </span>
            </button>

            {isServerMode && role === 'parent' && (
              <div>
                {!showCloseAccount ? (
                  <button
                    type="button"
                    data-testid="open-close-account"
                    onClick={() => setShowCloseAccount(true)}
                    className="w-full py-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    {isAr ? 'إغلاق حسابي نهائياً (نظام حماية البيانات)' : 'Close my parent account permanently'}
                  </button>
                ) : (
                  <form
                    className="p-3.5 rounded-[20px] border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 space-y-2.5"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setClosingBusy(true);
                      try {
                        await api('/api/me', { method: 'DELETE', token: getToken(), body: { password: closePassword } });
                        setIsSettingsOpen(false);
                        logout();
                      } catch (err) {
                        showNotification(err instanceof Error ? err.message : isAr ? 'كلمة المرور غير صحيحة.' : 'Could not close account.');
                      } finally {
                        setClosingBusy(false);
                      }
                    }}
                  >
                    <p className="text-[11px] text-rose-900 dark:text-rose-200 leading-relaxed">
                      {isAr
                        ? 'سيتم حذف حساب الدخول الخاص بك فقط؛ يبقى السجل العلاجي لطفلك محفوظاً لدى المركز. أدخل كلمة المرور للتأكيد:'
                        : 'Your login will be removed; your child’s clinical record remains safely with the centre. Enter your password to confirm:'}
                    </p>
                    <input
                      type="password"
                      aria-label={isAr ? 'تأكيد كلمة المرور' : 'Confirm password'}
                      value={closePassword}
                      onChange={(e) => setClosePassword(e.target.value)}
                      placeholder={isAr ? 'كلمة المرور الحالية' : 'Current password'}
                      className="w-full px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-[#1B1833] text-xs outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowCloseAccount(false);
                          setClosePassword('');
                        }}
                        className="flex-1 py-2 rounded-xl border border-[#EAE5DC] dark:border-[#2E294D] bg-white dark:bg-[#1B1833] text-xs font-bold"
                      >
                        {isAr ? 'إلغاء' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        disabled={closingBusy || !closePassword}
                        className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50"
                      >
                        {isAr ? 'تأكيد الإغلاق' : 'Close account'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="p-3.5 bg-white dark:bg-[#1B1833] border-t border-[#EFECE6] dark:border-[#2E294D] pb-[calc(0.875rem+env(safe-area-inset-bottom))] shrink-0">
          <button
            type="button"
            onClick={() => setIsSettingsOpen(false)}
            className="w-full py-3 rounded-2xl bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-bold shadow-xs transition"
          >
            {isAr ? 'تم وحفظ' : 'Done'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
