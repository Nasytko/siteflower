'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ChevronIcon } from './site-icons';

const DESKTOP_QUERY = '(min-width: 768px)';

/** Footer column: always open on desktop, collapsible on phones. */
export function FooterGroup({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY);
    const sync = () => setOpen(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  return (
    <details
      className="sf-foot__group"
      open={open}
      onToggle={(event) => {
        const details = event.currentTarget;
        if (!details.open && window.matchMedia(DESKTOP_QUERY).matches) {
          details.open = true;
          return;
        }
        setOpen(details.open);
      }}
    >
      <summary className="sf-foot__title">
        {title}
        <ChevronIcon className="sf-foot__chevron" />
      </summary>
      <div className="sf-foot__body">{children}</div>
    </details>
  );
}
