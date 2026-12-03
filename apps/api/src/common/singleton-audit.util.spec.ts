import { SINGLETON_AUDIT_ENTITY_ID } from './singleton-audit.util';

describe('SINGLETON_AUDIT_ENTITY_ID', () => {
  it('is a valid UUID string (audit_logs.entity_id)', () => {
    expect(SINGLETON_AUDIT_ENTITY_ID).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('is not the invalid integer string that used to 500 saves', () => {
    expect(SINGLETON_AUDIT_ENTITY_ID).not.toBe('1');
  });
});
