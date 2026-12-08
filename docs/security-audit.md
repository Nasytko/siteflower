# Security audit — BUKET №1 (SiteFlower)

| | |
| --- | --- |
| Версия | **v2 — повторная критическая перепроверка** (v1: 2026-12-06) |
| Дата v2 | 2026-12-07 |
| Ветка / коммит | `fix/sf-p2-audit-findings` @ `41d3b44` + незакоммиченное рабочее дерево |
| Роль | Senior Software Architect + Application Security Engineer |
| Метод v2 | Каждая находка v1 перечитана по исходному коду; часть проверена живыми прогонами (реальный HTTP-сервер, реальные сокеты, собранный standalone-бандл, `pnpm audit`). Выводы v1 **не принимались на веру** — см. § 1 (дельта) и § 5 (снятое) |
| Ограничение | Значения секретов не читались и не выводились. Прод не трогали: ни деплоя, ни изменений БД, ни коммитов. `docker` в этой среде отсутствует → проверка compose остаётся шагом на VPS (§ 15) |
| Статус | **Ничего не закоммичено.** P0 закрыты кодом и проверены локально; остальные пункты — план |
| Связанные документы | [security.md](security.md), [security-hardening.md](security-hardening.md), [auth.md](auth.md), [permissions.md](permissions.md), [audit.md](audit.md), [production-readiness.md](production-readiness.md), [release-runbook.md](release-runbook.md) |

---

## 0. Как читать эту версию

Классы:

- **P0** — эксплуатируемо сегодня или прямо ломает защиту в production. Закрывается немедленно.
- **P1** — реально, но закрывается за одну неделю либо упирается в решение (данные, схема, инфраструктура).
- **P2** — остаточный риск и гигиена. Осознанно принимаем, фиксируем в threat-model.
- **False Positive** — вывод v1 не подтвердился при проверке по коду/фактам. Снято, чтобы не платить за это временем.

Всё, что помечено «закрыто», лежит в рабочем дереве **без коммита** и покрыто тестами (см. § 14).

---

## 1. Дельта против v1

| ID (v1) | Было | Стало | Что дало перепроверку | Статус |
| --- | --- | --- | --- | --- |
| SEC-01 CSP | Высокая | **P0** | Факт верен (CSP не было ни на Next, ни на API), но предписанное в v1 лечение — нет. Enforced-CSP со `script-src 'self' 'unsafe-inline'` **не блокирует** inline-XSS, а Next 16 иначе не умеет: RSC-бутстрап — инлайновые `<script>`. Реализовано поэтапно (§ 2.3) | закрыто staged |
| SEC-02 Привязка сессии | Высокая | **P2** | Понижено. `HttpOnly` cookie из JS не читается, поэтому цепочка v1 «XSS → кража токена» не подтверждена; подтверждена цепочка «XSS → поездки по сессии», против которой привязка **бессильна** (тот же браузер, тот же UA, те же cookies). Привязка по UA ломает обновления браузера, по IP — мобильные сети | принято как риск |
| SEC-03 Секреты в web | Высокая | **P0** | Подтверждено и исправлено: у сервиса `web` больше нет `env_file`, только allowlist из 8 значений (§ 2.4) | закрыто |
| SEC-04 `Secure` у cookie | Средняя | **P0** | Повышено: единственная находка, при которой прод-инстанс легально отдаёт сессионную cookie по http. Флаг медиа и транспорт cookie разведены (§ 2.1) | закрыто |
| SEC-05 Retention | Средняя | **P1** | Подтверждено (0 `deleteMany` по времени). Не сделано: purge = удаление данных, а это отдельное решение (§ 3.1) | открыто |
| SEC-06 `hashIp` | Средняя | **P2** | Понижено: `ipHash` не участвует в авторизации и в проверке подписи — это поле аудита. HMAC нужен ради ротации ключа, не ради криптостойкости (§ 4.2) | открыто (1–2 ч) |
| SEC-07 MFA / step-up | Средняя | **P1** | Подтверждено как пробел; отдельная оценка пользы/цены — § 9. Требует миграции схемы, поэтому не сделано молча | открыто (нужно решение) |
| SEC-08 Password recovery | Средняя | **P2** | Это операционный пробел, а не уязвимость: безопасный путь (`admin-users.service.resetPassword`) отзывает сессии и в сервисе, и в ops-скрипте (FIX-02) | открыто |
| SEC-09 TRUST_PROXY | Средняя | **P1 + FP** | Развилась надвое. «Клиент может подставить свой IP» — **False Positive** для реальной топологии: проверено на живом сокете (§ 5.1). Реальный дефект — **тихая** деградация при `TRUST_PROXY=false` | деградация закрыта |
| SEC-10 Bot-токен в URL | Средняя | **P0** | Подтверждено, redact усилен до трёх правил (§ 2.2). Важная поправка к v1: в текущем коде токен **уже сегодня** не попадает в логи (`telegram.client.ts` печатает только фиксированные строки) — правка закрывает будущий транспорт, а не активную утечку | закрыто |
| SEC-11 Swagger в dev | Низкая | **P2** | Prod выключен по умолчанию, compose фиксирует `NODE_ENV=production`. Риск — только ручной запуск dev-режима на видимом хосте | принято |
| SEC-12 `POSTGRES_PASSWORD` в inspect | Низкая | **P2** | Требует root на хосте, то есть атакующий уже внутри. Перевод на `secrets:` — изменение прод-инфраструктуры, не делается без согласования (§ 3.3) | открыто (по решению) |
| SEC-13 Заголовки | Низкая | **P1** | Закрыто вместе с CSP: `Permissions-Policy` + `frame-ancestors` теперь на **всех** маршрутах Next, включая статические и 404 (§ 2.3) | закрыто |
| SEC-14 Argon2id | Низкая | **P2** | `needsRehash` + ленивая переоценка при логине — час работы, обратно совместимо | открыто |
| SEC-15 `DEV_RECOVERY_KEY` | Низкая | **P2** | Прод защищён двумя независимыми гейтами (`env.validation.ts` + геттер бросает) | принято |
| FIX-01 (v1) | — | **P0** | При перепроверке нашлась **регрессия собственного фикса**: строгий валидатор на чтении вешал сохранённые ранее значения вида `t.me/buket_n1` (§ 2.5) | закрыто |
| DEP (не проверялось в v1) | — | **P1** | `pnpm audit --prod`: было **32** (1 critical / 18 high / 10 moderate / 3 low), стало **4** (2 high / 2 moderate) — § 8 | закрыто частично |

---

## 2. P0 — закрыто кодом в этом проходе

### 2.1 `Secure` у админской cookie больше не зависит от флага медиа

**Где было:** `apps/api/src/auth/cookie.util.ts` — `secure: appConfig.isProduction && !appConfig.allowProductionLocalMedia`. Один флаг (`ALLOW_PRODUCTION_LOCAL_MEDIA`) решал две несвязанные задачи: где лежат файлы и как передаётся сессия. Оператор, включающий его «на час» для загрузки картинок, молча отправлял админскую cookie по http.

**Сделано:**
- `adminCookieSecure(appConfig)` — единственная точка истины: `Secure` включён при `NODE_ENV=production` всегда, кроме явного `ALLOW_INSECURE_ADMIN_COOKIE=true` (`cookie.util.ts`, используется и в `setSessionCookie`, и в `clearSessionCookie`).
- `ALLOW_INSECURE_ADMIN_COOKIE` — новая переменная env (`env.validation.ts`, `app-config.service.ts`) с комментарием «development / E2E only».
- `main.ts:33-35` — при включённом флаге в prod на каждом старте печатается `logger.error('ALLOW_INSECURE_ADMIN_COOKIE is on: the admin session cookie is issued WITHOUT Secure…')`. Тихо это включить нельзя.
- Playwright (`playwright.config.ts`) и `turbo.json` (проброс env) переведены на новый флаг, E2E-логин по `http://127.0.0.1` работает как раньше.
- `deploy/env/production.env.example` — явный `# NEVER set in production … ALLOW_INSECURE_ADMIN_COOKIE=false`.

