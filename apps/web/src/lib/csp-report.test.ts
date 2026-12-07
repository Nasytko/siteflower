import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CSP_REPORT_WINDOW_MAX,
  createRateLimiter,
  summarizeCspReports,
} from './csp-report';

test('summarizeCspReports keeps the triage fields', () => {
  const [report] = summarizeCspReports(
    JSON.stringify({
      'csp-report': {
        'document-uri': 'https://shop.example/checkout?cart=abc#frag',
        'effective-directive': 'script-src',
        'blocked-uri': 'https://evil.example/x.js?k=secret',
        'status-code': 200,
      },
    }),
    'shop.example',
  );
  assert.deepEqual(report, {
    document: '/checkout',
    directive: 'script-src',
    blocked: 'evil.example/x.js',
    status: 200,
  });
});

test('summarizeCspReports drops reports about other documents', () => {
  assert.deepEqual(
    summarizeCspReports(
      JSON.stringify({ 'csp-report': { 'document-uri': 'https://other.example/' } }),
      'shop.example',
    ),
    [],
  );
});

test('summarizeCspReports never echoes page content or query strings', () => {
  const [report] = summarizeCspReports(
    JSON.stringify({
      'csp-report': {
        'document-uri': 'https://shop.example/orders/track/SECRET',
        'referrer': 'https://shop.example/?token=SECRET',
        'script-sample': 'document.cookie',
        'original-policy': "default-src 'self'; report-uri /api/csp-report?q=SECRET",
        'violated-directive': "script-src 'self'; report-uri /api/csp-report?q=SECRET",
        'blocked-uri': 'inline',
      },
    }),
    'shop.example',
  );
  const line = JSON.stringify(report);
  assert.ok(!line.includes('SECRET'));
  assert.ok(!line.includes('document.cookie'));
  assert.equal(report.document, '/orders/track/[REDACTED]');
  assert.equal(report.blocked, 'inline');
  assert.equal(report.directive, 'script-src');
});

test('summarizeCspReports accepts the reports+json array shape and ignores junk', () => {
  const reports = summarizeCspReports(
    JSON.stringify([
      { 'csp-report': { 'document-uri': 'https://shop.example/admin', 'blocked-uri': 'eval' } },
      null,
      'garbage',
      { 'csp-report': 'nope' },
    ]),
    'shop.example',
  );
  assert.equal(reports.length, 1);
  assert.equal(reports[0].directive, 'unknown');
  assert.deepEqual(summarizeCspReports('not json', 'shop.example'), []);
});

test('summarizeCspReports caps the number of reports per request', () => {
  const many = Array.from({ length: 12 }, (_unused, index) => ({
    'csp-report': {
      'document-uri': `https://shop.example/a${index}`,
      'blocked-uri': 'inline',
    },
  }));
  assert.equal(summarizeCspReports(JSON.stringify(many), 'shop.example').length, 5);
});

test('summarizeCspReports redacts a bot token carried in blocked-uri', () => {
  const [report] = summarizeCspReports(
    JSON.stringify({
      'csp-report': {
        'document-uri': 'https://shop.example/admin',
        'blocked-uri': 'https://api.telegram.org/bot123456:ABC-SECRET-TOKEN/sendMessage',
      },
    }),
    'shop.example',
  );
  assert.ok(!JSON.stringify(report).includes('ABC-SECRET-TOKEN'));
  assert.equal(report.blocked, 'api.telegram.org/bot[REDACTED]/sendMessage');
});

test('rate limiter allows a burst up to the window budget and blocks the rest', () => {
  const limiter = createRateLimiter({ max: 3, windowMs: 1000 });
  assert.equal(limiter.allow('203.0.113.1', 0), true);
  assert.equal(limiter.allow('203.0.113.1', 10), true);
  assert.equal(limiter.allow('203.0.113.1', 20), true);
  assert.equal(limiter.allow('203.0.113.1', 30), false);
  // Budget refills with the window, and other clients are unaffected.
  assert.equal(limiter.allow('203.0.113.1', 1_000), true);
  assert.equal(limiter.allow('203.0.113.2', 30), true);
});

test('rate limiter bounds its own memory by client count', () => {
  const limiter = createRateLimiter({ max: 1, maxKeys: 2, windowMs: 1_000 });
  for (let index = 0; index < 50; index += 1) limiter.allow(`client-${index}`, 0);
  assert.equal(limiter.tracked(), 2);
});

test('rate limiter default budget matches the sink contract', () => {
  assert.ok(CSP_REPORT_WINDOW_MAX > 0 && CSP_REPORT_WINDOW_MAX <= 60);
});
