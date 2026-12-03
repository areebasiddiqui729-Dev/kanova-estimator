import Constants from 'expo-constants';
import { Linking } from 'react-native';

/** Public pages, hosted from `site/` on Cloudflare Pages. */
export const SITE_URL = 'https://estimator.kanovaaisolutions.com';
export const PRIVACY_URL = `${SITE_URL}/privacy`;
export const TERMS_URL = `${SITE_URL}/terms`;
export const SUPPORT_EMAIL = 'support@kanovaaisolutions.com';

/** Display name from the app config. */
export const APP_NAME = Constants.expoConfig?.name ?? 'Kanova Estimator';

/** Show the privacy and terms links. */
export const SHOW_LEGAL_LINKS = true;

export function openLink(url: string): void {
  void Linking.openURL(url).catch(() => undefined);
}