**Доказательство:** `apps/api/src/auth/cookie.util.spec.ts` — 5 тестов (prod → `secure: true`, prod+opt-in → `false`, dev → `false`, `httpOnly`/`sameSite: 'lax'`/`path: '/'`, очистка cookie).

### 2.2 Bot-токен и tracking-токен вырезаются из любого логизируемого URL

**Где:** `apps/api/src/common/sanitize-sensitive-url.util.ts`. Потребители: `app.module.ts:71` (кастомный сериализатор pino для `url`) и `common/filters/global-exception.filter.ts:118` (путь в строке ошибки).

**Сделано — три правила вместо одного:**

```
/orders/track/<token>            → /orders/track/[REDACTED]
api.telegram.org/bot<token>/…    → api.telegram.org/bot[REDACTED]/…
/bot<digits>:<secret>…           → /bot[REDACTED]        (path-only форма)
```

**Честная рамка (поправка к v1):** активной утечки не было — `telegram.client.ts` в `catch` печатает только фиксированные строки (`:105-111`), а в `warn` уходит `description` из ответа Telegram (`:91`), никогда `err.message` и никогда URL. Токен уезжает в **path внешнего** запроса, то есть попадает в то, что мы не контролируем (egress-прокси, TLS-терминирующий NAT, будущий auto-instrumentation). Правка — страховка на будущее изменение транспорта, а не латание дыры. Операционная часть (отдельный бот с минимальными правами, egress без MITM, отзыв через @BotFather в runbook) остаётся в § 3.4.

**Доказательство:** `sanitize-sensitive-url.util.spec.ts` — 5 тестов, включая host-форму, path-форму и негативные (`/admin/bots-overview` остаётся нетронутым, чтобы redact не съедал легитимные пути).

### 2.3 CSP: корректная staged-политика вместо неработающей «строгой»

**Ключевое уточнение против v1.** Next 16 отдаёт RSC-пейлоад инлайновыми `<script>` и не даёт nonce конфигурационным `headers()`. Enforced-политика со `script-src 'self' 'unsafe-inline'` (как предлагал v1) **не блокирует** inline-выполнение, зато создаёт ложное ощущение защиты. Поэтому:

| Заголовок | Что содержит | Зачем |
| --- | --- | --- |
| `Content-Security-Policy` (enforced) | только `object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` | директивы, которые не могут задеть загрузку скриптов/стилов. Clickjacking (`frame-ancestors 'none'`), `<object>`/`<embed>`, подмена `<base>`, отправка формы на чужой хост — закрыты **уже сейчас** |
| `Content-Security-Policy-Report-Only` | полный fetch-policy: `default-src 'self'`, `script-src 'self' 'unsafe-inline'`, `style-src`, `img-src 'self' data: blob: <медиа-origins>`, `font-src`, `connect-src 'self'`, `frame-src 'self' https://*.yandex.*`, `worker-src`, `child-src`, `report-uri /csp-report` | это и есть цель. Report-Only **ничего не блокирует** — он собирает доказательства, что переход в enforce не сломает витрину, медиа и Яндекс.Карты |
| `Permissions-Policy` | `camera=(), microphone=(), usb=(), midi=(), payment=(), display-capture=(), interest-cohort=()` | `geolocation` сознательно оставлен на дефолте: его требует виджет Яндекс.Карт |

**Где:** `apps/web/src/lib/security-headers.ts` (новый) → `apps/web/next.config.ts` (`headers()`), одна запись с `source: '/:path*'`, чтобы не зависеть от того, как сервер склеивает дублирующиеся ключи. `img-src` **выводится из того же списка**, что и `images.remotePatterns` (`mediaOriginsFromPatterns()`), — политика и конфиг изображений не могут разойтись. `frame-src` оставляет живым виджет карты, которого нет в `remotePatterns`.

**Приёмник репортов:** `apps/web/src/app/csp-report/route.ts` + `apps/web/src/lib/csp-report.ts`. Путь сознательно **не** под `/api/`: nginx отдаёт весь `/api/*` контейнеру API (`location /api/ { proxy_pass 127.0.0.1:3001 }`), где такого роута нет, — с `report-uri /api/csp-report` приёмник был бы недостижим и этап Report-Only собирал бы пустоту. Приёмник неаутентифицирован (так устроены CSP-репорты), поэтому отбор сделан враждебновходным:

- тело читается потоком и обрывается на 16 KiB **в байтах** (не в UTF-16-символах), поэтому chunked-запрос с ложным `Content-Length` не заставляет контейнер буферизовать произвольный объём; после превышения поток `cancel()`-ится;
- на одного клиента — фиксированное окно `CSP_REPORT_WINDOW_MAX=30` POST в `CSP_REPORT_WINDOW_MS=60_000` (in-process Map с потолком `maxKeys`, без Redis и новых зависимостей); сверх бюджета ответ тот же `204`, но в лог не пишется ничего;
- репорты про **другой** host отбрасываются (`document-uri.host === Host` заголовка запроса);
- из URI сохраняется только путь: query и fragment вырезаются (там живут tracking-токены);
- `/orders/track/…` и `/bot…` в пути обезличиваются теми же правилами, что и в API;
- `script-sample`, `referrer` и `original-policy` **не логируются вообще** — они могут содержать контент страницы и бесполезны для триажа;
- на принятый POST — **ровно одна** строка `{"event":"csp_report","reports":[…]}`: json-file-драйвер docker режет лог по строкам, многострочная запись распадалась на пять записей и мешала `grep`/`uniq -c`;
- отключение одним флагом: `CSP_REPORTS_LOG=false`.

**Переход в enforce (следующий шаг, не этот):** перенести строку `reportOnlyCsp()` из `Content-Security-Policy-Report-Only` в `Content-Security-Policy`, предварительно убрав `'unsafe-inline'` из `script-src`/`style-src` и перейдя на nonce (`next/server` + `after()` в RSC-обёртке). До этого enforce-`script-src` не имеет смысла.

**Доказательство (живой собранный бандл, не только юниты):** `pnpm --filter @bouquet-one/web build` → `node scripts/start-standalone.mjs` → `curl -D - http://127.0.0.1:3000/robots.txt`:

```
Content-Security-Policy: object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' 'unsafe-inline'; … img-src 'self' data: blob: http://127.0.0.1:3001; … frame-src 'self' https://yandex.by https://*.yandex.by https://yandex.ru https://*.yandex.ru; …
Permissions-Policy: camera=(), microphone=(), usb=(), midi=(), payment=(), display-capture=(), interest-cohort=()
```

POST репорта с токеном в пути дал в stdout ровно:

```
csp_report {
  document: '/orders/track/[REDACTED]',
  directive: 'script-src',
  blocked: 'evil.test/bot[REDACTED]/x.js'
}
```

— без query (`?ref=abc` отсутствует), без `script-sample` (`alert(document.cookie)`), без `original-policy`, с кодом ответа 204. Юнит-покрытие: `security-headers.test.ts` (4) + `csp-report.test.ts` (9) + `csp-report-endpoint.test.ts` (8, с реальными chunked-телами).

**Почему enforce-часть безопасна для корзины/заказа:** в `apps/web/src` найдено 4 элементов `<form>` (`checkout-form.tsx`, `login-form.tsx`, `users-manager.tsx`, `promotions-manager.tsx`) — у всех `onSubmit` и ни у одного нет атрибута `action`, то есть ни одна форма не отправляется на чужой хост. `form-action 'self'` и `object-src 'none'` не задевают ни оформление заказа, ни админку; платежи на внешние шлюзы через `<form method=post>` в этом проекте отсутствуют. (Пятый файл списка, `taxonomy-crud.tsx`, удалён вместе со справочниками поводов/получателей — вывод это не меняет.)

### 2.4 Web-контейнер больше не держит секреты стека

**Где было:** `deploy/docker-compose.prod.yml` — `env_file: ${SHOPBUKET1_ENV_FILE}` у сервиса `web`, то есть тот же файл, что у `api` и `worker`: `DATABASE_URL`, `POSTGRES_PASSWORD`, `S3_SECRET_ACCESS_KEY`, `TELEGRAM_BOT_TOKEN`, `SESSION_HMAC_SECRET`, `ORDER_RECOVERY_ENCRYPTION_KEY`, ERP-триплет.

