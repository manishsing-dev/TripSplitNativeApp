import { useQuery } from '@tanstack/react-query';
import {
  trustedUpdateLink,
  trustedReleaseLink,
} from '../utils/trustedUpdateLink';
import { appReleaseApi } from '../services/api/appRelease.api';

export const LATEST_RELEASE_QUERY_KEY = ['appRelease', 'latest'];

const FALLBACK_RELEASE_PAGE = 'https://github.com/wakeru-app/releases/releases';

/**
 * Hook to retrieve the active app download configuration.
 * Single authoritative source across Hero, Download Page, and Notifications.
 */
export function useAppRelease(platform: string = 'android') {
  const query = useQuery({
    queryKey: [...LATEST_RELEASE_QUERY_KEY, platform],
    queryFn: async () => {
      try {
        const res = await appReleaseApi.getLatestRelease(platform);
        const release = res?.data;
        if (
          res.success !== true ||
          release?.platform !== platform ||
          release.isActive !== true ||
          !trustedReleaseLink(release.downloadUrl, platform)
        )
          return null;
        return release;
      } catch {
        return null;
      }
    },
    staleTime: 10 * 60 * 1000, // 10 minutes cache
    gcTime: 30 * 60 * 1000,
  });

  const release = query.data || null;

  return {
    release,
    downloadUrl:
      trustedReleaseLink(release?.downloadUrl, platform) ||
      (platform === 'android'
        ? trustedUpdateLink(FALLBACK_RELEASE_PAGE)
        : null),
    version: release?.version,
    displayLabel:
      release?.displayLabel ||
      (release
        ? `TripSplit (${release.version})`
        : platform === 'android'
          ? 'Browse Android releases (version unverified)'
          : 'Release unavailable'),
    releaseNotes: release?.releaseNotes,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}
