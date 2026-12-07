'use client';

import Image from 'next/image';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { formatPriceFromMinor, type ProductOptionGroupDto } from '@bouquet-one/contracts';
import { trackEvent } from '@/lib/analytics';
import { pluralRu } from '@/lib/cart-labels';
import {
  defaultShade,
  pickDefaultDecor,
  quoteRoseDecor,
  roseDecorOptions,
  decorFooterSummary,
  type RoseDecorChoice,
  type RoseDecorKind,
  type RoseDecorOption,
  type RoseDecorQuote,
} from '@/lib/rose-decoration';
import { RoseDecorPicker } from './rose-decor-picker';

/**
 * «Оформление букета» — desktop modal / mobile bottom sheet, opened from the rose shelf,
 * the product page and the cart. Native <dialog> gives the focus trap, Escape and the
 * top-layer stacking; the sheet geometry and safe areas are CSS.
 */

export type RoseDecorRequest = {
  productId: string;
  productName: string;
  imageUrl?: string | null;
  variantId: string | undefined;
  variantName?: string | null;
  qty: number;
  unitMinor: bigint;
  groups: ProductOptionGroupDto[];
  /** Preselected kind/shade (cart editing, or the shelf segment). */
  initial?: RoseDecorChoice | null;
  entry: 'catalog' | 'product' | 'cart';
  ctaLabel?: string;
  onConfirm: (choice: RoseDecorChoice, quote: RoseDecorQuote) => void;
};

type Api = {
  openDecoration: (request: RoseDecorRequest) => void;
  closeDecoration: () => void;
};

const RoseDecorContext = createContext<Api | null>(null);

/** No-op fallback keeps cards usable outside the storefront layout. */
export function useRoseDecoration(): Api {
  return useContext(RoseDecorContext) ?? { openDecoration: () => {}, closeDecoration: () => {} };
}

