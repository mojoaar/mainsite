import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { z, ZodError } from 'zod';
import { scopeAllows, tokenActor, type TokenPrincipal } from '../auth/bearer';
import { AppError } from '../lib/errors';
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
  dateSchema,
  httpUrlSchema,
  localeSchema,
  reorderSchema,
  slugSchema,
  visibilitySchema,
} from '../services/schemas';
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
  getResourceStats,
  getStorageStats,
  statsRangeSchema,
  type StatsRange,
} from '../services/stats';
import type { Locale } from '../services/types';
import { getUmamiOverview, getUmamiPages } from '../services/umami';

const requiredText = z.string().trim().min(1);
const nullableText = z.string().nullable();
const clearableUrl = z.union([httpUrlSchema, z.literal(''), z.null()]);
const nullableDate = z.union([dateSchema, z.literal(''), z.null()]);
const positiveId = z.number().int().positive();
const localeInput = localeSchema.optional();
const profileLocaleInput = z.enum(['en', 'da', 'all']).optional();

const profileTranslationFields = [
  'tagline',
  'intro',
  'about',
  'bio',
  'metaDescription',
  'location',
  'footer',
] as const;

const profileTranslationEnPatch = z.strictObject(
  Object.fromEntries(
    profileTranslationFields.map((field) => [field, requiredText.optional()]),
  ),
);

const profileTranslationDaPatch = z.strictObject(
  Object.fromEntries(
    profileTranslationFields.map((field) => [field, nullableText.optional()]),
  ),
);

const profilePatchInput = z.strictObject({
  siteName: requiredText.optional(),
  name: requiredText.optional(),
  handle: requiredText.optional(),
  dob: nullableDate.optional(),
  avatarPath: nullableText.optional(),
  faviconPath: nullableText.optional(),
  sourceRepoUrl: clearableUrl.optional(),
  enabledSections: z.array(requiredText).optional(),
  designDirection: z.enum(['original', 'editorial', 'console']).optional(),
  searchConsoleVerification: z
    .record(z.string(), z.string())
    .nullable()
    .optional(),
  socials: z
    .array(
      z.strictObject({
        platform: requiredText,
        url: httpUrlSchema,
      }),
    )
    .optional(),
  translations: z
    .strictObject({
      en: profileTranslationEnPatch.optional(),
      da: profileTranslationDaPatch.optional(),
    })
    .optional(),
});

const projectDescriptionEn = z.strictObject({ description: requiredText });
const projectDescriptionDa = z.strictObject({
  description: nullableText.optional(),
});

const privateProjectRule = {
  check(value: {
    visibility?: 'public' | 'private';
    url?: string | null;
  }): boolean {
    return !(value.visibility === 'private' && value.url != null);
  },
  config: {
    path: ['url'],
    message: 'Private projects cannot have a URL',
  },
};

const projectInput = z
  .strictObject({
    slug: slugSchema,
    name: requiredText,
    url: clearableUrl.optional(),
    repoUrl: clearableUrl.optional(),
    visibility: visibilitySchema.optional(),
    published: z.boolean().optional(),
    translations: z.strictObject({
      en: projectDescriptionEn,
      da: projectDescriptionDa.optional(),
    }),
  })
  .superRefine((value, ctx) => {
    if (!privateProjectRule.check(value)) {
      ctx.addIssue({ code: 'custom', ...privateProjectRule.config });
    }
  });

const projectPatchInput = z
  .strictObject({
    slug: slugSchema.optional(),
    name: requiredText.optional(),
    url: clearableUrl.optional(),
    repoUrl: clearableUrl.optional(),
    visibility: visibilitySchema.optional(),
    published: z.boolean().optional(),
    translations: z
      .strictObject({
        en: projectDescriptionEn.optional(),
        da: projectDescriptionDa.optional(),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (!privateProjectRule.check(value)) {
      ctx.addIssue({ code: 'custom', ...privateProjectRule.config });
    }
  });

const experienceRoleEn = z.strictObject({
  role: requiredText,
  description: nullableText.optional(),
});
const experienceRoleDa = z.strictObject({
  role: nullableText.optional(),
  description: nullableText.optional(),
});

function checkExperienceDates(
  value: { startDate?: string; endDate?: string | null },
  ctx: z.RefinementCtx,
): void {
  if (value.startDate && value.endDate && value.endDate < value.startDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'endDate must not be before startDate',
    });
  }
}

const experienceInput = z
  .strictObject({
    company: requiredText,
    startDate: dateSchema,
    endDate: nullableDate.optional(),
    published: z.boolean().optional(),
    translations: z.strictObject({
      en: experienceRoleEn,
      da: experienceRoleDa.optional(),
    }),
  })
  .superRefine(checkExperienceDates);

const experiencePatchInput = z
  .strictObject({
    company: requiredText.optional(),
    startDate: dateSchema.optional(),
    endDate: nullableDate.optional(),
    published: z.boolean().optional(),
    translations: z
      .strictObject({
        en: experienceRoleEn.optional(),
        da: experienceRoleDa.optional(),
      })
      .optional(),
  })
  .superRefine(checkExperienceDates);

