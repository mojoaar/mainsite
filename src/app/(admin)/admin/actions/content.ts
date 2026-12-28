'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { collectSubmittedValues, fieldString } from '../../../../lib/form-data';
import { parseFormId } from '../../../../lib/ids';
import {
  createExperience,
  deleteExperience,
  listExperienceAdmin,
  reorderExperience,
  updateExperience,
} from '../../../../services/experience';
import { getAdminProfile, updateProfile } from '../../../../services/profile';
import {
  createProject,
  deleteProject,
  listProjectsAdmin,
  reorderProjects,
  updateProject,
} from '../../../../services/projects';
import {
  createService,
  deleteService,
  listServicesAdmin,
  reorderServices,
  updateService,
} from '../../../../services/services';
import {
  createSkill,
  deleteSkill,
  listSkillsAdmin,
  reorderSkills,
  updateSkill,
} from '../../../../services/skills';
import type {
  ExperienceInput,
  ExperiencePatch,
  ProjectInput,
  ProjectPatch,
  ServiceInput,
  ServicePatch,
  SkillInput,
  SkillPatch,
} from '../../../../services/schemas';
import type {
  Actor,
  DesignDirection,
  ProfilePatch,
  Visibility,
} from '../../../../services/types';
import { assertServerActionOrigin } from './guard';
import type { ContentFormState } from './types';

const SECTIONS = [
  'home',
  'services',
  'projects',
  'about',
  'experience',
  'skills',
  'contact',
] as const;

function sessionActor(userId: number): Actor {
  return { type: 'session', id: String(userId) };
}

function revalidateContent(): void {
  revalidatePath('/');
  revalidatePath('/da');
  revalidatePath('/me');
  revalidatePath('/(admin)/admin', 'layout');
}

function formIdOrNull(formData: FormData, entity: string): number | null {
  try {
    return parseFormId(formData, 'id', entity);
  } catch {
    return null;
  }
}

function friendlyIssueMessage(key: string, message: string): string {
  if (key === 'slug' && /pattern|match/i.test(message)) {
    return 'Use lowercase letters, numbers, and hyphens only.';
  }
  if (key === 'startDate' || key === 'endDate') {
    if (/must not be before/i.test(message)) {
      return 'End date must not be before start date.';
    }
    if (/pattern|match|valid/i.test(message)) {
      return 'Enter a valid date (YYYY-MM-DD).';
    }
  }
  if (/Too small|expected string to have >=1/i.test(message)) {
    return 'This field is required.';
  }
  return message;
}

function extractFieldErrors(
  details: unknown,
): Record<string, string> | undefined {
  if (!Array.isArray(details)) return undefined;
  const errors: Record<string, string> = {};
  for (const raw of details) {
    if (!raw || typeof raw !== 'object') continue;
    const issue = raw as { path?: unknown; message?: unknown };
    if (!Array.isArray(issue.path)) continue;
    const key = issue.path.map(String).join('.');
    if (!key || key in errors) continue;
    const message =
      typeof issue.message === 'string' ? issue.message : 'Invalid value';
    errors[key] = friendlyIssueMessage(key, message);
  }
  return Object.keys(errors).length > 0 ? errors : undefined;
}

function failure(error: unknown, formData?: FormData): ContentFormState {
  if (!(error instanceof AppError)) throw error;
  const fieldErrors = extractFieldErrors(error.details);
  const message =
    error.code === 'validation_error'
      ? ((fieldErrors ? Object.values(fieldErrors)[0] : undefined) ??
        'Please check the fields below.')
      : error.message || 'Something went wrong.';
  const values = formData ? collectSubmittedValues(formData) : undefined;
  return fieldErrors
    ? { ok: false, error: message, fieldErrors, values }
    : { ok: false, error: message, values };
}

function readSocials(formData: FormData): { platform: string; url: string }[] {
  const platforms = formData.getAll('socialPlatform').map(String);
  const urls = formData.getAll('socialUrl').map(String);
  const socials: { platform: string; url: string }[] = [];
  const count = Math.max(platforms.length, urls.length);
  for (let index = 0; index < count; index += 1) {
    const platform = (platforms[index] ?? '').trim();
    const url = (urls[index] ?? '').trim();
    if (platform === '' && url === '') continue;
    socials.push({ platform, url });
  }
  return socials;
}

function readVerification(
  formData: FormData,
  current: Record<string, string> | null,
): Record<string, string> | null {
  const next: Record<string, string> = { ...(current ?? {}) };
  const google = fieldString(formData, 'verification.google').trim();
  delete next.google;
  delete next['google-site-verification'];
  if (google) next.google = google;
  const bing = fieldString(formData, 'verification.bing').trim();
  delete next.bing;
  delete next['msvalidate.01'];
  if (bing) next.bing = bing;
  return Object.keys(next).length > 0 ? next : null;
}

