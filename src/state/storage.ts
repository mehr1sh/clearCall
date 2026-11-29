import { Preferences } from '@capacitor/preferences'

/**
 * Preference storage. On Android this is SharedPreferences (excluded from cloud backup);
 * on the web it is localStorage. Only user preferences are ever written here; never
 * transcripts, audio or detection results.
 */
const KEY = 'clearcall.prefs.v1'

export async function readPrefs(): Promise<unknown> {
  try {
    const { value } = await Preferences.get({ key: KEY })
    return value ? JSON.parse(value) : null
  } catch {
    return null
  }
}

export async function writePrefs(prefs: unknown) {
  try { await Preferences.set({ key: KEY, value: JSON.stringify(prefs) }) } catch { /* storage unavailable */ }
}

export async function clearPrefs() {
  try { await Preferences.remove({ key: KEY }) } catch { /* ignore */ }
}
