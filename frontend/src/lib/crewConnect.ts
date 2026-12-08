import { Linking } from 'react-native';
import { supabase } from './supabase';

export const ARSHMIT_PROFILE_URL_KEY = 'arshmit_profile_url';
export const KEVIN_PROFILE_URL_KEY = 'kevin_profile_url';

export type CrewConnectUrls = {
  arshmitProfileUrl: string | null;
  kevinProfileUrl: string | null;
};

function sanitizeExternalUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

let cached: CrewConnectUrls | null = null;
let inflight: Promise<CrewConnectUrls> | null = null;

async function fetchCrewConnectUrls(): Promise<CrewConnectUrls> {
  const empty: CrewConnectUrls = { arshmitProfileUrl: null, kevinProfileUrl: null };
  try {
    const { data, error } = await supabase
      .from('app_config')
      .select('key, value')
      .in('key', [ARSHMIT_PROFILE_URL_KEY, KEVIN_PROFILE_URL_KEY]);

    if (error || !data) return empty;

    const byKey = new Map(data.map((row) => [row.key as string, row.value as string | null]));
    return {
      arshmitProfileUrl: sanitizeExternalUrl(byKey.get(ARSHMIT_PROFILE_URL_KEY)),
      kevinProfileUrl: sanitizeExternalUrl(byKey.get(KEVIN_PROFILE_URL_KEY)),
    };
  } catch {
    return empty;
  }
}

export function getCrewConnectUrls(): Promise<CrewConnectUrls> {
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    inflight = fetchCrewConnectUrls().then((urls) => {
      // Keep refetching until at least one URL is set (Expo/dev + post-dashboard updates).
      if (urls.arshmitProfileUrl ?? urls.kevinProfileUrl) {
        cached = urls;
      }
      inflight = null;
      return urls;
    });
  }
  return inflight;
}

export function connectUrlForCrewName(name: string, urls: CrewConnectUrls): string | null {
  if (name === 'Arshmit Gill') return urls.arshmitProfileUrl;
  if (name === 'Kevin Hamid') return urls.kevinProfileUrl;
  return null;
}

export function openCrewConnectUrl(url: string): void {
  const safe = sanitizeExternalUrl(url);
  if (!safe) return;
  void Linking.openURL(safe).catch(() => undefined);
}
