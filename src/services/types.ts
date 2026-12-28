export type Locale = 'en' | 'da';
export type Actor = { type: 'session' | 'token' | 'seed'; id: string };
export type Visibility = 'public' | 'private';
export type TokenScope = 'read' | 'write';
export type Range = '24h' | '7d' | '30d';
export type DesignDirection = 'original';

export interface LocalizedField {
  en: string | null;
  da: string | null;
}

export interface SocialLink {
  platform: string;
  url: string;
  sortOrder: number;
}

export interface ProfileTranslation {
  tagline: string | null;
  intro: string | null;
  about: string | null;
  bio: string | null;
  metaDescription: string | null;
  location: string | null;
  footer: string | null;
}

export interface AdminProfile {
  siteName: string;
  name: string;
  handle: string;
  dob: string | null;
  avatarPath: string | null;
  faviconPath: string | null;
  sourceRepoUrl: string | null;
  siteTitle: string | null;
  blogEnabled: boolean;
  githubRefreshMinutes: number;
  enabledSections: string[];
  designDirection: DesignDirection;
  searchConsoleVerification: Record<string, string> | null;
  socials: SocialLink[];
  translations: Record<Locale, ProfileTranslation>;
  updatedAt: string;
}

export interface PublicProfile {
  siteName: string;
  name: string;
  handle: string;
  dob: string | null;
  avatarPath: string | null;
  faviconPath: string | null;
  sourceRepoUrl: string | null;
  siteTitle: string | null;
  blogEnabled: boolean;
  githubRefreshMinutes: number;
  enabledSections: string[];
  designDirection: DesignDirection;
  metaDescription: string;
  tagline: string;
  intro: string;
  about: string;
  bio: string;
  location: string;
  footer: string;
  socials: { platform: string; url: string }[];
}

export type ProfilePatch = Partial<
  Omit<AdminProfile, 'translations' | 'updatedAt' | 'socials'>
> & {
  socials?: { platform: string; url: string }[];
  translations?: Partial<
    Record<
      Locale,
      Partial<
        Record<
          | 'tagline'
          | 'intro'
          | 'about'
          | 'bio'
          | 'metaDescription'
          | 'location'
          | 'footer',
          string | null
        >
      >
    >
  >;
};

export interface MediaAssetView {
  id: number;
  filename: string;
  slug: string;
  url: string;
  thumbUrl: string;
  coverUrl: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  altEn: string | null;
  altDa: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssetUsage {
  projects: { id: number; slug: string; name: string }[];
  posts: { id: number; slug: string; title: string | null }[];
  profileFields: Array<'avatarPath' | 'faviconPath'>;
}

export interface MediaAssetAdminView extends MediaAssetView {
  usage: AssetUsage;
}

export interface ProjectCoverImage {
  url: string;
  alt: string;
}

export interface ProjectView {
  id: number;
  slug: string;
  name: string;
  url: string | null;
  repoUrl: string | null;
  visibility: Visibility;
  sortOrder: number;
  published: boolean;
  description: string;
  coverImage: ProjectCoverImage | null;
}

export interface AdminProject extends ProjectView {
  coverAssetId: number | null;
  translations: LocalizedField;
  createdAt: string;
  updatedAt: string;
}

export interface ExperienceView {
  id: number;
  company: string;
  startDate: string;
  endDate: string | null;
  sortOrder: number;
  published: boolean;
  role: string;
  description: string | null;
}

export interface AdminExperience extends ExperienceView {
  translations: LocalizedField;
  descriptionTranslations: LocalizedField;
  createdAt: string;
  updatedAt: string;
}

export interface SkillView {
  id: number;
  name: string;
  sortOrder: number;
  published: boolean;
  label: string | null;
}

export interface AdminSkill extends SkillView {
  translations: LocalizedField;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceTranslation {
  title: string | null;
  description: string | null;
}

export interface ServiceView {
  id: number;
  name: string;
  sortOrder: number;
  published: boolean;
  title: string | null;
  description: string | null;
}

export interface AdminService extends ServiceView {
  translations: Record<Locale, ServiceTranslation>;
  createdAt: string;
  updatedAt: string;
}

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  message: string;
  locale: Locale;
  createdAt: string;
  readAt: string | null;
}

export type SocialNetwork =
  'x' | 'linkedin' | 'facebook' | 'mastodon' | 'bluesky';
export type PostShareStatus = 'pending' | 'sent' | 'failed';

export interface PostTranslation {
  title: string | null;
  excerpt: string | null;
  body: string | null;
}

export interface PostView {
  id: number;
  slug: string;
  title: string;
  excerpt: string | null;
  body: string;
  coverImage: ProjectCoverImage | null;
  tags: string[];
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PostShare {
  id: number;
  postId: number;
  network: SocialNetwork;
  status: PostShareStatus;
  externalId: string | null;
  externalUrl: string | null;
  error: string | null;
  attemptedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPost extends Omit<PostView, 'publishedAt'> {
  coverAssetId: number | null;
  shareOnPublish: boolean;
  sharesEnqueuedAt: string | null;
  publishedAt: string | null;
  translations: Record<Locale, PostTranslation>;
  shares: PostShare[];
}

export interface CommentView {
  id: number;
  postId: number;
  authorName: string;
  body: string;
  visible: boolean;
  createdAt: string;
}

export interface AdminComment extends CommentView {
  postSlug: string;
  postTitle: string | null;
}

export interface SocialAccountSummary {
  network: SocialNetwork;
  configured: boolean;
  enabled: boolean;
  updatedAt: string | null;
}
