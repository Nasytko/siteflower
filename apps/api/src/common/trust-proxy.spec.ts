import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Pins the `trust proxy` semantics main.ts relies on (`httpAdapter.set('trust
 * proxy', 1)`, apps/api/src/main.ts) for login/checkout throttling buckets and
 * audit ipHash.
 *
 * nginx appends the real peer with `proxy_set_header X-Forwarded-For
 * $proxy_add_x_forwarded_for` (deploy/nginx/shopbuket1-proxy.inc), so the last
 * entry is the one Express with a single trusted hop reads, and a prefix forged
 * by the client is never used. That is only true behind that nginx: the API
 * publishes on 127.0.0.1 only (deploy/docker-compose.prod.yml).
 */

type Harness = { port: number; close: () => Promise<void> };

async function listen(trustProxy: number | false): Promise<Harness> {
  const app = express();
  app.set('trust proxy', trustProxy);
  app.get('/ip', (req, res) => {
    res.json({ ip: req.ip ?? '' });
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function readIp(port: number, forwardedFor?: string): Promise<string> {
  const body = await new Promise<string>((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: '/ip',
        headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {},
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          text += chunk;
        });
        res.on('end', () => resolve(text));
      },
    );
    req.on('error', reject);
    req.end();
  });
  return (JSON.parse(body) as { ip: string }).ip;
}

describe('trust proxy (main.ts)', () => {
  it('uses the proxy-appended peer and ignores a forged XFF prefix', async () => {
    const harness = await listen(1);
    try {
      // nginx rewrote this to `<forged>, <real peer>`.
      expect(await readIp(harness.port, '203.0.113.7, 198.51.100.9')).toBe('198.51.100.9');
    } finally {
      await harness.close();
    }
  });

  it('falls back to the socket peer when TRUST_PROXY is off', async () => {
    const harness = await listen(false);
    try {
      expect(await readIp(harness.port, '203.0.113.7')).toBe('127.0.0.1');
    } finally {
      await harness.close();
    }
  });

  it('documents the residual risk of exposing the API without a trusted hop', async () => {
    const harness = await listen(1);
    try {
      // One untrusted client-supplied entry becomes the "proxy peer": never
      // publish port 3001 outside loopback.
      expect(await readIp(harness.port, '203.0.113.7')).toBe('203.0.113.7');
    } finally {
      await harness.close();
    }
  });
});
