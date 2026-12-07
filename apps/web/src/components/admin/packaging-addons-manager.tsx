'use client';

import { useMemo, useState } from 'react';
import {
  FLORIST_CHOICE_SHADE_NAME,
  PACKAGING_ADDON_KIND_LABELS,
  PACKAGING_ADDON_KINDS,
  isDecorationAddonKind,
  normalizeShadeHex,
  type PackagingAddonDto,
  type PackagingAddonKind,
  type PackagingAddonPricingMode,
} from '@bouquet-one/contracts';
import { ImagePicker } from '@/components/admin/image-picker';
import { AdminLabelWithTip } from '@/components/admin/admin-tip';
import {
  adminDelete,
  adminPatch,
  adminPost,
  errorMessage,
} from '@/lib/admin-client';
import { adminEndpoints } from '@/lib/admin-endpoints';
import { majorInputToMinor, minorToMajorInput } from '@/lib/admin-money';

type Props = {
  initialItems: PackagingAddonDto[];
  canCreate: boolean;
  canUpdate: boolean;
  /**
   * «Оформление роз» sub-section (§ 12): the same dictionary, scoped to the two decoration
   * types roses actually use. Nothing else changes — prices and shades stay one source.
   */
  decorationOnly?: boolean;
};

type TierDraft = {
  key: string;
  maxBaseMajor: string;
  /** Empty max = open-ended top tier. */
  openEnded: boolean;
  surchargeMajor: string;
};

/** Mirrors the server cap in packaging-addons.service.ts so the form cannot outrun it. */
const MAX_SHADES = 24;

type ShadeDraft = {
  key: string;
  /** Existing row id; null for a shade that has never been saved. */
  id: string | null;
  name: string;
  hex: string;
  system: boolean;
  active: boolean;
};

type Draft = {
  name: string;
  kind: PackagingAddonKind;
  pricingMode: PackagingAddonPricingMode;
  surchargeMajor: string;
  tiers: TierDraft[];
  illustrationUrl: string | null;
  shades: ShadeDraft[];
  erpSku: string;
  active: boolean;
};

let tierKeySeq = 0;
function nextTierKey() {
  tierKeySeq += 1;
  return `tier-${tierKeySeq}`;
}

let shadeKeySeq = 0;
function nextShadeKey() {
  shadeKeySeq += 1;
  return `shade-${shadeKeySeq}`;
}

function floristShade(): ShadeDraft {
  return { key: nextShadeKey(), id: null, name: FLORIST_CHOICE_SHADE_NAME, hex: '', system: true, active: true };
}

function emptyShade(): ShadeDraft {
  return { key: nextShadeKey(), id: null, name: '', hex: '#d8c3a5', system: false, active: true };
}

function emptyTier(openEnded = false): TierDraft {
  return {
    key: nextTierKey(),
    maxBaseMajor: openEnded ? '' : '60',
    openEnded,
    surchargeMajor: openEnded ? '15' : '8',
  };
}

function emptyDraft(): Draft {
  return {
    name: '',
    kind: 'RIBBON',
    pricingMode: 'FIXED',
    surchargeMajor: '0',
    tiers: [emptyTier(false), emptyTier(true)],
    illustrationUrl: null,
    shades: [floristShade()],
    erpSku: '',
    active: true,
  };
}

function formatMoney(minor: string): string {
  const value = Number(minor);
  if (!Number.isFinite(value)) return minor;
  return `${(value / 100).toFixed(2).replace('.', ',')} BYN`;
}

function pricingLabel(item: PackagingAddonDto): string {
  if (item.pricingMode !== 'TIERED' || item.tiers.length === 0) {
    return formatMoney(item.surchargeMinor);
  }
  return item.tiers
    .map((tier) => {
      const fee = formatMoney(tier.surchargeMinor);
      if (tier.maxBaseMinor == null) return `свыше → ${fee}`;
      return `до ${formatMoney(tier.maxBaseMinor)} → ${fee}`;
    })
    .join('; ');
}

