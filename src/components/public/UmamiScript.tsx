import Script from 'next/script';
import { getUmamiScriptConfig } from '../../services/umami';

export default function UmamiScript() {
  const config = getUmamiScriptConfig();
  if (!config) return null;
  return (
    <Script
      src={config.scriptUrl}
      data-website-id={config.websiteId}
      strategy="afterInteractive"
    />
  );
}