export function RoseDecorationDialogProvider({ children }: { children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [request, setRequest] = useState<RoseDecorRequest | null>(null);
  const [selection, setSelection] = useState<{ kind: RoseDecorKind; shadeId: string | null }>({
    kind: 'ribbon',
    shadeId: null,
  });
  const openedRef = useRef(false);

  const options = useMemo(
    () =>
      request
        ? Object.values(
            roseDecorOptions(
              request.groups,
              request.variantId,
              request.unitMinor * BigInt(Math.max(1, request.qty)),
            ),
          ).filter((option): option is RoseDecorOption => Boolean(option))
        : [],
    [request],
  );

  const close = useCallback(() => {
    openedRef.current = false;
    if (dialogRef.current?.open) dialogRef.current.close();
  }, []);

  const openDecoration = useCallback((next: RoseDecorRequest) => {
    const byKind = roseDecorOptions(
      next.groups,
      next.variantId,
      next.unitMinor * BigInt(Math.max(1, next.qty)),
    );
    const fallback = pickDefaultDecor(byKind);
    const initial = next.initial ?? fallback;
    setSelection({
      kind: initial?.kind ?? 'ribbon',
      shadeId: initial?.shade?.id ?? null,
    });
    setRequest(next);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      trackEvent('rose_decoration_opened', {
        productId: next.productId,
        variantId: next.variantId ?? '',
        quantity: next.qty,
        entry: next.entry,
      });
      openedRef.current = true;
    }
  }, []);

  const closeDecoration = useCallback(() => {
    if (openedRef.current) {
      const current = dialogRef.current;
      if (current?.open) current.close();
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClick = (event: MouseEvent) => {
      if (event.target === dialog) dialog.close();
    };
    const onClose = () => {
      if (!openedRef.current) return;
      openedRef.current = false;
      setRequest((current) => {
        if (current) {
          trackEvent('rose_decoration_dismissed', {
            productId: current.productId,
            entry: current.entry,
          });
        }
        return null;
      });
    };
    dialog.addEventListener('click', onClick);
    dialog.addEventListener('close', onClose);
    return () => {
      dialog.removeEventListener('click', onClick);
      dialog.removeEventListener('close', onClose);
    };
  }, []);

  const api = useMemo(() => ({ openDecoration, closeDecoration }), [openDecoration, closeDecoration]);

  const activeOption = options.find((option) => option.kind === selection.kind) ?? options[0];
  const shade = activeOption
    ? (activeOption.shades.find((row) => row.id === selection.shadeId) ?? defaultShade(activeOption))
    : null;
  const choice: RoseDecorChoice | null = activeOption
    ? { kind: activeOption.kind, option: activeOption, shade }
    : null;
  const quote = request
    ? quoteRoseDecor({
        unitMinor: request.unitMinor,
        qty: request.qty,
        choice,
        variantId: request.variantId,
      })
    : null;

  function confirm() {
    if (!request || !choice || !quote) return;
    trackEvent('rose_decoration_confirmed', {
      productId: request.productId,
      variantId: request.variantId ?? '',
      quantity: request.qty,
      decoration: choice.kind,
      shadeId: choice.shade?.id ?? '',
      totalMinor: quote.totalMinor.toString(),
    });
    request.onConfirm(choice, quote);
    close();
  }

  return (
    <RoseDecorContext.Provider value={api}>
      {children}
      <dialog
        ref={dialogRef}
        className="sf-decor-dialog"
        aria-labelledby="sf-decor-title"
        onCancel={(event) => {
          // Escape must not leave the request mounted; the close listener does the tracking.
          event.preventDefault();
          close();
        }}
      >
        {request && quote ? (
          <div className="sf-decor-dialog__panel">
            <header className="sf-decor-dialog__head">
              <h2 id="sf-decor-title">Оформление букета</h2>
              <button
                type="button"
                className="sf-decor-dialog__close"
                aria-label="Закрыть"
                onClick={close}
              >
                ×
              </button>
            </header>

            <div className="sf-decor-dialog__body">
              <div className="sf-decor-dialog__product">
                <div className="sf-decor-dialog__thumb">
                  {request.imageUrl ? (
                    <Image
                      src={request.imageUrl}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  ) : null}
                </div>
                <div className="sf-decor-dialog__product-meta">
                  <p className="sf-decor-dialog__name">{request.productName}</p>
                  <p className="sf-decor-dialog__spec">
                    {[
                      request.variantName,
                      `${request.qty} ${pluralRu(request.qty, 'ветка', 'ветки', 'веток')}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="sf-decor-dialog__flowers">
                    {formatPriceFromMinor(quote.flowersMinor.toString())}
                    <span>за {request.qty === 1 ? 'букет' : 'цветы'}</span>
                  </p>
                </div>
              </div>

              <RoseDecorPicker
                options={options}
                value={choice}
                surchargeOf={(option) =>
                  quoteRoseDecor({
                    unitMinor: request.unitMinor,
                    qty: request.qty,
                    choice: { kind: option.kind, option, shade: defaultShade(option) },
                    variantId: request.variantId,
                  }).decorMinor
                }
                onKind={(kind) => {
                  setSelection({ kind, shadeId: null });
                  trackEvent('rose_decoration_type_selected', {
                    productId: request.productId,
                    decoration: kind,
                  });
                }}
                onShade={(shadeId) => {
                  setSelection((current) => ({ ...current, shadeId }));
                  trackEvent('rose_decoration_shade_selected', {
                    productId: request.productId,
                    decoration: choice?.kind ?? 'ribbon',
                    shadeId,
                    floristChoice: !choice?.shade?.system,
                  });
                }}
              />

              <p className="sf-decor-dialog__hint">
                Оформление считаем один раз на букет, сколько бы веток в нём ни было.
              </p>
            </div>

            <footer className="sf-decor-dialog__foot">
              <p className="sf-decor-dialog__summary">
                {decorFooterSummary(request.qty, choice)}
                <strong>{formatPriceFromMinor(quote.totalMinor.toString())}</strong>
              </p>
              <button type="button" className="sf-decor-dialog__cta" onClick={confirm}>
                {request.ctaLabel ?? 'В корзину'}
              </button>
            </footer>
          </div>
        ) : null}
      </dialog>
    </RoseDecorContext.Provider>
  );
}