export function PackagingAddonsManager({
  initialItems,
  canCreate,
  canUpdate,
  decorationOnly = false,
}: Props) {
  const [items, setItems] = useState(initialItems);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editing = useMemo(
    () => items.find((item) => item.id === editingId) ?? null,
    [items, editingId],
  );

  const showTierEditor =
    draft.kind !== 'RIBBON' && draft.pricingMode === 'TIERED';

  // Only rose-decoration kinds get a palette and an illustration (§ 12).
  const showDecorationFields = isDecorationAddonKind(draft.kind);

  const visibleItems = useMemo(
    () => (decorationOnly ? items.filter((item) => isDecorationAddonKind(item.kind)) : items),
    [items, decorationOnly],
  );

  const kindOptions = useMemo(
    () =>
      decorationOnly
        ? PACKAGING_ADDON_KINDS.filter((kind) => isDecorationAddonKind(kind))
        : PACKAGING_ADDON_KINDS,
    [decorationOnly],
  );

  function startEdit(item: PackagingAddonDto) {
    setEditingId(item.id);
    setDraft({
      name: item.name,
      kind: item.kind,
      pricingMode: item.kind === 'RIBBON' ? 'FIXED' : item.pricingMode,
      surchargeMajor: minorToMajorInput(item.surchargeMinor),
      tiers:
        item.tiers.length > 0
          ? item.tiers.map((tier) => ({
              key: nextTierKey(),
              maxBaseMajor: tier.maxBaseMinor ? minorToMajorInput(tier.maxBaseMinor) : '',
              openEnded: tier.maxBaseMinor == null,
              surchargeMajor: minorToMajorInput(tier.surchargeMinor),
            }))
          : [emptyTier(false), emptyTier(true)],
      illustrationUrl: item.illustrationUrl,
      shades:
        item.shades.length > 0
          ? item.shades.map((shade) => ({
              key: nextShadeKey(),
              id: shade.id,
              name: shade.name,
              hex: shade.hex ?? '',
              system: shade.system,
              active: shade.active,
            }))
          : [floristShade()],
      erpSku: item.erpSku ?? '',
      active: item.active,
    });
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(emptyDraft());
    setError(null);
  }

  /** Shade rows for the API, or null when the palette as typed cannot be saved. */
  function buildShadePayload() {
    const rows = draft.shades
      .map((shade) => ({ ...shade, name: shade.name.trim() }))
      .filter((shade) => shade.name.length > 0);
    if (rows.length > MAX_SHADES) {
      setError(`Не больше ${MAX_SHADES} оттенков`);
      return null;
    }
    const seen = new Set<string>();
    for (const shade of rows) {
      const key = shade.name.toLocaleLowerCase('ru-RU');
      if (seen.has(key)) {
        setError(`Оттенок «${shade.name}» указан дважды`);
        return null;
      }
      seen.add(key);
      if (!shade.system && !normalizeShadeHex(shade.hex)) {
        setError(`Оттенок «${shade.name}»: нужен цвет в формате #rrggbb`);
        return null;
      }
    }
    return rows.map((shade, index) => ({
      id: shade.id ?? undefined,
      name: shade.name,
      // The system shade is drawn as a colour wheel, so it never carries a hex.
      hex: shade.system ? null : normalizeShadeHex(shade.hex),
      system: shade.system,
      active: shade.system ? true : shade.active,
      sortOrder: shade.system ? -1 : index,
    }));
  }

  function buildPayload() {
    const name = draft.name.trim();
    if (!name) {
      setError('Укажите название');
      return null;
    }
    const erpSku = draft.erpSku.trim().toUpperCase().replace(/\s+/g, '');
    const pricingMode: PackagingAddonPricingMode =
      draft.kind === 'RIBBON' ? 'FIXED' : draft.pricingMode;

    // Only decoration kinds carry a palette; for anything else the field is omitted so the
    // server leaves stored shades untouched instead of deleting them.
    const shades = isDecorationAddonKind(draft.kind) ? buildShadePayload() : undefined;
    if (shades === null) return null;
    const illustration = draft.illustrationUrl?.trim() || null;

    if (pricingMode === 'TIERED') {
      const tiers = [];
      for (const tier of draft.tiers) {
        const surchargeMinor = majorInputToMinor(tier.surchargeMajor);
        if (surchargeMinor == null) {
          setError('Проверьте доплату в шкале');
          return null;
        }
        if (tier.openEnded) {
          tiers.push({ maxBaseMinor: null, surchargeMinor });
          continue;
        }
        const maxBaseMinor = majorInputToMinor(tier.maxBaseMajor);
        if (maxBaseMinor == null) {
          setError('Проверьте порог «до … BYN» в шкале');
          return null;
        }
        tiers.push({ maxBaseMinor, surchargeMinor });
      }
      if (tiers.length === 0) {
        setError('Добавьте хотя бы одну ступень');
        return null;
      }
      return {
        name,
        kind: draft.kind,
        pricingMode,
        surchargeMinor: tiers[0]!.surchargeMinor,
        tiers,
        illustrationUrl: illustration,
        shades,
        erpSku: erpSku || null,
        active: draft.active,
      };
    }

    const surchargeMinor = majorInputToMinor(draft.surchargeMajor);
    if (surchargeMinor == null) {
      setError('Проверьте доплату');
      return null;
    }
    return {
      name,
      kind: draft.kind,
      pricingMode: 'FIXED' as const,
      surchargeMinor,
      tiers: [] as Array<{ maxBaseMinor: string | null; surchargeMinor: string }>,
      illustrationUrl: illustration,
      shades,
      erpSku: erpSku || null,
      active: draft.active,
    };
  }

  async function save() {
    const payload = buildPayload();
    if (!payload) return;
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        const updated = await adminPatch<PackagingAddonDto>(
          adminEndpoints.packagingAddon(editing.id),
          {
            expectedVersion: editing.version,
            ...payload,
          },
        );
        setItems((prev) =>
          prev
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru')),
        );
        cancelEdit();
      } else {
        const created = await adminPost<PackagingAddonDto>(adminEndpoints.packagingAddons, payload);
        setItems((prev) =>
          [...prev, created].sort(
            (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'),
          ),
        );
        setDraft(emptyDraft());
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: PackagingAddonDto) {
    if (!canUpdate) return;
    if (!window.confirm(`Удалить «${item.name}» из справочника?`)) return;
    setBusy(true);
    setError(null);
    try {
      await adminDelete(adminEndpoints.packagingAddon(item.id), {
        expectedVersion: item.version,
      });
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      if (editingId === item.id) cancelEdit();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {(canCreate || (canUpdate && editing)) && (
        <section className="sf-pe-card space-y-3">
          <div className="sf-pe-card__head">
            <h2>{editing ? 'Изменить позицию' : 'Новая позиция'}</h2>
          </div>
          <div className="sf-pe-card__body grid gap-3 sm:grid-cols-2">
            <label className="sf-pe-field">
              <span>Название</span>
              <input
                className="sf-pe-input"
                value={draft.name}
                disabled={busy}
                placeholder="Атласная лента"
                onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
              />
            </label>
            <label className="sf-pe-field">
              <span>Тип</span>
              <select
                className="admin-select"
                value={draft.kind}
                disabled={busy}
                onChange={(event) => {
                  const kind = event.target.value as PackagingAddonKind;
                  setDraft((prev) => ({
                    ...prev,
                    kind,
                    pricingMode: kind === 'RIBBON' ? 'FIXED' : prev.pricingMode,
                  }));
                }}
              >
                {kindOptions.map((kind) => (
                  <option key={kind} value={kind}>
                    {PACKAGING_ADDON_KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
            </label>

            {draft.kind !== 'RIBBON' ? (
              <label className="sf-pe-field sm:col-span-2">
                <span>Как считать цену</span>
                <select
                  className="admin-select"
                  value={draft.pricingMode}
                  disabled={busy}
                  onChange={(event) =>
                    setDraft((prev) => ({
                      ...prev,
                      pricingMode: event.target.value as PackagingAddonPricingMode,
                    }))
                  }
                >
                  <option value="FIXED">Фиксированная доплата</option>
                  <option value="TIERED">По шкале от цены цветов</option>
                </select>
                <span className="admin-help">
                  Шкала считается от цены цветов/веток без ленты и упаковки.
                </span>
              </label>
            ) : null}

            {!showTierEditor ? (
              <label className="sf-pe-field">
                <span>Доплата, BYN</span>
                <input
                  className="sf-pe-input sf-pe-input--num"
                  value={draft.surchargeMajor}
                  disabled={busy}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, surchargeMajor: event.target.value }))
                  }
                />
              </label>
            ) : (
              <div className="sm:col-span-2 space-y-3 rounded-md border border-[var(--admin-border)] p-3">
                <p className="text-sm font-medium">Шкала доплаты</p>
                <ul className="space-y-2">
                  {draft.tiers.map((tier, index) => (
                    <li key={tier.key} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                      <label className="sf-pe-field">
                        <span>{tier.openEnded ? 'Порог' : 'До суммы цветов, BYN'}</span>
                        {tier.openEnded ? (
                          <input className="sf-pe-input" value="свыше предыдущей" disabled />
                        ) : (
                          <input
                            className="sf-pe-input sf-pe-input--num"
                            value={tier.maxBaseMajor}
                            disabled={busy}
                            onChange={(event) =>
                              setDraft((prev) => ({
                                ...prev,
                                tiers: prev.tiers.map((row, i) =>
                                  i === index
                                    ? { ...row, maxBaseMajor: event.target.value }
                                    : row,
                                ),
                              }))
                            }
                          />
                        )}
                      </label>
                      <label className="sf-pe-field">
                        <span>Доплата, BYN</span>
                        <input
                          className="sf-pe-input sf-pe-input--num"
                          value={tier.surchargeMajor}
                          disabled={busy}
                          onChange={(event) =>
                            setDraft((prev) => ({
                              ...prev,
                              tiers: prev.tiers.map((row, i) =>
                                i === index
                                  ? { ...row, surchargeMajor: event.target.value }
                                  : row,
                              ),
                            }))
                          }
                        />
                      </label>
                      <div className="flex items-end">
                        <button
                          type="button"
                          className="sf-pe-btn sf-pe-btn--quiet"
                          disabled={busy || draft.tiers.length <= 1}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              tiers: prev.tiers.filter((_, i) => i !== index),
                            }))
                          }
                        >
                          Удалить
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="admin-row-actions">
                  <button
                    type="button"
                    className="sf-pe-btn sf-pe-btn--quiet"
                    disabled={busy}
                    onClick={() =>
                      setDraft((prev) => {
                        const withoutOpen = prev.tiers.filter((t) => !t.openEnded);
                        const open = prev.tiers.find((t) => t.openEnded) ?? emptyTier(true);
                        return {
                          ...prev,
                          tiers: [...withoutOpen, emptyTier(false), open],
                        };
                      })
                    }
                  >
                    Ещё ступень
                  </button>
                </div>
              </div>
            )}

            <label className="sf-pe-field">
              <AdminLabelWithTip tip="Код доплаты в учётной системе. Можно оставить пустым.">
                Артикул ERP
              </AdminLabelWithTip>
              <input
                className="sf-pe-input"
                value={draft.erpSku}
                disabled={busy}
                placeholder="Необязательно"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setDraft((prev) => ({ ...prev, erpSku: event.target.value }))}
              />
            </label>

            {showDecorationFields ? (
              <div className="sm:col-span-2 space-y-3 rounded-md border border-[var(--admin-border)] p-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium">Оттенки оформления</p>
                  <p className="admin-help">
                    Покупатель выбирает оттенок, цена от этого не меняется.{' '}
                    {draft.kind === 'RIBBON'
                      ? '«На выбор флориста» остаётся доступным всегда — ленту нельзя оставить без варианта по умолчанию.'
                      : '«На выбор флориста» остаётся доступным всегда. Упаковка уже включает ленту.'}
                  </p>
                </div>
                <ul className="space-y-2">
                  {draft.shades.map((shade, index) => (
                    <li key={shade.key} className="grid items-end gap-2 sm:grid-cols-[1fr_auto_auto]">
                      {shade.system ? (
                        <div className="sf-pe-field">
                          <span>Название</span>
                          <p className="flex items-center gap-2 rounded-md border border-[var(--admin-border)] px-2 py-1.5 text-sm">
                            {shade.name}
                            <span className="rounded bg-[var(--admin-bg)] px-1.5 py-0.5 text-xs text-[var(--admin-muted)]">
                              всегда доступен
                            </span>
                          </p>
                        </div>
                      ) : (
                        <>
                          <label className="sf-pe-field">
                            <span>Название</span>
                            <input
                              className="sf-pe-input"
                              value={shade.name}
                              disabled={busy}
                              maxLength={60}
                              placeholder="Кремовая"
                              onChange={(event) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  shades: prev.shades.map((row, i) =>
                                    i === index ? { ...row, name: event.target.value } : row,
                                  ),
                                }))
                              }
                            />
                          </label>
                          <div className="sf-pe-field">
                            <span>Цвет</span>
                            <span className="flex items-center gap-2">
                              <input
                                type="color"
                                aria-label={`Цвет оттенка ${index + 1}`}
                                className="h-9 w-10 rounded border border-[var(--admin-border)] bg-white p-0.5"
                                value={normalizeShadeHex(shade.hex) ?? '#d8c3a5'}
                                disabled={busy}
                                onChange={(event) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    shades: prev.shades.map((row, i) =>
                                      i === index ? { ...row, hex: event.target.value } : row,
                                    ),
                                  }))
                                }
                              />
                              <input
                                className="sf-pe-input w-24 font-mono"
                                value={shade.hex}
                                disabled={busy}
                                spellCheck={false}
                                placeholder="#d8c3a5"
                                aria-label={`HEX оттенка ${index + 1}`}
                                onChange={(event) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    shades: prev.shades.map((row, i) =>
                                      i === index ? { ...row, hex: event.target.value } : row,
                                    ),
                                  }))
                                }
                              />
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex items-center gap-3">
                        {!shade.system ? (
                          <label className="flex items-center gap-2 whitespace-nowrap text-sm">
                            <input
                              type="checkbox"
                              checked={shade.active}
                              disabled={busy}
                              onChange={(event) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  shades: prev.shades.map((row, i) =>
                                    i === index ? { ...row, active: event.target.checked } : row,
                                  ),
                                }))
                              }
                            />
                            в продаже
                          </label>
                        ) : null}
                        {!shade.system ? (
                          <button
                            type="button"
                            className="sf-pe-btn sf-pe-btn--quiet"
                            disabled={busy}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                shades: prev.shades.filter((_, i) => i !== index),
                              }))
                            }
                          >
                            Удалить
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="admin-row-actions">
                  <button
                    type="button"
                    className="sf-pe-btn sf-pe-btn--quiet"
                    disabled={busy || draft.shades.length >= MAX_SHADES}
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, shades: [...prev.shades, emptyShade()] }))
                    }
                  >
                    Ещё оттенок
                  </button>
                </div>
                <ImagePicker
                  label="Иллюстрация (необязательно)"
                  value={draft.illustrationUrl}
                  disabled={busy}
                  onChange={(url) => setDraft((prev) => ({ ...prev, illustrationUrl: url }))}
                />
                <p className="admin-help">
                  Загрузите jpg/png/webp, чтобы показать свою картинку. Если оставить пусто, на
                  витрине сработает встроенная иллюстрация {draft.kind === 'RIBBON' ? 'ленты' : 'упаковки'}.
                </p>
              </div>
            ) : null}

            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={draft.active}
                disabled={busy}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, active: event.target.checked }))
                }
              />
              Показывать в выборе на товаре
            </label>
          </div>
          {error ? <p className="admin-error-text px-4 pb-2">{error}</p> : null}
          <div className="admin-row-actions px-4 pb-4">
            <button type="button" className="sf-pe-btn" disabled={busy} onClick={() => void save()}>
              {editing ? 'Сохранить' : 'Добавить'}
            </button>
            {editing ? (
              <button
                type="button"
                className="sf-pe-btn sf-pe-btn--quiet"
                disabled={busy}
                onClick={cancelEdit}
              >
                Отмена
              </button>
            ) : null}
          </div>
        </section>
      )}

      <section className="sf-pe-card">
        <div className="sf-pe-card__head">
          <h2>{decorationOnly ? 'Оформление роз' : 'Позиции справочника'}</h2>
          <p className="sf-pe-card__lead">
            {decorationOnly
              ? 'Розы всегда идут с лентой; упаковка — вместо неё, лента уже включена в цену. Оттенки меняют только вид, не цену.'
              : 'В карточке товара выбираете из этого списка.'}
          </p>
        </div>
        <div className="sf-pe-card__body">
          {visibleItems.length === 0 ? (
            <p className="text-sm text-[var(--admin-muted)]">Пока пусто. Добавьте ленту или упаковку.</p>
          ) : (
            <ul className="divide-y divide-[var(--admin-border)]">
              {visibleItems.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="font-medium">
                      {item.name}
                      {!item.active ? (
                        <span className="ml-2 text-xs font-normal text-[var(--admin-muted)]">
                          скрыта
                        </span>
                      ) : null}
                    </p>
                    <p className="text-sm text-[var(--admin-muted)]">
                      {PACKAGING_ADDON_KIND_LABELS[item.kind]}
                      {item.pricingMode === 'TIERED' ? ' · шкала' : ''} · {pricingLabel(item)}
                      {item.erpSku ? ` · ${item.erpSku}` : ''}
                      {item.illustrationUrl ? ' · своя иллюстрация' : ''}
                    </p>
                    {item.shades.length > 0 ? (
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--admin-muted)]">
                        {item.shades.map((shade) => (
                          <span key={shade.id} className="inline-flex items-center gap-1">
                            <span
                              className={`sf-pe-shade-swatch${shade.system ? ' sf-pe-shade-swatch--wheel' : ''}`}
                              style={shade.hex ? { backgroundColor: shade.hex } : undefined}
                            />
                            {shade.system ? 'на выбор флориста' : shade.name}
                            {!shade.active ? ' · скрыт' : ''}
                          </span>
                        ))}
                      </p>
                    ) : null}
                  </div>
                  {canUpdate ? (
                    <div className="admin-row-actions">
                      <button
                        type="button"
                        className="sf-pe-btn sf-pe-btn--quiet"
                        disabled={busy}
                        onClick={() => startEdit(item)}
                      >
                        Изменить
                      </button>
                      <button
                        type="button"
                        className="sf-pe-btn sf-pe-btn--quiet"
                        disabled={busy}
                        onClick={() => void remove(item)}
                      >
                        Удалить
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
