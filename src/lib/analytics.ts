import { inject, pageview, track } from '@vercel/analytics';
import type { Route } from '../hooks/useHashRoute';

/**
 * Vercel Web Analytics: cookieless page views plus a few anonymous counts
 * (an export happened, how many files, whether songs were merged). It never
 * sees audio, file names or times. Off on localhost, so dev, tests and forks
 * send nothing. Preview deployments report into the same project, tagged
 * "preview" by Vercel, so they don't mix with production numbers.
 */
const enabled =
  import.meta.env.PROD && typeof location !== 'undefined' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export function startAnalytics(): void {
  // The app routes by hash (#/guide), which the script's own tracking can't see:
  // page views are sent by trackPage instead.
  if (enabled) inject({ disableAutoTrack: true });
}

const ROUTE_PATHS: Record<Route, string> = {
  home: '/',
  guide: '/guide',
  capabilities: '/capabilities',
  about: '/about',
  notfound: '/404',
};

/** One page view per route change, reported as a clean path ("/guide", not "/#/guide"). */
export function trackPage(route: Route): void {
  if (!enabled) return;
  const path = ROUTE_PATHS[route];
  pageview({ route: path, path });
}

export type AnalyticsEvent =
  | { name: 'Song added'; props: { songs: number } }
  | { name: 'Song inserted'; props: { songs: number } }
  | { name: 'Export'; props: { tool: 'editor' | 'split'; files: number; songs: number; joined: boolean; spoilt: boolean; format: string } };

/** Anonymous feature counts. Values are small numbers and fixed words only. */
export function trackEvent<N extends AnalyticsEvent['name']>(name: N, props: Extract<AnalyticsEvent, { name: N }>['props']): void {
  if (enabled) track(name, props);
}
