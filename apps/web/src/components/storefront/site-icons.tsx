type IconProps = { className?: string };

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export function PhoneIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M7.2 4.8h2.4l1.2 3-1.6 1.2a11 11 0 0 0 5.6 5.6l1.2-1.6 3 1.2v2.4A1.6 1.6 0 0 1 17.4 18 13.2 13.2 0 0 1 6 6.6a1.6 1.6 0 0 1 1.2-1.8Z" />
    </svg>
  );
}

export function PinIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M12 20.5s6-5.4 6-10.2a6 6 0 0 0-12 0c0 4.8 6 10.2 6 10.2Z" />
      <circle cx="12" cy="10.3" r="2.1" />
    </svg>
  );
}

export function ClockIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.8V12l2.8 1.8" />
    </svg>
  );
}

export function HeartIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M12 19.5s-6.6-4.1-6.6-8.7a3.95 3.95 0 0 1 6.6-2.9 3.95 3.95 0 0 1 6.6 2.9c0 4.6-6.6 8.7-6.6 8.7Z" />
    </svg>
  );
}

export function BagIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M3 4h2.2l2 10.4a1.8 1.8 0 0 0 1.8 1.4h7.6a1.8 1.8 0 0 0 1.7-1.3L20 8H6.2" />
      <circle cx="9.5" cy="19.5" r="1.3" />
      <circle cx="16.5" cy="19.5" r="1.3" />
    </svg>
  );
}

export function MenuIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function CloseIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M6 6 18 18M18 6 6 18" />
    </svg>
  );
}

export function ArrowIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function ChevronIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

export function TelegramIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M20.7 4.3 2.9 11.2c-1.2.5-1.2 1.2-.2 1.5l4.6 1.4 1.7 5.4c.2.6.4.8.9.8.4 0 .6-.2.9-.4l2.2-2.1 4.6 3.4c.8.5 1.4.2 1.6-.8l3-14.1c.3-1.2-.5-1.8-1.5-1.3ZM9 13.8l8.6-5.4c.4-.3.8-.1.5.2l-7.1 6.4-.3 3.1L9 13.8Z" />
    </svg>
  );
}

export function InstagramIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="3.8" />
      <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TruckIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M3 6.5h11v9H3zM14 9.5h3.6l3 3.2v2.8H14" />
      <circle cx="7" cy="17.5" r="1.7" />
      <circle cx="17" cy="17.5" r="1.7" />
    </svg>
  );
}

export function CameraIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z" />
      <circle cx="12" cy="13.2" r="3.2" />
    </svg>
  );
}

export function WalletIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M4 7.5h14.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V6.5A1.5 1.5 0 0 1 5.5 5H16" />
      <path d="M15.5 13.2h2" />
    </svg>
  );
}

export function ChatIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.4-4A8 8 0 1 1 20 11.5Z" />
    </svg>
  );
}

export function CatalogIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <rect x="4" y="4" width="7" height="7" rx="1.4" />
      <rect x="13" y="4" width="7" height="7" rx="1.4" />
      <rect x="4" y="13" width="7" height="7" rx="1.4" />
      <rect x="13" y="13" width="7" height="7" rx="1.4" />
    </svg>
  );
}

export function ArrowOutIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  );
}

export function CartGlyph({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke} strokeWidth={1.8}>
      <path d="M6 7h15l-1.4 8.2a2 2 0 0 1-2 1.6H9.2a2 2 0 0 1-2-1.6L5.2 4H3" />
      <circle cx="10" cy="20" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="17" cy="20" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function FlowerIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 4.5c1.6 1.6 1.6 3.7 0 5.3-1.6-1.6-1.6-3.7 0-5.3ZM19.5 12c-1.6 1.6-3.7 1.6-5.3 0 1.6-1.6 3.7-1.6 5.3 0ZM12 19.5c-1.6-1.6-1.6-3.7 0-5.3 1.6 1.6 1.6 3.7 0 5.3ZM4.5 12c1.6-1.6 3.7-1.6 5.3 0-1.6 1.6-3.7 1.6-5.3 0Z" />
    </svg>
  );
}

export function GiftIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M4 11h16v9.5H4zM3.5 7.5h17V11h-17zM12 7.5v13" />
      <path d="M12 7.5c-1.8-2.8-4.8-2.2-4.8-.2S10.4 9.2 12 7.5ZM12 7.5c1.8-2.8 4.8-2.2 4.8-.2S13.6 9.2 12 7.5Z" />
    </svg>
  );
}

export function CardIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M8 10h8M8 13.5h5" />
    </svg>
  );
}

export function TagIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M3.8 12.2 11.5 4.5h7.2A1.8 1.8 0 0 1 20.5 6.3v7.2l-7.7 7.7a1.4 1.4 0 0 1-2 0L3.8 14.2a1.4 1.4 0 0 1 0-2Z" />
      <circle cx="15.2" cy="8.8" r="1.2" />
    </svg>
  );
}

export function BouquetIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M12 14.5c-2.4-2.2-5.5-2.4-5.5-5.2A2.7 2.7 0 0 1 12 7a2.7 2.7 0 0 1 5.5 2.3c0 2.8-3.1 3-5.5 5.2Z" />
      <path d="M12 14.5 9.5 21h5L12 14.5ZM8.2 18.5h7.6" />
    </svg>
  );
}

export function HelpIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <circle cx="12" cy="12" r="8" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8" />
      <circle cx="12" cy="16.4" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ShopIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M4 9.5 5.8 4.8h12.4L20 9.5" />
      <path d="M5 9.5h14v9.2H5zM9 18.7V13h6v5.7" />
    </svg>
  );
}

export function StarIcon({ className = 'sf-icon' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="m12 4.2 2.1 4.4 4.8.7-3.5 3.4.8 4.8L12 15.3l-4.2 2.2.8-4.8-3.5-3.4 4.8-.7L12 4.2Z" />
    </svg>
  );
}
