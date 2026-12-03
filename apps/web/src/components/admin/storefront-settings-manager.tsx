'use client';

import { useState, useTransition } from 'react';
import type { StorefrontSettingsAdminDto } from '@bouquet-one/contracts';
import { AdminLabelWithTip } from '@/components/admin/admin-tip';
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

/** Shop contact channels used by header, dock and contact blocks. */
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
          <h2 className="text-base font-semibold text-[var(--color-ink)]">Контакты на сайте</h2>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Пустое поле скрывает этот канал в шапке и кнопках связи.
          </p>
        </div>

        <label className="admin-field">
          <AdminLabelWithTip tip="Показывается в шапке, меню и кнопке «Позвонить».">
            Телефон
          </AdminLabelWithTip>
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
          <AdminLabelWithTip tip="Полная ссылка вида https://t.me/имя_канала">
            Telegram
          </AdminLabelWithTip>
          <input
            className="admin-input"
            value={draft.telegramUrl}
            disabled={!canUpdate || pending}
            onChange={(event) => patch({ telegramUrl: event.target.value })}
            placeholder="https://t.me/…"
            inputMode="url"
            autoComplete="url"
          />
        </label>

        <label className="admin-field">
          <AdminLabelWithTip tip="Ссылка на профиль магазина, например https://www.instagram.com/buket_n1/">
            Instagram
          </AdminLabelWithTip>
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
          <button type="button" className="admin-btn" disabled={pending} onClick={save}>
            {pending ? 'Сохраняем…' : 'Сохранить'}
          </button>
        ) : null}
      </section>
    </div>
  );
}
