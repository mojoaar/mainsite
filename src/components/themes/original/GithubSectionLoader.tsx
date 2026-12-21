import { getGithubActivity } from '../../../services/github';
import type { Locale } from '../../../services/types';
import { GithubSection } from './GithubSection';

interface GithubSectionLoaderProps {
  handle: string;
  locale: Locale;
}

export async function GithubSectionLoader({
  handle,
  locale,
}: GithubSectionLoaderProps) {
  const activity = await getGithubActivity(handle);
  if (!activity) return null;
  return <GithubSection activity={activity} locale={locale} />;
}
