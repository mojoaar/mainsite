import { desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { contactMessages } from '../db/schema';
import { AppError } from '../lib/errors';
import {
  contactMessageSchema,
  parseOrThrow,
  type ContactMessageInput,
} from './schemas';
import type { ContactMessage, Locale } from './types';

type ContactMessageRow = typeof contactMessages.$inferSelect;

function toContactMessage(row: ContactMessageRow): ContactMessage {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    message: row.message,
    locale: row.locale as Locale,
    createdAt: row.createdAt,
    readAt: row.readAt ?? null,
  };
}

export function createContactMessage(
  input: ContactMessageInput,
): ContactMessage {
  const parsed = parseOrThrow(contactMessageSchema, input);
  const inserted = getDb()
    .insert(contactMessages)
    .values({
      name: parsed.name,
      email: parsed.email,
      message: parsed.message,
      locale: parsed.locale,
      createdAt: new Date().toISOString(),
      readAt: null,
    })
    .returning()
    .get();
  return toContactMessage(inserted);
}

export function listContactMessages(): ContactMessage[] {
  return getDb()
    .select()
    .from(contactMessages)
    .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
    .all()
    .map(toContactMessage);
}

export function countUnreadContactMessages(): number {
  return getDb()
    .select()
    .from(contactMessages)
    .all()
    .filter((row) => row.readAt === null).length;
}

export function getContactMessage(id: number): ContactMessage | null {
  const row = getDb()
    .select()
    .from(contactMessages)
    .where(eq(contactMessages.id, id))
    .get();
  return row ? toContactMessage(row) : null;
}

export function setContactMessageRead(
  id: number,
  read: boolean,
): ContactMessage {
  const current = getContactMessage(id);
  if (!current) throw new AppError('not_found', 404, 'Message not found');
  const readAt = read ? new Date().toISOString() : null;
  getDb()
    .update(contactMessages)
    .set({ readAt })
    .where(eq(contactMessages.id, id))
    .run();
  return getContactMessage(id) as ContactMessage;
}

export function deleteContactMessage(id: number): void {
  const current = getContactMessage(id);
  if (!current) throw new AppError('not_found', 404, 'Message not found');
  getDb().delete(contactMessages).where(eq(contactMessages.id, id)).run();
}
