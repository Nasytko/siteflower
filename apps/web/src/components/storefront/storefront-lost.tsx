import { useId, type ReactNode } from 'react';
import Link from 'next/link';
import { buildSmartPrimaryNav } from '@/lib/smart-nav';

/**
 * One scene for the two dead ends of the storefront: an empty shelf and a lost page.
 *
 * The centrepiece swaps (empty hand-tied cone vs. the «0» of 404 drawn as a turned vase mouth),
 * everything else — drifting petals, badge, headline, way out — is shared, so both screens read
 * as the same joke instead of two unrelated stubs. Motion is CSS only and off under
 * prefers-reduced-motion; no images, so nothing to preload on a page that is already a miss.
 */

type Props = {
  /** «vase» for an empty catalog shelf, «code» for a 404. */
  mark?: 'vase' | 'code';
  /** Small pill above the scene — the dry one-liner that sets the tone. */
  badge: string;
  kicker: string;
  title: string;
  text: string;
  /** 1 on a page whose only heading this is (404), 2 inside a catalog page. */
  headingLevel?: 1 | 2;
  actions?: ReactNode;
  railLabel?: string;
  railAria?: string;
  /** The shelf that just came up empty must not be offered again. */
  excludeHref?: string | null;
  /** Embedded in a block that already has a page around it: no way-out rail, tighter stage. */
  compact?: boolean;
};

const RAIL_LIMIT = 4;
const DEFAULT_RAIL_LABEL = 'Загляните туда, где уже собрано:';

/** Picks a line so a repeat visit does not read like a server error. */
export function pickHeadline(lines: readonly [string, ...string[]]): string {
  return lines[Math.floor(Math.random() * lines.length)] ?? lines[0];
}

function VaseMark() {
  return (
    <svg className="sf-lost__vase" viewBox="0 0 200 168">
      <path className="sf-lost__shelf" d="M16 152h168" strokeDasharray="3 11" strokeLinecap="round" />
      <g className="sf-lost__green">
        <path d="M100 122C92 98 84 80 74 60" />
        <path d="M100 122c9-24 17-40 27-58" />
        <path d="M100 126c-2-22-3-42-1-64" />
      </g>
      <g className="sf-lost__leaf">
        <ellipse cx="80" cy="72" rx="7.2" ry="3.4" transform="rotate(-38 80 72)" />
        <ellipse cx="122" cy="68" rx="7.2" ry="3.4" transform="rotate(34 122 68)" />
        <ellipse cx="99" cy="50" rx="6" ry="3.2" />
      </g>
      <path
        className="sf-lost__cone"
        d="M62 74q38 16 76 0l-24 74q-14 7-28 0z"
        strokeLinejoin="round"
      />
      <path className="sf-lost__cone-shade" d="M62 74q38 16 76 0l-5 17q-33 13-66 0z" />
      <g className="sf-lost__ribbon">
        <path d="M100 116c-11-11-25-8-22 3 2 9 14 8 22-3z" />
        <path d="M100 116c11-11 25-8 22 3-2 9-14 8-22-3z" />
        <path d="M99 118c-5 9-9 16-15 22 9-2 15-9 18-20z" />
        <path d="M101 118c5 9 9 16 15 22-9-2-15-9-18-20z" />
      </g>
      <circle className="sf-lost__knot" cx="100" cy="117" r="4.4" />
    </svg>
  );
}

function CodeMark() {
  return (
    <span className="sf-lost__code">
      <span>4</span>
      <svg className="sf-lost__ring" viewBox="0 0 120 120">
        <circle
          className="sf-lost__ring-line"
          cx="60"
          cy="60"
          r="42"
          strokeDasharray="4 15"
          strokeLinecap="round"
        />
        <path className="sf-lost__ring-stem" d="M60 94C58 70 62 50 70 34" />
        <ellipse
          className="sf-lost__ring-leaf"
          cx="76"
          cy="36"
          rx="9"
          ry="4.4"
          transform="rotate(-30 76 36)"
        />
      </svg>
      <span>4</span>
    </span>
  );
}

export function StorefrontLost({
  mark = 'vase',
  badge,
  kicker,
  title,
  text,
  headingLevel = 2,
  actions,
  railLabel = DEFAULT_RAIL_LABEL,
  railAria = 'Подборки, где товары есть',
  excludeHref = null,
  compact = false,
}: Props) {
  const headingId = useId();
  // «Акции» is a landing, not a stocked shelf, and nothing here proves it has live promos.
  // A compact scene sits inside a page that already has its own way out, so it carries no rail.
  const rail = compact
    ? []
    : buildSmartPrimaryNav()
        .filter((item) => item.id !== 'akcii' && item.href !== excludeHref)
        .slice(0, RAIL_LIMIT);

  return (
    <section
      className={`sf-lost sf-lost--${mark}${compact ? ' sf-lost--compact' : ''}`}
      aria-labelledby={headingId}
    >
      <div className="sf-lost__stage" aria-hidden>
        <span className="sf-lost__halo" />
        <span className="sf-lost__badge">{badge}</span>
        <span className="sf-lost__petal sf-lost__petal--a" />
        <span className="sf-lost__petal sf-lost__petal--b" />
        <span className="sf-lost__petal sf-lost__petal--c" />
        <span className="sf-lost__petal sf-lost__petal--d" />
        {mark === 'code' ? <CodeMark /> : <VaseMark />}
      </div>

      <p className="sf-lost__kicker">{kicker}</p>
      {headingLevel === 1 ? (
        <h1 id={headingId} className="sf-lost__title">
          {title}
        </h1>
      ) : (
        <h2 id={headingId} className="sf-lost__title">
          {title}
        </h2>
      )}
      <p className="sf-lost__text">{text}</p>

      {actions ? <div className="sf-lost__actions">{actions}</div> : null}

      {rail.length > 0 ? (
        <nav className="sf-lost__rail" aria-label={railAria}>
          <span className="sf-lost__rail-label">{railLabel}</span>
          {rail.map((item) => (
            <Link key={item.id} href={item.href} className="sf-lost__chip">
              {item.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </section>
  );
}
