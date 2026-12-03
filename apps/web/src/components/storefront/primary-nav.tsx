import type { NavigationPanelLayout } from '@bouquet-one/contracts';

export type PrimaryNavChild = {
  id?: string;
  label: string;
  href: string;
  imageUrl?: string | null;
};

export type PrimaryNavGroup = {
  id: string;
  label: string;
  iconKey?: string | null;
  children: PrimaryNavChild[];
};

export type PrimaryNavItem = {
  id: string;
  label: string;
  href: string;
  /** Promotional emphasis — used once, for Акции. */
  accent?: boolean;
  panelLayout?: NavigationPanelLayout;
  /** Flat links when there are no groups (COLUMNS) or TILES grid. */
  children?: PrimaryNavChild[];
  /** Column groups mapped from NavigationMenu. */
  groups?: PrimaryNavGroup[];
};
