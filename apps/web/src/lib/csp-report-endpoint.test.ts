import assert from 'node:assert/strict';
import test from 'node:test';
import { POST } from '../app/csp-report/route';
import { CSP_REPORT_WINDOW_MAX } from './csp-report';

/**
 * Sink contract tests (B1/B3/B5 + rate limiting). Every case drives the real
 * route handler with a real chunked stream, so the byte cap is exercised without
 * a `Content-Length` the client could lie about.
 */

const HOST = 'shop.example';
const encoder = new TextEncoder();

function reportRequest(
  chunks: string[],
  ip: string,
  headers: Record<string, string> = {},
): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Request(`http://${HOST}/csp-report`, {
    method: 'POST',
    duplex: 'half',
    headers: { host: HOST, 'x-forwarded-for': ip, ...headers },
    body: stream,
  } as RequestInit);
}

function singleViolationReport(): string {
  return JSON.stringify({
    'csp-report': {
      'document-uri': `https://${HOST}/orders/track/SECRET-TOKEN?ref=abc`,
      'effective-directive': 'script-src',
      'blocked-uri': 'https://evil.example/bot123456:SECRET-KEY/x.js',
      'script-sample': 'alert(document.cookie)',
      'original-policy': "default-src 'self'; report-uri /csp-report",
      'status-code': 200,
    },
  });
}

function captureLogs(): { lines: string[]; stop: () => void } {
  const lines: string[] = [];
  const original = console.info;
  console.info = (...args: unknown[]) => {
    lines.push(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '));
  };
  return { lines, stop: () => (console.info = original) };
}

test('POST /csp-report answers 204 and writes exactly one redacted log line', async () => {
  const logs = captureLogs();
  try {
    const response = await POST(reportRequest([singleViolationReport()], '203.0.113.10'));
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(await response.text(), '');
    assert.equal(logs.lines.length, 1);
    assert.ok(!logs.lines[0].includes('\n'), 'one POST must produce one log line');

    const parsed = JSON.parse(logs.lines[0]) as {
      event: string;
      reports: Array<{ document: string; directive: string; blocked: string }>;
    };
    assert.equal(parsed.event, 'csp_report');
    assert.equal(parsed.reports[0].document, '/orders/track/[REDACTED]');
    assert.equal(parsed.reports[0].blocked, 'evil.example/bot[REDACTED]/x.js');
    assert.ok(!logs.lines[0].includes('SECRET'));
    assert.ok(!logs.lines[0].includes('document.cookie'));
    assert.ok(!logs.lines[0].includes("default-src 'self'"));
  } finally {
    logs.stop();
  }
});

test('POST /csp-report drops a chunked body past the byte cap without logging', async () => {
  const logs = captureLogs();
  try {
    // 20 KiB split into 5 chunks with no Content-Length: the cap must be enforced
    // while streaming, not after buffering the whole body.
    const chunk = 'x'.repeat(4096);
    const response = await POST(
      reportRequest(
        [chunk, chunk, chunk, chunk, chunk, `{"a":${'y'.repeat(512)}}`],
        '203.0.113.11',
      ),
    );
    assert.equal(response.status, 204);
    assert.equal(logs.lines.length, 0);
  } finally {
    logs.stop();
  }
});

test('POST /csp-report rejects a lying Content-Length and still caps the read', async () => {
  const logs = captureLogs();
  try {
    const chunk = 'z'.repeat(4096);
    const response = await POST(
      reportRequest([chunk, chunk, chunk, chunk, chunk], '203.0.113.12', {
        'content-length': '16',
      }),
    );
    assert.equal(response.status, 204);
    assert.equal(logs.lines.length, 0);

    // An honest oversized Content-Length short-circuits before reading at all.
    const refused = await POST(
      reportRequest([singleViolationReport()], '203.0.113.12', {
        'content-length': String(64 * 1024),
      }),
    );
    assert.equal(refused.status, 204);
    assert.equal(logs.lines.length, 0);
  } finally {
    logs.stop();
  }
});

test('POST /csp-report accepts a multi-chunk body that fits the cap', async () => {
  const logs = captureLogs();
  try {
    const payload = singleViolationReport();
    const middle = Math.floor(payload.length / 2);
    const response = await POST(
      reportRequest([payload.slice(0, middle), payload.slice(middle)], '203.0.113.13'),
    );
    assert.equal(response.status, 204);
    assert.equal(logs.lines.length, 1);
    assert.ok(logs.lines[0].includes('/orders/track/[REDACTED]'));
  } finally {
    logs.stop();
  }
});

test('POST /csp-report swallows malformed JSON and foreign documents', async () => {
  const logs = captureLogs();
  try {
    const malformed = await POST(reportRequest(['{"csp-report":'], '203.0.113.14'));
    assert.equal(malformed.status, 204);

    const foreign = await POST(
      reportRequest(
        [
          JSON.stringify({
            'csp-report': {
              'document-uri': 'https://other.example/admin',
              'blocked-uri': 'inline',
            },
          }),
        ],
        '203.0.113.15',
      ),
    );
    assert.equal(foreign.status, 204);
    assert.equal(logs.lines.length, 0);
  } finally {
    logs.stop();
  }
});

test('POST /csp-report stops logging once a client exceeds its window budget', async () => {
  const logs = captureLogs();
  const ip = '203.0.113.16';
  try {
    for (let index = 0; index < CSP_REPORT_WINDOW_MAX; index += 1) {
      await POST(reportRequest([singleViolationReport()], ip));
    }
    assert.equal(logs.lines.length, CSP_REPORT_WINDOW_MAX);
    for (let index = 0; index < 5; index += 1) {
      const response = await POST(reportRequest([singleViolationReport()], ip));
      assert.equal(response.status, 204, 'over-budget requests must still answer 204');
    }
    assert.equal(logs.lines.length, CSP_REPORT_WINDOW_MAX, 'over-budget requests must not log');
    // A different client behind the same edge keeps working.
    await POST(reportRequest([singleViolationReport()], '203.0.113.17'));
    assert.equal(logs.lines.length, CSP_REPORT_WINDOW_MAX + 1);
  } finally {
    logs.stop();
  }
});

test('POST /csp-report keys the budget on the address nginx appended, not the forged head', async () => {
  const logs = captureLogs();
  const realPeer = '203.0.113.20';
  try {
    for (let index = 0; index < CSP_REPORT_WINDOW_MAX; index += 1) {
      await POST(reportRequest([singleViolationReport()], `198.51.100.${index}, ${realPeer}`));
    }
    assert.equal(logs.lines.length, CSP_REPORT_WINDOW_MAX);
    await POST(reportRequest([singleViolationReport()], `198.51.100.254, ${realPeer}`));
    assert.equal(
      logs.lines.length,
      CSP_REPORT_WINDOW_MAX,
      'a forged XFF head must not buy a new budget',
    );
  } finally {
    logs.stop();
  }
});

test('POST /csp-report honours CSP_REPORTS_LOG=false', async () => {
  const previous = process.env.CSP_REPORTS_LOG;
  process.env.CSP_REPORTS_LOG = 'false';
  const logs = captureLogs();
  try {
    const response = await POST(reportRequest([singleViolationReport()], '203.0.113.18'));
    assert.equal(response.status, 204);
    assert.equal(logs.lines.length, 0);
  } finally {
    logs.stop();
    if (previous === undefined) delete process.env.CSP_REPORTS_LOG;
    else process.env.CSP_REPORTS_LOG = previous;
  }
});
