import { HOME_PERKS, type HomePerkId } from '@/lib/home-content';
import { CameraIcon, ChatIcon, TruckIcon, WalletIcon } from './site-icons';

const ICONS: Record<HomePerkId, typeof TruckIcon> = {
  nearby: TruckIcon,
  photo: CameraIcon,
  payment: WalletIcon,
  help: ChatIcon,
};

/** Compact row of real service terms under the hero. */
export function HomePerks() {
  return (
    <section className="sf-hp" aria-label="Условия заказа">
      <ul className="sf-hp__list sf-container-wide">
        {HOME_PERKS.map((perk) => {
          const Icon = ICONS[perk.id];
          return (
            <li key={perk.id} className="sf-hp__item">
              <span className="sf-hp__icon">
                <Icon />
              </span>
              <span>
                <strong>{perk.title}</strong>
                <span>{perk.text}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
