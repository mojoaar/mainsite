import { z } from 'zod';
import { AppError } from '../lib/errors';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_LIST_LENGTH,
  MAX_MEDIA_BYTES,
  MAX_NAME_LENGTH,
  MAX_SHORT_TEXT_LENGTH,
  MAX_SITE_TITLE_LENGTH,
  MAX_POST_TITLE_LENGTH,
  MAX_POST_EXCERPT_LENGTH,
  MAX_POST_BODY_LENGTH,
  MAX_POST_TAGS,
  MAX_POST_TAG_LENGTH,
} from './limits';
import {
  assetPatchInputSchema,
  avatarPathSchema,
  dateSchema,
  designDirectionSchema,
  experienceCreateInputSchema,
  experiencePatchInputSchema,
  faviconPathSchema,
  httpUrlSchema,
  nullableText,
  profilePatchInputSchema,
  profileTranslationFields,
  profileTranslationLimits,
  projectCreateInputSchema,
  projectPatchInputSchema,
  reorderSchema,
  requiredText,
  commentCreateInputSchema,
  contactMessageInputSchema,
  serviceCreateInputSchema,
  servicePatchInputSchema,
  skillCreateInputSchema,
  skillPatchInputSchema,
  slugSchema,
  tokenInputSchema,
  verificationEntriesSchema,
  visibilitySchema,
  postCreateInputSchema,
  postPatchInputSchema,
} from './input-schemas';

export * from './input-schemas';

function normalizeBlankStrings(value: unknown): unknown {
  if (value === '') return null;
  if (Array.isArray(value)) return value.map(normalizeBlankStrings);
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = normalizeBlankStrings(item);
    }
    return result;
  }
  return value;
}

function normalized<S extends z.ZodType>(schema: S) {
  return schema.transform(
    (value) => normalizeBlankStrings(value) as z.infer<S>,
  );
}

function clearableNullableText(max: number) {
  return nullableText(max).transform((value) => (value === '' ? null : value));
}

export const profilePatchSchema = normalized(profilePatchInputSchema);
export const projectInputSchema = normalized(projectCreateInputSchema);
export const projectPatchSchema = normalized(projectPatchInputSchema);
export const experienceInputSchema = normalized(experienceCreateInputSchema);
export const experiencePatchSchema = normalized(experiencePatchInputSchema);
export const skillInputSchema = normalized(skillCreateInputSchema);
export const skillPatchSchema = normalized(skillPatchInputSchema);
export const serviceInputSchema = normalized(serviceCreateInputSchema);
export const servicePatchSchema = normalized(servicePatchInputSchema);
export const postInputSchema = normalized(postCreateInputSchema);
export const postPatchSchema = normalized(postPatchInputSchema);
export const contactMessageSchema = normalized(contactMessageInputSchema);
export const commentInputSchema = normalized(commentCreateInputSchema);
export const assetPatchSchema = normalized(assetPatchInputSchema);

const profileTranslationSnapshot = z.strictObject(
  Object.fromEntries(
    profileTranslationFields.map((field) => [
      field,
      z.string().max(profileTranslationLimits[field]).nullable(),
    ]),
  ),
);

const snapshotMeta = {
  createdAt: z.string(),
  updatedAt: z.string(),
};

export const profileSnapshotSchema = z.strictObject({
  siteName: requiredText(MAX_NAME_LENGTH),
  name: requiredText(MAX_NAME_LENGTH),
  handle: requiredText(MAX_NAME_LENGTH),
  dob: dateSchema.nullable(),
  avatarPath: avatarPathSchema.nullable(),
  faviconPath: faviconPathSchema.nullable(),
  sourceRepoUrl: httpUrlSchema.nullable(),
  siteTitle: z.string().max(MAX_SITE_TITLE_LENGTH).nullable().optional(),
  blogEnabled: z.boolean().optional(),
  githubRefreshMinutes: z.number().int().min(5).max(1440).optional(),
  enabledSections: z
    .array(z.string().max(MAX_NAME_LENGTH))
    .max(MAX_LIST_LENGTH),
  designDirection: designDirectionSchema,
  searchConsoleVerification: verificationEntriesSchema.nullable(),
  socials: z
    .array(
      z.strictObject({
        platform: requiredText(MAX_NAME_LENGTH),
        url: httpUrlSchema,
        sortOrder: z.number().int(),
      }),
    )
    .max(MAX_LIST_LENGTH),
  translations: z.strictObject({
    en: profileTranslationSnapshot,
    da: profileTranslationSnapshot,
  }),
  updatedAt: z.string().optional(),
});

