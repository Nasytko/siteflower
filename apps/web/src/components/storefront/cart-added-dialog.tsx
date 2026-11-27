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
import { readCart } from '@/lib/cart';
import { cartCompositionCount } from '@/lib/cart-labels';

export type CartAddedItem = {
  name: string;
  imageUrl?: string | null;
  /** For example «15 роз · лента атласная». */
  detail?: string | null;
  totalLabel?: string | null;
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
  const [cartCount, setCartCount] = useState(0);

  const close = useCallback(() => {
    dialogRef.current?.close();
  }, []);

  const showAdded = useCallback((next: CartAddedItem) => {
    setItem(next);
    setCartCount(cartCompositionCount(readCart()));
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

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
