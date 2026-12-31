import { useState, type ReactNode } from 'react';
import { Icon } from './icons';

const KEY = 'mc-render-studio.closed';
const read = (): string[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
/** Aufklappbarer Bereich. Was zugeklappt ist, merkt sich das Programm für alle Objekte. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => !read().includes(title));
  const toggle = () => {
    setOpen(!open);
    try { localStorage.setItem(KEY, JSON.stringify([...read().filter((t) => t !== title), ...(open ? [title] : [])])); } catch { /* gilt dann nur bis zum Neuladen */ }
  };
  return (
    <div className="section">
      <h3><button aria-expanded={open} onClick={toggle}><Icon name="chevron" />{title}</button></h3>
      {open && <div className="section-body">{children}</div>}
    </div>
  );
}
