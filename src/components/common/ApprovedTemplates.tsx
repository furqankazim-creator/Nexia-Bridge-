import React, { useState } from 'react';
import { ChevronRight, Copy, FileText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { tr } from '../../i18n/tr';
import { BTN_GHOST, CARD, Pill, Sheet } from '../admin/adminUi';
import type { TemplateKind } from '../../types';

const KIND: Record<TemplateKind, string> = { soap: 'SOAP note', dtt: 'DTT data sheet', bip: 'Behavior plan', task_analysis: 'Task analysis' };

/** The supervisor's approved templates, for therapists and teachers to read and copy. They cannot change them. */
export const ApprovedTemplates: React.FC = () => {
  const { templates, showNotification } = useApp();
  const [open, setOpen] = useState(false);
  const list = templates.filter((t) => t.status === 'approved').sort((a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title));

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); showNotification(tr('Template copied.')); } catch { showNotification(tr('Copy is not available here.')); }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="approved-templates"
        className="w-full rounded-[20px] bg-white dark:bg-[#1B1833] border border-[#EAE5DC] dark:border-[#2E294D] px-4 py-3 shadow-card flex items-center justify-between gap-3 text-start hover:border-[#4F46E5]/50 active:scale-[0.99] transition"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
            <FileText className="w-4.5 h-4.5" />
          </span>
          <div className="min-w-0">
            <span className="block font-heading font-bold text-sm text-[#17152B] dark:text-white truncate">{tr('Approved templates')}</span>
            <span className="block text-[11px] text-[#6B6785] dark:text-[#9D99B8] truncate">{tr('Supervisor-approved clinical templates ready to copy')}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="px-2.5 py-0.5 rounded-full bg-[#EEF2FF] dark:bg-[#272252] text-[11px] font-bold text-[#4F46E5] dark:text-[#A5B4FC] tabular-nums">{list.length}</span>
          <ChevronRight className="w-4 h-4 text-[#9D99B8] rtl:rotate-180" />
        </div>
      </button>

      {open && (
        <Sheet title="Approved templates" onClose={() => setOpen(false)}>
          {list.length === 0 && (
            <div className="text-center py-6 px-3 space-y-2.5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EEF2FF] dark:bg-[#272252] text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center">
                <FileText className="w-6 h-6" />
              </div>
              <p className="font-heading font-bold text-sm text-[#17152B] dark:text-white">{tr('No approved templates yet')}</p>
              <p className="text-xs text-[#6B6785] dark:text-[#9D99B8] max-w-xs mx-auto leading-relaxed">
                {tr('Your supervisor has not approved any template yet.')}
              </p>
            </div>
          )}
          {list.map((t) => {
            const steps = t.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
            const text = [t.body, steps].filter(Boolean).join('\n\n');
            return (
              <article key={t.id} className={`${CARD} space-y-2.5`} data-testid="approved-template">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-heading font-bold text-sm text-[#17152B] dark:text-white" dir="auto">{t.title}</h4>
                  <Pill tone="indigo">{KIND[t.kind]}</Pill>
                </div>
                <p className="text-xs text-[#5C5975] dark:text-[#B9B5D6] whitespace-pre-wrap leading-relaxed" dir="auto">{text}</p>
                <button type="button" className={`${BTN_GHOST} inline-flex items-center gap-1.5`} onClick={() => void copy(text)}>
                  <Copy className="w-3.5 h-3.5" />{tr('Copy')}
                </button>
              </article>
            );
          })}
        </Sheet>
      )}
    </>
  );
};
