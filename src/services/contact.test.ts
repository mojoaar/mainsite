import { describe, expect, it } from 'vitest';
import { withTestDb } from '../db/test-db';
import {
  countUnreadContactMessages,
  createContactMessage,
  deleteContactMessage,
  getContactMessage,
  listContactMessages,
  setContactMessageRead,
} from './contact';

describe('contact service', () => {
  it('stores messages, tracks unread state, and deletes them', async () => {
    await withTestDb(() => {
      const created = createContactMessage({
        name: 'Visitor',
        email: 'visitor@example.com',
        message: 'Hello there\n\nI need help with a product.',
        locale: 'da',
      });

      expect(created.id).toBeGreaterThan(0);
      expect(created.readAt).toBeNull();
      expect(listContactMessages().map((m) => m.id)).toEqual([created.id]);
      expect(countUnreadContactMessages()).toBe(1);

      const read = setContactMessageRead(created.id, true);
      expect(read?.readAt).not.toBeNull();
      expect(countUnreadContactMessages()).toBe(0);
      expect(getContactMessage(created.id)?.readAt).toBe(read?.readAt);

      const unread = setContactMessageRead(created.id, false);
      expect(unread?.readAt).toBeNull();
      expect(countUnreadContactMessages()).toBe(1);

      deleteContactMessage(created.id);
      expect(listContactMessages()).toEqual([]);
      expect(getContactMessage(created.id)).toBeNull();
    });
  });

  it('rejects invalid contact input', async () => {
    await withTestDb(() => {
      expect(() =>
        createContactMessage({
          name: 'Visitor',
          email: 'not-an-email',
          message: 'Hello',
          locale: 'en',
        }),
      ).toThrow(/Validation failed/);
      expect(() =>
        createContactMessage({
          name: '',
          email: 'visitor@example.com',
          message: 'Hello',
          locale: 'en',
        }),
      ).toThrow();
    });
  });
});
