import { MIN_STEM_LINE_QUANTITY } from '@bouquet-one/contracts';
import { ArrowIcon } from './site-icons';
import { HomeHeroMedia } from './home-hero-media';
import { ScrollToLink } from './tracked-link';

type Props = {
  h1: string;
  city: string;
  imageUrl: string;
  /** Anchor of the first product block. */
  productsAnchor: string;
  workingHours: string | null;
};

/**
 * Tall full-bleed hero: boutique photo, brand H1, one CTA.
 * Motion lives in CSS + soft pointer parallax on the photo.
 */
export function HomeHero({ h1, city, imageUrl, productsAnchor, workingHours }: Props) {
  const metaBits = [
    workingHours ? `ежедневно ${workingHours}` : null,
    'фото букета перед отправкой',
    `розы от ${MIN_STEM_LINE_QUANTITY} штук`,
  ].filter(Boolean);

  return (
    <section className="sf-hh" aria-labelledby="home-h1">
      <div className="sf-hh__stage">
        <HomeHeroMedia imageUrl={imageUrl} alt="Интерьер цветочного бутика BUKET №1" />
        <div className="sf-hh__veil" aria-hidden />
        <div className="sf-hh__copy sf-container-wide">
          <p className="sf-hh__kicker">Бесплатная доставка по {city}</p>
          <h1 id="home-h1" className="sf-hh__title">
            {h1}
          </h1>
          <p className="sf-hh__lead">Большой выбор цветов на любой вкус</p>
          {metaBits.length > 0 ? <p className="sf-hh__meta">{metaBits.join(' · ')}</p> : null}
          <div className="sf-hh__actions">
            <ScrollToLink targetId={productsAnchor} className="sf-btn sf-btn--light">
              Выбрать букет
              <ArrowIcon />
            </ScrollToLink>
          </div>
        </div>
        <ScrollToLink
          targetId={productsAnchor}
          className="sf-hh__scroll"
          aria-label="К каталогу"
        >
          <span className="sf-hh__scroll-chevron" aria-hidden />
        </ScrollToLink>
      </div>
    </section>
  );
}
