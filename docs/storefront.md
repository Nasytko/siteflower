# Storefront

Public catalog + constrained CMS for БУКЕТ №1 (Grodno).

Catalog filters, promotions, and bestsellers: [catalog.md](./catalog.md).

## Public routes

| Path | Purpose |
| --- | --- |
| `/` | Homepage (hero photo + fixed commercial blocks in code) |
| `/catalog`, `/catalog/[slug]` | Catalog hub / category PLP + filters |
| `/products/[slug]` | Product PDP (canonical slug) |
| `/akcii` | Effective promotions |
| `/cvety`, `/cvety/[slug]` | Flowers hub / landing |
| `/povod`, `/povod/[slug]` | Occasions hub / landing |
| `/komu`, `/komu/[slug]` | Recipients hub / landing |
| `/favorites` | Favorites (client-only) |
| `/dostavka`, `/o-nas`, `/kontakty` | Static business pages |

Legacy `/bukety`, `/bukety/[slug]`, `/collections` permanently redirect (see `apps/web/next.config.ts`).

## Homepage

Layout and copy (kicker, lead, CTA, shelves, perks) live in code. Admin manages:

- hero **background photo** (`PATCH /admin/storefront/homepage/hero-slides`)
- SEO title / description / H1 (`PATCH /admin/storefront/homepage/seo`)

Stored homepage JSON no longer carries CMS sections / discovery tiles / perk lists.

## Admin storefront config

| Path | Permission | API |
| --- | --- | --- |
| `/admin/storefront/settings` | `SETTINGS_READ` / `SETTINGS_UPDATE` | `GET/PATCH /api/v1/admin/storefront/settings` |
| `/admin/storefront/hero` | `CONTENT_READ` / `CONTENT_UPDATE` | hero photo |
| `/admin/seo` | `SEO_READ` / `SEO_UPDATE` | homepage SEO |

Related merchandising admin: `/admin/promotions`, `/admin/bestsellers` (see [admin-cms.md](./admin-cms.md)).

## Dev catalog seed

Idempotent upsert of published bouquets, taxonomies, budget ranges, promotions/bestsellers as needed, local placeholder media, and storefront defaults.

```bash
# from repo root — refused unless NODE_ENV is not production AND ALLOW_DEV_CATALOG_SEED=true
# also refuses DATABASE_URL hosts that look like production (rds, neon, supabase, …)
ALLOW_DEV_CATALOG_SEED=true pnpm seed:dev-catalog
```

Media files are written under `MEDIA_LOCAL_ROOT` (default `./storage/media`) as solid-color JPEG placeholders with one WebP derivative — no hotlinked stock photos.

## SEO: filters, canonical, noindex

- **Canonical product URL** is always `/products/{canonicalSlug}`. Old slugs resolve via `SlugRedirect` and should redirect, not compete.
- **Filtered catalog URLs** (`?flower=…`, `?min=…`, sort, etc.) are discovery aids: prefer `noindex` (or omit from sitemap) so filter permutations do not create thin duplicate index entries.
- **Environment indexing**: non-production stays `noindex` unless `ALLOW_INDEXING=true`. Production indexes by default; set `ALLOW_INDEXING=false` only for deliberate holdbacks.

## Favorites

Favorites are **local-only** (`localStorage`, key `bouquet-one:favorites:v1`). No auth, no server sync in this phase. The shape (`productId`, `slug`, `savedAt`) is ready for a future account sync without rewriting the client API.
