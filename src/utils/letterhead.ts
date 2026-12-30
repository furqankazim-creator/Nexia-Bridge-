import { orgLogoSrc, type PublicOrg } from '../api/client';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The clinic's logo, name and contact line at the top of a printed page (Settings → Clinic details). */
export function letterhead(org: PublicOrg, name = org.name): string {
  const logo = orgLogoSrc(org.logo);
  const contact = [org.contactAddress, org.contactPhone, org.contactEmail].filter(Boolean).map((v) => esc(v!)).join(' · ');
  return `<div style="display:flex;align-items:center;gap:14px;border-bottom:2px solid #4F46E5;padding-bottom:12px;margin-bottom:16px">`
    + (logo ? `<img src="${esc(logo)}" alt="" style="max-height:56px;max-width:160px;object-fit:contain">` : '')
    + `<div><div style="font-size:18px;font-weight:700">${esc(name)}</div>${contact ? `<div style="font-size:12px;color:#6B6785">${contact}</div>` : ''}</div></div>`;
}