function coverAssetIdFromForm(formData: FormData): number | null {
  const raw = fieldString(formData, 'coverAssetId').trim();
  if (raw === '') return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function projectInputFromForm(formData: FormData): ProjectInput {
  const visibility = fieldString(formData, 'visibility') as Visibility;
  return {
    slug: fieldString(formData, 'slug'),
    name: fieldString(formData, 'name'),
    url: visibility === 'private' ? '' : fieldString(formData, 'url'),
    repoUrl: fieldString(formData, 'repoUrl'),
    coverAssetId: coverAssetIdFromForm(formData),
    visibility,
    published: fieldString(formData, 'published') === 'true',
    translations: {
      en: { description: fieldString(formData, 'translations.en.description') },
      da: { description: fieldString(formData, 'translations.da.description') },
    },
  };
}

function projectPatchFromForm(formData: FormData): ProjectPatch {
  return projectInputFromForm(formData);
}

function experienceInputFromForm(formData: FormData): ExperienceInput {
  return {
    company: fieldString(formData, 'company'),
    startDate: fieldString(formData, 'startDate').trim(),
    endDate: fieldString(formData, 'endDate').trim(),
    published: fieldString(formData, 'published') === 'true',
    translations: {
      en: {
        role: fieldString(formData, 'translations.en.role'),
        description: fieldString(formData, 'translations.en.description'),
      },
      da: {
        role: fieldString(formData, 'translations.da.role'),
        description: fieldString(formData, 'translations.da.description'),
      },
    },
  };
}

function experiencePatchFromForm(formData: FormData): ExperiencePatch {
  return experienceInputFromForm(formData);
}

function skillInputFromForm(formData: FormData): SkillInput {
  return {
    name: fieldString(formData, 'name'),
    published: fieldString(formData, 'published') === 'true',
    translations: {
      en: { label: fieldString(formData, 'translations.en.label') },
      da: { label: fieldString(formData, 'translations.da.label') },
    },
  };
}

function skillPatchFromForm(formData: FormData): SkillPatch {
  return skillInputFromForm(formData);
}

function serviceInputFromForm(formData: FormData): ServiceInput {
  return {
    name: fieldString(formData, 'name'),
    published: fieldString(formData, 'published') === 'true',
    translations: {
      en: {
        title: fieldString(formData, 'translations.en.title'),
        description: fieldString(formData, 'translations.en.description'),
      },
      da: {
        title: fieldString(formData, 'translations.da.title'),
        description: fieldString(formData, 'translations.da.description'),
      },
    },
  };
}

function servicePatchFromForm(formData: FormData): ServicePatch {
  return serviceInputFromForm(formData);
}

export async function updateProfileAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const patch: ProfilePatch = {
    socials: readSocials(formData),
    translations: {
      en: {
        tagline: fieldString(formData, 'translations.en.tagline'),
        intro: fieldString(formData, 'translations.en.intro'),
        about: fieldString(formData, 'translations.en.about'),
        bio: fieldString(formData, 'translations.en.bio'),
        location: fieldString(formData, 'translations.en.location'),
        footer: fieldString(formData, 'translations.en.footer'),
      },
      da: {
        tagline: fieldString(formData, 'translations.da.tagline'),
        intro: fieldString(formData, 'translations.da.intro'),
        about: fieldString(formData, 'translations.da.about'),
        bio: fieldString(formData, 'translations.da.bio'),
        location: fieldString(formData, 'translations.da.location'),
        footer: fieldString(formData, 'translations.da.footer'),
      },
    },
  };
  try {
    updateProfile(patch, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function updateSiteSettingsAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const checkedSections = formData.getAll('enabledSections').map(String);
  const designDirection = fieldString(formData, 'designDirection');
  try {
    const current = getAdminProfile();
    const patch: ProfilePatch = {
      siteName: fieldString(formData, 'siteName'),
      name: fieldString(formData, 'name'),
      handle: fieldString(formData, 'handle'),
      dob: fieldString(formData, 'dob'),
      avatarPath: fieldString(formData, 'avatarPath'),
      faviconPath: fieldString(formData, 'faviconPath'),
      sourceRepoUrl: fieldString(formData, 'sourceRepoUrl'),
      siteTitle: fieldString(formData, 'siteTitle'),
      blogEnabled: fieldString(formData, 'blogEnabled') === 'true',
      githubRefreshMinutes:
        fieldString(formData, 'githubRefreshMinutes') === ''
          ? undefined
          : Number(fieldString(formData, 'githubRefreshMinutes')),
      enabledSections: SECTIONS.filter((section) =>
        checkedSections.includes(section),
      ),
      designDirection: designDirection
        ? (designDirection as DesignDirection)
        : undefined,
      searchConsoleVerification: readVerification(
        formData,
        current.searchConsoleVerification,
      ),
      translations: {
        en: {
          metaDescription: fieldString(
            formData,
            'translations.en.metaDescription',
          ),
        },
        da: {
          metaDescription: fieldString(
            formData,
            'translations.da.metaDescription',
          ),
        },
      },
    };
    updateProfile(patch, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function createProjectAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    createProject(projectInputFromForm(formData), sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  redirect('/admin/projects');
}

export async function updateProjectAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Project');
  if (id === null) return { ok: false, error: 'Project not found.' };
  try {
    updateProject(
      id,
      projectPatchFromForm(formData),
      sessionActor(admin.userId),
    );
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function deleteProjectAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Project');
  if (id === null) return { ok: false, error: 'Project not found.' };
  try {
    deleteProject(id, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function reorderProjectAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Project');
  const direction = fieldString(formData, 'direction');
  if (id === null || (direction !== 'up' && direction !== 'down')) {
    return { ok: false, error: 'Invalid reorder request.' };
  }
  try {
    const current = listProjectsAdmin();
    const index = current.findIndex((project) => project.id === id);
    if (index === -1) return { ok: false, error: 'Project not found.' };
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= current.length) return { ok: true };
    const ids = current.map((project) => project.id);
    const moved = ids[index];
    ids[index] = ids[target];
    ids[target] = moved;
    reorderProjects(ids, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function createExperienceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    createExperience(
      experienceInputFromForm(formData),
      sessionActor(admin.userId),
    );
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  redirect('/admin/experience');
}

export async function updateExperienceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Experience');
  if (id === null) return { ok: false, error: 'Experience not found.' };
  try {
    updateExperience(
      id,
      experiencePatchFromForm(formData),
      sessionActor(admin.userId),
    );
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function deleteExperienceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Experience');
  if (id === null) return { ok: false, error: 'Experience not found.' };
  try {
    deleteExperience(id, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function reorderExperienceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Experience');
  const direction = fieldString(formData, 'direction');
  if (id === null || (direction !== 'up' && direction !== 'down')) {
    return { ok: false, error: 'Invalid reorder request.' };
  }
  try {
    const current = listExperienceAdmin();
    const index = current.findIndex((item) => item.id === id);
    if (index === -1) return { ok: false, error: 'Experience not found.' };
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= current.length) return { ok: true };
    const ids = current.map((item) => item.id);
    const moved = ids[index];
    ids[index] = ids[target];
    ids[target] = moved;
    reorderExperience(ids, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function createSkillAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    createSkill(skillInputFromForm(formData), sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  redirect('/admin/skills');
}

export async function updateSkillAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Skill');
  if (id === null) return { ok: false, error: 'Skill not found.' };
  try {
    updateSkill(id, skillPatchFromForm(formData), sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function deleteSkillAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Skill');
  if (id === null) return { ok: false, error: 'Skill not found.' };
  try {
    deleteSkill(id, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function reorderSkillAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Skill');
  const direction = fieldString(formData, 'direction');
  if (id === null || (direction !== 'up' && direction !== 'down')) {
    return { ok: false, error: 'Invalid reorder request.' };
  }
  try {
    const current = listSkillsAdmin();
    const index = current.findIndex((skill) => skill.id === id);
    if (index === -1) return { ok: false, error: 'Skill not found.' };
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= current.length) return { ok: true };
    const ids = current.map((skill) => skill.id);
    const moved = ids[index];
    ids[index] = ids[target];
    ids[target] = moved;
    reorderSkills(ids, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function createServiceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    createService(serviceInputFromForm(formData), sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  redirect('/admin/services');
}

export async function updateServiceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Service');
  if (id === null) return { ok: false, error: 'Service not found.' };
  try {
    updateService(
      id,
      servicePatchFromForm(formData),
      sessionActor(admin.userId),
    );
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function deleteServiceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Service');
  if (id === null) return { ok: false, error: 'Service not found.' };
  try {
    deleteService(id, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}

export async function reorderServiceAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData, 'Service');
  const direction = fieldString(formData, 'direction');
  if (id === null || (direction !== 'up' && direction !== 'down')) {
    return { ok: false, error: 'Invalid reorder request.' };
  }
  try {
    const current = listServicesAdmin();
    const index = current.findIndex((service) => service.id === id);
    if (index === -1) return { ok: false, error: 'Service not found.' };
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= current.length) return { ok: true };
    const ids = current.map((service) => service.id);
    const moved = ids[index];
    ids[index] = ids[target];
    ids[target] = moved;
    reorderServices(ids, sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateContent();
  return { ok: true };
}
