import { z } from 'zod';
import { AppError } from '../lib/errors';
import { isRootRelativeAssetPath } from '../lib/links';

export const localeSchema = z.enum(['en', 'da']);
export const rangeSchema = z.enum(['24h', '7d', '30d']);
export const visibilitySchema = z.enum(['public', 'private']);
export const designDirectionSchema = z.enum([
  'original',
  'editorial',
  'console',
]);
export const tokenScopeSchema = z.enum(['read', 'write']);

export const httpUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'URL must use http or https' },
  );

export const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const requiredText = z.string().trim().min(1);

const nullableText = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .nullable();

const clearableHttpUrl = z.union([
  httpUrlSchema,
  z.literal('').transform(() => null),
  z.null(),
]);

const nullableDate = z.union([
  dateSchema,
  z.literal('').transform(() => null),
  z.null(),
]);

export const assetPathSchema = z.string().refine(isRootRelativeAssetPath, {
  message: 'Asset path must be a root-relative static file path',
});

const nullableAssetPath = z.union([
  assetPathSchema,
  z.literal('').transform(() => null),
  z.null(),
]);

const translationFields = [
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
    translationFields.map((field) => [field, requiredText.optional()]),
  ),
);

const profileTranslationDaPatch = z.strictObject(
  Object.fromEntries(
    translationFields.map((field) => [field, nullableText.optional()]),
  ),
);

const profileTranslationSnapshot = z.strictObject(
  Object.fromEntries(
    translationFields.map((field) => [field, z.string().nullable()]),
  ),
);

const socialInputSchema = z.strictObject({
  platform: requiredText,
  url: httpUrlSchema,
});

export const profilePatchSchema = z.strictObject({
  siteName: requiredText.optional(),
  name: requiredText.optional(),
  handle: requiredText.optional(),
  dob: nullableDate.optional(),
  avatarPath: nullableAssetPath.optional(),
  faviconPath: nullableAssetPath.optional(),
  sourceRepoUrl: clearableHttpUrl.optional(),
  enabledSections: z.array(z.string().trim().min(1)).optional(),
  designDirection: designDirectionSchema.optional(),
  searchConsoleVerification: z
    .record(z.string().trim().min(1), z.string().trim())
    .nullable()
    .optional(),
  socials: z.array(socialInputSchema).optional(),
  translations: z
    .strictObject({
      en: profileTranslationEnPatch.optional(),
      da: profileTranslationDaPatch.optional(),
    })
    .optional(),
});

export const profileSnapshotSchema = z.strictObject({
  siteName: requiredText,
  name: requiredText,
  handle: requiredText,
  dob: dateSchema.nullable(),
  avatarPath: assetPathSchema.nullable(),
  faviconPath: assetPathSchema.nullable(),
  sourceRepoUrl: httpUrlSchema.nullable(),
  enabledSections: z.array(z.string()),
  designDirection: designDirectionSchema,
  searchConsoleVerification: z.record(z.string(), z.string()).nullable(),
  socials: z.array(
    z.strictObject({
      platform: requiredText,
      url: httpUrlSchema,
      sortOrder: z.number().int(),
    }),
  ),
  translations: z.strictObject({
    en: profileTranslationSnapshot,
    da: profileTranslationSnapshot,
  }),
  updatedAt: z.string().optional(),
});

const projectDescriptionEn = z.strictObject({ description: requiredText });
const projectDescriptionDa = z.strictObject({
  description: nullableText.optional(),
});

export const projectInputSchema = z
  .strictObject({
    slug: slugSchema,
    name: requiredText,
    url: clearableHttpUrl.optional(),
    repoUrl: clearableHttpUrl.optional(),
    visibility: visibilitySchema.default('public'),
    published: z.boolean().default(true),
    translations: z.strictObject({
      en: projectDescriptionEn,
      da: projectDescriptionDa.optional(),
    }),
  })
  .superRefine((value, ctx) => {
    if (value.visibility === 'private' && value.url != null) {
      ctx.addIssue({
        code: 'custom',
        path: ['url'],
        message: 'Private projects cannot have a URL',
      });
    }
  });

