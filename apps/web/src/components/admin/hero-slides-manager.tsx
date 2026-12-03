'use client';

import { useState, useTransition } from 'react';
import {
  homepageHeroSlidesForDisplay,
  type HomepageConfigAdminDto,
  type HomepageHeroSlideDto,
} from '@bouquet-one/contracts';
import { AdminLabelWithTip } from '@/components/admin/admin-tip';
import { ImagePicker } from '@/components/admin/image-picker';
import { adminGet, adminPatch, errorMessage } from '@/lib/admin-client';
import { adminEndpoints } from '@/lib/admin-endpoints';

type DraftBanner = {
  id: string;
  imageUrl: string;
  enabled: boolean;
};

type Props = {
  initial: HomepageConfigAdminDto;
  canUpdate: boolean;
};

function toDraft(slide: HomepageHeroSlideDto): DraftBanner {
  return {
    id: slide.id,
    imageUrl: slide.imageUrl ?? '',
    enabled: slide.enabled,
  };
}

/** Homepage hero photo editor — storefront copy is fixed in HomeHero. */
export function HeroSlidesManager({ initial, canUpdate }: Props) {
  const [version, setVersion] = useState(initial.version);
  const [banner, setBanner] = useState<DraftBanner>(() =>
    toDraft(homepageHeroSlidesForDisplay(initial.heroSlides)[0]!),
  );
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function patch(next: Partial<DraftBanner>) {
    setBanner((prev) => ({ ...prev, ...next }));
  }

  function save() {
    if (banner.enabled && !banner.imageUrl.trim()) {
      setError('Добавьте фото.');
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const updated = await adminPatch<HomepageConfigAdminDto>(adminEndpoints.homepageHeroSlides, {
          expectedVersion: version,
          heroSlides: [
            {
              id: banner.id || 'main',
              imageUrl: banner.imageUrl.trim() || null,
              enabled: banner.enabled,
              sortOrder: 10,
            },
          ],
        });
        setVersion(updated.version);
        setBanner(toDraft(homepageHeroSlidesForDisplay(updated.heroSlides)[0]!));
        setSavedAt(new Date().toLocaleTimeString('ru-RU'));
      } catch (err) {
        setError(errorMessage(err));
        try {
          const fresh = await adminGet<HomepageConfigAdminDto>(adminEndpoints.homepage);
          setVersion(fresh.version);
          setBanner(toDraft(homepageHeroSlidesForDisplay(fresh.heroSlides)[0]!));
        } catch {
          /* ignore refresh errors */
        }
      }
    });
  }

  return (
    <div className="sf-admin-stack">
      <label className="sf-admin-field">
        <AdminLabelWithTip tip="Лучше широкое горизонтальное фото букета. Если выключить показ — на сайте останется запасное фото из шаблона.">
          Фото
        </AdminLabelWithTip>
        <ImagePicker
          label="Фото на главной"
          value={banner.imageUrl || null}
          onChange={(url) => patch({ imageUrl: url ?? '' })}
          disabled={!canUpdate || pending}
        />
      </label>

      <label className="sf-admin-check">
        <input
          type="checkbox"
          checked={banner.enabled}
          disabled={!canUpdate || pending}
          onChange={(event) => patch({ enabled: event.target.checked })}
        />
        <span>Показывать это фото на сайте</span>
      </label>

      {error ? <p className="sf-admin-error">{error}</p> : null}
      {savedAt ? <p className="sf-muted">Сохранено в {savedAt}</p> : null}

      {canUpdate ? (
        <button type="button" className="sf-btn" disabled={pending} onClick={save}>
          {pending ? 'Сохраняем…' : 'Сохранить'}
        </button>
      ) : null}
    </div>
  );
}
