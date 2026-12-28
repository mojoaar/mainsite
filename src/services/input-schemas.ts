import { z } from 'zod';
import {
  isAvatarAssetPath,
  isFaviconAssetPath,
  isRootRelativeAssetPath,
} from '../lib/links';
import {
  MAX_ASSET_ALT_LENGTH,
  MAX_ASSET_FILENAME_LENGTH,
  MAX_ASSET_PATH_LENGTH,
  MAX_COMMENT_BODY_LENGTH,
  MAX_COMMENT_NAME_LENGTH,
  MAX_CONTACT_MESSAGE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_LIST_LENGTH,
  MAX_LONG_TEXT_LENGTH,
  MAX_MEDIA_BASE64_LENGTH,
  MAX_META_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SHORT_TEXT_LENGTH,
  MAX_SLUG_LENGTH,
  MAX_TAGLINE_LENGTH,
  MAX_URL_LENGTH,
  MAX_SITE_TITLE_LENGTH,
  MAX_POST_TITLE_LENGTH,
  MAX_POST_EXCERPT_LENGTH,
  MAX_POST_BODY_LENGTH,
  MAX_POST_TAGS,
  MAX_POST_TAG_LENGTH,
} from './limits';

export const localeSchema = z.enum(['en', 'da']);
export const profileLocaleSchema = z.enum(['en', 'da', 'all']);
export const rangeSchema = z.enum(['24h', '7d', '30d']);
export const visibilitySchema = z.enum(['public', 'private']);
export const designDirectionSchema = z.enum(['original']);
export const tokenScopeSchema = z.enum(['read', 'write']);