**Почему это важно:** web — единственный компонент, который рендерит чужой ввод и обращён наружу. Его компрометация (SSRF, RCE в парсере, злой зависимость сборки) раньше означала компрометацию БД, S3, ERP и Telegram **одновременно**.

**Сделано:** у `web` больше нет `env_file`; в `environment:` — явный allowlist из восьми значений: `NODE_ENV`, `API_URL`, `PORT`, `HOSTNAME`, `NEXT_PUBLIC_SITE_URL`, `ALLOW_INDEXING`, `REVALIDATE_SECRET`, `CSP_REPORTS_LOG`. Из них единственный секрет — `REVALIDATE_SECRET` (нужен для серверного вызова `/api/revalidate`), и то необязательный: без него API делает fail-soft no-op. `api` и `worker` остаются на `env_file` — им действительно нужен весь набор.

Проверено, что ничего не сломалось: медиа-origins вносятся в образ **build-аргументами** (`Dockerfile.web`), а рантайм-пакеты (`next`, `react`, `sharp`; `@aws-sdk` на web не используется) не читают переменные окружения. Оба билда и все 157 web-тестов зелёные.

**Что осталось на VPS:** `docker compose -p shopbuket1 -f deploy/docker-compose.prod.yml --env-file "$SHOPBUKET1_ENV_FILE" config` и `docker exec shopbuket1-web env | grep -cE 'POSTGRES_PASSWORD|S3_SECRET|BOT_TOKEN|HMAC_SECRET'` → должно быть 0. В этой среде docker отсутствует (§ 15).

### 2.5 Регрессия FIX-01: валидатор на чтении вешал админку и витрину

**Новая находка этой перепроверки.** FIX-01 из v1 ввёл `requirePublicHttpUrl()` и применил его **и на записи, и на чтении**. На чтении это означало:

- строка, сохранённая до фикса в формате `t.me/buket_n1` (без схемы), проходила в `new URL()` как `protocol: 't.me:'` → `400 Bad Request`;
- `GET /api/v1/storefront/settings` падал → **вся витрина** без Instagram/Telegram/WhatsApp-ссылок становилась недоступна;
- `PUT /api/v1/admin/storefront/settings` падал на неизменённом поле → редактор не мог сохранить **ничего** (deadlock).

**Сделано (разные политики для разных направлений, как и должно быть):**
- **Запись** остаётся строгой: `optionalPublicHttpUrl()` → только полные `http(s)` URL, `javascript:`/`data:`/`vbscript:`/`//host` отклоняются.
- **Чтение** терпимое: `coercePublicHttpUrl()` — легаси-голый хост апгрейдится до `https://` (регулярка `LEGACY_BARE_HOST` требует точку и запрещает ведущий `/` и любые `:`), всё остальное тихо становится `null`, а не исключением.
- `storefront-settings.service.ts` → `toPublicDto()` прогоняет три контактных поля через `coercePublicHttpUrl`, поэтому одна битая строка не может обнулить весь DTO и не может уронить ответ.
- На стороне web второй эшелон защиты остаётся: `safeOptionalStorefrontHref()` в `public-api.ts` (ссылка просто не отрисуется).

**Доказательство:** `public-media-url.util.spec.ts` — 9 тестов, включая `t.me/buket_n1` → `https://t.me/buket_n1`, `mailto://…` → отклонение, `coercePublicHttpUrl('javascript:alert(1)') === null`, отсутствие исключения на мусоре.

---

## 3. P1 — подтверждено; безопасная часть сделана, остальное требует решения

### 3.1 Retention / purge (SEC-05) — не сделано намеренно

Подтверждено: `grep 'adminSession\.delete|idempotencyRecord\.delete|auditLog\.delete'` → 0 совпадений; отзыв сессии — `UPDATE revokedAt`, не `DELETE`. В `IdempotencyRecord` лежит зашифрованный снимок корзины с ФИО, телефоном и адресом, в `AdminSession` — `userAgent` + `ipHash`, в `AuditLog` — то же самое плюс `metadata`.

Почему не сделано в этом проходе: purge = **необратимое удаление данных**, а заказ в условии был «не удаляй данные». План (пороги в env, чтобы ничего не менялось молча):

| Таблица | Условие | Комментарий |
| --- | --- | --- |
| `AdminSession` | `expiresAt < now − 30d` | действия уже продублированы в `AuditLog` |
| `IdempotencyRecord` | `createdAt < now − ORDER_RECOVERY_TTL_HOURS` | после TTL replay всё равно не отдаёт токен |
| `IntegrationNonce` | `consumedAt < now − 2 × skew` | окно реплея закрыто |
| `AuditLog` | не удалять: обнулить `ipHash`/`userAgent` старше 180 дней | история действий сохраняется, ПДн — нет (152-ФЗ) |

Реализация — `RetentionService` с суточным тиком в существующем worker-цикле (`tick()` уже есть), отдельный планировщик не нужен. Оценка: 1 день + тест с фиксированным `now`.

### 3.2 MFA / step-up (SEC-07) — оценка в § 9, нужна миграция схемы

### 3.3 `POSTGRES_PASSWORD` в `environment:` (SEC-12)

Пароль виден в `docker inspect shopbuket1-postgres` и в `docker compose config`. Правильное лечение — `secrets:` + `POSTGRES_PASSWORD_FILE`, но это меняет способ инициализации прод-БД (файл-секрет на хосте, `chmod 600`, порядок первого старта тома) — то есть прод-инфраструктуру, которую в этом проходе трогать нельзя. Остаётся как согласуемая задача на 1 час, с оговоркой: атакующий, видящий `docker inspect`, уже имеет root на хосте.

### 3.4 Операционные шаги по Telegram (без кода)

1. Отдельный бот **только** для уведомлений (без `deleteMessage` и без доступа к чужим чатам).
2. Egress к `api.telegram.org` без MITM-проксирования — иначе токен попадает в чужой access-лог.
3. В `release-runbook.md`: при инциденте — отзыв бота через @BotFather и перевыпуск `TELEGRAM_BOT_TOKEN`, потому что в чат летят ФИО и адреса покупателей.

### 3.5 Что уже закрыто из P1

- **SEC-13** (заголовки) — закрыт в § 2.3.
- **SEC-09, часть про деградацию** — `main.ts:28-30`: если прод и `TRUST_PROXY=false`, на старте печатается `logger.error` с объяснением (рейт-лимиты сливаются в один бакет, `ipHash` в аудите бесполезен). Раньше молчало.
- **Зависимости** — § 8.

---

## 4. P2 — остаточный риск, принятый осознанно

### 4.1 Сессия не привязана к клиенту (бывший SEC-02)

Что подтвердилось при перечитывании кода:

- `session.service.ts` действительно игнорирует `meta` (`void meta;`), `userAgent`/`ipHash` пишутся только для аудита.
- Но угроза в v1 была описана неточно. `HttpOnly` cookie не читается из JavaScript, поэтому XSS **не крадёт** токен. XSS в админ-ориджине едет **от имени админа**: `fetch('/api/v1/admin/users', {credentials:'include'})` — с тем же User-Agent, тем же IP, той же сессией. Привязка к UA или IP тут не помогает вообще, а помогает сломать легитимный вход (обновление браузера, мобильная сеть, корпоративный NAT).
- Реальные контрмеры против этой цепочки — те, что закрыты в P0: валидация схемы CMS-href на записи и на чтении (FIX-01 + § 2.5), CSP с `frame-ancestors 'none'` и `object-src 'none'`, `form-action 'self'`. Следующий по пользе шаг — переход CSP в enforce с nonce, а не binding.

Что остаётся дешёвым и полезным (по желанию, не P0/P1): `auth_time` в объекте сессии как фундамент для step-up (§ 9), сокращение абсолютного TTL для `SUPER_ADMIN`, и — только как сигнал в аудит, не как блокировка — фиксация смены /24.

### 4.2 `hashIp` = `sha256(secret:ip)` и отсутствие ротации (SEC-06)

