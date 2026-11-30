import { describe, expect, it } from 'vitest';
import { isUnreadFor } from '../src/routes/conversations.js';

const conv = (o: Partial<Parameters<typeof isUnreadFor>[0]>) => ({
  report_owner_id: 'owner',
  initiator_id: 'requester',
  last_message_at: '2026-11-30T10:00:00Z',
  owner_last_read_at: '2026-11-30T09:00:00Z',
  initiator_last_read_at: '2026-11-30T10:00:00Z',
  ...o,
});

describe('isUnreadFor', () => {
  it('is unread when the last message is newer than the user read time', () => {
    expect(isUnreadFor(conv({}), 'owner')).toBe(true);
  });
  it('is read for the side that read up to the last message (e.g. its sender)', () => {
    expect(isUnreadFor(conv({}), 'requester')).toBe(false);
  });
  it('counts as read before the read-state migration has run (no column)', () => {
    expect(isUnreadFor(conv({ owner_last_read_at: undefined }), 'owner')).toBe(false);
  });
});
