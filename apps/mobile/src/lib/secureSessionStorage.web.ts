// Web version of secureSessionStorage.ts. Browsers have no keystore (expo-secure-store is phone-only), so
// the Supabase session is kept in localStorage — the same place supabase-js stores it by default on the web.

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // e.g. storage blocked by the browser
  }
}

export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    return storage()?.getItem(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    storage()?.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    storage()?.removeItem(key);
  },
};