Значение используется только в аудит-колонках; length-extension не приводит к форджингу, потому что digest никто не проверяет как MAC. Проблема другая: IPv4 — это 2³² значений, поэтому при утечке env любой `ipHash` сворачивается словарём обратно в IP, то есть это ПДн, а не псевдоним. Лечение: `createHmac('sha256', secret)`, префикс `keyId:` в колонке, процедура ротации в runbook. 1–2 часа, обратно совместимо (старые значения просто останутся в старом формате).

### 4.3 Остальное

| ID | Риск | Почему P2 |
| --- | --- | --- |
| SEC-08 | Нет self-service password recovery | Операционный пробел; оба существующих пути сброса отзывают сессии. Mail-канал не подключён |
| SEC-11 | Swagger включён при `NODE_ENV=development` без явного opt-in | Прод выключен по умолчанию; compose фиксирует `NODE_ENV=production`. Инверсия логики — 20 минут, если захотим |
| SEC-12 | `POSTGRES_PASSWORD` в `docker inspect` | Нужен root на хосте; правка меняет способ инициализации БД (§ 3.3) |
| SEC-14 | Argon2id `m=19 MiB, t=2, p=1` | Не дыра, а темп устаревания. `needsRehash` + ленивая переоценка при логине, старые хэши валидны |
| SEC-15 | `DEV_RECOVERY_KEY` = 32 нулевых байта в не-prod | Прод защищён валидатором и геттером. Можно сузить фолбэк до `NODE_ENV === 'test'` |
| DEP-01 | `file-type` намеренно остаётся 16.5.4 | См. § 8, включая magic-byte гейт, который делает advisory недостижимой |
| LINT-01 | `pnpm --filter @bouquet-one/api lint` и `…/web lint` падают | **Не внесено этой работой** — § 14. Предсуществующие 8 + 10 ошибок в файлах, которых аудит не касался |

---

## 5. False Positive — снято

### 5.1 «Клиент может подставить свой IP через `X-Forwarded-For`» (VEC-01)

Проверено не чтением, а реальными сокетами: `apps/api/src/common/trust-proxy.spec.ts` поднимает настоящее Express-приложение и шлёт ему заголовок `X-Forwarded-For: 203.0.113.7, 198.51.100.9`.

| Конфигурация | `req.ip` | Вывод |
| --- | --- | --- |
| `trust proxy = 1` (прод: nginx → API) | `198.51.100.9` | подставленный клиентом адрес **игнорируется**: nginx добавляет реального пира справа (`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for`), а Express с `trust proxy = 1` берёт последний hop |
| `trust proxy = false` | `127.0.0.1` | заголовку не верится вообще; деградация, но не подмена |
| `trust proxy = 1` **без** обратного прокси (API наружу) | `203.0.113.7` | вот здесь подмена возможна — это и есть остаточный риск, который фиксирует третий тест |

Третья строка — не сценарий прод-топологии: compose биндит API на `127.0.0.1:3001`, наружу смотрит только nginx. Отсюда вывод: **для развёрнутого стека подмена IP исключена**, находка снята; вместо неё оставлен реальный дефект — тихая деградация (закрыт error-логом) и запрет выставлять API наружу без прокси (зафиксирован тестом как контракт).

### 5.2 «XSS читает `bouquet_admin_session`»

`HttpOnly` — ровно то, что это запрещает. Формулировку v1 нужно исправить: XSS в админ-ориджине даёт **езду по живым cookies**, а не их копию. Разница принципиальна: краденый токен переживает выход и перевыпуск, «езда» умирает вместе с сессией (idle 30 мин, абсолют 12 ч) и остаётся в `AuditLog` под тем же `sessionId`. Это снижает SEC-02 до P2 (§ 4.1) и повышает ценность отзыва сессий (уже реализован в `resetPassword`, `setStatus('DISABLED')` и ops-скрипте).

### 5.3 «API нужен CSP как защита от XSS»

`contentSecurityPolicy: false` в `main.ts` — осознанно и правильно: API отдаёт JSON и байты медиа, HTML там не рендерится (кроме dev-Swagger). CSP не то, что защищает JSON-API; его защищают `X-Content-Type-Options: nosniff` (helmet), точный MIME-allowlist в `media-serve.controller.ts` и `@nestjs`-валидация. `frame-ancestors`/`object-src` нужны **браузеру**, то есть Next-стороне — там они теперь и стоят.

### 5.4 «User-Agent — признак устройства»

Взято из условия задачи и подтверждено кодом: привязка по UA в `session.service.ts` отсутствует не по забывчивости, а потому что UA не различает легитимного пользователя и XSS-«ездика» в том же браузере. Никакого «улучшения до P1» от этой меры не будет.

### 5.5 `report-only` CSP — не «мертвый» контрол, но и не защита

Формулировка v1 («CSP нет → любой XSS = захват панели») после правки звучит так: enforce-защита от inline-XSS появится только с nonce; до этого закрыты clickjacking, `<object>`, подмена `<base>` и чужие `form-action`, а `report-only` собирает данные для безопасного перехода. Это не «закрыто полностью» и не «ничего не сделано» — поэтому § 2.3 помечен как **staged**.

---

## 6. Область «безопасность API» — результаты точечной проверки

| Проверка | Результат |
| --- | --- |
| Масс-ассаймент | ✔ `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` (`main.ts`). Лишние поля = 400 |
| Размер тела | ✔ JSON/urlencoded 256 KB, `/api/revalidate` 8 KB, медиа — `MEDIA_MAX_BYTES` + multer-limit → типизированный `MEDIA_TOO_LARGE` |
| Рейт-лимиты | ✔ глобальный `ThrottlerGuard`; логин 5/мин; checkout 60/90; track 120/мин; медиа-загрузка 30/мин (`MEDIA_UPLOAD_THROTTLE`); `@SkipThrottle` только на `/health` и раздаче медиа |
| Stack trace в prod | ✔ `GlobalExceptionFilter`: наружу — generic/маппинг Prisma-кодов, полный `err` — только в лог, путь в логе через `sanitizeSensitiveUrl()` (`:118`) |
| IDOR | ✔ админские маршруты под `@RequirePermissions`; публично — только трек по 43-символьному токену, единый 404 для malformed/unknown |
| Deny-by-default RBAC | ✔ нет `@RequirePermissions` на `/api/v1/admin*` → 403; префикс проверяется точно (`isAdminApiPath`), не `includes` |
| CSRF | ✔ `SameSite=Lax` + `AdminCsrfGuard` (Origin/Referer ∈ `CORS_ORIGINS`); в prod отсутствие обоих заголовков = 403 |
| Подпись/реплей ERP | ✔ каноническая строка, `keyId`, timestamp ±300 c, таблица nonce, constant-time сравнение после проверки подписи |
| Raw SQL | ✔ единственный `$queryRawUnsafe` — статическая константа `PRODUCT_ROW_LOCK_SQL` + bind-параметр |
| SSRF | ✔ `next/image` через allowlist `remotePatterns` (без `hostname: '**'`), исходящие вызовы только из env; CSP `img-src` выведен из того же списка |
| Path traversal | ✔ `resolveMediaPathInsideRoot`, MIME-allowlist, SVG не отдаётся, 404 на всё постороннее |
| Публичная поверхность | ✔ API и web биндятся на `127.0.0.1`, Postgres наружу не публикуется |
| Приватность ответов | ✔ `Cache-Control: private, no-store` + `Referrer-Policy: no-referrer` + `X-Robots-Tag` для `/order/*`, `/checkout`, `/cart`, track |
| CORS | ✔ точный allowlist + `credentials: true`; wildcard запрещён валидатором в prod |

---

## 7. Перепроверка FIX-01 / FIX-02 / FIX-03

| ID | Вердикт | Что увидено заново |
| --- | --- | --- |
| FIX-01 (CMS-ссылки) | **Подтверждено, но с регрессией → исправлено** | Запись строгая, чтение было строгим и ломало legacy-строки. Теперь: `requirePublicHttpUrl` (запись) / `coercePublicHttpUrl` (чтение), плюс `safeOptionalStorefrontHref` на web как второй эшелон. 9 юнит-тестов |
| FIX-02 (ops-скрипт) | **Подтверждено** | `deploy/ops/admin-reset-password-existing.cjs`: `passwordHash` + `adminSession.updateMany({revokedAt})` + запись `AuditLog('ADMIN_PASSWORD_RESET', {via, revokedSessions})` — в **одной** транзакции; в stdout только `revokedSessions=N`. Поведение совпадает с `admin-users.service.resetPassword` |
| FIX-03 (idempotency key) | **Подтверждено** | `checkout-form.tsx`: `randomUUID()` → `getRandomValues(new Uint8Array(16))` (работает на http) → `Math.random()` только если недоступно и это. Ключ не является секретом, но коллизия ломала бы deduplication двойной отправки |

