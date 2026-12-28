import { describe, expect, it } from 'vitest';
import { withTestDb } from '../db/test-db';
import { listRevisions } from './revision-log';
import {
  applyServiceSnapshot,
  createService,
  deleteService,
  getServiceAdmin,
  listServices,
  listServicesAdmin,
  reorderServices,
  updateService,
} from './services';
import type { Actor } from './types';

const actor: Actor = { type: 'seed', id: 'service-test' };

describe('services service', () => {
  it('creates localized services with EN fallback and revision history', async () => {
    await withTestDb(() => {
      const created = createService(
        {
          name: 'AI-assisted product development',
          published: true,
          translations: {
            en: {
              title: 'AI-assisted product development',
              description: 'EN description\n\nSecond paragraph.',
            },
            da: {
              title: 'AI-assisteret produktudvikling',
              description: 'DA beskrivelse.',
            },
          },
        },
        actor,
      );

      expect(created.title).toBe('AI-assisted product development');
      expect(listServices({ locale: 'en' })[0]?.title).toBe(
        'AI-assisted product development',
      );
      expect(listServices({ locale: 'da' })[0]?.title).toBe(
        'AI-assisteret produktudvikling',
      );
      expect(listRevisions({ entityType: 'service' }, 10)[0]?.entityId).toBe(
        created.id,
      );

      const hosting = createService(
        {
          name: 'Hosting',
          published: true,
          translations: { da: { title: 'Hosting', description: null } },
        },
        actor,
      );
      expect(listServices({ locale: 'da' }).map((s) => s.id)).toContain(
        hosting.id,
      );
      expect(listServices({ locale: 'en' }).map((s) => s.id)).toContain(
        hosting.id,
      );
    });
  });

  it('updates, reorders, deletes, and restores service snapshots', async () => {
    await withTestDb(() => {
      const first = createService({ name: 'First', published: true }, actor);
      const second = createService({ name: 'Second', published: true }, actor);

      updateService(
        first.id,
        { name: 'First updated', translations: { en: { title: 'Hello' } } },
        actor,
      );
      const updated = getServiceAdmin(first.id);
      expect(updated?.name).toBe('First updated');
      expect(updated?.translations.en.title).toBe('Hello');

      reorderServices([second.id, first.id], actor);
      expect(listServicesAdmin().map((s) => s.id)).toEqual([
        second.id,
        first.id,
      ]);

      const snapshot = getServiceAdmin(first.id);
      expect(snapshot).not.toBeNull();
      deleteService(first.id, actor);
      expect(getServiceAdmin(first.id)).toBeNull();
      expect(listServices({ locale: 'en' }).map((s) => s.id)).toEqual([
        second.id,
      ]);

      const restored = applyServiceSnapshot(snapshot, actor);
      expect(restored.id).toBe(first.id);
      expect(restored.name).toBe('First updated');
      expect(listServices({ locale: 'en' }).map((s) => s.id)).toContain(
        first.id,
      );
    });
  });
});
