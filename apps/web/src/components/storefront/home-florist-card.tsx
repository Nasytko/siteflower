import { ChatIcon, PhoneIcon, TelegramIcon } from './site-icons';
import { TrackedLink } from './tracked-link';

type Props = {
  telegramUrl: string | null;
  telHref: string | null;
};

/**
 * Consultation card next to bouquets.
 * Telegram is the primary CTA when an official URL is configured; otherwise phone only.
 */
export function HomeFloristCard({ telegramUrl, telHref }: Props) {
  if (!telegramUrl && !telHref) return null;
  return (
    <aside className="sf-florist" aria-labelledby="florist-title">
      <span className="sf-florist__icon">{telegramUrl ? <TelegramIcon /> : <ChatIcon />}</span>
      <h3 id="florist-title" className="sf-florist__title">
        Поможем выбрать букет
      </h3>
      <p className="sf-florist__text">
        Расскажите о поводе и бюджете. Подберём цветы специально для вас
      </p>
      <div className="sf-florist__actions">
        {telegramUrl ? (
          <TrackedLink
            href={telegramUrl}
            className="sf-btn sf-btn--light"
            track={{ event: 'contact_click', payload: { channel: 'telegram', placement: 'florist' } }}
          >
            <TelegramIcon />
            Написать флористу
          </TrackedLink>
        ) : null}
        {telHref ? (
          <TrackedLink
            href={telHref}
            className={telegramUrl ? 'sf-btn sf-btn--ghost-light' : 'sf-btn sf-btn--light'}
            track={{ event: 'contact_click', payload: { channel: 'phone', placement: 'florist' } }}
          >
            <PhoneIcon />
            Позвонить нам
          </TrackedLink>
        ) : null}
      </div>
    </aside>
  );
}
