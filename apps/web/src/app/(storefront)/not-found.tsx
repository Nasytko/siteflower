import Link from 'next/link';
import { HistoryBackButton } from '@/components/history-back-button';
import {
  pickHeadline,
  StorefrontLost,
} from '@/components/storefront/storefront-lost';

const LOST_HEADLINES = [
  'Такой страницы нет даже в блокноте флориста',
  'Этот букет уже кто-то унёс',
  'Ссылка завяла раньше букета',
  'Искали — нашли только ленты',
] as const;

export default function StorefrontNotFound() {
  return (
    <main
      id="main-content"
      className="sf-not-found relative flex min-h-[70vh] flex-col justify-center overflow-hidden py-14"
    >
      <div className="sf-not-found__glow" aria-hidden />
      <div className="sf-container relative mx-auto w-full max-w-3xl">
        <StorefrontLost
          mark="code"
          headingLevel={1}
          badge="закрыто"
          kicker="404 · страница не в наличии"
          title={pickHeadline(LOST_HEADLINES)}
          text="Ссылка могла устареть или вести на букет, который ещё не собран. Вот то, что точно стоит на полке."
          actions={
            <>
              <Link href="/" className="sf-btn sf-btn--primary">
                На главную
              </Link>
              <HistoryBackButton fallbackHref="/" className="sf-btn sf-btn--outline">
                Вернуться назад
              </HistoryBackButton>
            </>
          }
          railLabel="А цветы вот где:"
          railAria="Разделы каталога"
        />
      </div>
    </main>
  );
}