export const httpUrlSchema = z
  .string()
  .trim()
  .max(MAX_URL_LENGTH)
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
  .max(MAX_SLUG_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const nullableText = (max: number) =>
  z.string().trim().max(max).nullable();

export const clearableHttpUrl = z.union([
  httpUrlSchema,
  z.literal(''),
  z.null(),
]);

export const nullableDate = z.union([dateSchema, z.literal(''), z.null()]);

export const assetPathSchema = z
  .string()
  .max(MAX_ASSET_PATH_LENGTH)
  .refine(isRootRelativeAssetPath, {
    message: 'Asset path must be a root-relative static file path',
  });

export const avatarPathSchema = z
  .string()
  .max(MAX_ASSET_PATH_LENGTH)
  .refine(isAvatarAssetPath, {
    message: 'Avatar path must be a root-relative png, jpg, or jpeg file',
  });

export const faviconPathSchema = z
  .string()
  .max(MAX_ASSET_PATH_LENGTH)
  .refine(isFaviconAssetPath, {
    message: 'Favicon path must be a root-relative ico, png, or svg file',
  });

export const nullableAvatarPathSchema = z.union([
  avatarPathSchema,
  z.literal(''),
  z.null(),
]);

export const nullableFaviconPathSchema = z.union([
  faviconPathSchema,
  z.literal(''),
  z.null(),
]);

export const profileTranslationFields = [
  'tagline',
  'intro',
  'about',
  'bio',
  'metaDescription',
  'location',
  'footer',
] as const;

export const profileTranslationLimits: Record<
  (typeof profileTranslationFields)[number],
  number
> = {
  tagline: MAX_TAGLINE_LENGTH,
  intro: MAX_LONG_TEXT_LENGTH,
  about: MAX_LONG_TEXT_LENGTH,
  bio: MAX_LONG_TEXT_LENGTH,
  metaDescription: MAX_META_DESCRIPTION_LENGTH,
  location: MAX_SHORT_TEXT_LENGTH,
  footer: MAX_SHORT_TEXT_LENGTH,
};

const profileTranslationPatch = z.strictObject(
  Object.fromEntries(
    profileTranslationFields.map((field) => [
      field,
      nullableText(profileTranslationLimits[field]).optional(),
    ]),
  ),
);

const socialInputSchema = z.strictObject({
  platform: requiredText(MAX_NAME_LENGTH),
  url: httpUrlSchema,
});

export const verificationEntriesSchema = z
  .record(requiredText(MAX_NAME_LENGTH), requiredText(MAX_SHORT_TEXT_LENGTH))
  .refine((value) => Object.keys(value).length <= MAX_LIST_LENGTH, {
    message: `At most ${MAX_LIST_LENGTH} verification entries are allowed`,
  });

export const profilePatchInputSchema = z.strictObject({
  siteName: requiredText(MAX_NAME_LENGTH).optional(),
  name: requiredText(MAX_NAME_LENGTH).optional(),
  handle: requiredText(MAX_NAME_LENGTH).optional(),
  dob: nullableDate.optional(),
  avatarPath: nullableAvatarPathSchema.optional(),
  faviconPath: nullableFaviconPathSchema.optional(),
  sourceRepoUrl: clearableHttpUrl.optional(),
  siteTitle: nullableText(MAX_SITE_TITLE_LENGTH).optional(),
  blogEnabled: z.boolean().optional(),
  githubRefreshMinutes: z.number().int().min(5).max(1440).optional(),
  enabledSections: z
    .array(requiredText(MAX_NAME_LENGTH))
    .max(MAX_LIST_LENGTH)
    .optional(),
  designDirection: designDirectionSchema.optional(),
  searchConsoleVerification: verificationEntriesSchema.nullable().optional(),
  socials: z.array(socialInputSchema).max(MAX_LIST_LENGTH).optional(),
  translations: z
    .strictObject({
      en: profileTranslationPatch.optional(),
      da: profileTranslationPatch.optional(),
    })
    .optional(),
});

const projectDescriptionEn = z.strictObject({
  description: requiredText(MAX_DESCRIPTION_LENGTH),
});
const projectDescriptionDa = z.strictObject({
  description: nullableText(MAX_DESCRIPTION_LENGTH).optional(),
});

const privateProjectRule = {
  check(value: {
    visibility?: 'public' | 'private';
    url?: string | null;
  }): boolean {
    return !(
      value.visibility === 'private' &&
      value.url != null &&
      value.url !== ''
    );
  },
  config: {
    path: ['url'],
    message: 'Private projects cannot have a URL',
  },
};

const coverAssetIdSchema = z.number().int().positive().nullable().optional();

export const projectCreateInputSchema = z
  .strictObject({
    slug: slugSchema,
    name: requiredText(MAX_NAME_LENGTH),
    url: clearableHttpUrl.optional(),
    repoUrl: clearableHttpUrl.optional(),
    coverAssetId: coverAssetIdSchema,
    visibility: visibilitySchema.default('public'),
    published: z.boolean().default(true),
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

export const projectPatchInputSchema = z
  .strictObject({
    slug: slugSchema.optional(),
    name: requiredText(MAX_NAME_LENGTH).optional(),
    url: clearableHttpUrl.optional(),
    repoUrl: clearableHttpUrl.optional(),
    coverAssetId: coverAssetIdSchema,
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
  role: requiredText(MAX_NAME_LENGTH),
  description: nullableText(MAX_DESCRIPTION_LENGTH).optional(),
});
const experienceRoleDa = z.strictObject({
  role: nullableText(MAX_NAME_LENGTH).optional(),
  description: nullableText(MAX_DESCRIPTION_LENGTH).optional(),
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

export const experienceCreateInputSchema = z
  .strictObject({
    company: requiredText(MAX_NAME_LENGTH),
    startDate: dateSchema,
    endDate: nullableDate.optional(),
    published: z.boolean().default(true),
    translations: z.strictObject({
      en: experienceRoleEn,
      da: experienceRoleDa.optional(),
    }),
  })
  .superRefine(checkExperienceDates);

export const experiencePatchInputSchema = z
  .strictObject({
    company: requiredText(MAX_NAME_LENGTH).optional(),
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

const skillLabelEn = z.strictObject({
  label: nullableText(MAX_SHORT_TEXT_LENGTH).optional(),
});
const skillLabelDa = z.strictObject({
  label: nullableText(MAX_SHORT_TEXT_LENGTH).optional(),
});

export const skillCreateInputSchema = z.strictObject({
  name: requiredText(MAX_NAME_LENGTH),
  published: z.boolean().default(true),
  translations: z
    .strictObject({
      en: skillLabelEn.optional(),
      da: skillLabelDa.optional(),
    })
    .optional(),
});

export const skillPatchInputSchema = z.strictObject({
  name: requiredText(MAX_NAME_LENGTH).optional(),
  published: z.boolean().optional(),
  translations: z
    .strictObject({
      en: skillLabelEn.optional(),
      da: skillLabelDa.optional(),
    })
    .optional(),
});

const serviceTranslationEn = z.strictObject({
  title: nullableText(MAX_NAME_LENGTH).optional(),
  description: nullableText(MAX_DESCRIPTION_LENGTH).optional(),
});
const serviceTranslationDa = z.strictObject({
  title: nullableText(MAX_NAME_LENGTH).optional(),
  description: nullableText(MAX_DESCRIPTION_LENGTH).optional(),
});

export const serviceCreateInputSchema = z.strictObject({
  name: requiredText(MAX_NAME_LENGTH),
  published: z.boolean().default(true),
  translations: z
    .strictObject({
      en: serviceTranslationEn.optional(),
      da: serviceTranslationDa.optional(),
    })
    .optional(),
});

export const servicePatchInputSchema = z.strictObject({
  name: requiredText(MAX_NAME_LENGTH).optional(),
  published: z.boolean().optional(),
  translations: z
    .strictObject({
      en: serviceTranslationEn.optional(),
      da: serviceTranslationDa.optional(),
    })
    .optional(),
});

export const contactMessageInputSchema = z.strictObject({
  name: requiredText(MAX_NAME_LENGTH),
  email: z.string().trim().max(MAX_EMAIL_LENGTH).pipe(z.email()),
  message: requiredText(MAX_CONTACT_MESSAGE_LENGTH),
  locale: localeSchema,
});

export const positiveIdSchema = z.number().int().positive();

export const commentCreateInputSchema = z.strictObject({
  authorName: requiredText(MAX_COMMENT_NAME_LENGTH),
  body: requiredText(MAX_COMMENT_BODY_LENGTH),
});

export const publishedAtSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || !Number.isNaN(Date.parse(value)), {
    message: 'Invalid date',
  })
  .transform((value) => (value === '' ? null : new Date(value).toISOString()))
  .nullable();

export const postTranslationInputSchema = z.strictObject({
  title: nullableText(MAX_POST_TITLE_LENGTH).optional(),
  excerpt: nullableText(MAX_POST_EXCERPT_LENGTH).optional(),
  body: nullableText(MAX_POST_BODY_LENGTH).optional(),
});

export const postCreateInputSchema = z.strictObject({
  slug: slugSchema,
  coverAssetId: positiveIdSchema.nullable().optional(),
  tags: z
    .array(requiredText(MAX_POST_TAG_LENGTH))
    .max(MAX_POST_TAGS)
    .optional(),
  shareOnPublish: z.boolean().default(false),
  publishedAt: publishedAtSchema.optional(),
  translations: z.strictObject({
    en: z.strictObject({
      title: requiredText(MAX_POST_TITLE_LENGTH),
      excerpt: nullableText(MAX_POST_EXCERPT_LENGTH).optional(),
      body: requiredText(MAX_POST_BODY_LENGTH),
    }),
    da: postTranslationInputSchema.optional(),
  }),
});

export const postPatchInputSchema = z.strictObject({
  slug: slugSchema.optional(),
  coverAssetId: positiveIdSchema.nullable().optional(),
  tags: z
    .array(requiredText(MAX_POST_TAG_LENGTH))
    .max(MAX_POST_TAGS)
    .optional(),
  shareOnPublish: z.boolean().optional(),
  publishedAt: publishedAtSchema.optional(),
  translations: z
    .strictObject({
      en: postTranslationInputSchema.optional(),
      da: postTranslationInputSchema.optional(),
    })
    .optional(),
});

export const reorderSchema = z.strictObject({
  ids: z.array(positiveIdSchema),
});

export const tokenInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  scope: tokenScopeSchema,
});

export const profileLocaleInputSchema = profileLocaleSchema.optional();
export const profileGetInputSchema = z.strictObject({
  locale: profileLocaleInputSchema,
});
export const localeInputSchema = localeSchema.optional();

export const idInputSchema = z.strictObject({ id: positiveIdSchema });
export const idLocaleInputSchema = z.strictObject({
  id: positiveIdSchema,
  locale: localeInputSchema,
});
export const listInputSchema = z.strictObject({ locale: localeInputSchema });
export const revisionFilterInputSchema = z.strictObject({
  entityType: z
    .enum(['profile', 'project', 'experience', 'skill', 'service', 'post'])
    .optional(),
  entityId: positiveIdSchema.optional(),
});

export const socialNetworkSchema = z.enum([
  'x',
  'linkedin',
  'facebook',
  'mastodon',
  'bluesky',
]);

export const postListInputSchema = z.strictObject({
  locale: localeSchema.optional(),
  q: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(MAX_POST_TAG_LENGTH).optional(),
  status: z.enum(['draft', 'scheduled', 'published']).optional(),
});

export const commentSetVisibleInputSchema = z.strictObject({
  visible: z.boolean(),
});

export const commentListInputSchema = z.strictObject({
  postId: positiveIdSchema.optional(),
});

export const retryShareInputSchema = z.strictObject({
  network: socialNetworkSchema,
});

export const assetPatchInputSchema = z.strictObject({
  altEn: nullableText(MAX_ASSET_ALT_LENGTH).optional(),
  altDa: nullableText(MAX_ASSET_ALT_LENGTH).optional(),
});

export const assetUploadInputSchema = z.strictObject({
  filename: requiredText(MAX_ASSET_FILENAME_LENGTH),
  dataBase64: z
    .string()
    .min(1)
    .max(MAX_MEDIA_BASE64_LENGTH)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/, { message: 'Invalid base64 data' })
    .refine((value) => value.length % 4 === 0, {
      message: 'Invalid base64 padding',
    }),
  altEn: nullableText(MAX_ASSET_ALT_LENGTH).optional(),
  altDa: nullableText(MAX_ASSET_ALT_LENGTH).optional(),
});
