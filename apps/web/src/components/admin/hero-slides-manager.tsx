'use client';

import { useState, useTransition } from 'react';
import {
  homepageHeroSlidesForDisplay,
  HOMEPAGE_BANNER_HEIGHTS,
  HOMEPAGE_BANNER_OVERLAYS,
  HOMEPAGE_BANNER_TEXT_ALIGNS,
  type HomepageBannerHeight,
  type HomepageBannerOverlay,
  type HomepageBannerTextAlign,
  type HomepageConfigAdminDto,
  type HomepageHeroSlideDto,
} from '@bouquet-one/contracts';
import { ImagePicker } from '@/components/admin/image-picker';
import { adminGet, adminPatch, errorMessage } from '@/lib/admin-client';
import { adminEndpoints } from '@/lib/admin-endpoints';

const LINK_OPTIONS = [
  { href: '/catalog/bouquets', label: 'Букеты' },
  { href: '/akcii', label: 'Акции' },
  { href: '/catalog/roses', label: 'Розы' },
  { href: '/zimnyaya-kollekciya', label: 'Зимняя коллекция' },
  { href: '/catalog/gifts', label: 'Подарки' },
  { href: '/povod', label: 'Повод' },
] as const;

const HEIGHT_HINTS: Record<HomepageBannerHeight, string> = {
  compact: 'компактный ≈ 16rem',
  regular: 'обычный ≈ 20rem',
  tall: 'высокий ≈ 26rem',
};

type DraftBanner = {
  id: string;
  kicker: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  mobileImageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  enabled: boolean;
  layoutHeight: HomepageBannerHeight;
  layoutHeightMobile: HomepageBannerHeight;
  textAlign: HomepageBannerTextAlign;
  overlayStrength: HomepageBannerOverlay;
};

type Props = {
  initial: HomepageConfigAdminDto;
  canUpdate: boolean;
};

function toDraft(slide: HomepageHeroSlideDto): DraftBanner {
  return {
    id: slide.id,
    kicker: slide.kicker ?? '',
    title: slide.title,
    subtitle: slide.subtitle ?? '',
    imageUrl: slide.imageUrl ?? '',
    mobileImageUrl: slide.mobileImageUrl ?? '',
    ctaLabel: slide.ctaLabel,
    ctaHref: slide.ctaHref,
    enabled: slide.enabled,
    layoutHeight: slide.layoutHeight ?? 'regular',
    layoutHeightMobile: slide.layoutHeightMobile ?? 'regular',
    textAlign: slide.textAlign ?? 'left',
    overlayStrength: slide.overlayStrength ?? 'medium',
  };
}

