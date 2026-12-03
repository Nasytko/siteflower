/**
 * `audit_logs.entity_id` is UUID. Singleton tables (storefront_settings,
 * homepage_config, …) use integer `id = 1`, so we map them to this stable
 * sentinel instead of `String(1)` which breaks the transaction with a 500.
 */
export const SINGLETON_AUDIT_ENTITY_ID = '00000000-0000-4000-8000-000000000001';
