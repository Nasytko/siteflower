import type { ReactNode } from 'react';
import { AdminTip } from '@/components/admin/admin-tip';

type Props = {
  title: string;
  /** Optional «?» tip next to the title for jargon / rare details. */
  tip?: string;
  lead?: ReactNode;
  actions?: ReactNode;
};

/** Shared admin page chrome: title + optional lead + primary actions on the right. */
export function AdminPageHeader({ title, tip, lead, actions }: Props) {
  return (
    <header className="admin-page-header">
      <div className="admin-page-header__text">
        <h1 className="admin-page-title">
          {title}
          {tip ? <AdminTip tip={tip} /> : null}
        </h1>
        {lead ? <div className="admin-page-lead">{lead}</div> : null}
      </div>
      {actions ? <div className="admin-page-header__actions">{actions}</div> : null}
    </header>
  );
}
