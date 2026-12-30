import React from 'react';

/**
 * Message text as WhatsApp shows it: web links, emails and phone numbers can be tapped,
 * *bold*, _italic_ and ~struck~ words are styled, and the words being searched for are marked.
 */

const LINK = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]|www\.[^\s<]+[^\s<.,;:!?)\]'"]|[\w.+-]+@[\w-]+\.[\w.-]+[a-z]|\+\d{1,3}[\s-]?\d[\d\s-]{6,}\d|\b0\d{9}\b)/gi;
const STYLE = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;

export const findLinks = (text: string): string[] => (text.match(LINK) ?? []).filter((l) => !/^[+\d]/.test(l));

const hrefOf = (l: string) => {
  if (/^https?:\/\//i.test(l)) return l;
  if (/^www\./i.test(l)) return `https://${l}`;
  if (l.includes('@')) return `mailto:${l}`;
  return `tel:${l.replace(/[\s-]/g, '')}`;
};

const mark = (text: string, query: string, key: string): React.ReactNode => {
  if (!query) return text;
  const q = query.toLowerCase();
  const out: React.ReactNode[] = [];
  let i = 0;
  const low = text.toLowerCase();
  for (let at = low.indexOf(q); at >= 0; at = low.indexOf(q, i)) {
    if (at > i) out.push(text.slice(i, at));
    out.push(<mark key={`${key}-${at}`} className="bg-[#FFE16B] dark:bg-[#B8941F] text-inherit rounded-sm px-0.5">{text.slice(at, at + q.length)}</mark>);
    i = at + q.length;
  }
  if (i < text.length) out.push(text.slice(i));
  return out;
};

const styled = (text: string, query: string, key: string): React.ReactNode[] =>
  text.split(STYLE).map((part, i) => {
    const k = `${key}-${i}`;
    if (part.length > 2 && part[0] === '*' && part.endsWith('*')) return <strong key={k}>{mark(part.slice(1, -1), query, k)}</strong>;
    if (part.length > 2 && part[0] === '_' && part.endsWith('_')) return <em key={k}>{mark(part.slice(1, -1), query, k)}</em>;
    if (part.length > 2 && part[0] === '~' && part.endsWith('~')) return <s key={k}>{mark(part.slice(1, -1), query, k)}</s>;
    return <React.Fragment key={k}>{mark(part, query, k)}</React.Fragment>;
  });

export const RichText: React.FC<{ text: string; query?: string }> = ({ text, query = '' }) => {
  const parts = text.split(LINK);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={hrefOf(p)} target={/^(mailto|tel):/.test(hrefOf(p)) ? undefined : '_blank'} rel="noopener noreferrer" className="text-[#027EB5] dark:text-[#53BDEB] underline underline-offset-2 break-all" onClick={(e) => e.stopPropagation()} data-testid="chat-link">
            {mark(p, query, `l${i}`)}
          </a>
        ) : (
          <React.Fragment key={i}>{styled(p, query, `t${i}`)}</React.Fragment>
        )
      )}
    </>
  );
};