const skillLabelEn = z.strictObject({ label: nullableText.optional() });
const skillLabelDa = z.strictObject({ label: nullableText.optional() });

const skillInput = z.strictObject({
  name: requiredText,
  published: z.boolean().optional(),
  translations: z
    .strictObject({
      en: skillLabelEn.optional(),
      da: skillLabelDa.optional(),
    })
    .optional(),
});

const skillPatchInput = z.strictObject({
  name: requiredText.optional(),
  published: z.boolean().optional(),
  translations: z
    .strictObject({
      en: skillLabelEn.optional(),
      da: skillLabelDa.optional(),
    })
    .optional(),
});

const revisionFilterInput = z.strictObject({
  entityType: z.enum(['profile', 'project', 'experience', 'skill']).optional(),
  entityId: positiveId.optional(),
});

const idInput = z.strictObject({ id: positiveId });
const idLocaleInput = z.strictObject({ id: positiveId, locale: localeInput });
const listInput = z.strictObject({ locale: localeInput });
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
      inputSchema: z.strictObject({ locale: profileLocaleInput }),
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
        'Update the site profile with merge semantics. Required: send only fields to change. Omitted fields stay unchanged; partial translations update only given locales; null clears a DA translation and public reads fall back to EN; empty generated EN text is rejected. Requires write scope. Social and source URLs must be http(s) links; dob uses YYYY-MM-DD date units.',
      inputSchema: profilePatchInput,
    },
    runTool((args: z.infer<typeof profilePatchInput>) => {
      requireWrite(principal, 'update_profile');
      return updateProfile(args, actor);
    }),
  );

  server.registerTool(
    'list_projects',
    {
      description:
        'List projects ordered by sortOrder (zero-based integer position units). Required: none. Optional locale: en (default) or da. Read tokens see published public projects only; write tokens see drafts, admin fields, and EN/DA translations.',
      inputSchema: listInput,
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
      inputSchema: idLocaleInput,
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
        'Create a project. Required: slug (lowercase kebab-case), name, translations.en.description. Optional: url and repoUrl (http(s) links), visibility public|private (default public; private forces url null), published boolean (default true), translations.da.description. Requires write scope. sortOrder is assigned automatically in zero-based integer units.',
      inputSchema: projectInput,
    },
    runTool((args: z.infer<typeof projectInput>) => {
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
        'Update a project with merge semantics. Required: id (positive integer). Optional fields: slug, name, url and repoUrl (http(s) links or null/empty to clear), visibility, published, translations. Omitted fields and locales stay unchanged; partial translations update only given locales; null clears a DA description (public falls back to EN); empty required EN description is rejected. Requires write scope. sortOrder remains in zero-based integer units until reordered.',
      inputSchema: projectPatchInput.extend({ id: positiveId }),
    },
    runTool((args: z.infer<typeof projectPatchInput> & { id: number }) => {
      requireWrite(principal, 'update_project');
      const { id, ...patch } = args;
      return updateProject(id, patch, actor);
    }),
  );

  server.registerTool(
    'delete_project',
    {
      description:
        'Delete a project by id (positive integer) and record a revision snapshot. Required: id. Requires write scope. The revision can be restored later with restore_revision.',
      inputSchema: idInput,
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
      inputSchema: listInput,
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
      inputSchema: idLocaleInput,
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
      inputSchema: experienceInput,
    },
    runTool((args: z.infer<typeof experienceInput>) => {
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
      inputSchema: experiencePatchInput.extend({ id: positiveId }),
    },
    runTool((args: z.infer<typeof experiencePatchInput> & { id: number }) => {
      requireWrite(principal, 'update_experience');
      const { id, ...patch } = args;
      return updateExperience(id, patch, actor);
    }),
  );

  server.registerTool(
    'delete_experience',
    {
      description:
        'Delete an experience entry by id (positive integer) and record a revision snapshot. Required: id. Requires write scope. The revision can be restored later with restore_revision.',
      inputSchema: idInput,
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
      inputSchema: listInput,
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
      inputSchema: idLocaleInput,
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
      inputSchema: skillInput,
    },
    runTool((args: z.infer<typeof skillInput>) => {
      requireWrite(principal, 'create_skill');
      return createSkill({ ...args, published: args.published ?? true }, actor);
    }),
  );

  server.registerTool(
    'update_skill',
    {
      description:
        'Update a skill with merge semantics. Required: id (positive integer). Optional fields: name, published, translations. Omitted fields and locales stay unchanged; partial translations update only given locales; null clears a DA label (public falls back to EN); empty required EN text is rejected. Requires write scope.',
      inputSchema: skillPatchInput.extend({ id: positiveId }),
    },
    runTool((args: z.infer<typeof skillPatchInput> & { id: number }) => {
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
      inputSchema: idInput,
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
    'list_revisions',
    {
      description:
        'List revision history newest first with parsed JSON snapshots. Required: none. Optional filters: entityType (profile, project, experience, or skill), entityId (positive integer). Requires write scope because snapshots include draft and admin data.',
      inputSchema: revisionFilterInput,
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
      inputSchema: idInput,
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
}