---

## 8. Зависимости (в v1 не проверялись)

```
до:  pnpm audit --prod  → 32 (critical 1 · high 18 · moderate 10 · low 3)
после: pnpm audit --prod → 4  (high 2 · moderate 2)
перепроверено финальным прогоном после пина zod 4.6.7: `4 vulnerabilities found`, те же четыре пакета
```

**Как:** блок `overrides:` в `pnpm-workspace.yaml` + три прямых bump'а в `apps/api/package.json` (`multer ^2.5.0`, `sharp ^0.35.5`, `zod 4.6.7` — точное значение, как у остальных пинов этого файла; диапазон `^4.6.6` из промежуточной версии замечания B4 зафиксирован). Ключевое правило — override **не меняет мейджор**, на который написан потребитель, иначе резолвер тихо подменяет API-контракт. Установлено пином из `packageManager` (10.17.0): pnpm 9, который лежит в PATH, игнорирует `overrides` из workspace-файла и перечистил бы `node_modules` с нулевым эффектом.

| Пакет | Было → Стало | Кто его тянет |
| --- | --- | --- |
| body-parser | → 2.4.0 | express 5 (DoS-адресуары) |
| qs | → 6.17.1 | express |
| path-to-regexp | → 8.4.2 | express / роутинг |
| multer | → 2.5.0 | multipart-загрузка медиа (4 advisory) |
| cross-spawn, effect, fast-uri, js-yaml, lodash | свежие патчи | prisma CLI и ops-обвязка, которые едут в образ API |
| source-map-js | → 1.3.0 | Next (маппинг ошибок сборки) |
| sharp / zod | 0.35.5 / 4.6.7 | apps/api |

**Что осталось и почему это правильно:**

| Advisory | Пакет | Почему не трогали |
| --- | --- | --- |
| ASF infinite loop (moderate) | `file-type` 16.5.4 | v17+ — только ESM, а apps/api собирается в CJS и использует default-экспорт `FileType.fromBuffer`. **Риск снят кодом:** `hasImageSignature()` в `media.service.ts` пропускает в парсер только JPEG/PNG/`RIFF…WEBP`/`ftyp`; ASF (`.wmv`/`.wma`) и `RIFF/WAVE` отбиваются до вызова и получают тот же `MEDIA_UNSUPPORTED`, что и раньше. 4 новых теста, включая «реально закодированные изображения проходят» |
| Auth plugin downgrade (high), unbounded zlib (moderate) | `mysql2` 3.15.3 | Exact-pin пакета `prisma`. Драйвер MySQL никогда не загружается при `provider = "postgresql"`, а `DATABASE_URL` — не ввод пользователя. Переопределять точечный пин инструмента миграций дороже, чем недостижимая advisory |
| Stack exhaustion (high) | `deepmerge-ts` 7.1.5 | Exact-pin `@prisma/config`, используется только CLI для чтения `prisma.config.ts`. Переход на другой мейджор может сломать `prisma migrate deploy` в entrypoint образа |

Мокко-путь для mysql2/deepmerge-ts — не override, а удаление CLI из рантайм-образа (отдельный образ миграций). Это изменение деплоя, не аудит-правка.

---

## 9. MFA для админов — оценка (фокус № 9)

**Что есть сейчас:** Argon2id, 12–128 символов, dummy-verify против email-oracle, `LOGIN_THROTTLE 5/мин`, opaque-токен 256 бит с мгновенным отзывом, idle 30 мин, RBAC deny-by-default, `Secure`+`HttpOnly`+`SameSite=Lax` (с этого прохода — гарантированно), Origin/Referer CSRF-гейт.

**Реальная угроза, против которой MFA помогает:** фишинг формы `/admin/login`, повторное использование пароля, дамп учётки на хостинге. Против «езды по сессии» из XSS (главный вектор этого приложения) MFA **не** помогает: сессия уже аутентифицирована.

**Что даёт максимальную пользу за минимальную цену (рекомендую в таком порядке):**

1. **Step-up для разрушительных действий** — самый высокий ROI: `USERS_CREATE`, `USERS_DISABLE`, `USERS_RESET_PASSWORD`, `INTEGRATION_CONFIGURE`, `LEGAL_PUBLISH` требуют повторного пароля, если с `auth_time` прошло > 5 минут. Реализация — декоратор поверх существующего `PermissionsGuard`, плюс `auth_time` в объекте сессии. Миграции схемы не требует (время можно держать в колонке `AdminSession`, она уже есть). 8 ч.
2. **TOTP для `SUPER_ADMIN`** — вторая очередь, требует колонок (`totp_secret`, `totp_enrolled_at`) и ceremony-UI. 2–3 дня + миграция.
3. **WebAuthn (passkeys)** — сильнее TOTP и не ломается через SMS/Sim-swap, но это отдельный проект (аттестация, fallback, потеря ключей) и он не окупается на 2–4 админах. **Не рекомендую** прямо сейчас.
4. **IP-allowlist на `/admin`** — 30 минут nginx-конфига, отсекает брутфорс и фишинговые редиректы с внешних адресов, но ломает вход в поездке/с мобильного. Годится как временная мера на период инцидента, не как постоянная политика.

**Решение, которое нужно от владельца продукта:** включать ли MFA вообще при 2–4 админах и готовности административного трения. Это не «ещё одна строка в коде», а процесс: восстановление доступа при утере телефона, поскольку e-mail recovery нет (SEC-08).

---

## 10. Инвентаризация токенов (перепроверено заново)

| # | Носитель | Генерация | Хранение | Транспорт | Утечка в логи? |
| --- | --- | --- | --- | --- | --- |
| 1 | Админская session | `randomBytes(32).base64url` | В БД только SHA-256 (`token_hash Char(64) @unique`); в браузере — httpOnly-cookie | `Cookie: bouquet_admin_session=…`; web пересылает **ровно это имя** (`admin-cookie.util.ts`) | Нет: pino redact cookie + `sanitizeSensitiveUrl()` на url |
| 2 | Пароль админа | ввод | Argon2id | Только тело `POST /admin/auth/login`; `password`/`newPassword` в redact | Нет |
| 3 | Tracking token | `randomBytes(32).base64url` | SHA-256 в БД | GET `/orders/track/:token` + `sessionStorage` | Нет: redact + `[REDACTED]` |
| 4 | Checkout recovery | AES-256-GCM, 32 байта base64 | Шифрованный блоб | Только ciphertext | Нет |
| 5 | `REVALIDATE_SECRET` | env ≥16 | env api/web | Заголовок `x-revalidate-secret` в docker-сети, сравнение через SHA-256 + `timingSafeEqual` | Нет |
| 6 | ERP HMAC | env ≥32 | env | Каноническая строка + `keyId`/timestamp/nonce | Нет (`sanitizeErrorMessage`) |
| 7 | Telegram bot token | env | env (api/worker) | **В пути URL** наружу | В наших логах нет; redact добавлен как страховка (§ 2.2), egress — операционно (§ 3.4) |
| 8 | S3 keys | env | env API | AWS SDK | Нет |
| 9 | `SESSION_HMAC_SECRET` | env ≥32 | env | Не передаётся; только `hashIp` | — |
| 10 | Idempotency key | `randomUUID`→`getRandomValues` | `sessionStorage` | Тело `POST /orders` | Не секрет |
| 11 | Cart / favorites | клиент | `localStorage` | — | Не содержит токенов и ПДн |

Подтверждено повторным grep по `apps/web/src`: нет ни одного места, где session-токен читается из `document.cookie`, кладётся в `localStorage`, уходит в `Authorization` или в URL.

---

## 11. Сильные контролы (перепроверено)