export const projectPatchSchema = z
  .strictObject({
    slug: slugSchema.optional(),
    name: requiredText.optional(),
    url: clearableHttpUrl.optional(),
    repoUrl: clearableHttpUrl.optional(),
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
    if (value.visibility === 'private' && value.url != null) {
      ctx.addIssue({
        code: 'custom',
        path: ['url'],
        message: 'Private projects cannot have a URL',
      });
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

export const experienceInputSchema = z
  .strictObject({
    company: requiredText,
    startDate: dateSchema,
    endDate: nullableDate.optional(),
    published: z.boolean().default(true),
    translations: z.strictObject({
      en: experienceRoleEn,
      da: experienceRoleDa.optional(),
    }),
  })
  .superRefine((value, ctx) => {
    if (value.startDate && value.endDate && value.endDate < value.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'endDate must not be before startDate',
      });
    }
  });

export const experiencePatchSchema = z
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
  .superRefine((value, ctx) => {
    if (value.startDate && value.endDate && value.endDate < value.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'endDate must not be before startDate',
      });
    }
  });

const skillLabelEn = z.strictObject({ label: nullableText.optional() });
const skillLabelDa = z.strictObject({ label: nullableText.optional() });

export const skillInputSchema = z.strictObject({
  name: requiredText,
  published: z.boolean().default(true),
  translations: z
    .strictObject({
      en: skillLabelEn.optional(),
      da: skillLabelDa.optional(),
    })
    .optional(),
});

export const skillPatchSchema = z.strictObject({
  name: requiredText.optional(),
  published: z.boolean().optional(),
  translations: z
    .strictObject({
      en: skillLabelEn.optional(),
      da: skillLabelDa.optional(),
    })
    .optional(),
});

export const reorderSchema = z.strictObject({
  ids: z.array(z.number().int().positive()),
});

const snapshotMeta = {
  createdAt: z.string(),
  updatedAt: z.string(),
};

export const projectSnapshotSchema = z
  .strictObject({
    id: z.number().int().positive(),
    slug: slugSchema,
    name: requiredText,
    url: httpUrlSchema.nullable(),
    repoUrl: httpUrlSchema.nullable(),
    visibility: visibilitySchema,
    sortOrder: z.number().int().min(0),
    published: z.boolean(),
    description: z.string(),
    translations: z.strictObject({
      en: requiredText,
      da: nullableText,
    }),
    ...snapshotMeta,
  })
  .superRefine((value, ctx) => {
    if (value.visibility === 'private' && value.url != null) {
      ctx.addIssue({
        code: 'custom',
        path: ['url'],
        message: 'Private projects cannot have a URL',
      });
    }
  });

export const experienceSnapshotSchema = z.strictObject({
  id: z.number().int().positive(),
  company: requiredText,
  startDate: dateSchema,
  endDate: dateSchema.nullable(),
  sortOrder: z.number().int().min(0),
  published: z.boolean(),
  role: z.string(),
  description: z.string().nullable().optional(),
  translations: z.strictObject({
    en: requiredText,
    da: nullableText,
  }),
  descriptionTranslations: z
    .strictObject({
      en: nullableText,
      da: nullableText,
    })
    .optional(),
  ...snapshotMeta,
});

export const skillSnapshotSchema = z.strictObject({
  id: z.number().int().positive(),
  name: requiredText,
  sortOrder: z.number().int().min(0),
  published: z.boolean(),
  label: z.string().nullable(),
  translations: z.strictObject({
    en: nullableText,
    da: nullableText,
  }),
  ...snapshotMeta,
});

export const revisionActionSchema = z.enum([
  'create',
  'update',
  'delete',
  'reorder',
]);

export const contentRevisionSnapshotSchema = z.strictObject({
  action: revisionActionSchema,
  entity: z.unknown(),
});

export const tokenInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  scope: tokenScopeSchema,
});

export type ProfilePatchInput = z.infer<typeof profilePatchSchema>;
export type ProfileSnapshot = z.infer<typeof profileSnapshotSchema>;
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type ProjectPatch = z.infer<typeof projectPatchSchema>;
export type ExperienceInput = z.infer<typeof experienceInputSchema>;
export type ExperiencePatch = z.infer<typeof experiencePatchSchema>;
export type SkillInput = z.infer<typeof skillInputSchema>;
export type SkillPatch = z.infer<typeof skillPatchSchema>;
export type ReorderInput = z.infer<typeof reorderSchema>;
export type TokenInput = z.infer<typeof tokenInputSchema>;

export function parseOrThrow<S extends z.ZodType>(
  schema: S,
  input: unknown,
): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError(
      'validation_error',
      422,
      'Validation failed',
      result.error.issues,
    );
  }
  return result.data;
}