/**
 * Single full-width homepage banner editor.
 * API still stores `heroSlides` as a one-item array for config compat.
 */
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
      setError('Добавьте фото баннера.');
      return;
    }
    if (!banner.title.trim() || !banner.ctaLabel.trim()) {
      setError('Нужны заголовок и текст кнопки.');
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
              kicker: banner.kicker.trim() || null,
              title: banner.title.trim(),
              subtitle: banner.subtitle.trim(),
              imageUrl: banner.imageUrl.trim() || null,
              mobileImageUrl: banner.mobileImageUrl.trim() || null,
              ctaLabel: banner.ctaLabel.trim(),
              ctaHref: banner.ctaHref.trim() || '/catalog/bouquets',
              enabled: banner.enabled,
              sortOrder: 10,
              layoutHeight: banner.layoutHeight,
              layoutHeightMobile: banner.layoutHeightMobile,
              textAlign: banner.textAlign,
              overlayStrength: banner.overlayStrength,
            },
          ],
        });
        setVersion(updated.version);
        setBanner(toDraft(homepageHeroSlidesForDisplay(updated.heroSlides)[0]!));
        setSavedAt(new Date().toISOString());
      } catch (err) {
        const fresh = await adminGet<HomepageConfigAdminDto>(adminEndpoints.homepage).catch(
          () => null,
        );
        if (fresh) setVersion(fresh.version);
        setError(errorMessage(err));
      }
    });
  }

  const knownLink = LINK_OPTIONS.some((option) => option.href === banner.ctaHref);
  const previewHeight =
    banner.layoutHeight === 'compact' ? '4.5rem' : banner.layoutHeight === 'tall' ? '8rem' : '6rem';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-2xl text-sm text-[var(--admin-muted)]">
          Полноширинный баннер на главной: фото на всю ширину контейнера, текст и кнопка поверх.
        </p>
        <button type="button" className="admin-btn" disabled={!canUpdate || pending} onClick={save}>
          {pending ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>

      {savedAt ? (
        <p className="text-xs text-muted">Сохранено {new Date(savedAt).toLocaleTimeString('ru-BY')}</p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="admin-card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Баннер</p>
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={banner.enabled}
              disabled={!canUpdate || pending}
              onChange={(event) => patch({ enabled: event.target.checked })}
            />
            Показывать
          </label>
        </div>

        <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="space-y-3">
            <ImagePicker
              label="Фото"
              value={banner.imageUrl || null}
              disabled={!canUpdate || pending}
              onChange={(url) => patch({ imageUrl: url ?? '' })}
            />
            <ImagePicker
              label="Фото для телефона, если нужно другое"
              value={banner.mobileImageUrl || null}
              disabled={!canUpdate || pending}
              onChange={(url) => patch({ mobileImageUrl: url ?? '' })}
            />
          </div>

          <div className="grid gap-3">
            <label className="grid gap-1 text-sm">
              <span>Надпись на фото</span>
              <input
                className="admin-input"
                value={banner.kicker}
                maxLength={80}
                disabled={!canUpdate || pending}
                placeholder="Сезонная коллекция"
                onChange={(event) => patch({ kicker: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span>Заголовок</span>
              <input
                className="admin-input"
                value={banner.title}
                maxLength={200}
                disabled={!canUpdate || pending}
                onChange={(event) => patch({ title: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span>Короткий текст</span>
              <textarea
                className="admin-input min-h-16"
                value={banner.subtitle}
                maxLength={500}
                disabled={!canUpdate || pending}
                onChange={(event) => patch({ subtitle: event.target.value })}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                <span>Текст кнопки</span>
                <input
                  className="admin-input"
                  value={banner.ctaLabel}
                  maxLength={80}
                  disabled={!canUpdate || pending}
                  onChange={(event) => patch({ ctaLabel: event.target.value })}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>Куда ведёт кнопка</span>
                <select
                  className="admin-input"
                  value={knownLink ? banner.ctaHref : 'custom'}
                  disabled={!canUpdate || pending}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value !== 'custom') patch({ ctaHref: value });
                    else if (knownLink) patch({ ctaHref: '/' });
                  }}
                >
                  {LINK_OPTIONS.map((option) => (
                    <option key={option.href} value={option.href}>
                      {option.label}
                    </option>
                  ))}
                  <option value="custom">Своя ссылка</option>
                </select>
              </label>
            </div>
            {knownLink ? null : (
              <label className="grid gap-1 text-sm">
                <span>Своя ссылка</span>
                <input
                  className="admin-input"
                  value={banner.ctaHref}
                  maxLength={500}
                  disabled={!canUpdate || pending}
                  placeholder="/akcii"
                  onChange={(event) => patch({ ctaHref: event.target.value })}
                />
              </label>
            )}
          </div>
        </div>
      </div>

      <div className="admin-card space-y-4 p-4">
        <div>
          <p className="text-sm font-semibold">Размер и вид</p>
          <p className="mt-1 text-xs text-[var(--admin-muted)]">
            Высота задаётся пресетами — не произвольными пикселями.
          </p>
        </div>

        <div
          className="overflow-hidden rounded-md border border-[var(--admin-border)] bg-[linear-gradient(135deg,#1b2820_0%,#3d4f44_55%,#8aa396_100%)]"
          style={{ height: previewHeight }}
          aria-hidden
        >
          <div
            className={`flex h-full flex-col justify-end p-3 text-white ${
              banner.textAlign === 'center' ? 'items-center text-center' : 'items-start'
            }`}
            style={{
              background:
                banner.overlayStrength === 'soft'
                  ? 'linear-gradient(to top, rgba(0,0,0,.35), transparent 55%)'
                  : banner.overlayStrength === 'strong'
                    ? 'linear-gradient(to top, rgba(0,0,0,.72), transparent 70%)'
                    : 'linear-gradient(to top, rgba(0,0,0,.55), transparent 60%)',
            }}
          >
            <span className="text-[0.65rem] uppercase tracking-wide opacity-80">Превью</span>
            <span className="text-sm font-semibold">{banner.title || 'Заголовок'}</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            <span>Высота на десктопе</span>
            <select
              className="admin-input"
              value={banner.layoutHeight}
              disabled={!canUpdate || pending}
              onChange={(event) =>
                patch({ layoutHeight: event.target.value as HomepageBannerHeight })
              }
            >
              {HOMEPAGE_BANNER_HEIGHTS.map((value) => (
                <option key={value} value={value}>
                  {HEIGHT_HINTS[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Высота на телефоне</span>
            <select
              className="admin-input"
              value={banner.layoutHeightMobile}
              disabled={!canUpdate || pending}
              onChange={(event) =>
                patch({ layoutHeightMobile: event.target.value as HomepageBannerHeight })
              }
            >
              {HOMEPAGE_BANNER_HEIGHTS.map((value) => (
                <option key={value} value={value}>
                  {HEIGHT_HINTS[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Выравнивание текста</span>
            <select
              className="admin-input"
              value={banner.textAlign}
              disabled={!canUpdate || pending}
              onChange={(event) =>
                patch({ textAlign: event.target.value as HomepageBannerTextAlign })
              }
            >
              {HOMEPAGE_BANNER_TEXT_ALIGNS.map((value) => (
                <option key={value} value={value}>
                  {value === 'left' ? 'Слева' : 'По центру'}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Затемнение фото</span>
            <select
              className="admin-input"
              value={banner.overlayStrength}
              disabled={!canUpdate || pending}
              onChange={(event) =>
                patch({ overlayStrength: event.target.value as HomepageBannerOverlay })
              }
            >
              {HOMEPAGE_BANNER_OVERLAYS.map((value) => (
                <option key={value} value={value}>
                  {value === 'soft' ? 'Мягкое' : value === 'strong' ? 'Сильное' : 'Среднее'}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
