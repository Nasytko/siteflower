import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSecurityHeaderEntries,
  enforcedCsp,
  mediaOriginsFromPatterns,
  permissionsPolicy,
  reportOnlyCsp,
} from './security-headers';

test('enforced CSP stays clear of script/style loading', () => {
  const policy = enforcedCsp();
  assert.ok(policy.includes("object-src 'none'"));
  assert.ok(policy.includes("base-uri 'self'"));
  assert.ok(policy.includes("form-action 'self'"));
  assert.ok(policy.includes("frame-ancestors 'none'"));
  assert.ok(!policy.includes('script-src'));
  assert.ok(!policy.includes('report-uri'));
});

test('report-only policy is not enforced and reports to the local endpoint', () => {
  assert.ok(
    reportOnlyCsp(['https://cdn.example']).startsWith("default-src 'self'; script-src"),
  );
  const entries = buildSecurityHeaderEntries(['https://cdn.example']);
  assert.equal(entries.length, 1);
  const headers = Object.fromEntries(
    entries[0].headers.map((header) => [header.key, header.value]),
  );
  const reportOnly = headers['Content-Security-Policy-Report-Only'];
  assert.ok(reportOnly.includes("default-src 'self'"));
  // Must stay outside /api/: nginx proxies every /api/* request to the Nest
  // container, which has no report handler, so reports would 404 silently.
  assert.ok(reportOnly.includes('report-uri /csp-report'));
  assert.ok(!reportOnly.includes('report-uri /api/'));
  assert.ok(reportOnly.includes('https://cdn.example'));
  // Yandex Maps embed must stay allowed once the policy is enforced.
  assert.ok(reportOnly.includes('https://*.yandex.by'));
  // frame-ancestors is ignored in report-only policies; it lives in the enforced one.
  assert.ok(!reportOnly.includes('frame-ancestors'));
});

test('permissions policy keeps geolocation defaults untouched', () => {
  const value = permissionsPolicy();
  assert.ok(value.includes('camera=()'));
  assert.ok(value.includes('microphone=()'));
  assert.ok(!value.includes('geolocation'));
  assert.ok(!value.includes('accelerometer'));
});

test('mediaOriginsFromPatterns mirrors images.remotePatterns', () => {
  assert.deepEqual(
    mediaOriginsFromPatterns([
      { protocol: 'https', hostname: 's3.example.com', pathname: '/bucket/**' },
      { protocol: 'https', hostname: 's3.example.com', pathname: '/bucket/' },
      { protocol: 'http', hostname: '127.0.0.1', port: '3001', pathname: '/**' },
    ]),
    ['http://127.0.0.1:3001', 'https://s3.example.com'],
  );
});
