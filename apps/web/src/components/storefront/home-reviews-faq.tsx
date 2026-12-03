import { HOME_FAQ } from '@/lib/home-content';
import { ChevronIcon, InstagramIcon, PinIcon } from './site-icons';

type Props = {
  mapsHref: string | null;
  instagramUrl: string | null;
};

/**
 * Reviews + FAQ. No invented quotes — only links to real public review channels.
 */
export function HomeReviewsFaq({ mapsHref, instagramUrl }: Props) {
  return (
    <section className="sf-home-section">
      <div className="sf-rf sf-container-wide">
        <div id="reviews" className="sf-rf__reviews sf-anchor">
          <h2 className="sf-home-h2">Отзывы покупателей</h2>
          <div className="sf-rf__empty">
            <p>Мнения покупателей — в Яндекс Картах и Instagram магазина.</p>
            {mapsHref || instagramUrl ? (
              <div className="sf-rf__links">
                {mapsHref ? (
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sf-btn sf-btn--outline sf-btn--sm"
                  >
                    <PinIcon />
                    Яндекс Карты
                  </a>
                ) : null}
                {instagramUrl ? (
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sf-btn sf-btn--outline sf-btn--sm"
                  >
                    <InstagramIcon />
                    Instagram
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div id="faq" className="sf-rf__faq sf-anchor">
          <h2 className="sf-home-h2">Частые вопросы</h2>
          <div className="sf-faq">
            {HOME_FAQ.map((item) => (
              <details key={item.question} className="sf-faq__item">
                <summary className="sf-faq__q">
                  <h3>{item.question}</h3>
                  <ChevronIcon className="sf-faq__chevron" />
                </summary>
                <p className="sf-faq__a">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
