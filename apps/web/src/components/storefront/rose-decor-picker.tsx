'use client';

import { useId, useState } from 'react';
import { formatPriceFromMinor } from '@bouquet-one/contracts';
import {
  ROSE_DECOR_LABELS,
  type RoseDecorChoice,
  type RoseDecorKind,
  type RoseDecorOption,
} from '@/lib/rose-decoration';

/**
 * Decoration type cards + shade palette, shared by the catalog dialog, the product page block
 * and the in-cart editor: one markup, one keyboard model, no duplicated price logic.
 *
 * Both groups are native radios on purpose — arrow keys, labelling and the single-select rule
 * come free, which a role="radio" button grid would have to re-implement by hand.
 */

const FALLBACK_ARTWORK: Record<RoseDecorKind, string> = {
  ribbon: '/decor/rose-ribbon.svg',
  wrap: '/decor/rose-packaging.svg',
};

const WHEEL_SEGMENTS = [
  '#f2ede4',
  '#e4b4be',
  '#b3324a',
  '#d8c3a5',
  '#c0b2d6',
  '#a9c6de',
  '#b6d2bc',
  '#efc4a4',
];

function artworkFor(option: RoseDecorOption): string {
  const override = option.value.illustrationUrl;
  return override && override.trim() ? override : FALLBACK_ARTWORK[option.kind];
}

/** «На выбор флориста» is drawn as a pastel wheel, never as one solid chip (§ 6). */
function ShadeSwatch({ hex }: { hex: string | null }) {
  if (hex) {
    return <span className="sf-decor__swatch" style={{ backgroundColor: hex }} aria-hidden />;
  }
  return (
    <svg className="sf-decor__swatch sf-decor__swatch--wheel" viewBox="0 0 20 20" aria-hidden>
      {WHEEL_SEGMENTS.map((color, index) => {
        const a0 = (index / WHEEL_SEGMENTS.length) * Math.PI * 2;
        const a1 = ((index + 1) / WHEEL_SEGMENTS.length) * Math.PI * 2;
        const x0 = (10 + 9 * Math.cos(a0)).toFixed(2);
        const y0 = (10 + 9 * Math.sin(a0)).toFixed(2);
        const x1 = (10 + 9 * Math.cos(a1)).toFixed(2);
        const y1 = (10 + 9 * Math.sin(a1)).toFixed(2);
        return (
          <path key={color} d={`M10 10 L${x0} ${y0} A9 9 0 0 1 ${x1} ${y1} Z`} fill={color} />
        );
      })}
      <circle cx="10" cy="10" r="3.4" fill="var(--sf-decor-surface, #fffcf8)" />
    </svg>
  );
}

function priceLabel(surchargeMinor: bigint): string {
  return surchargeMinor > 0n ? `+${formatPriceFromMinor(surchargeMinor.toString())}` : 'включено';
}

/** Past this count the palette folds behind a disclosure so the surfaces stay scroll-free. */
const COLLAPSED_SHADES = 10;

export type RoseDecorPickerProps = {
  options: RoseDecorOption[];
  value: RoseDecorChoice | null;
  /** Surcharge for the current composition — resolved by the caller's existing pricing helper. */
  surchargeOf: (option: RoseDecorOption) => bigint;
  onKind: (kind: RoseDecorKind) => void;
  onShade: (shadeId: string) => void;
};

export function RoseDecorPicker({
  options,
  value,
  surchargeOf,
  onKind,
  onShade,
}: RoseDecorPickerProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const kindGroupName = `decor-kind-${uid}`;
  const shadeGroupName = `decor-shade-${uid}`;
  const [expanded, setExpanded] = useState(false);
  const shades = value?.option.shades ?? [];
  const overflow = shades.length > COLLAPSED_SHADES;
  // A preselected shade below the fold would be invisible, so the fold expands to it.
  const selectedIdx = shades.findIndex((shade) => shade.id === value?.shade?.id);
  const showAll = !overflow || expanded || selectedIdx >= COLLAPSED_SHADES;
  const visibleShades = showAll ? shades : shades.slice(0, COLLAPSED_SHADES);

  return (
    <div className="sf-decor">
      <div className="sf-decor__kinds" role="radiogroup" aria-label="Вид оформления">
        {options.map((option) => {
          const active = value?.kind === option.kind;
          return (
            <label
              key={option.kind}
              className={`sf-decor__kind${active ? ' is-active' : ''}`}
            >
              <input
                type="radio"
                name={kindGroupName}
                value={option.kind}
                checked={active}
                onChange={() => onKind(option.kind)}
              />
              <img
                className="sf-decor__art"
                src={artworkFor(option)}
                alt=""
                width={64}
                height={75}
                draggable={false}
              />
              <span className="sf-decor__kind-name">{ROSE_DECOR_LABELS[option.kind]}</span>
              <span className="sf-decor__kind-price">{priceLabel(surchargeOf(option))}</span>
            </label>
          );
        })}
      </div>

      {value?.option.shades.length ? (
        <fieldset className="sf-decor__shades">
          <legend className="sf-decor__shades-label">Оттенок оформления</legend>
          <div
            className={`sf-decor__palette${
              overflow && showAll ? ' sf-decor__palette--overflow' : ''
            }`}
          >
            {visibleShades.map((shade) => {
              const selected = value.shade?.id === shade.id;
              return (
                <label
                  key={shade.id}
                  className={`sf-decor__shade${selected ? ' is-active' : ''}`}
                  title={shade.name}
                >
                  <input
                    type="radio"
                    name={shadeGroupName}
                    value={shade.id}
                    checked={selected}
                    onChange={() => onShade(shade.id)}
                  />
                  <ShadeSwatch hex={shade.hex} />
                  <span className="sf-decor__shade-name">{shade.name}</span>
                </label>
              );
            })}
          </div>
          {overflow && !showAll ? (
            <button type="button" className="sf-decor__expand" onClick={() => setExpanded(true)}>
              Показать все ({shades.length})
            </button>
          ) : null}
        </fieldset>
      ) : null}
    </div>
  );
}
