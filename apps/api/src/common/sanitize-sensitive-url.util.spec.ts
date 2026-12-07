import { sanitizeSensitiveUrl } from './sanitize-sensitive-url.util';

describe('sanitizeSensitiveUrl', () => {
  it('redacts tracking bearer tokens in path', () => {
    expect(sanitizeSensitiveUrl('/api/v1/orders/track/super-secret-token?x=1')).toBe(
      '/api/v1/orders/track/[REDACTED]?x=1',
    );
  });

  it('redacts Telegram bot tokens carried in the URL path', () => {
    expect(
      sanitizeSensitiveUrl(
        'https://api.telegram.org/bot123456789:AAHpXy_z-9tKvQ/sendMessage?chat_id=1',
      ),
    ).toBe('https://api.telegram.org/bot[REDACTED]/sendMessage?chat_id=1');
  });

  it('redacts bare bot token paths without the host', () => {
    expect(sanitizeSensitiveUrl('/bot123456:AAHpXy_z-9tKvQ/sendMessage')).toBe(
      '/bot[REDACTED]/sendMessage',
    );
  });

  it('leaves unrelated paths unchanged', () => {
    expect(sanitizeSensitiveUrl('/api/v1/orders/admin')).toBe('/api/v1/orders/admin');
    expect(sanitizeSensitiveUrl('/api/v1/admin/bots-overview')).toBe(
      '/api/v1/admin/bots-overview',
    );
  });

  it('handles undefined', () => {
    expect(sanitizeSensitiveUrl(undefined)).toBeUndefined();
  });
});