- **Аутентификация.** Отказ от JWT осознан и оправдан: opaque-токен + хэш в БД = мгновенный отзыв без списков ревокации.
- **Отзыв.** `revokeAllForUser` при сбросе пароля и при `setStatus('DISABLED')`; idle-expiry отзывает при обращении; не-`ACTIVE` пользователь отзывается.
- **Cookies.** `httpOnly` + `SameSite=Lax` + `path=/` + `expires` = абсолютный TTL; с этого прохода `Secure` в prod обязателен.
- **Логи.** `redact.remove: true` по 14 путям (cookie, authorization, `x-revalidate-secret`, телефоны, ФИО, адрес, комментарий, `req.params.token`) + сериализатор url + `sanitizeErrorMessage` + redact AWS-ключей + маскировка PII в Telegram-пейлоаде.
- **Next.js.** `output: 'standalone'`, `poweredByHeader: false`; middleware проверяет сессию сервером и **fail-closed** при недоступном API; `safeAdminNextPath()` отсекает open-redirect; `buildAdminCookieHeader()` пересылает одно имя cookie.
- **JSON-LD / markdown.** `serializeJsonLd` экранирует `<`, `safe-markdown.tsx` — allowlist тегов/атрибутов.
- **Env.** Zod-валидация со всеми prod-гейтами (включая новый `ALLOW_INSECURE_ADMIN_COOKIE`).
- **Секреты в репозитории.** В `git ls-files` только `*.env.example`; `install.sh` генерирует значения через `openssl rand` и ставит `umask 077` / `chmod 640`.
- **Контейнеры.** Non-root образы, `.dockerignore` исключает env и storage, ротация логов, mem-лимиты; web теперь на least-privilege env (§ 2.4).
- **Отказоустойчивость как безопасность.** `depends_on: service_healthy`, `restart: unless-stopped`, graceful shutdown, `enableShutdownHooks()`.

---

## 12. Матрица секретов (v2 — что теперь реально совпадает с кодом)

