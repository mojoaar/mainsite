import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST, GET, DELETE } from '../app/api/mcp/route';
import { POST as restCreateProject } from '../app/api/v1/projects/route';
import { PATCH as restUpdateProject } from '../app/api/v1/projects/[id]/route';
import { resetTestDb, withTestDb } from '../db/test-db';
import { recordBackupRun } from '../services/backups';
import { createAsset, updateAssetAlt } from '../services/media';
import { insertResourceSample } from '../lib/resources';
import content from '../seed/content.json';
import { listRevisions } from '../services/revision-log';
import { createApiToken } from '../services/tokens';
import type { Actor } from '../services/types';
import { seedTestContent } from '../test/seed';

const adminActor: Actor = { type: 'session', id: '1' };
const PROTOCOL_VERSION = '2025-11-25';
const ACCEPT = 'application/json, text/event-stream';

const CONTENT_TOOLS = [
  'get_profile',
  'update_profile',
  'list_projects',
  'get_project',
  'create_project',
  'update_project',
  'delete_project',
  'reorder_projects',
  'list_experience',
  'get_experience',
  'create_experience',
  'update_experience',
  'delete_experience',
  'reorder_experience',
  'list_skills',
  'get_skill',
  'create_skill',
  'update_skill',
  'delete_skill',
  'reorder_skills',
  'list_services',
  'get_service',
  'create_service',
  'update_service',
  'delete_service',
  'reorder_services',
  'list_posts',
  'get_post',
  'create_post',
  'update_post',
  'delete_post',
  'publish_post',
  'unpublish_post',
  'retry_post_share',
  'list_comments',
  'set_comment_visible',
  'delete_comment',
  'list_revisions',
  'restore_revision',
  'get_resource_stats',
  'get_storage_stats',
  'get_backup_status',
  'get_stats_overview',
  'get_stats_pages',
  'list_assets',
  'get_asset',
  'upload_asset',
  'update_asset_alt',
  'delete_asset',
];

interface Tokens {
  readToken: string;
  readId: number;
  writeToken: string;
  writeId: number;
}

async function seedTokens(): Promise<Tokens> {
  seedTestContent();
  const read = await createApiToken(
    { name: 'Reader', scope: 'read' },
    adminActor,
  );
  const write = await createApiToken(
    { name: 'Writer', scope: 'write' },
    adminActor,
  );
  return {
    readToken: read.token,
    readId: read.record.id,
    writeToken: write.token,
    writeId: write.record.id,
  };
}

interface RpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

async function readRpcResponse(response: Response): Promise<RpcResponse> {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('text/event-stream')) {
    const text = await response.text();
    const events = text
      .split('\n\n')
      .map((block) =>
        block
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n'),
      )
      .filter((data) => data.length > 0);
    const payload = events[events.length - 1];
    if (!payload) throw new Error(`Empty SSE response: ${text}`);
    return JSON.parse(payload) as RpcResponse;
  }
  return (await response.json()) as RpcResponse;
}

