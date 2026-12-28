import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { z, ZodError } from 'zod';
import { scopeAllows, tokenActor, type TokenPrincipal } from '../auth/bearer';
import { AppError } from '../lib/errors';
import { getBackupHealth } from '../services/backup-health';
import { listBackupRuns } from '../services/backups';
import {
  createExperience,
  deleteExperience,
  getExperience,
  getExperienceAdmin,
  listExperience,
  listExperienceAdmin,
  reorderExperience,
  updateExperience,
} from '../services/experience';
import {
  getAdminProfile,
  getPublicProfile,
  updateProfile,
} from '../services/profile';
import {
  createAsset,
  deleteAsset,
  getAssetAdmin,
  getAssetWithUsage,
  listAssetsAdmin,
  listAssetsWithUsage,
  updateAssetAlt,
} from '../services/media';
import {
  createProject,
  deleteProject,
  getProject,
  getProjectAdmin,
  listProjects,
  listProjectsAdmin,
  reorderProjects,
  updateProject,
} from '../services/projects';
import { listRevisions } from '../services/revision-log';
import { restoreRevision } from '../services/revisions';
import {
  assetPatchInputSchema,
  assetUploadInputSchema,
  commentListInputSchema,
  commentSetVisibleInputSchema,
  postCreateInputSchema,
  postListInputSchema,
  postPatchInputSchema,
  retryShareInputSchema,
  decodeMediaBase64,
  experienceCreateInputSchema,
  experiencePatchInputSchema,
  idInputSchema,
  idLocaleInputSchema,
  listInputSchema,
  positiveIdSchema,
  profileGetInputSchema,
  profilePatchInputSchema,
  projectCreateInputSchema,
  projectPatchInputSchema,
  reorderSchema,
  revisionFilterInputSchema,
  serviceCreateInputSchema,
  servicePatchInputSchema,
  skillCreateInputSchema,
  skillPatchInputSchema,
} from '../services/schemas';
import {
  deleteComment,
  listCommentsAdmin,
  setCommentVisible,
} from '../services/comments';
import {
  createPost,
  deletePost,
  getPost,
  getPostAdmin,
  listPostsAdmin,
  listPublishedPosts,
  postStatus,
  publishPost,
  unpublishPost,
  updatePost,
} from '../services/posts';
import { kickShareWorker, retryPostShare } from '../services/social-sharing';
import {
  createSkill,
  deleteSkill,
  getSkill,
  getSkillAdmin,
  listSkills,
  listSkillsAdmin,
  reorderSkills,
  updateSkill,
} from '../services/skills';
import {
  createService,
  deleteService,
  getService,
  getServiceAdmin,
  listServices,
  listServicesAdmin,
  reorderServices,
  updateService,
} from '../services/services';
import {
  getResourceStats,
  getStorageStats,
  statsRangeSchema,
  type StatsRange,
} from '../services/stats';
import type { Locale, SocialNetwork } from '../services/types';
import { getUmamiOverview, getUmamiPages } from '../services/umami';

const statsInput = z.strictObject({ range: statsRangeSchema });
const emptyInput = z.strictObject({});

function errorResult(message: string): CallToolResult {
  return {
    content: [{ type: 'text', text: message }],
    isError: true,
  };
}

function formatIssues(issues: unknown): string {
  if (!Array.isArray(issues)) {
    return issues === undefined ? '' : ` Details: ${JSON.stringify(issues)}`;
  }
  const formatted = issues
    .map((issue) => {
      if (!issue || typeof issue !== 'object') return String(issue);
      const record = issue as { path?: unknown; message?: unknown };
      const path = Array.isArray(record.path) ? record.path.join('.') : '';
      const message =
        typeof record.message === 'string'
          ? record.message
          : JSON.stringify(issue);
      return path ? `${path}: ${message}` : message;
    })
    .filter((entry) => entry.length > 0);
  return formatted.length > 0 ? ` Details: ${formatted.join('; ')}` : '';
}

