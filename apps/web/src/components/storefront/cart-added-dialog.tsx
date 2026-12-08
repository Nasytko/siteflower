'use client';

import Image from 'next/image';
import Link from 'next/link';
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
import { cartCompositionCount, readCart } from '@/lib/cart';
import { trackEvent } from '@/lib/analytics';
import {
  defaultShade,
  type RoseDecorChoice,
  type RoseDecorKind,
  type RoseDecorOption,
} from '@/lib/rose-decoration';
import { RoseDecorPicker } from './rose-decor-picker';

export type CartAddedItem = {
  name: string;
  imageUrl?: string | null;
  /** For example «15 роз · лента атласная». */
  detail?: string | null;
  totalLabel?: string | null;
  /**
   * Rose composition editor inline in this window: the buyer can still switch Лента/Упаковка and
   * the shade without leaving the confirmation. Money comes from the caller's own quote helpers —
   * this dialog only renders the picker and delegates the write.
   */
  decoration?: CartAddedDecoration | null;
};

export type CartAddedDecoration = {
  productId: string;
  variantId?: string;
  /** Funnel entry the line came from — keeps § 13 analytics attributable. */
  entry: 'catalog' | 'product' | 'cart';
  options: RoseDecorOption[];
  choice: RoseDecorChoice;
  /** Surcharge of one decoration kind for this composition. */
  surchargeOf: (option: RoseDecorOption) => bigint;
  /** Persists the new choice and returns the refreshed summary strings. */
  onChange: (choice: RoseDecorChoice) => { detail?: string | null; totalLabel?: string | null };
};

type CartDialogApi = {
  showAdded: (item: CartAddedItem) => void;
};

const CartDialogContext = createContext<CartDialogApi | null>(null);

/** Falls back to a no-op so cards still work outside the storefront layout. */
export function useCartAddedDialog(): CartDialogApi {
  return useContext(CartDialogContext) ?? { showAdded: () => {} };
}

export function CartAddedDialogProvider({ children }: { children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [item, setItem] = useState<CartAddedItem | null>(null);
  const [choice, setChoice] = useState<RoseDecorChoice | null>(null);
  const [cartCount, setCartCount] = useState(0);

  const close = useCallback(() => {
    dialogRef.current?.close();
  }, []);

  const showAdded = useCallback((next: CartAddedItem) => {
    setItem(next);
    setChoice(next.decoration?.choice ?? null);
    setCartCount(cartCompositionCount(readCart()));
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function applyDecor(next: RoseDecorChoice) {
    const decoration = item?.decoration;
    if (!decoration || !item) return;
    const patch = decoration.onChange(next);
    setItem({
      ...item,
      detail: patch.detail ?? item.detail,
      totalLabel: patch.totalLabel ?? item.totalLabel,
    });
    setChoice(next);
    // Two identical compositions merge into one line, so the count can drop here.
    setCartCount(cartCompositionCount(readCart()));
  }

  function onDecorKind(kind: RoseDecorKind) {
    const decoration = item?.decoration;
    const option = decoration?.options.find((row) => row.kind === kind);
    if (!decoration || !option) return;
    applyDecor({ kind, option, shade: defaultShade(option) });
    trackEvent('rose_decoration_type_selected', {
      productId: decoration.productId,
      variantId: decoration.variantId ?? '',
      decoration: kind,
      entry: decoration.entry,
    });
  }

  function onDecorShade(shadeId: string) {
    const decoration = item?.decoration;
    if (!decoration || !choice) return;
    const shade =
      choice.option.shades.find((row) => row.id === shadeId) ?? defaultShade(choice.option);
    applyDecor({ ...choice, shade });
    trackEvent('rose_decoration_shade_selected', {
      productId: decoration.productId,
      variantId: decoration.variantId ?? '',
      decoration: choice.kind,
      shadeId,
      floristChoice: shade?.system === true,
      entry: decoration.entry,
    });
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClick = (event: MouseEvent) => {
      // Backdrop click: the dialog element itself is the target outside the panel.
      if (event.target === dialog) dialog.close();
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
  }, []);

  const api = useMemo(() => ({ showAdded }), [showAdded]);

  return (
    <CartDialogContext.Provider value={api}>
      {children}
      <dialog
        ref={dialogRef}
        className="sf-cart-added"
        aria-labelledby="sf-cart-added-title"
      >
        <div className="sf-cart-added__panel">
          <button
            type="button"
            className="sf-cart-added__close"
            aria-label="Закрыть"
            onClick={close}
          >
            ×
          </button>

          <p id="sf-cart-added-title" className="sf-cart-added__title">
            <span className="sf-cart-added__check" aria-hidden>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m3.5 8.4 2.9 2.9 6-6.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            Добавлено в корзину
          </p>

          {item ? (
            <div className="sf-cart-added__item">
              <div className="sf-cart-added__thumb">
                {item.imageUrl ? (
                  <Image src={item.imageUrl} alt="" fill sizes="4.5rem" className="object-cover" />
                ) : null}
              </div>
              <div className="sf-cart-added__meta">
                <p className="sf-cart-added__name">{item.name}</p>
                {item.detail ? <p className="sf-cart-added__detail">{item.detail}</p> : null}
                {item.totalLabel ? (
                  <p className="sf-cart-added__total">{item.totalLabel}</p>
                ) : null}
              </div>
            </div>
          ) : null}

          {item?.decoration && choice ? (
            <div className="sf-cart-added__decor">
              <p className="sf-cart-added__decor-label">Оформление букета</p>
              <RoseDecorPicker
                options={item.decoration.options}
                value={choice}
                surchargeOf={item.decoration.surchargeOf}
                onKind={onDecorKind}
                onShade={onDecorShade}
              />
              <p className="sf-cart-added__decor-hint">
                Считаем один раз на букет — можно поменять прямо здесь.
              </p>
            </div>
          ) : null}

          <div className="sf-cart-added__actions">
            <Link href="/checkout" className="sf-cart-added__primary" onClick={close}>
              Оформить заказ
            </Link>
            <button type="button" className="sf-cart-added__secondary" onClick={close}>
              Продолжить покупки
            </button>
          </div>

          {cartCount > 0 ? (
            <Link href="/cart" className="sf-cart-added__cart-link" onClick={close}>
              Открыть корзину ({cartCount})
            </Link>
          ) : null}
        </div>
      </dialog>
    </CartDialogContext.Provider>
  );
}
