export type JsonLd = Record<string, unknown>;

export function buildJsonLd(data: JsonLd): JsonLd {
  return {
    '@context': 'https://schema.org',
    ...data,
  };
}

export function buildOrganizationJsonLd(input: {
  name: string;
  url: string;
  logoUrl?: string;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  alternateName?: string | string[] | null;
  workingHours?: string | null;
  /** Official profiles; empty values are dropped. */
  sameAs?: Array<string | null | undefined>;
}): JsonLd {
  const sameAs = (input.sameAs ?? []).filter((url): url is string => Boolean(url?.trim()));
  const openingHours = schemaOpeningHours(input.workingHours);
  return buildJsonLd({
    '@type': 'Florist',
    name: input.name,
    ...(input.alternateName
      ? {
          alternateName: Array.isArray(input.alternateName)
            ? input.alternateName
            : [input.alternateName],
        }
      : {}),
    url: input.url,
    ...(input.logoUrl ? { logo: input.logoUrl } : {}),
    ...(input.phone ? { telephone: input.phone } : {}),
    ...(openingHours ? { openingHours } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
    address: {
      '@type': 'PostalAddress',
      ...(input.address ? { streetAddress: input.address } : {}),
      addressLocality: input.city || 'Гродно',
      addressCountry: 'BY',
      postalCode: '230000',
    },
  });
}

/** «9:00–21:00» → schema.org «Mo-Su 09:00-21:00»; unknown formats are omitted. */
export function schemaOpeningHours(raw: string | null | undefined): string | null {
  const match = raw?.trim().match(/^(\d{1,2})[:.](\d{2})\s*[–—-]\s*(\d{1,2})[:.](\d{2})$/u);
  if (!match) return null;
  const [, h1, m1, h2, m2] = match;
  return `Mo-Su ${h1!.padStart(2, '0')}:${m1}-${h2!.padStart(2, '0')}:${m2}`;
}

export function buildFaqJsonLd(items: ReadonlyArray<{ question: string; answer: string }>): JsonLd {
  return buildJsonLd({
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  });
}

export function buildWebSiteJsonLd(input: {
  name: string;
  alternateName: string[];
  url: string;
}): JsonLd {
  return buildJsonLd({
    '@type': 'WebSite',
    name: input.name,
    alternateName: input.alternateName,
    url: input.url,
    inLanguage: 'ru-BY',
    publisher: {
      '@type': 'Florist',
      name: input.name,
      alternateName: input.alternateName,
    },
  });
}

/** Serialize JSON-LD for safe embedding in a <script type="application/ld+json"> tag. */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