export function toolResult(data: unknown): CallToolResult {
  const payload = data ?? null;
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

export function toolError(error: unknown): CallToolResult {
  if (error instanceof AppError) {
    const details =
      error.code === 'forbidden' ? '' : formatIssues(error.details);
    return errorResult(`${error.message}${details}`);
  }
  if (error instanceof ZodError) {
    return errorResult(`Validation failed.${formatIssues(error.issues)}`);
  }
  console.error(JSON.stringify({ category: 'mcp_tool_error' }));
  return errorResult('Internal server error');
}

function requireWrite(principal: TokenPrincipal, toolName: string): void {
  if (!scopeAllows(principal.scope, 'write')) {
    throw new AppError(
      'forbidden',
      403,
      `Forbidden: write scope required for ${toolName}`,
    );
  }
}

function parseRevisionSnapshot(snapshot: string): unknown {
  try {
    return JSON.parse(snapshot);
  } catch {
    throw new AppError(
      'invalid_revision',
      422,
      'Revision snapshot is not valid JSON',
    );
  }
}

function runTool<Args>(
  fn: (args: Args) => unknown,
): (args: Args) => Promise<CallToolResult> {
  return async (args: Args) => {
    try {
      return toolResult(await fn(args));
    } catch (error) {
      return toolError(error);
    }
  };
}

export function registerTools(
  server: McpServer,
  principal: TokenPrincipal,
): void {
  const actor = tokenActor(principal);

  server.registerTool(
    'get_profile',
    {
      description:
        'Read the site profile. Required: none. Optional locale: en (default), da, or all; locale=all requires a write-scope token and returns EN and DA translation maps. Read tokens receive public localized fields. Text values are plain strings; dob uses YYYY-MM-DD date units.',
      inputSchema: profileGetInputSchema,
    },
    runTool((args: { locale?: 'en' | 'da' | 'all' }) => {
      if (args.locale === 'all') {
        requireWrite(principal, 'get_profile');
        return getAdminProfile();
      }
      const locale: Locale = args.locale ?? 'en';
      return getPublicProfile(locale);
    }),
  );

  server.registerTool(
    'update_profile',
    {
      description:
        'Update the site profile with merge semantics. Required: send only fields to change; siteName, name, and handle must stay non-empty when sent. Omitted fields stay unchanged; partial translations update only given locales; null or blank text clears a translation and public reads fall back from DA to EN. Requires write scope. Social and source URLs must be http(s) links; dob uses YYYY-MM-DD date units.',
      inputSchema: profilePatchInputSchema,
    },
    runTool((args: z.infer<typeof profilePatchInputSchema>) => {
      requireWrite(principal, 'update_profile');
      return updateProfile(args, actor);
    }),
  );

  server.registerTool(
    'list_projects',
    {
      description:
        'List projects ordered by sortOrder (zero-based integer position units). Required: none. Optional locale: en (default) or da. Read tokens see published public projects only; write tokens see drafts, admin fields, and EN/DA translations.',
      inputSchema: listInputSchema,
    },
    runTool((args: { locale?: Locale }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') {
        return { projects: listProjectsAdmin() };
      }
      return { projects: listProjects({ locale }) };
    }),
  );

  server.registerTool(
    'get_project',
    {
      description:
        'Get one project by id (positive integer). Required: id. Optional locale: en (default) or da. Read tokens see published public projects only and receive localized public fields; write tokens can read drafts and admin data with translations.',
      inputSchema: idLocaleInputSchema,
    },
    runTool((args: { id: number; locale?: Locale }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') {
        const project = getProjectAdmin(args.id);
        if (!project) {
          throw new AppError('not_found', 404, 'Project not found');
        }
        return project;
      }
      const project = getProject(args.id, { locale });
      if (!project) {
        throw new AppError('not_found', 404, 'Project not found');
      }
      return project;
    }),
  );

  server.registerTool(
    'create_project',
    {
      description:
        'Create a project. Required: slug (lowercase kebab-case), name, translations.en.description. Optional: url and repoUrl (http(s) links), coverAssetId (positive media asset id or null for none), visibility public|private (default public; private forces url null), published boolean (default true), translations.da.description. Requires write scope. sortOrder is assigned automatically in zero-based integer units.',
      inputSchema: projectCreateInputSchema,
    },
    runTool((args: z.infer<typeof projectCreateInputSchema>) => {
      requireWrite(principal, 'create_project');
      return createProject(
        {
          ...args,
          visibility: args.visibility ?? 'public',
          published: args.published ?? true,
        },
        actor,
      );
    }),
  );

  server.registerTool(
    'update_project',
    {
      description:
        'Update a project with merge semantics. Required: id (positive integer). Optional fields: slug, name, url and repoUrl (http(s) links or null/empty to clear), coverAssetId (positive media asset id or null to clear the cover), visibility, published, translations. Omitted fields and locales stay unchanged; partial translations update only given locales; null clears a DA description (public falls back to EN); empty required EN description is rejected. Requires write scope. sortOrder remains in zero-based integer units until reordered.',
      inputSchema: projectPatchInputSchema.extend({ id: positiveIdSchema }),
    },
    runTool(
      (args: z.infer<typeof projectPatchInputSchema> & { id: number }) => {
        requireWrite(principal, 'update_project');
        const { id, ...patch } = args;
        return updateProject(id, patch, actor);
      },
    ),
  );

  server.registerTool(
    'delete_project',
    {
      description:
        'Delete a project by id (positive integer) and record a revision snapshot. Required: id. Requires write scope. The revision can be restored later with restore_revision.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'delete_project');
      deleteProject(args.id, actor);
      return { ok: true };
    }),
  );

  server.registerTool(
    'reorder_projects',
    {
      description:
        'Reorder all projects. Required: ids, the complete array of every project id (positive integers) in the desired order; sortOrder uses zero-based integer position units. Requires write scope.',
      inputSchema: reorderSchema,
    },
    runTool((args: { ids: number[] }) => {
      requireWrite(principal, 'reorder_projects');
      return { projects: reorderProjects(args.ids, actor) };
    }),
  );

  server.registerTool(
    'list_experience',
    {
      description:
        'List experience entries ordered by sortOrder (zero-based integer position units). Required: none. Optional locale: en (default) or da. Read tokens see published public entries only; write tokens see drafts, admin fields, and EN/DA translations.',
      inputSchema: listInputSchema,
    },
    runTool((args: { locale?: Locale }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') {
        return { experience: listExperienceAdmin() };
      }
      return { experience: listExperience({ locale }) };
    }),
  );

  server.registerTool(
    'get_experience',
    {
      description:
        'Get one experience entry by id (positive integer). Required: id. Optional locale: en (default) or da. Read tokens see published public entries only and receive localized public fields; write tokens can read drafts and admin data with translations.',
      inputSchema: idLocaleInputSchema,
    },
    runTool((args: { id: number; locale?: Locale }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') {
        const item = getExperienceAdmin(args.id);
        if (!item) {
          throw new AppError('not_found', 404, 'Experience not found');
        }
        return item;
      }
      const item = getExperience(args.id, { locale });
      if (!item) {
        throw new AppError('not_found', 404, 'Experience not found');
      }
      return item;
    }),
  );

  server.registerTool(
    'create_experience',
    {
      description:
        'Create an experience entry. Required: company, startDate (YYYY-MM-DD date units), translations.en.role. Optional: endDate (YYYY-MM-DD or null; must not be before startDate), published boolean (default true), translations.da.role, and translations.en.description / translations.da.description (nullable text). Requires write scope. sortOrder is assigned automatically in zero-based integer units.',
      inputSchema: experienceCreateInputSchema,
    },
    runTool((args: z.infer<typeof experienceCreateInputSchema>) => {
      requireWrite(principal, 'create_experience');
      return createExperience(
        { ...args, published: args.published ?? true },
        actor,
      );
    }),
  );

  server.registerTool(
    'update_experience',
    {
      description:
        'Update an experience entry with merge semantics. Required: id (positive integer). Optional fields: company, startDate and endDate (YYYY-MM-DD date units), published, translations (role and description). Omitted fields and locales stay unchanged; partial translations update only given fields/locales; null clears a DA role or description (public falls back to EN); empty required EN role is rejected. Requires write scope. endDate must not be before startDate.',
      inputSchema: experiencePatchInputSchema.extend({ id: positiveIdSchema }),
    },
    runTool(
      (args: z.infer<typeof experiencePatchInputSchema> & { id: number }) => {
        requireWrite(principal, 'update_experience');
        const { id, ...patch } = args;
        return updateExperience(id, patch, actor);
      },
    ),
  );

  server.registerTool(
    'delete_experience',
    {
      description:
        'Delete an experience entry by id (positive integer) and record a revision snapshot. Required: id. Requires write scope. The revision can be restored later with restore_revision.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'delete_experience');
      deleteExperience(args.id, actor);
      return { ok: true };
    }),
  );

  server.registerTool(
    'reorder_experience',
    {
      description:
        'Reorder all experience entries. Required: ids, the complete array of every experience id (positive integers) in the desired order; sortOrder uses zero-based integer position units. Requires write scope.',
      inputSchema: reorderSchema,
    },
    runTool((args: { ids: number[] }) => {
      requireWrite(principal, 'reorder_experience');
      return { experience: reorderExperience(args.ids, actor) };
    }),
  );

  server.registerTool(
    'list_skills',
    {
      description:
        'List skills ordered by sortOrder (zero-based integer position units). Required: none. Optional locale: en (default) or da. Read tokens see published public skills only; write tokens see drafts, admin fields, and EN/DA translations.',
      inputSchema: listInputSchema,
    },
    runTool((args: { locale?: Locale }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') {
        return { skills: listSkillsAdmin() };
      }
      return { skills: listSkills({ locale }) };
    }),
  );

  server.registerTool(
    'get_skill',
    {
      description:
        'Get one skill by id (positive integer). Required: id. Optional locale: en (default) or da. Read tokens see published public skills only and receive localized public fields; write tokens can read drafts and admin data with translations.',
      inputSchema: idLocaleInputSchema,
    },
    runTool((args: { id: number; locale?: Locale }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') {
        const skill = getSkillAdmin(args.id);
        if (!skill) {
          throw new AppError('not_found', 404, 'Skill not found');
        }
        return skill;
      }
      const skill = getSkill(args.id, { locale });
      if (!skill) {
        throw new AppError('not_found', 404, 'Skill not found');
      }
      return skill;
    }),
  );

  server.registerTool(
    'create_skill',
    {
      description:
        'Create a skill. Required: name. Optional: published boolean (default true), translations.en.label and translations.da.label. Requires write scope. sortOrder is assigned automatically in zero-based integer units.',
      inputSchema: skillCreateInputSchema,
    },
    runTool((args: z.infer<typeof skillCreateInputSchema>) => {
      requireWrite(principal, 'create_skill');
      return createSkill({ ...args, published: args.published ?? true }, actor);
    }),
  );

  server.registerTool(
    'update_skill',
    {
      description:
        'Update a skill with merge semantics. Required: id (positive integer). Optional fields: name, published, translations. Omitted fields and locales stay unchanged; partial translations update only given locales; null clears a DA label (public falls back to EN); empty required EN text is rejected. Requires write scope.',
      inputSchema: skillPatchInputSchema.extend({ id: positiveIdSchema }),
    },
    runTool((args: z.infer<typeof skillPatchInputSchema> & { id: number }) => {
      requireWrite(principal, 'update_skill');
      const { id, ...patch } = args;
      return updateSkill(id, patch, actor);
    }),
  );

  server.registerTool(
    'delete_skill',
    {
      description:
        'Delete a skill by id (positive integer) and record a revision snapshot. Required: id. Requires write scope. The revision can be restored later with restore_revision.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'delete_skill');
      deleteSkill(args.id, actor);
      return { ok: true };
    }),
  );

  server.registerTool(
    'reorder_skills',
    {
      description:
        'Reorder all skills. Required: ids, the complete array of every skill id (positive integers) in the desired order; sortOrder uses zero-based integer position units. Requires write scope.',
      inputSchema: reorderSchema,
    },
    runTool((args: { ids: number[] }) => {
      requireWrite(principal, 'reorder_skills');
      return { skills: reorderSkills(args.ids, actor) };
    }),
  );

  server.registerTool(
    'list_services',
    {
      description:
        'List services ordered by sortOrder (zero-based integer position units). Required: none. Optional locale: en (default) or da. Read tokens see published public services only; write tokens see drafts, admin fields, and EN/DA translations.',
      inputSchema: listInputSchema,
    },
    runTool((args: { locale?: 'en' | 'da' }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') return { services: listServicesAdmin() };
      return { services: listServices({ locale }) };
    }),
  );

  server.registerTool(
    'get_service',
    {
      description:
        'Get one service by id (positive integer). Required: id. Optional locale: en (default) or da. Read tokens see published public services only and receive localized public fields; write tokens can read drafts and admin data with translations.',
      inputSchema: idLocaleInputSchema,
    },
    runTool((args: { id: number; locale?: 'en' | 'da' }) => {
      const locale = args.locale ?? 'en';
      const item =
        principal.scope === 'write'
          ? getServiceAdmin(args.id)
          : getService(args.id, { locale });
      if (!item) throw new AppError('not_found', 404, 'Service not found');
      return item;
    }),
  );

  server.registerTool(
    'create_service',
    {
      description:
        'Create a service. Required: name. Optional: published boolean (default true), translations.en/da with title and description. Requires write scope. sortOrder is assigned automatically in zero-based integer units.',
      inputSchema: serviceCreateInputSchema,
    },
    runTool(
      (args: {
        name: string;
        published?: boolean;
        translations?: {
          en?: { title?: string | null; description?: string | null };
          da?: { title?: string | null; description?: string | null };
        };
      }) => {
        requireWrite(principal, 'create_service');
        return createService(
          { ...args, published: args.published ?? true },
          actor,
        );
      },
    ),
  );

  server.registerTool(
    'update_service',
    {
      description:
        'Update a service with merge semantics. Required: id (positive integer). Optional fields: name, published, translations. Omitted fields and locales stay unchanged; partial translations update only given locales; null clears a value (public falls back to EN). Requires write scope.',
      inputSchema: servicePatchInputSchema.extend({ id: positiveIdSchema }),
    },
    runTool(
      (args: {
        id: number;
        name?: string;
        published?: boolean;
        translations?: {
          en?: { title?: string | null; description?: string | null };
          da?: { title?: string | null; description?: string | null };
        };
      }) => {
        const { id, ...patch } = args;
        requireWrite(principal, 'update_service');
        return updateService(id, patch, actor);
      },
    ),
  );

  server.registerTool(
    'delete_service',
    {
      description:
        'Delete a service by id (positive integer) and record a revision snapshot. Required: id. Requires write scope. The revision can be restored later with restore_revision.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'delete_service');
      deleteService(args.id, actor);
      return { ok: true };
    }),
  );

  server.registerTool(
    'reorder_services',
    {
      description:
        'Reorder all services. Required: ids, the complete array of every service id (positive integers) in the desired order; sortOrder uses zero-based integer position units. Requires write scope.',
      inputSchema: reorderSchema,
    },
    runTool((args: { ids: number[] }) => {
      requireWrite(principal, 'reorder_services');
      return { services: reorderServices(args.ids, actor) };
    }),
  );

  server.registerTool(
    'list_posts',
    {
      description:
        'List blog posts. Read tokens see published public posts only; write tokens see drafts, scheduled, and published posts with share status and translations. Optional: locale (en default or da), q, tag; status draft/scheduled/published for write tokens.',
      inputSchema: postListInputSchema,
    },
    runTool(
      (args: {
        locale?: Locale;
        q?: string;
        tag?: string;
        status?: 'draft' | 'scheduled' | 'published';
      }) => {
        const locale = args.locale ?? 'en';
        if (principal.scope === 'write') {
          const now = new Date();
          let items = listPostsAdmin();
          if (args.status) {
            items = items.filter(
              (post) => postStatus(post, now) === args.status,
            );
          }
          if (args.q) {
            const q = args.q.trim().toLowerCase();
            if (q) {
              items = items.filter((post) =>
                `${post.title}\n${post.excerpt ?? ''}\n${post.body}`
                  .toLowerCase()
                  .includes(q),
              );
            }
          }
          if (args.tag) {
            const tag = args.tag.trim().toLowerCase();
            if (tag) {
              items = items.filter((post) =>
                post.tags.some((item) => item.toLowerCase() === tag),
              );
            }
          }
          return { posts: items };
        }
        return {
          posts: listPublishedPosts({
            locale,
            query: args.q,
            tag: args.tag,
          }),
        };
      },
    ),
  );

  server.registerTool(
    'get_post',
    {
      description:
        'Get one blog post by id (positive integer). Read tokens see published public posts only; write tokens see drafts, scheduled, and published posts with translations and share status. Optional locale: en (default) or da.',
      inputSchema: idLocaleInputSchema,
    },
    runTool((args: { id: number; locale?: Locale }) => {
      const locale = args.locale ?? 'en';
      if (principal.scope === 'write') {
        const post = getPostAdmin(args.id);
        if (!post) throw new AppError('not_found', 404, 'Post not found');
        return post;
      }
      const post = getPost(args.id, { locale, includeDrafts: false });
      if (!post) throw new AppError('not_found', 404, 'Post not found');
      return post;
    }),
  );

  server.registerTool(
    'create_post',
    {
      description:
        'Create a blog post. Required: slug and translations.en.title, translations.en.body. Optional: coverAssetId, tags, shareOnPublish (default false), publishedAt ISO date for scheduled or immediate publishing, translations.da. Requires write scope.',
      inputSchema: postCreateInputSchema,
    },
    runTool((args: z.infer<typeof postCreateInputSchema>) => {
      requireWrite(principal, 'create_post');
      return createPost(args, actor);
    }),
  );

  server.registerTool(
    'update_post',
    {
      description:
        'Update a blog post with merge semantics. Required: id (positive integer). Optional: slug, coverAssetId, tags, shareOnPublish, publishedAt, translations. Omitted fields and locales stay unchanged; null clears nullable fields. Requires write scope.',
      inputSchema: postPatchInputSchema.extend({ id: positiveIdSchema }),
    },
    runTool((args: { id: number } & z.infer<typeof postPatchInputSchema>) => {
      requireWrite(principal, 'update_post');
      const { id, ...patch } = args;
      return updatePost(id, patch, actor);
    }),
  );

  server.registerTool(
    'delete_post',
    {
      description:
        'Delete a blog post by id (positive integer) and record a revision snapshot. Requires write scope.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'delete_post');
      deletePost(args.id, actor);
      return { ok: true };
    }),
  );

  server.registerTool(
    'publish_post',
    {
      description:
        'Publish a blog post now by id (positive integer), recording a revision. Already published posts keep their publish time. Requires write scope.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'publish_post');
      return publishPost(args.id, actor);
    }),
  );

  server.registerTool(
    'unpublish_post',
    {
      description:
        'Unpublish a blog post by id (positive integer), turning it back into a draft and recording a revision. Requires write scope.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'unpublish_post');
      return unpublishPost(args.id, actor);
    }),
  );

  server.registerTool(
    'retry_post_share',
    {
      description:
        'Retry a failed social share for a blog post. Required: id (positive integer) and network (x, linkedin, facebook, mastodon, or bluesky). Requires write scope.',
      inputSchema: retryShareInputSchema.extend({ id: positiveIdSchema }),
    },
    runTool((args: { id: number; network: SocialNetwork }) => {
      requireWrite(principal, 'retry_post_share');
      const share = retryPostShare(args.id, args.network, actor);
      kickShareWorker();
      return share;
    }),
  );

  server.registerTool(
    'list_comments',
    {
      description:
        'List blog comments newest first for moderation. Optional: postId (positive integer). Requires write scope because comments are moderated admin data.',
      inputSchema: commentListInputSchema,
    },
    runTool((args: { postId?: number }) => {
      requireWrite(principal, 'list_comments');
      let comments = listCommentsAdmin();
      if (args.postId) {
        comments = comments.filter((comment) => comment.postId === args.postId);
      }
      return { comments };
    }),
  );

  server.registerTool(
    'set_comment_visible',
    {
      description:
        'Show or hide a blog comment. Required: id (positive integer) and visible boolean. Requires write scope.',
      inputSchema: commentSetVisibleInputSchema.extend({
        id: positiveIdSchema,
      }),
    },
    runTool((args: { id: number; visible: boolean }) => {
      requireWrite(principal, 'set_comment_visible');
      return setCommentVisible(args.id, args.visible);
    }),
  );

  server.registerTool(
    'delete_comment',
    {
      description:
        'Delete a blog comment by id (positive integer). Requires write scope.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'delete_comment');
      deleteComment(args.id);
      return { ok: true };
    }),
  );

  server.registerTool(
    'list_revisions',
    {
      description:
        'List revision history newest first with parsed JSON snapshots. Required: none. Optional filters: entityType (profile, project, experience, skill, or service), entityId (positive integer). Requires write scope because snapshots include draft and admin data.',
      inputSchema: revisionFilterInputSchema,
    },
    runTool((args: { entityType?: string; entityId?: number }) => {
      requireWrite(principal, 'list_revisions');
      const revisions = listRevisions(args).map((revision) => ({
        ...revision,
        snapshot: parseRevisionSnapshot(revision.snapshot),
      }));
      return { revisions };
    }),
  );

  server.registerTool(
    'restore_revision',
    {
      description:
        'Restore a revision snapshot by revision id (positive integer). Required: id. Requires write scope. Records a new revision with the token actor and returns the restored entityType and entityId.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'restore_revision');
      return restoreRevision(args.id, actor);
    }),
  );

  server.registerTool(
    'get_resource_stats',
    {
      description:
        'Read built-in host/container resource stats. Required: none. Optional range: 24h (default), 7d, or 30d. Returns current sample, sampler status, newest-first history capped at 1000 samples, SQLite storage breakdown, and free data volume bytes. Read scope.',
      inputSchema: statsInput,
    },
    runTool((args: { range?: StatsRange }) =>
      getResourceStats(args.range ?? '24h'),
    ),
  );

  server.registerTool(
    'get_storage_stats',
    {
      description:
        'Read built-in SQLite storage breakdown and free data volume bytes. Required: none. Returns storage (or null if unavailable) and volumeFreeBytes. Read scope.',
      inputSchema: emptyInput,
    },
    runTool(() => getStorageStats()),
  );

  server.registerTool(
    'get_backup_status',
    {
      description:
        'Read backup health status and the 20 most recent backup runs. Required: none. Returns { health, runs } with safe status data only (no target URLs, credentials, or raw error messages). Read scope.',
      inputSchema: emptyInput,
    },
    runTool(() => ({ health: getBackupHealth(), runs: listBackupRuns(20) })),
  );

  server.registerTool(
    'get_stats_overview',
    {
      description:
        'Read optional Umami analytics overview for a range. Required: none. Optional range: 24h (default), 7d, or 30d. Returns pageviews, visitors, visits, bounces, totaltime, and topPages as [{ label, count }]. Read scope. Returns a tool error when Umami API settings are absent or the upstream is unavailable.',
      inputSchema: statsInput,
    },
    runTool((args: { range?: StatsRange }) =>
      getUmamiOverview(args.range ?? '24h'),
    ),
  );

  server.registerTool(
    'get_stats_pages',
    {
      description:
        'Read optional Umami top pages and referrers for a range. Required: none. Optional range: 24h (default), 7d, or 30d. Returns topPages and referrers as arrays of { label, count }. Read scope. Returns a tool error when Umami API settings are absent or the upstream is unavailable.',
      inputSchema: statsInput,
    },
    runTool((args: { range?: StatsRange }) =>
      getUmamiPages(args.range ?? '24h'),
    ),
  );

  server.registerTool(
    'list_assets',
    {
      description:
        'List media assets newest first. Required: none. Read scope; read tokens receive asset metadata, while write tokens also receive usage references (projects and profileFields).',
      inputSchema: emptyInput,
    },
    runTool(() => ({
      assets:
        principal.scope === 'write' ? listAssetsWithUsage() : listAssetsAdmin(),
    })),
  );

  server.registerTool(
    'get_asset',
    {
      description:
        'Get one media asset by id (positive integer). Required: id. Read scope; read tokens receive asset metadata, while write tokens also receive usage references.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      const asset =
        principal.scope === 'write'
          ? getAssetWithUsage(args.id)
          : getAssetAdmin(args.id);
      if (!asset) {
        throw new AppError('not_found', 404, 'Asset not found');
      }
      return asset;
    }),
  );

  server.registerTool(
    'upload_asset',
    {
      description:
        'Upload a PNG, JPEG, or WebP media asset (up to 5 MB decoded) using base64 input. Required: filename (max 200 chars), dataBase64 (valid padded base64). Optional: altEn, altDa (nullable strings up to 500 chars). Requires write scope.',
      inputSchema: assetUploadInputSchema,
    },
    runTool(async (args: z.infer<typeof assetUploadInputSchema>) => {
      requireWrite(principal, 'upload_asset');
      const data = decodeMediaBase64(args.dataBase64);
      return createAsset({
        filename: args.filename,
        data,
        altEn: args.altEn,
        altDa: args.altDa,
      });
    }),
  );

  server.registerTool(
    'update_asset_alt',
    {
      description:
        'Update alt text for a media asset with merge semantics. Required: id (positive integer). Optional: altEn, altDa (nullable strings up to 500 chars; null or blank clears). Requires write scope.',
      inputSchema: assetPatchInputSchema.extend({ id: positiveIdSchema }),
    },
    runTool((args: z.infer<typeof assetPatchInputSchema> & { id: number }) => {
      requireWrite(principal, 'update_asset_alt');
      const { id, ...patch } = args;
      return updateAssetAlt(id, patch);
    }),
  );

  server.registerTool(
    'delete_asset',
    {
      description:
        'Delete an unused media asset by id (positive integer). Required: id. Requires write scope. Returns an error if the asset is referenced by a project cover or profile avatar/favicon.',
      inputSchema: idInputSchema,
    },
    runTool((args: { id: number }) => {
      requireWrite(principal, 'delete_asset');
      deleteAsset(args.id);
      return { ok: true };
    }),
  );
}
