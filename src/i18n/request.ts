import * as rootParams from 'next/root-params';
import { notFound } from 'next/navigation';
import { getRequestConfig } from 'next-intl/server';
import { isLocale } from './locales';

const messageLoaders = {
  en: () => import('../../messages/en.json'),
  da: () => import('../../messages/da.json'),
} as const;

export default getRequestConfig(async ({ requestLocale }) => {
  const paramValue = await rootParams.locale();
  const candidate = isLocale(paramValue) ? paramValue : await requestLocale;
  if (!isLocale(candidate)) notFound();
  const locale = candidate;
  return {
    locale,
    messages: (await messageLoaders[locale]()).default,
  };
});
