'use client';

import { useState, useTransition } from 'react';
import type { StorefrontSettingsAdminDto } from '@bouquet-one/contracts';
import { adminPatch, errorMessage } from '@/lib/admin-client';
import { adminEndpoints } from '@/lib/admin-endpoints';

type Draft = {
  phone: string;
  telegramUrl: string;
  instagramUrl: string;
};

type Props = {
  initial: StorefrontSettingsAdminDto;
  canUpdate: boolean;
};

function toDraft(settings: StorefrontSettingsAdminDto): Draft {
  return {
    phone: settings.phone ?? '',
    telegramUrl: settings.telegramUrl ?? '',
    instagramUrl: settings.instagramUrl ?? '',
  };
}

/** Shop contact channels used by header, hero dock and florist CTAs. */
export function StorefrontSettingsManager({ initial, canUpdate }: Props) {
  const [version, setVersion] = useState(initial.version);
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function patch(next: Partial<Draft>) {
    setDraft((prev) => ({ ...prev, ...next }));
  }

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const updated = await adminPatch<StorefrontSettingsAdminDto>(
          adminEndpoints.storefrontSettings,
          {
            expectedVersion: version,
            phone: draft.phone.trim() || null,
            telegramUrl: draft.telegramUrl.trim() || null,
            instagramUrl: draft.instagramUrl.trim() || null,
          },
        );
        setVersion(updated.version);
        setDraft(toDraft(updated));
        setSavedAt(new Date().toLocaleTimeString('ru-BY'));
      } catch (err) {
        setError(errorMessage(err));
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="admin-card space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--color-ink)]">Контакты для витрины</h2>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Телефон, Telegram и Instagram используются в шапке, кнопке «Связаться» и блоках связи с
            флористом. Пустое поле скрывает соответствующий канал.
          </p>
        </div>

        <label className="admin-field">
          <span>Телефон</span>
          <input
            className="admin-input"
            value={draft.phone}
            disabled={!canUpdate || pending}
            onChange={(event) => patch({ phone: event.target.value })}
            placeholder="+375 (29) 798-22-22"
            autoComplete="tel"
          />
        </label>

        <label className="admin-field">
          <span>Telegram</span>
          <input
            className="admin-input"
            value={draft.telegramUrl}
            disabled={!canUpdate || pending}
            onChange={(event) => patch({ telegramUrl: event.target.value })}
            placeholder="https://t.me/…"
            inputMode="url"
            autoComplete="url"
          />
          <span className="admin-field__hint">Официальная ссылка магазина, например https://t.me/buketnomer1</span>
        </label>

        <label className="admin-field">
          <span>Instagram</span>
          <input
            className="admin-input"
            value={draft.instagramUrl}
            disabled={!canUpdate || pending}
            onChange={(event) => patch({ instagramUrl: event.target.value })}
            placeholder="https://www.instagram.com/…"
            inputMode="url"
            autoComplete="url"
          />
        </label>

        {error ? (
          <p className="admin-form-status admin-form-status--error" role="alert">
            {error}
          </p>
        ) : null}
        {savedAt && !error ? (
          <p className="admin-form-status admin-form-status--success">Сохранено в {savedAt}</p>
        ) : null}

        {canUpdate ? (
          <div className="flex flex-wrap gap-3">
            <button type="button" className="admin-btn admin-btn--primary" disabled={pending} onClick={save}>
              {pending ? 'Сохраняем…' : 'Сохранить'}
            </button>
          </div>
        ) : (
          <p className="text-sm text-[var(--color-muted)]">Нет права на изменение настроек.</p>
        )}
      </section>

      <section className="admin-card space-y-2">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">Сейчас на витрине</h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[var(--color-muted)]">Магазин</dt>
            <dd>{initial.brandName}</dd>
          </div>
          <div>
            <dt className="text-[var(--color-muted)]">Город</dt>
            <dd>{initial.city}</dd>
          </div>
          <div>
            <dt className="text-[var(--color-muted)]">Адрес</dt>
            <dd>{initial.address ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[var(--color-muted)]">Часы работы</dt>
            <dd>{initial.workingHours ?? '—'}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
