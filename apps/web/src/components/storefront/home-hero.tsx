import { ArrowIcon } from './site-icons';
import { HomeHeroMedia } from './home-hero-media';
import { ScrollToLink } from './tracked-link';

type Props = {
  h1: string;
  city: string;
  imageUrl: string;
  bouquetsAnchor: string;
  rosesAnchor: string;
  workingHours: string | null;
  roseFromLabel: string | null;
};

/** Compact commercial hero with direct paths to bouquets and roses. */
export function HomeHero({
  h1,
  city,
  imageUrl,
  bouquetsAnchor,
  rosesAnchor,
  workingHours,
  roseFromLabel,
}: Props) {
  const lead = roseFromLabel
    ? `\u0420\u043e\u0437\u044b \u043e\u0442 ${roseFromLabel} \u0437\u0430 \u0432\u0435\u0442\u043a\u0443. \u0411\u0443\u043a\u0435\u0442\u044b \u0434\u043b\u044f \u043e\u0441\u043e\u0431\u0435\u043d\u043d\u044b\u0445 \u043c\u043e\u043c\u0435\u043d\u0442\u043e\u0432 \u0438 \u043f\u0440\u043e\u0441\u0442\u043e \u0442\u0430\u043a.`
    : '\u0421\u0432\u0435\u0436\u0438\u0435 \u0446\u0432\u0435\u0442\u044b \u0438 \u0433\u043e\u0442\u043e\u0432\u044b\u0435 \u0431\u0443\u043a\u0435\u0442\u044b \u0441 \u0434\u043e\u0441\u0442\u0430\u0432\u043a\u043e\u0439 \u043f\u043e \u0433\u043e\u0440\u043e\u0434\u0443.';

  const metaBits = [
    workingHours ? `\u0421\u0435\u0433\u043e\u0434\u043d\u044f ${workingHours}` : null,
    '\u0411\u0435\u0440\u0435\u0436\u043d\u0430\u044f \u0434\u043e\u0441\u0442\u0430\u0432\u043a\u0430 \u043f\u043e \u0413\u0440\u043e\u0434\u043d\u043e',
    '\u0424\u043e\u0442\u043e \u0431\u0443\u043a\u0435\u0442\u0430 \u043f\u0435\u0440\u0435\u0434 \u043e\u0442\u043f\u0440\u0430\u0432\u043a\u043e\u0439 \u043f\u043e \u0437\u0430\u043f\u0440\u043e\u0441\u0443',
  ].filter(Boolean);

  return (
    <section className="sf-hh" aria-labelledby="home-h1">
      <div className="sf-hh__stage">
        <HomeHeroMedia
          imageUrl={imageUrl}
          alt={'\u0410\u0432\u0442\u043e\u0440\u0441\u043a\u0438\u0439 \u0431\u0443\u043a\u0435\u0442 BUKET \u21161'}
        />
        <div className="sf-hh__veil" aria-hidden />
        <div className="sf-hh__copy sf-container-wide">
          <p className="sf-hh__kicker">{'BUKET \u21161'} · {city}</p>
          <h1 id="home-h1" className="sf-hh__title">
            {h1}
          </h1>
          <p className="sf-hh__lead">{lead}</p>
          {metaBits.length > 0 ? <p className="sf-hh__meta">{metaBits.join(' · ')}</p> : null}
          <div className="sf-hh__actions">
            <ScrollToLink targetId={bouquetsAnchor} className="sf-btn sf-btn--light">
              {'\u0412\u044b\u0431\u0440\u0430\u0442\u044c \u0431\u0443\u043a\u0435\u0442'}
              <ArrowIcon />
            </ScrollToLink>
            <ScrollToLink targetId={rosesAnchor} className="sf-btn sf-btn--ghost-light">
              {'\u0412\u044b\u0431\u0440\u0430\u0442\u044c \u0440\u043e\u0437\u044b'}
            </ScrollToLink>
          </div>
        </div>
      </div>
    </section>
  );
}