export const projectSnapshotSchema = z
  .strictObject({
    id: z.number().int().positive(),
    slug: slugSchema,
    name: requiredText(MAX_NAME_LENGTH),
    url: httpUrlSchema.nullable(),
    repoUrl: httpUrlSchema.nullable(),
    visibility: visibilitySchema,
    sortOrder: z.number().int().min(0),
    published: z.boolean(),
    coverAssetId: z.number().int().positive().nullable().optional(),
    // Derived from coverAssetId; tolerated in snapshots but never applied.
    coverImage: z
      .strictObject({ url: z.string(), alt: z.string() })
      .nullable()
      .optional(),
    description: z.string().max(MAX_DESCRIPTION_LENGTH),
    translations: z.strictObject({
      en: requiredText(MAX_DESCRIPTION_LENGTH),
      da: clearableNullableText(MAX_DESCRIPTION_LENGTH),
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
  company: requiredText(MAX_NAME_LENGTH),
  startDate: dateSchema,
  endDate: dateSchema.nullable(),
  sortOrder: z.number().int().min(0),
  published: z.boolean(),
  role: z.string().max(MAX_NAME_LENGTH),
  description: z.string().max(MAX_DESCRIPTION_LENGTH).nullable().optional(),
  translations: z.strictObject({
    en: requiredText(MAX_NAME_LENGTH),
    da: clearableNullableText(MAX_NAME_LENGTH),
  }),
  descriptionTranslations: z
    .strictObject({
      en: clearableNullableText(MAX_DESCRIPTION_LENGTH),
      da: clearableNullableText(MAX_DESCRIPTION_LENGTH),
    })
    .optional(),
  ...snapshotMeta,
});

export const skillSnapshotSchema = z.strictObject({
  id: z.number().int().positive(),
  name: requiredText(MAX_NAME_LENGTH),
  sortOrder: z.number().int().min(0),
  published: z.boolean(),
  label: z.string().max(MAX_SHORT_TEXT_LENGTH).nullable(),
  translations: z.strictObject({
    en: clearableNullableText(MAX_SHORT_TEXT_LENGTH),
    da: clearableNullableText(MAX_SHORT_TEXT_LENGTH),
  }),
  ...snapshotMeta,
});

const serviceTranslationSnapshot = z.strictObject({
  title: clearableNullableText(MAX_NAME_LENGTH),
  description: clearableNullableText(MAX_DESCRIPTION_LENGTH),
});

export const serviceSnapshotSchema = z.strictObject({
  id: z.number().int().positive(),
  name: requiredText(MAX_NAME_LENGTH),
  sortOrder: z.number().int().min(0),
  published: z.boolean(),
  title: z.string().max(MAX_NAME_LENGTH).nullable(),
  description: z.string().max(MAX_DESCRIPTION_LENGTH).nullable(),
  translations: z.strictObject({
    en: serviceTranslationSnapshot,
    da: serviceTranslationSnapshot,
  }),
  ...snapshotMeta,
});

const postTranslationSnapshot = z.strictObject({
  title: clearableNullableText(MAX_POST_TITLE_LENGTH),
  excerpt: clearableNullableText(MAX_POST_EXCERPT_LENGTH),
  body: clearableNullableText(MAX_POST_BODY_LENGTH),
});

export const postSnapshotSchema = z.strictObject({
  id: z.number().int().positive(),
  slug: slugSchema,
  coverAssetId: z.number().int().positive().nullable(),
  tags: z.array(requiredText(MAX_POST_TAG_LENGTH)).max(MAX_POST_TAGS),
  shareOnPublish: z.boolean(),
  publishedAt: z.string().nullable(),
  translations: z.strictObject({
    en: postTranslationSnapshot,
    da: postTranslationSnapshot,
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

export type ProfilePatchInput = z.infer<typeof profilePatchSchema>;
export type ProfileSnapshot = z.infer<typeof profileSnapshotSchema>;
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type ProjectPatch = z.infer<typeof projectPatchSchema>;
export type ExperienceInput = z.infer<typeof experienceInputSchema>;
export type ExperiencePatch = z.infer<typeof experiencePatchSchema>;
export type SkillInput = z.infer<typeof skillInputSchema>;
export type SkillPatch = z.infer<typeof skillPatchSchema>;
export type ServiceInput = z.infer<typeof serviceInputSchema>;
export type ServicePatch = z.infer<typeof servicePatchSchema>;
export type ContactMessageInput = z.infer<typeof contactMessageSchema>;
export type ReorderInput = z.infer<typeof reorderSchema>;
export type TokenInput = z.infer<typeof tokenInputSchema>;
export type PostInput = z.infer<typeof postInputSchema>;
export type PostPatch = z.infer<typeof postPatchSchema>;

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

export function decodeMediaBase64(dataBase64: string): Uint8Array {
  const bytes = Buffer.from(dataBase64, 'base64');
  if (bytes.length === 0) {
    throw new AppError('validation_error', 422, 'Media must not be empty');
  }
  if (bytes.length > MAX_MEDIA_BYTES) {
    throw new AppError(
      'validation_error',
      422,
      'Media must be 5 MB or smaller',
    );
  }
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
