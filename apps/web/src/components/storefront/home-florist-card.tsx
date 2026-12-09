import { InstagramIcon, PhoneIcon, TelegramIcon } from './site-icons';
import { TrackedLink } from './tracked-link';

type Props = {
  telegramUrl: string | null;
  telHref: string | null;
  phone: string | null;
  instagramUrl: string | null;
  workingHours: string | null;
};

/**
 * Consultation band under the bouquet shelf. Telegram is the primary CTA when an
 * official URL is configured; the phone number is shown as digits so the tap target
 * answers the buyer's real question («позвонить сейчас?»), not the channel name.
 * Only terms verified in HOME_PERKS / HOME_FAQ are quoted here.
 */
export function HomeFloristCard({
  telegramUrl,
  telHref,
  phone,
  instagramUrl,
  workingHours,
}: Props) {
  if (!telegramUrl && !telHref && !instagramUrl) return null;
  const telegramFirst = Boolean(telegramUrl);

  return (
    <aside className="sf-florist" aria-labelledby="florist-title">
      <div className="sf-florist__lead">
        <p className="sf-florist__kicker">
          {workingHours ? `Сегодня ${workingHours}` : 'Флорист на связи'}
        </p>
        <h3 id="florist-title" className="sf-florist__title">
          Подберём букет под повод и бюджет
        </h3>
        <p className="sf-florist__text">
          Напишите, что за случай и сколько готовы потратить — пришлём варианты. Фото букета перед
          отправкой, доставка по Гродно бесплатно.
        </p>
      </div>

      <div className="sf-florist__actions">
        {telegramUrl ? (
          <TrackedLink
            href={telegramUrl}
            className="sf-btn sf-btn--light"
            track={{
              event: 'contact_click',
              payload: { channel: 'telegram', placement: 'florist' },
            }}
          >
            <TelegramIcon />
            Написать флористу
          </TrackedLink>
        ) : null}
        {telHref ? (
          <TrackedLink
            href={telHref}
            className={telegramFirst ? 'sf-btn sf-btn--ghost-light' : 'sf-btn sf-btn--light'}
            track={{ event: 'contact_click', payload: { channel: 'phone', placement: 'florist' } }}
          >
            <PhoneIcon />
            {phone ?? 'Позвонить'}
          </TrackedLink>
        ) : null}
        {instagramUrl ? (
          <TrackedLink
            href={instagramUrl}
            className="sf-btn sf-btn--ghost-light"
            track={{
              event: 'contact_click',
              payload: { channel: 'instagram', placement: 'florist' },
            }}
          >
            <InstagramIcon />
            Написать в Instagram
          </TrackedLink>
        ) : null}
      </div>
    </aside>
  );
}
