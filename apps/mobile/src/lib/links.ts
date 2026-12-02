import Constants from 'expo-constants';
import { Linking } from 'react-native';

/** Public pages, hosted from `site/` on Cloudflare Pages. */
export const SITE_URL = 'https://estimator.kanovaaisolutions.com';
export const PRIVACY_URL = `${SITE_URL}/privacy`;
export const TERMS_URL = `${SITE_URL}/terms`;
export const SUPPORT_EMAIL = 'support@kanovaaisolutions.com';

/** Display name from the app config: "Kanova Estimator", or "Clean Quotes" in the classic build (see app.config.js). */
export const APP_NAME = Constants.expoConfig?.name ?? 'Kanova Estimator';

/** The classic build shows no Kanova web addresses. */
export const SHOW_LEGAL_LINKS = Constants.expoConfig?.extra?.variant !== 'classic';

export function openLink(url: string): void {
  void Linking.openURL(url).catch(() => undefined);
}