| Переменная | `api` | `web` | `worker` | `postgres` |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | ✔ | ✖ | ✔ | — (у него свои) |
| `SESSION_HMAC_SECRET`, `ORDER_RECOVERY_ENCRYPTION_KEY` | ✔ | ✖ | ✔ | ✖ |
| `REVALIDATE_SECRET` | ✔ | ✔ | ✔ | ✖ |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | ✔ | ✖ | ✔ | ✖ |
| `TELEGRAM_BOT_TOKEN` | ✖ (нужен worker'у) | ✖ | ✔ | ✖ |
| `INTEGRATION_*` | ✔ | ✖ | ✔ | ✖ |
| `CORS_ORIGINS`, `TRUST_PROXY`, `ALLOW_INSECURE_ADMIN_COOKIE` | ✔ | ✖ | ✖ | ✖ |
| `NEXT_PUBLIC_SITE_URL`, `ALLOW_INDEXING`, `CSP_REPORTS_LOG` | ✖ | ✔ | ✖ | ✖ |
| `MEDIA_PUBLIC_BASE_URL`, `S3_PUBLIC_BASE_URL` | ✔ | build-arg | ✔ | ✖ |
| `POSTGRES_PASSWORD` | ✖ | ✖ | ✖ | ✔ (§ 3.3) |

Раньше эта таблица была «целью», теперь она почти совпадает с фактом: `web` получает ровно 8 значений. `POSTGRES_PASSWORD` — открытый вопрос способа доставки (§ 3.3).

---

## 13. Изменено в этом проходе

**API (`apps/api`)**
- `src/auth/cookie.util.ts` — `adminCookieSecure()`, `Secure` обязателен в prod
- `src/auth/cookie.util.spec.ts` — **новый**, 5 тестов
- `src/config/env.validation.ts`, `src/config/app-config.service.ts` — `ALLOW_INSECURE_ADMIN_COOKIE`
- `src/main.ts` — два prod `logger.error` (TRUST_PROXY off / insecure cookie, включая случай «флаг включён, но проигнорирован»)
- `src/common/sanitize-sensitive-url.util.ts` + `.spec.ts` — 3 правила redact, 5 тестов
- `src/common/public-media-url.util.ts` + `.spec.ts` — `LEGACY_BARE_HOST`, `coercePublicHttpUrl`, 9 тестов
- `src/storefront/storefront-settings.service.ts` — чтение через `coercePublicHttpUrl`
- `src/common/trust-proxy.spec.ts` — **новый**, 3 теста на реальных сокетах
- `src/media/media.service.ts` + `.spec.ts` — `hasImageSignature()` до вызова парсера, 4 теста
- `src/config/app-config.service.ts` + `app-config.service.spec.ts` (**новый**, 7 тестов) — `ALLOW_INSECURE_ADMIN_COOKIE` в production действует только при полностью loopback-списке `CORS_ORIGINS`
- `package.json` — `multer ^2.5.0`, `sharp ^0.35.5`, `zod 4.6.7` (точное значение, как остальные пины)

**Web (`apps/web`)**
- `src/lib/security-headers.ts` + `.test.ts` — **новые** (CSP staged, Permissions-Policy, вывод `img-src` из `remotePatterns`), 4 теста
- `src/lib/csp-report.ts` + `.test.ts` — **новые** (санитайзер репортов + фиксированное окно), 9 тестов
- `src/app/csp-report/route.ts` + `src/lib/csp-report-endpoint.test.ts` — **новые** приёмник (16 KiB потоково, rate limit, одна JSON-строка, 204 no-store) и 8 тестов на нём
- `next.config.ts` — `buildSecurityHeaderEntries(...)` в `headers()`
- `src/lib/safe-href.ts` + `.test.ts`, `src/lib/public-api.ts` — второй эшелон на CMS-ссылках
- `package.json` — новые тест-файлы в `test`-скрипте
- `src/app/storefront-chrome.css` — **только починка битых байт**: на HEAD файл не декодируется как UTF-8 (двойная перекодировка, первый сбой на `Â·` вместо `·`), в рабочем дереве — валидный; логику дизайна эта правка не меняет. Без неё Turbopack не собирал проект. Остальные файлы витрины (`home-hero.tsx`, `header.tsx`, `home-bouquets.tsx`, `site-float-dock.tsx`, `page.tsx`, `home-content.ts`) валидны и на HEAD, и в рабочем дереве — их правки относятся к редизайну, не к аудиту

**Инфраструктура и зависимости**
- `deploy/docker-compose.prod.yml` — у `web` убран `env_file`, явный allowlist env
- `deploy/lib/common.sh` — `validate_production_env` теперь **обрывает** деплой при истинном `ALLOW_INSECURE_ADMIN_COOKIE` (рядом с существующим `die` по `TRUST_PROXY`)
- `deploy/test/prod-env-gate.test.sh` — **новый**, 5 проверок fail-closed поведения валидатора (Git Bash / Linux)
- `deploy/env/production.env.example` — комментарии по `ALLOW_INSECURE_ADMIN_COOKIE`, `CSP_REPORTS_LOG`, разделению привилегий
- `pnpm-workspace.yaml` — задокументированный блок `overrides:` (правило «не менять мейджор» описан в комментарии)
- `pnpm-lock.yaml` — пересобран пином 10.17.0 (+8 / −19 пакетов; бэкап: `.qwen/tmp/pnpm-lock.backup.yaml`)
- `playwright.config.ts` — флаг `ALLOW_INSECURE_ADMIN_COOKIE` для E2E **и** fail-closed проверка `DATABASE_URL` перед стартом стека: только loopback-хост, база не из `bouquet_one|postgres|template0|template1`. Закрыто замечанием финального review: webServer наследует ambient `DATABASE_URL` и поднимает API с `NODE_ENV=production`, то есть писал бы в прод-БД, а не только читал её
- `turbo.json` — `ALLOW_INSECURE_ADMIN_COOKIE` в `globalEnv`
- `deploy/ops/admin-reset-password-existing.cjs` — транзакционный отзыв сессий + аудит (FIX-02)
- `.gitignore` — `.qwen/tmp/` (агентский scratch: дампы диффов, скрипты анализа, логи)

---

## 14. Результаты проверок

| Команда | Результат |
| --- | --- |
| `pnpm --filter @bouquet-one/api test:unit` (jest, без БД) | **62 suite / 390 тест — passed**, exit 0 |
| `pnpm --filter @bouquet-one/web test` | **170 тестов — pass 170, fail 0** |
| `pnpm --filter @bouquet-one/contracts test` | **112 pass / 0 fail** |
| `pnpm --filter @bouquet-one/api typecheck` | чисто |
| `pnpm --filter @bouquet-one/web typecheck` | чисто — но **только после** `next build`: `.next/types/validator.ts` содержит сгенерированные ссылки на роуты и после переноса приёмника ссылался на удалённый `src/app/api/csp-report/route.js` |
| `pnpm --filter @bouquet-one/api build` (`nest build`) | exit 0 |
| `pnpm --filter @bouquet-one/web build` (`next build`, Turbopack) | exit 0; в роут-манифесте **`ƒ /csp-report`** (не `/api/csp-report`) |
| `bash deploy/test/prod-env-gate.test.sh` (Git Bash) | **5 PASS**, exit 0. Медленно (~60 с): каждый вызов `validate_production_env` перезашелает `nginx.sh` |
| `npx playwright test --list` с разными `DATABASE_URL` | прод-хост → отказ; `bouquet_one` → отказ; `bouquet_one_dev` / `bouquet_audit_test` → список из **33 тестов в 7 файлах** (§ 19). Интеграция и сам E2E-прогон не запускались: нет docker и тестовой БД |
| Живой standalone-сервер (сборка после переноса) | `POST /csp-report` → **204** + `cache-control: no-store`, в логе ровно одна строка `{"event":"csp_report","reports":[{"document":"/orders/track/[REDACTED]",…,"blocked":"…/bot[REDACTED]/y.js"}]}`; `POST /api/csp-report` → **404**; `report-uri /csp-report` в CSP-Report-Only; enforced-политика без `script-src` (§ 2.3) |
| `pnpm audit --prod` | **32 → 4** (§ 8) |
| `pnpm --filter @bouquet-one/api lint` | ❌ **8 предсуществующих** ошибки `no-unused-vars` в `catalog-filters.service.ts`, `orders.service.ts`, `storefront.dto.ts` — ни один из этих файлов аудитом не менялся |
| `pnpm --filter @bouquet-one/web lint` | ❌ **10 предсуществующих** ошибок: `no-undef` (`process`/`console`) в `scripts/start-standalone.mjs` и ссылка на незарегистрированное правило `react-hooks/exhaustive-deps` в `product-purchase-panel.tsx`. `eslint-plugin-react-hooks` нет в `apps/web/package.json` — то есть линт падал и до этой работы |
| ESLint по **файлам этого аудита** (`npx eslint <список>` в `apps/api` и `apps/web`) | 0 замечаний (14 файлов API + 10 файлов web) |
| `npx --yes pnpm@10.17.0 install --frozen-lockfile` | exit 0 — lockfile синхронен с `apps/api/package.json` после пина `zod 4.6.7` |
| Интеграционные тесты (`jest --config test/jest-integration.json`) | **не запускались** — нужен живой изолированный `TEST_DATABASE_URL`; в этой среде нет ни docker, ни тестовой БД. Запуск — только на одноразовой БД, не на прод |
| `docker compose config` | не выполнялся (docker отсутствует). Требует проверки на VPS перед деплоем |
| Prettier | файлы, созданные аудитом (`csp-report/route.ts`, `csp-report-endpoint.test.ts`), отформатированы; предсуществующие файлы не трогались — `prettier --check` падает на всём репозитории (общий дрейф, отдельная задача) |

---

## 15. Ограничения перепроверки

1. **Нет docker** → не доказано фактическое отсутствие секретов в запущенном web-контейнере; правка подтверждена декларацией compose + чтением `Dockerfile.web`. Обязательный гейт перед деплоем — `docker compose config` и `docker exec shopbuket1-web env` на VPS.
2. **Нет изолированной тестовой БД** → интеграционные сценарии (revoke в транзакции, retention-запросы после § 3.1) подтверждены только чтением и юнит-моками.
3. **Проникновение не проводилось**: реальных XSS-проб в браузере, брутфорса логина и fuzz multipart не было. Динамическая проверка CSP после перехода в enforce — обязательна.
4. **Прод-логи и прод-env не вскрывались** (по условию задачи). Выводы про секреты в контейнере сделаны по декларациям `deploy/`, а не по факту запущенного стека.
5. **`pnpm` в PATH — 9.15.0** при `packageManager: pnpm@10.17.0`. Pnpm 9 игнорирует `overrides` из `pnpm-workspace.yaml` и молча ничего не меняет в lockfile. Все операции установки — через `npx pnpm@10.17.0`.

---

## 16. План (обновлённый)

### Сделано (не закоммичено) — P0 + безопасная часть P1
Secure-cookie · Telegram/tracking redact · CSP staged + приёмник репортов + Permissions-Policy · least-privilege env для web · терпимое чтение CMS-ссылок (регрессия FIX-01) · error-логи prod-конфига · dependencies 32 → 4 · magic-byte гейт перед `file-type` · новые/расширенные тесты (`media.service.spec` — гейт + ASF, `cookie.util.spec`, `trust-proxy.spec`, `app-config.service.spec`, `sanitize-sensitive-url.util.spec`, `public-media-url.util.spec`, `security-headers.test`, `csp-report.test`, `csp-report-endpoint.test`, `safe-href.test`) + `deploy/test/prod-env-gate.test.sh`. Итог финального review — § 19.

### Следующий шаг, неделю 1 (P1)
| # | Задача | Цена | Done when |
| --- | --- | --- | --- |
| 1 | Ревью и коммит этого дерева (по одному коммиту на область) | 30 мин | `git log` содержит P0-правки; CI green |
| 2 | `docker compose config` + `docker exec … env` на VPS перед следующим релизом | 15 мин | 0 совпадений по секретам у `web` |
| 3 | Сбор CSP-репортов на стенде/прод 3–5 дней | 0 кода | `docker logs shopbuket1-web \| grep csp_report` пуст или содержит только известные нарушения |
| 4 | Перевод CSP в enforce (только после 3): убрать `'unsafe-inline'`, добавить nonce для RSC | 1–1,5 дня | enforced-политика блокирует `<img src=x onerror=…>`, Playwright-логин/корзина/карта зелёные |
| 5 | Step-up для разрушительных действий (§ 9.1) | 1 день | тест: `auth_time` старше 5 мин → 428/401 + требование повторного пароля |
| 6 | Retention (§ 3.1) — **нужно согласие на удаление строк** | 1 день | пороги в env, тест с фиксированным `now` |
| 7 | MFA-решение (§ 9) | 0 | зафиксировать в threat-model: включаем TOTP или остаемся на step-up |

### P2 (по мере сил)
`hashIp` → HMAC + `keyId` (2 ч) · Argon2 `needsRehash` (1 ч) · Swagger только по явному флагу (20 мин) · `compose secrets:` для Postgres (1 ч + согласование) · починка предсуществующего линта (2 ч) · e-mail recovery (2 дня, отдельная задача).

### Чего сознательно **не** делаем
JWT/OAuth2 вместо opaque-токенов · отдельный auth-сервис · `SameSite=Strict` (ломает переходы из писем и мессенджеров, а CSRF уже закрыт Origin/Referer) · WebAuthn прямо сейчас · отдельный поддомен для админки · новый сервис под CSP-репорты (приёмник живёт в том же Next) · форматирование репозитория prettier-ом в рамках этого плана.

---

## 17. Приложение — цепочка, ради которой делались P0

```
CONTENT_MANAGER (легитимный аккаунт)
   │ POST /api/v1/admin/storefront/settings  { telegramUrl: "javascript:…" }
   ▼
запись: requirePublicHttpUrl  ─────────────── отклоняет не-http схемы   (FIX-01)
   ▼
строки, сохранённые до фикса: coercePublicHttpUrl + safeOptionalStorefrontHref
   ▼
<a href> на витрине (17 мест)   ── CSP enforce уберёт последнюю лазейку  (§ 2.3, P1-4)
   ▼
скрипт на origin, где живёт /admin
   ▼
fetch('/api/v1/admin/users', {credentials:'include'})   ← HttpOnly не крадёт токен,
                                                            но позволяет ехать по нему (§ 5.2)
   ▼
USERS_RESET_PASSWORD (сессии теперь отзываются — FIX-02) + доступ к env контейнера
   ▼
web-контейнер: раньше — весь env (БД/S3/ERP/Telegram)   ← УБРАНО (§ 2.4)
```

## 18. Команды самостоятельной проверки

```bash
# 1. Заголовки на живом прод-домене (после § 2.3)
curl -sI https://<domain>/ | grep -iE 'content-security-policy|permissions-policy|x-frame-options'
curl -sI https://<domain>/robots.txt | grep -i content-security-policy   # статика тоже покрыта

# 2. Web не держит секреты (§ 2.4) — гейт перед деплоем
docker compose -p shopbuket1 -f deploy/docker-compose.prod.yml \
  --env-file /etc/shopbuket1/production.env config | grep -A20 '  web:' | grep -i env_file
docker exec shopbuket1-web env | grep -cE 'POSTGRES_PASSWORD|S3_SECRET|BOT_TOKEN|HMAC_SECRET'   # → 0

# 3. Cookie имеет Secure (только через браузер/Playwright, не curl)
#    Devtools → Application → Cookies → bouquet_admin_session → Secure ✔

# 4. Redact не ест легитимные пути, но ест токены
pnpm --filter @bouquet-one/api test  # sanitize-sensitive-url.util.spec.ts

# 5. Зависимости (пин из packageManager, НЕ pnpm 9 из PATH)
npx --yes pnpm@10.17.0 audit --prod

# 6. Регрессия витрины на легаси-строках CMS
curl -s https://<domain>/api/v1/storefront/settings | head -c 400   # 200, не 400

# 7. Приёмник репортов достижим ЧЕРЕЗ nginx (204, не 404) и пишет одну строку
curl -s -o NUL -w "%{http_code}\n" -X POST https://<domain>/csp-report -H 'content-type: application/csp-report' -d '{}'
docker logs shopbuket1-web --since 24h | grep csp_report | sort | uniq -c | sort -rn | head

# 8. Прод-гейты валидатора (Git Bash / Linux)
bash deploy/test/prod-env-gate.test.sh
grep -nE '^(TRUST_PROXY|ALLOW_INSECURE_ADMIN_COOKIE)=' /etc/shopbuket1/production.env   # только TRUST_PROXY=true
```

---

## 19. Итог финального review (B1–B6 закрыты кодом)

Отдельный полный аудит не повторялся; закрывались только замечания финального review этого дерева.

| # | Замечание | Что сделано | Чем доказано |
| --- | --- | --- | --- |
| **B1** | Приёмник репортов был под `/api/`, куда nginx отправляет API-контейнер, — Report-Only собирал бы пустоту | Перенесён в `apps/web/src/app/csp-report/route.ts`; путь вынесен в константу `CSP_REPORT_PATH` с комментарием про `location /api/`. Конфигурацию Nginx не трогали | `ƒ /csp-report` в роут-манифесте; живой `POST /csp-report` → 204, `POST /api/csp-report` → 404; `report-uri /csp-report` в выдаваемом заголовке |
| **B2** | `ALLOW_INSECURE_ADMIN_COOKIE` не имел обязательного гейта на prod-пути | Три эшелона: `die` в `validate_production_env` (`deploy/lib/common.sh`), в приложении флаг действует только когда **все** `CORS_ORIGINS` loopback (`app-config.service.allowInsecureAdminCookie`), и `main.ts` пишет, применён флаг или проигнорирован | `deploy/test/prod-env-gate.test.sh` — 5 PASS; `app-config.service.spec.ts` — 7 тестов, включая пустой `CORS_ORIGINS` (fail closed); Playwright не задет (его `CORS_ORIGINS` loopback) |
| **B3** | Ограничение размера применялось после буферизации всего тела (`request.text()`) | `readCappedBody()` считает байты на потоке, при превышении — `reader.cancel()` и `null`; отдельно short-circuit по честному `content-length` | `csp-report-endpoint.test.ts`: 20 KiB пятью чанками без `content-length`, враньё `content-length: 16` при 20 KiB, честный `content-length: 64 KiB`, многочаночное тело в лимите |
| **B4** | `zod` в рабочем дереве был в диапазоне `^4.6.6` (сам диапазон появился в этом проходе: на HEAD стоял точный пин `4.1.5`) | Зафиксирован как `4.6.7` — точное значение, в той же манере, что и остальные пины `apps/api/package.json` | установлено 4.6.7; unit/typecheck/build зелёные; `install --frozen-lockfile` exit 0 |
| **B5** | Пять строк `console.info` на один репорт | Одна `JSON.stringify({ event: 'csp_report', reports })` на POST | живой лог: ровно одна строка с `[REDACTED]` вместо tracking-токена и bot-токена; тест «one POST must produce one log line» |
| **B6** | Документация отставала (путь приёмника, поведение гейтов, числа проверок) | Обновлены `docs/security.md`, `docs/security-hardening.md`, `docs/production-readiness.md`, `docs/release-runbook.md` (§ 9.1 — изолированный прогон интеграций/E2E раздельно для Linux/Git Bash и Windows PowerShell), этот файл | — |

**Rate limiting (поверх B5, без новых зависимостей).** `createRateLimiter()` в `apps/web/src/lib/csp-report.ts` — фиксированное окно (`CSP_REPORT_WINDOW_MS` 60 с, `CSP_REPORT_WINDOW_MAX` 30) на in-process `Map`, потолок `MAX_TRACKED_CLIENTS` = 1024 с вытеснением. Redis/новый сервис не добавлены: приёмник — неаутентифицированный лог-сток, а не контроль доступа, и его отказ не влияет на пользователей. Ключ — `X-Real-IP`, иначе **последний** элемент `X-Forwarded-For`, потому что nginx пишет `$proxy_add_x_forwarded_for` (дописывает), и голова цепочки подконтрольна клиенту; тест «forged XFF head must not buy a new budget» это фиксирует. Сверх бюджета ответ остаётся 204 — приёмник не различает «принято» и «отброшено».

**Дополнительно к B1–B6 (найдено при проверке «ни одна команда не может случайно обратиться к прод-БД»).** Интеграционный путь защищён `safe-test-database.ts` (четыре независимых условия), сид — `assertDevSeedAllowed()` в `apps/api/scripts/seed-dev-catalog.ts` (`NODE_ENV=production` refused, флаг читается **до** dotenv, хосты-подсказки прод-провайдеров). А вот `pnpm test:e2e` такой защиты не имел: `playwright.config.ts` поднимает API с `NODE_ENV=production` и делает `env: { ...process.env }`, то есть ambient `DATABASE_URL` прод-уровня принял бы запись заказов, сессий и audit-строк. Добавлена проверка в конфиге Playwright. Проверено фактическим запуском `npx playwright test --list`:

| `DATABASE_URL` | Результат |
| --- | --- |
| `…@db.prod.example.com:5432/bouquet_one` | `Error: playwright: refusing E2E against non-local database host "db.prod.example.com"` |
| `…@localhost:5433/bouquet_one` | `Error: … refusing E2E against database "bouquet_one" — it is not disposable.` |
| `…@localhost:5433/bouquet_one_dev` | проходит, список: **33 теста в 7 файлах** |
| `…@127.0.0.1:5433/bouquet_audit_test` | проходит, **33 теста в 7 файлах** |

**Вне рамок этого этапа (осознанно):** MFA (§ 9), retention/purge (§ 3.1), переработка хранения production-секретов (`compose secrets:`, § 3.3), перевод CSP в enforce (§ 16, шаг 4), починка предсуществующих ошибок линта во всём репозитории, форматирование prettier-ом.

**Проверки, которые здесь нельзя было выполнить честно:** docker (`docker compose config`), живая изолированная БД для интеграций и E2E, прод-домен. Команды подготовлены в `docs/release-runbook.md` § 9.1; они fail closed и не могут случайно попасть в прод-БД (`apps/api/test/safe-test-database.ts` — четыре независимых условия).

