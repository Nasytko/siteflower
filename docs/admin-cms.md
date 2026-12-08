# Admin / CMS

Admin UI lives in `apps/web` under `/admin` (route group `(admin)`). It calls the same Commerce API as the storefront. No separate admin deployable in v1.

Merchandising model: [catalog.md](./catalog.md).

## Implemented

- Auth (session cookie, RBAC, CSRF, audit)
- Users & roles (system roles)
- Catalog products / variants / media / publish
- Dictionaries: flower structure, ribbon & packaging, catalog pages
- Promotions (`/admin/promotions`)
- Storefront settings (including budget ranges); homepage layout is fixed (no admin block editor)
- Legal entity + versioned legal documents
- ERP outbox admin (status, events, retry, simulator test)
- Fulfillment (delivery / pickup windows)
- Orders list / detail / status transitions / cancel

## Navigation (summary)

| Group | Sections |
| --- | --- |
| Работа | Заказы |
| Каталог | Товары, Справочники (вкладки: Цветы, Лента и упаковка, Страницы каталога), Акции, Бестселлеры |
| Витрина | Настройки магазина, Получение и доставка, Юридическая информация |
| Система | ERP, Пользователи, Аудит, Медиа / Site Health |

Category, Style, and Collections admin UIs were removed; do not reintroduce them. Homepage block editor was removed; do not reintroduce it. Occasion / recipient dictionaries («Повод», «Кому», «К празднику») were removed with migration `20261208180000_drop_occasion_recipient_taxonomies`; do not reintroduce them.

## Still out of scope (do not implement in current phases)

- Payments / ExpressPay
- NewERP application itself (SiteFlower outbox/simulator admin UI already exists)
- Customer accounts
- MFA / email password reset
- Custom roles editor
- Site Health dashboard includes media diagnostics at `/admin/media-health` (SITE_HEALTH_READ)

## Rules

- Admin mutations must write AuditLog in the same transaction when changing sensitive state
- Storefront never reads admin-only fields
- Preview routes stay noindex
