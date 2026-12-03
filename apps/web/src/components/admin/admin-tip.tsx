import type { ReactNode } from 'react';

type Props = {
  /** Short tip shown on hover / focus. Keep under ~120 characters. */
  tip: string;
  /** Accessible name when tip is long; defaults to tip. */
  label?: string;
};

/**
 * Inline «?» with CSS tooltip (see `.admin-tip` in globals.css).
 * Prefer this over long notice paragraphs for rare jargon.
 */
export function AdminTip({ tip, label }: Props) {
  return (
    <button type="button" className="admin-tip" data-tip={tip} aria-label={label ?? tip}>
      ?
    </button>
  );
}

type LabelProps = {
  children: ReactNode;
  tip: string;
};

/** Field label + tip on one line. */
export function AdminLabelWithTip({ children, tip }: LabelProps) {
  return (
    <span className="admin-label-with-tip">
      {children}
      <AdminTip tip={tip} />
    </span>
  );
}
