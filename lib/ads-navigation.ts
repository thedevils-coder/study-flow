export const ELIGIBLE_NAVIGATION_PATHS = [
  '/',
  '/plan',
  '/focus',
  '/progress',
  '/profile',
  '/leo',
  '/ai-meter',
  '/goals',
  '/schedule-maker',
  '/achievements',
  '/ai-history',
  '/focus-history',
] as const;

const ELIGIBLE = new Set<string>(ELIGIBLE_NAVIGATION_PATHS);

export function normalizeNavigationPath(path: string | null | undefined) {
  let value = String(path ?? '').split('?')[0].split('#')[0].trim();
  if (!value) return '/';
  value = value.replace(/^\/\(tabs\)/, '') || '/';
  if (value === '/index') return '/';
  if (value.length > 1 && value.endsWith('/')) value = value.slice(0, -1);
  return value.startsWith('/') ? value : `/${value}`;
}

export function isEligibleNavigationPath(path: string | null | undefined) {
  return ELIGIBLE.has(normalizeNavigationPath(path));
}

export function isStackBackNavigation(previousPath: string | null | undefined, nextPath: string | null | undefined) {
  const previous = normalizeNavigationPath(previousPath);
  const next = normalizeNavigationPath(nextPath);
  if (!previousPath) return false;
  if (previous === next) return true;
  return previous.startsWith(`${next}/`);
}
