import React, { useState } from 'react';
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
      <button type="button" className={`${BTN_GHOST} w-full !py-3`} onClick={() => setOpen(true)} data-testid="approved-templates">{tr(`Approved templates (${list.length})`)}</button>
      {open && (
        <Sheet title="Approved templates" onClose={() => setOpen(false)}>
          {list.length === 0 && <p className="text-xs text-[#6B6785]">{tr('Your supervisor has not approved any template yet.')}</p>}
          {list.map((t) => {
            const steps = t.steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
            const text = [t.body, steps].filter(Boolean).join('\n\n');
            return (
              <article key={t.id} className={`${CARD} space-y-2`} data-testid="approved-template">
                <div className="flex items-start justify-between gap-2"><h4 className="font-heading font-bold text-sm" dir="auto">{t.title}</h4><Pill tone="indigo">{KIND[t.kind]}</Pill></div>
                <p className="text-xs whitespace-pre-wrap" dir="auto">{text}</p>
                <button type="button" className={BTN_GHOST} onClick={() => void copy(text)}>{tr('Copy')}</button>
              </article>
            );
          })}
        </Sheet>
      )}
    </>
  );
};