function makeMcpRequest(
  token: string | null,
  body: unknown,
  options: { protocolVersion?: string | null } = {},
): Request {
  const headers: Record<string, string> = {
    Accept: ACCEPT,
    'Content-Type': 'application/json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const version =
    options.protocolVersion === undefined
      ? PROTOCOL_VERSION
      : options.protocolVersion;
  if (version !== null) headers['MCP-Protocol-Version'] = version;
  return new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

async function rpc(
  token: string | null,
  method: string,
  params?: unknown,
  id = 1,
): Promise<{ response: Response; message: RpcResponse }> {
  const body: Record<string, unknown> = { jsonrpc: '2.0', id, method };
  if (params !== undefined) body.params = params;
  const response = await POST(makeMcpRequest(token, body));
  const message = await readRpcResponse(response);
  return { response, message };
}

async function initialize(token: string): Promise<Response> {
  const { response, message } = await rpc(token, 'initialize', {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'vitest', version: '1.0.0' },
  });
  expect(message.error).toBeUndefined();
  expect(message.result).toBeTruthy();
  return response;
}

interface ToolListEntry {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

async function listTools(token: string): Promise<ToolListEntry[]> {
  const { response, message } = await rpc(token, 'tools/list', {});
  expect(response.status).toBe(200);
  expect(message.error).toBeUndefined();
  return (message.result?.tools ?? []) as ToolListEntry[];
}

interface ToolCallResult {
  response: Response;
  isError: boolean;
  text: string;
  structuredContent: Record<string, unknown>;
}

async function callTool(
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolCallResult> {
  const { response, message } = await rpc(token, 'tools/call', {
    name,
    arguments: args,
  });
  expect(message.error).toBeUndefined();
  const result = message.result as
    | {
        isError?: boolean;
        content?: { type: string; text?: string }[];
        structuredContent?: Record<string, unknown>;
      }
    | undefined;
  const text = (result?.content ?? [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('\n');
  return {
    response,
    isError: result?.isError === true,
    text,
    structuredContent: result?.structuredContent ?? {},
  };
}

function seedProject(slug: string) {
  const project = content.projects.find((item) => item.slug === slug);
  if (!project) throw new Error(`Missing seed project: ${slug}`);
  return project;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetTestDb();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockUmamiFetch() {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL): Promise<Response> => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) {
        return jsonResponse({
          pageviews: 15171,
          visitors: 4415,
          visits: 5680,
          bounces: 3567,
          totaltime: 809968,
          comparison: {
            pageviews: 38675,
            visitors: 10568,
            visits: 14595,
            bounces: 9364,
            totaltime: 2182387,
          },
        });
      }
      if (url.pathname.endsWith('/metrics')) {
        if (url.searchParams.get('type') === 'path') {
          return jsonResponse([{ t: 'path', x: '/', y: 120 }]);
        }
        if (url.searchParams.get('type') === 'referrer') {
          return jsonResponse([
            { t: 'referrer', x: 'https://news.example', y: 30 },
          ]);
        }
      }
      return jsonResponse({ error: 'not found' }, 404);
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function stubUmamiApi(): void {
  vi.stubEnv('UMAMI_API_URL', 'https://analytics.example.test');
  vi.stubEnv('UMAMI_API_KEY', 'test-api-key');
  vi.stubEnv('UMAMI_WEBSITE_ID', 'site-123');
}

function stubUmamiAbsent(): void {
  vi.stubEnv('UMAMI_API_URL', '');
  vi.stubEnv('UMAMI_API_KEY', '');
  vi.stubEnv('UMAMI_WEBSITE_ID', '');
}

describe('MCP /api/mcp', () => {
  it('rejects requests without a bearer token and accepts read-token initialize', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const body = {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'vitest', version: '1.0.0' },
        },
      };
      const unauthenticated = await POST(makeMcpRequest(null, body));
      expect(unauthenticated.status).toBe(401);
      expect(unauthenticated.headers.get('x-robots-tag')).toBe('noindex');
      const errorBody = await unauthenticated.json();
      expect(errorBody.error.code).toBe('unauthorized');

      const response = await initialize(tokens.readToken);
      expect(response.status).toBe(200);
      expect(response.headers.get('mcp-session-id')).toBeNull();
      expect(response.headers.get('x-robots-tag')).toBe('noindex');
    });
  });

  it('lists all content tools with actionable descriptions', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const tools = await listTools(tokens.readToken);
      const names = tools.map((tool) => tool.name);
      expect([...names].sort()).toEqual([...CONTENT_TOOLS].sort());
      for (const tool of tools) {
        expect(tool.description).toBeTruthy();
      }
      const byName = new Map(tools.map((tool) => [tool.name, tool]));
      expect(byName.get('create_project')?.description).toMatch(/required/i);
      expect(byName.get('create_experience')?.description).toMatch(
        /YYYY-MM-DD/,
      );
      expect(byName.get('list_projects')?.description).toMatch(/locale/i);
      expect(byName.get('reorder_projects')?.description).toMatch(/units/i);
      expect(byName.get('update_profile')?.description).toMatch(/null/i);
      expect(byName.get('list_revisions')?.description).toMatch(/write/i);
      expect(byName.get('list_assets')?.description).toMatch(/read/i);
      expect(byName.get('upload_asset')?.description).toMatch(/base64/i);
      expect(byName.get('upload_asset')?.description).toMatch(/write/i);
    });
  });

  it('hides drafts from read tokens and shows them to write tokens in list_projects', async () => {
    await withTestDb(async (db) => {
      const tokens = await seedTokens();
      db.prepare(
        "UPDATE projects SET published = 0 WHERE slug = 'pillar'",
      ).run();
      const pillar = db
        .prepare("SELECT id FROM projects WHERE slug = 'pillar'")
        .get() as { id: number };
      const pillarSeed = seedProject('pillar');

      const readResult = await callTool(tokens.readToken, 'list_projects', {});
      expect(readResult.isError).toBe(false);
      const readProjects = readResult.structuredContent.projects as {
        slug: string;
        translations?: unknown;
      }[];
      expect(readProjects).toHaveLength(11);
      expect(readProjects.some((project) => project.slug === 'pillar')).toBe(
        false,
      );
      expect(readProjects[0].translations).toBeUndefined();

      const daResult = await callTool(tokens.readToken, 'list_projects', {
        locale: 'da',
      });
      expect(daResult.isError).toBe(false);

      const writeResult = await callTool(
        tokens.writeToken,
        'list_projects',
        {},
      );
      expect(writeResult.isError).toBe(false);
      const writeProjects = writeResult.structuredContent.projects as {
        slug: string;
        published: boolean;
        translations: unknown;
      }[];
      expect(writeProjects).toHaveLength(12);
      const pillarAdmin = writeProjects.find(
        (project) => project.slug === 'pillar',
      );
      expect(pillarAdmin?.published).toBe(false);
      expect(pillarAdmin?.translations).toEqual({
        en: pillarSeed.description.en,
        da: pillarSeed.description.da,
      });

      const draftRead = await callTool(tokens.readToken, 'get_project', {
        id: pillar.id,
      });
      expect(draftRead.isError).toBe(true);
      expect(draftRead.text).toMatch(/not found/i);

      const draftWrite = await callTool(tokens.writeToken, 'get_project', {
        id: pillar.id,
      });
      expect(draftWrite.isError).toBe(false);
      expect(draftWrite.structuredContent.id).toBe(pillar.id);
    });
  });

  it('enforces write scope and supports project create, update, delete, revisions, and restore', async () => {
    await withTestDb(async (db) => {
      const tokens = await seedTokens();
      const countBefore = (
        db.prepare('SELECT COUNT(*) AS count FROM projects').get() as {
          count: number;
        }
      ).count;

      const forbidden = await callTool(tokens.readToken, 'create_project', {
        slug: 'mcp-nope',
        name: 'MCP Nope',
        translations: { en: { description: 'Nope' } },
      });
      expect(forbidden.isError).toBe(true);
      expect(forbidden.text).toMatch(/forbidden/i);
      expect(forbidden.text).toMatch(/write scope/i);
      const countAfterForbidden = (
        db.prepare('SELECT COUNT(*) AS count FROM projects').get() as {
          count: number;
        }
      ).count;
      expect(countAfterForbidden).toBe(countBefore);

      const created = await callTool(tokens.writeToken, 'create_project', {
        slug: 'mcp-project',
        name: 'MCP Project',
        url: 'https://example.test/mcp-project',
        visibility: 'public',
        published: true,
        translations: {
          en: { description: 'MCP project EN' },
          da: { description: 'MCP project DA' },
        },
      });
      expect(created.isError).toBe(false);
      expect(created.response.status).toBe(200);
      const projectId = created.structuredContent.id as number;
      expect(projectId).toBeGreaterThan(0);
      expect(created.structuredContent).toMatchObject({
        slug: 'mcp-project',
        name: 'MCP Project',
        translations: { en: 'MCP project EN', da: 'MCP project DA' },
      });
      const createRevision = listRevisions({
        entityType: 'project',
        entityId: projectId,
      })[0];
      expect(createRevision.actorType).toBe('token');
      expect(createRevision.actorId).toBe(String(tokens.writeId));

      const updated = await callTool(tokens.writeToken, 'update_project', {
        id: projectId,
        translations: { en: { description: 'MCP project EN v2' } },
      });
      expect(updated.isError).toBe(false);
      expect(updated.structuredContent.name).toBe('MCP Project');
      expect(updated.structuredContent.translations).toEqual({
        en: 'MCP project EN v2',
        da: 'MCP project DA',
      });

      const invalidLink = await callTool(tokens.writeToken, 'update_project', {
        id: projectId,
        url: 'javascript:alert(1)',
      });
      expect(invalidLink.response.status).toBe(200);
      expect(invalidLink.isError).toBe(true);
      expect(invalidLink.text).toMatch(/http|url/i);

      const deleted = await callTool(tokens.writeToken, 'delete_project', {
        id: projectId,
      });
      expect(deleted.isError).toBe(false);
      expect(deleted.structuredContent).toEqual({ ok: true });

      const afterDelete = await callTool(tokens.writeToken, 'get_project', {
        id: projectId,
      });
      expect(afterDelete.isError).toBe(true);

      const readRevisions = await callTool(tokens.readToken, 'list_revisions', {
        entityType: 'project',
        entityId: projectId,
      });
      expect(readRevisions.isError).toBe(true);
      expect(readRevisions.text).toMatch(/forbidden/i);

      const revisionsResult = await callTool(
        tokens.writeToken,
        'list_revisions',
        { entityType: 'project', entityId: projectId },
      );
      expect(revisionsResult.isError).toBe(false);
      const revisions = revisionsResult.structuredContent.revisions as {
        id: number;
        snapshot: { action: string };
      }[];
      expect(revisions.map((revision) => revision.snapshot.action)).toEqual([
        'delete',
        'update',
        'create',
      ]);

      const restored = await callTool(tokens.writeToken, 'restore_revision', {
        id: revisions[0].id,
      });
      expect(restored.isError).toBe(false);
      expect(restored.structuredContent).toEqual({
        entityType: 'project',
        entityId: projectId,
      });

      const restoredProject = await callTool(tokens.writeToken, 'get_project', {
        id: projectId,
      });
      expect(restoredProject.isError).toBe(false);
      expect(
        (restoredProject.structuredContent.translations as { en: string }).en,
      ).toBe('MCP project EN v2');
      const restoreRevision = listRevisions({
        entityType: 'project',
        entityId: projectId,
      })[0];
      expect(restoreRevision.actorType).toBe('token');
      expect(restoreRevision.actorId).toBe(String(tokens.writeId));
    });
  });

  it('masks repoUrl for private projects to read tokens but keeps it for write tokens', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const created = await callTool(tokens.writeToken, 'create_project', {
        slug: 'private-repo-mcp',
        name: 'Private Repo MCP',
        visibility: 'private',
        repoUrl: 'https://example.test/mcp-private',
        translations: { en: { description: 'Private EN' } },
      });
      expect(created.isError).toBe(false);
      const projectId = created.structuredContent.id as number;
      expect(created.structuredContent.url).toBeNull();
      expect(created.structuredContent.repoUrl).toBe(
        'https://example.test/mcp-private',
      );

      const readList = await callTool(tokens.readToken, 'list_projects', {});
      const readProjects = readList.structuredContent.projects as {
        slug: string;
        url: string | null;
        repoUrl: string | null;
      }[];
      const readItem = readProjects.find(
        (project) => project.slug === 'private-repo-mcp',
      );
      expect(readItem).toMatchObject({ url: null, repoUrl: null });

      const writeGet = await callTool(tokens.writeToken, 'get_project', {
        id: projectId,
      });
      expect(writeGet.structuredContent.repoUrl).toBe(
        'https://example.test/mcp-private',
      );
    });
  });

  it('round-trips project covers through create, update, and clear', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const asset = await createAsset({
        filename: 'cover.png',
        data: await sharp({
          create: {
            width: 16,
            height: 12,
            channels: 4,
            background: { r: 20, g: 120, b: 220, alpha: 1 },
          },
        })
          .png()
          .toBuffer(),
        altEn: 'Cover EN',
      });

      const missing = await callTool(tokens.writeToken, 'create_project', {
        slug: 'mcp-cover-missing',
        name: 'MCP Cover Missing',
        coverAssetId: 999_999,
        translations: { en: { description: 'Missing' } },
      });
      expect(missing.isError).toBe(true);
      expect(missing.text).toMatch(/cover asset not found/i);

      const created = await callTool(tokens.writeToken, 'create_project', {
        slug: 'mcp-cover',
        name: 'MCP Cover',
        coverAssetId: asset.id,
        translations: { en: { description: 'Cover EN' } },
      });
      expect(created.isError).toBe(false);
      const projectId = created.structuredContent.id as number;
      expect(created.structuredContent.coverAssetId).toBe(asset.id);
      expect(created.structuredContent.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover EN',
      });

      updateAssetAlt(asset.id, { altDa: 'Cover DA' });
      const daRead = await callTool(tokens.readToken, 'get_project', {
        id: projectId,
        locale: 'da',
      });
      expect(daRead.structuredContent.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover DA',
      });
      expect(daRead.structuredContent.coverAssetId).toBeUndefined();

      const cleared = await callTool(tokens.writeToken, 'update_project', {
        id: projectId,
        coverAssetId: null,
      });
      expect(cleared.isError).toBe(false);
      expect(cleared.structuredContent.coverAssetId).toBeNull();
      expect(cleared.structuredContent.coverImage).toBeNull();
    });
  });

  it('normalizes private empty URLs and rejects private URLs on both REST and MCP', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const restPost = (body: unknown) =>
        new Request('http://localhost/api/v1/projects', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokens.writeToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });
      const restPatch = (id: number, body: unknown) =>
        new Request(`http://localhost/api/v1/projects/${id}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${tokens.writeToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });

      for (const [label, url] of [
        ['empty', ''],
        ['null', null],
      ] as const) {
        const restRes = await restCreateProject(
          restPost({
            slug: `rest-private-${label}`,
            name: 'REST Private',
            visibility: 'private',
            url,
            translations: { en: { description: 'Private EN' } },
          }),
        );
        expect(restRes.status).toBe(201);
        expect((await restRes.json()).url).toBeNull();

        const mcpRes = await callTool(tokens.writeToken, 'create_project', {
          slug: `mcp-private-${label}`,
          name: 'MCP Private',
          visibility: 'private',
          url,
          translations: { en: { description: 'Private EN' } },
        });
        expect(mcpRes.isError).toBe(false);
        expect(mcpRes.structuredContent.url).toBeNull();
      }

      const restPublicRes = await restCreateProject(
        restPost({
          slug: 'rest-private-patch',
          name: 'REST Public',
          visibility: 'public',
          url: 'https://example.test/old',
          translations: { en: { description: 'Public EN' } },
        }),
      );
      const restPublic = await restPublicRes.json();
      const restPatchRes = await restUpdateProject(
        restPatch(restPublic.id, { visibility: 'private', url: '' }),
        { params: Promise.resolve({ id: String(restPublic.id) }) },
      );
      expect(restPatchRes.status).toBe(200);
      expect((await restPatchRes.json()).url).toBeNull();

      const mcpPublicRes = await callTool(tokens.writeToken, 'create_project', {
        slug: 'mcp-private-patch',
        name: 'MCP Public',
        visibility: 'public',
        url: 'https://example.test/old',
        translations: { en: { description: 'Public EN' } },
      });
      expect(mcpPublicRes.isError).toBe(false);
      const mcpPatchRes = await callTool(tokens.writeToken, 'update_project', {
        id: mcpPublicRes.structuredContent.id,
        visibility: 'private',
        url: '',
      });
      expect(mcpPatchRes.isError).toBe(false);
      expect(mcpPatchRes.structuredContent.url).toBeNull();

      const restBad = await restCreateProject(
        restPost({
          slug: 'rest-private-url',
          name: 'REST Private URL',
          visibility: 'private',
          url: 'https://example.com',
          translations: { en: { description: 'Private EN' } },
        }),
      );
      expect(restBad.status).toBe(422);
      expect((await restBad.json()).error.code).toBe('validation_error');
      const restBadPatch = await restUpdateProject(
        restPatch(restPublic.id, {
          visibility: 'private',
          url: 'https://example.com',
        }),
        { params: Promise.resolve({ id: String(restPublic.id) }) },
      );
      expect(restBadPatch.status).toBe(422);
      expect((await restBadPatch.json()).error.code).toBe('validation_error');

      const mcpBad = await callTool(tokens.writeToken, 'create_project', {
        slug: 'mcp-private-url',
        name: 'MCP Private URL',
        visibility: 'private',
        url: 'https://example.com',
        translations: { en: { description: 'Private EN' } },
      });
      expect(mcpBad.isError).toBe(true);
      expect(mcpBad.text).toMatch(/private projects cannot have a url/i);
      const mcpBadPatch = await callTool(tokens.writeToken, 'update_project', {
        id: mcpPublicRes.structuredContent.id,
        visibility: 'private',
        url: 'https://example.com',
      });
      expect(mcpBadPatch.isError).toBe(true);
      expect(mcpBadPatch.text).toMatch(/private projects cannot have a url/i);
    });
  });

  it('matches REST profile merge and null clear behavior', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const originalDa = content.profileTranslations.da.tagline;

      const enProfile = await callTool(tokens.readToken, 'get_profile', {});
      expect(enProfile.isError).toBe(false);
      expect(enProfile.structuredContent.tagline).toBe(
        content.profileTranslations.en.tagline,
      );
      expect(enProfile.structuredContent).not.toHaveProperty('translations');

      const daProfile = await callTool(tokens.readToken, 'get_profile', {
        locale: 'da',
      });
      expect(daProfile.structuredContent.tagline).toBe(
        content.profileTranslations.da.tagline,
      );

      const allRead = await callTool(tokens.readToken, 'get_profile', {
        locale: 'all',
      });
      expect(allRead.isError).toBe(true);
      expect(allRead.text).toMatch(/forbidden/i);

      const allWrite = await callTool(tokens.writeToken, 'get_profile', {
        locale: 'all',
      });
      expect(allWrite.isError).toBe(false);
      const allTranslations = allWrite.structuredContent.translations as {
        en: { tagline: string };
        da: { tagline: string };
      };
      expect(allTranslations.en.tagline).toBe(
        content.profileTranslations.en.tagline,
      );
      expect(allTranslations.da.tagline).toBe(originalDa);

      const readUpdate = await callTool(tokens.readToken, 'update_profile', {
        translations: { en: { tagline: 'Nope' } },
      });
      expect(readUpdate.isError).toBe(true);
      expect(readUpdate.text).toMatch(/forbidden/i);

      const patchEn = await callTool(tokens.writeToken, 'update_profile', {
        translations: { en: { tagline: 'MCP EN' } },
      });
      expect(patchEn.isError).toBe(false);
      const patchEnTranslations = patchEn.structuredContent.translations as {
        en: { tagline: string };
        da: { tagline: string };
      };
      expect(patchEnTranslations.en.tagline).toBe('MCP EN');
      expect(patchEnTranslations.da.tagline).toBe(originalDa);

      const readEnAfter = await callTool(tokens.readToken, 'get_profile', {});
      expect(readEnAfter.structuredContent.tagline).toBe('MCP EN');
      const readDaAfter = await callTool(tokens.readToken, 'get_profile', {
        locale: 'da',
      });
      expect(readDaAfter.structuredContent.tagline).toBe(originalDa);

      const clearDa = await callTool(tokens.writeToken, 'update_profile', {
        translations: { da: { tagline: null } },
      });
      expect(clearDa.isError).toBe(false);
      const clearDaTranslations = clearDa.structuredContent.translations as {
        da: { tagline: string | null };
      };
      expect(clearDaTranslations.da.tagline).toBeNull();

      const fallbackDa = await callTool(tokens.readToken, 'get_profile', {
        locale: 'da',
      });
      expect(fallbackDa.structuredContent.tagline).toBe('MCP EN');

      const emptyEn = await callTool(tokens.writeToken, 'update_profile', {
        translations: { en: { tagline: '' } },
      });
      expect(emptyEn.isError).toBe(false);
      const emptyEnTranslations = emptyEn.structuredContent.translations as {
        en: { tagline: string | null };
      };
      expect(emptyEnTranslations.en.tagline).toBeNull();

      const profileRevision = listRevisions({
        entityType: 'profile',
        entityId: 1,
      })[0];
      expect(profileRevision.actorType).toBe('token');
      expect(profileRevision.actorId).toBe(String(tokens.writeId));
    });
  });

  it('returns tool errors for unknown ids and invalid arguments', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const missing = await callTool(tokens.writeToken, 'get_project', {
        id: 999999,
      });
      expect(missing.response.status).toBe(200);
      expect(missing.isError).toBe(true);
      expect(missing.text).toMatch(/not found/i);

      const badUrl = await callTool(tokens.writeToken, 'create_project', {
        slug: 'mcp-bad-url',
        name: 'MCP Bad URL',
        url: 'javascript:alert(1)',
        translations: { en: { description: 'Bad' } },
      });
      expect(badUrl.response.status).toBe(200);
      expect(badUrl.isError).toBe(true);
      expect(badUrl.text).toMatch(/http|url/i);
    });
  });

  it('supports experience and skill tools with drafts, merges, and reorder', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const createdExperience = await callTool(
        tokens.writeToken,
        'create_experience',
        {
          company: 'MCP Co',
          startDate: '2024-01-01',
          endDate: null,
          published: false,
          translations: {
            en: { role: 'MCP Engineer', description: 'MCP builds things' },
            da: { role: 'MCP Ingenioer', description: 'MCP bygger ting' },
          },
        },
      );
      expect(createdExperience.isError).toBe(false);
      expect(createdExperience.structuredContent.description).toBe(
        'MCP builds things',
      );
      const experienceId = createdExperience.structuredContent.id as number;

      const readExperience = await callTool(
        tokens.readToken,
        'list_experience',
        {},
      );
      const readExperienceItems = readExperience.structuredContent
        .experience as { id: number }[];
      expect(readExperienceItems).toHaveLength(8);
      expect(readExperienceItems.some((item) => item.id === experienceId)).toBe(
        false,
      );

      const writeExperience = await callTool(
        tokens.writeToken,
        'list_experience',
        {},
      );
      const writeExperienceItems = writeExperience.structuredContent
        .experience as { id: number }[];
      expect(writeExperienceItems).toHaveLength(9);

      const updatedExperience = await callTool(
        tokens.writeToken,
        'update_experience',
        {
          id: experienceId,
          translations: {
            en: { role: 'MCP Engineer v2', description: 'MCP builds v2' },
          },
        },
      );
      expect(updatedExperience.isError).toBe(false);
      expect(updatedExperience.structuredContent.translations).toEqual({
        en: 'MCP Engineer v2',
        da: 'MCP Ingenioer',
      });
      expect(updatedExperience.structuredContent.description).toBe(
        'MCP builds v2',
      );

      const reversedExperienceIds = writeExperienceItems
        .map((item) => item.id)
        .reverse();
      const reorderedExperience = await callTool(
        tokens.writeToken,
        'reorder_experience',
        { ids: reversedExperienceIds },
      );
      expect(reorderedExperience.isError).toBe(false);
      expect(
        (
          reorderedExperience.structuredContent.experience as { id: number }[]
        ).map((item) => item.id),
      ).toEqual(reversedExperienceIds);

      const deletedExperience = await callTool(
        tokens.writeToken,
        'delete_experience',
        { id: experienceId },
      );
      expect(deletedExperience.structuredContent).toEqual({ ok: true });

      const createdSkill = await callTool(tokens.writeToken, 'create_skill', {
        name: 'MCP Skill',
        published: false,
        translations: {
          en: { label: 'MCP Skill EN' },
          da: { label: 'MCP Skill DA' },
        },
      });
      expect(createdSkill.isError).toBe(false);
      const skillId = createdSkill.structuredContent.id as number;

      const readSkills = await callTool(tokens.readToken, 'list_skills', {});
      expect(
        (readSkills.structuredContent.skills as { id: number }[]).some(
          (item) => item.id === skillId,
        ),
      ).toBe(false);

      const clearedSkill = await callTool(tokens.writeToken, 'update_skill', {
        id: skillId,
        published: true,
        translations: { da: { label: null } },
      });
      expect(clearedSkill.isError).toBe(false);
      expect(clearedSkill.structuredContent.translations).toEqual({
        en: 'MCP Skill EN',
        da: null,
      });

      const reusedSkill = await callTool(tokens.writeToken, 'delete_skill', {
        id: skillId,
      });
      expect(reusedSkill.structuredContent).toEqual({ ok: true });
    });
  });

  it('serves built-in stats tools with read tokens and validates range input', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const now = Date.now();
      insertResourceSample({
        ts: now,
        cpuPercent: 3,
        memoryUsedBytes: 2048,
        memoryLimitBytes: 4096,
        dataUsedBytes: 4096,
        databaseBytes: 2048,
        walBytes: 1024,
        shmBytes: 1024,
        otherDataBytes: 0,
        uptimeSeconds: 100,
        networkIngressBps: 100,
        networkEgressBps: 50,
      });

      const resources = await callTool(tokens.readToken, 'get_resource_stats', {
        range: '24h',
      });
      expect(resources.isError).toBe(false);
      expect(resources.structuredContent.current).toMatchObject({ ts: now });
      expect(resources.structuredContent.history).toHaveLength(1);
      expect(resources.structuredContent).toHaveProperty('sampler');
      expect(resources.structuredContent).toHaveProperty('storage');
      expect(resources.structuredContent).toHaveProperty('volumeFreeBytes');

      const defaults = await callTool(
        tokens.readToken,
        'get_resource_stats',
        {},
      );
      expect(defaults.isError).toBe(false);

      const invalid = await callTool(tokens.readToken, 'get_resource_stats', {
        range: '1y',
      });
      expect(invalid.isError).toBe(true);
      expect(invalid.text).toMatch(/validation/i);

      const storage = await callTool(tokens.readToken, 'get_storage_stats', {});
      expect(storage.isError).toBe(false);
      expect(storage.structuredContent.storage).not.toBeNull();
      expect(
        storage.structuredContent.volumeFreeBytes === null ||
          Number(storage.structuredContent.volumeFreeBytes) >= 0,
      ).toBe(true);
    });
  });

  it('returns Umami tool errors when unconfigured and normalized data when configured', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      stubUmamiAbsent();

      const overviewAbsent = await callTool(
        tokens.readToken,
        'get_stats_overview',
        {},
      );
      expect(overviewAbsent.isError).toBe(true);
      expect(overviewAbsent.text).toMatch(/Umami is not configured/i);

      const pagesAbsent = await callTool(tokens.readToken, 'get_stats_pages', {
        range: '7d',
      });
      expect(pagesAbsent.isError).toBe(true);
      expect(pagesAbsent.text).toMatch(/Umami is not configured/i);

      stubUmamiApi();
      const fetchMock = mockUmamiFetch();

      const overview = await callTool(tokens.readToken, 'get_stats_overview', {
        range: '7d',
      });
      expect(overview.isError).toBe(false);
      expect(overview.structuredContent).toEqual({
        pageviews: 15171,
        visitors: 4415,
        visits: 5680,
        bounces: 3567,
        totaltime: 809968,
        topPages: [{ label: '/', count: 120 }],
      });

      const pages = await callTool(tokens.readToken, 'get_stats_pages', {});
      expect(pages.isError).toBe(false);
      expect(pages.structuredContent).toEqual({
        topPages: [{ label: '/', count: 120 }],
        referrers: [{ label: 'https://news.example', count: 30 }],
      });
      expect(fetchMock).toHaveBeenCalled();
    });
  });

  it('is stateless across successive requests and answers GET/DELETE with 405', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const first = await initialize(tokens.readToken);
      const second = await initialize(tokens.writeToken);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(first.headers.get('mcp-session-id')).toBeNull();
      expect(second.headers.get('mcp-session-id')).toBeNull();

      const listOne = await listTools(tokens.readToken);
      const listTwo = await listTools(tokens.readToken);
      expect(listOne.length).toBe(CONTENT_TOOLS.length);
      expect(listTwo.length).toBe(CONTENT_TOOLS.length);

      for (const method of ['GET', 'DELETE'] as const) {
        const handler = method === 'GET' ? GET : DELETE;
        const response = await handler(
          new Request('http://localhost/api/mcp', {
            method,
            headers: { Authorization: `Bearer ${tokens.writeToken}` },
          }),
        );
        expect(response.status).toBe(405);
        expect(response.headers.get('allow')).toBe('POST');
      }
    });
  });

  it('supports media asset tools with scope checks, base64 validation, usage, and delete guards', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const pngBuffer = await sharp({
        create: {
          width: 16,
          height: 12,
          channels: 4,
          background: { r: 20, g: 120, b: 220, alpha: 1 },
        },
      })
        .png()
        .toBuffer();
      const pngBase64 = pngBuffer.toString('base64');

      const forbiddenUpload = await callTool(tokens.readToken, 'upload_asset', {
        filename: 'nope.png',
        dataBase64: pngBase64,
      });
      expect(forbiddenUpload.isError).toBe(true);
      expect(forbiddenUpload.text).toMatch(/forbidden/i);

      const uploaded = await callTool(tokens.writeToken, 'upload_asset', {
        filename: 'mcp-photo.png',
        dataBase64: pngBase64,
        altEn: 'MCP Photo EN',
        altDa: 'MCP Photo DA',
      });
      expect(uploaded.isError).toBe(false);
      const assetId = uploaded.structuredContent.id as number;
      expect(assetId).toBeGreaterThan(0);
      expect(uploaded.structuredContent.mime).toBe('image/png');
      expect(uploaded.structuredContent).not.toHaveProperty('usage');

      const readList = await callTool(tokens.readToken, 'list_assets', {});
      expect(readList.isError).toBe(false);
      const readAssets = readList.structuredContent.assets as Record<
        string,
        unknown
      >[];
      expect(readAssets).toHaveLength(1);
      expect(readAssets[0]).not.toHaveProperty('usage');

      const writeList = await callTool(tokens.writeToken, 'list_assets', {});
      expect(writeList.isError).toBe(false);
      const writeAssets = writeList.structuredContent.assets as Record<
        string,
        unknown
      >[];
      expect(writeAssets).toHaveLength(1);
      expect(writeAssets[0].usage).toEqual({
        projects: [],
        posts: [],
        profileFields: [],
      });

      const readGet = await callTool(tokens.readToken, 'get_asset', {
        id: assetId,
      });
      expect(readGet.isError).toBe(false);
      expect(readGet.structuredContent).not.toHaveProperty('usage');

      const writeGet = await callTool(tokens.writeToken, 'get_asset', {
        id: assetId,
      });
      expect(writeGet.isError).toBe(false);
      expect(writeGet.structuredContent.usage).toEqual({
        projects: [],
        posts: [],
        profileFields: [],
      });

      const missingGet = await callTool(tokens.readToken, 'get_asset', {
        id: 999999,
      });
      expect(missingGet.isError).toBe(true);
      expect(missingGet.text).toMatch(/not found/i);

      // Invalid base64 must fail without echoing raw base64
      const badBase64Secret = 'SECRET_RAW_BASE64_!@#';
      const badBase64 = await callTool(tokens.writeToken, 'upload_asset', {
        filename: 'bad.png',
        dataBase64: badBase64Secret,
      });
      expect(badBase64.isError).toBe(true);
      expect(badBase64.text).not.toContain(badBase64Secret);

      // Oversize base64 (valid base64 length === MAX_MEDIA_BASE64_LENGTH but > 5 MB decoded)
      const oversizeBase64 = 'A'.repeat(Math.ceil((5 * 1024 * 1024) / 3) * 4);
      const oversizeRes = await callTool(tokens.writeToken, 'upload_asset', {
        filename: 'oversize.png',
        dataBase64: oversizeBase64,
      });
      expect(oversizeRes.isError).toBe(true);
      expect(oversizeRes.text).toMatch(/5 MB/i);
      expect(oversizeRes.text).not.toContain('AAAA');

      // Empty / invalid image bytes
      const invalidImage = await callTool(tokens.writeToken, 'upload_asset', {
        filename: 'text.png',
        dataBase64: Buffer.from('plain text').toString('base64'),
      });
      expect(invalidImage.isError).toBe(true);
      expect(invalidImage.text).toMatch(/PNG, JPEG, or WebP/i);

      const readUpdate = await callTool(tokens.readToken, 'update_asset_alt', {
        id: assetId,
        altEn: 'Nope',
      });
      expect(readUpdate.isError).toBe(true);
      expect(readUpdate.text).toMatch(/forbidden/i);

      const updated = await callTool(tokens.writeToken, 'update_asset_alt', {
        id: assetId,
        altEn: 'MCP Updated EN',
      });
      expect(updated.isError).toBe(false);
      expect(updated.structuredContent.altEn).toBe('MCP Updated EN');
      expect(updated.structuredContent.altDa).toBe('MCP Photo DA');

      // Attach to project to test in-use delete guard
      await callTool(tokens.writeToken, 'create_project', {
        slug: 'mcp-asset-used',
        name: 'MCP Asset Used',
        coverAssetId: assetId,
        translations: { en: { description: 'Uses asset' } },
      });
      const deleteInUse = await callTool(tokens.writeToken, 'delete_asset', {
        id: assetId,
      });
      expect(deleteInUse.isError).toBe(true);
      expect(deleteInUse.text).toMatch(/in use/i);

      const readDelete = await callTool(tokens.readToken, 'delete_asset', {
        id: assetId,
      });
      expect(readDelete.isError).toBe(true);
      expect(readDelete.text).toMatch(/forbidden/i);

      // Upload a second asset and delete it
      const uploaded2 = await callTool(tokens.writeToken, 'upload_asset', {
        filename: 'mcp-unused.png',
        dataBase64: pngBase64,
      });
      expect(uploaded2.isError).toBe(false);
      const deleted = await callTool(tokens.writeToken, 'delete_asset', {
        id: uploaded2.structuredContent.id,
      });
      expect(deleted.isError).toBe(false);
      expect(deleted.structuredContent).toEqual({ ok: true });
    });
  });

  it('reads backup health and recent runs via get_backup_status', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      process.env.BACKUP_DIR = '/tmp/nonexistent-backup-dir-mcp-test';
      try {
        recordBackupRun({
          trigger: 'manual',
          filename: 'mainsite-20261222-100000.sqlite',
          sizeBytes: 456,
          sha256: 'def',
          localStatus: 'ok',
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });

        const res = await callTool(tokens.readToken, 'get_backup_status', {});
        expect(res.isError).toBe(false);
        expect(res.structuredContent.health).toMatchObject({
          status: 'ok',
          enabled: true,
          localBackupCount: 0,
          staleAfterHours: 36,
        });
        expect(res.structuredContent.runs).toHaveLength(1);
        const runs = res.structuredContent.runs as Array<{ filename: string }>;
        expect(runs[0].filename).toBe('mainsite-20261222-100000.sqlite');
      } finally {
        delete process.env.BACKUP_DIR;
      }
    });
  });
});
