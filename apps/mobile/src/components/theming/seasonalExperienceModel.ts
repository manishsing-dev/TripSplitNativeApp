export const SEASONAL_SCENES = [
  'snowfall',
  'ice-skating',
  'camping',
  'fishing',
  'resting',
] as const;
export type SeasonalScene = (typeof SEASONAL_SCENES)[number];
function obj(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
export function readSeasonalScene(
  response: unknown,
  now = Date.now(),
): { scene: SeasonalScene; endsAt: number | null } | null {
  const root = obj(response);
  const theme = obj(obj(root?.data)?.theme);
  if (
    root?.success !== true ||
    !theme ||
    !['both', 'dashboard'].includes(String(theme.targetSurface)) ||
    (theme.status !== undefined && theme.status !== 'active')
  )
    return null;
  if (theme.presetKey !== 'default' && theme.presetKey !== 'christmas')
    return null;
  const from = theme.startsAt;
  const to = theme.endsAt;
  if (
    from !== null &&
    (typeof from !== 'string' ||
      !Number.isFinite(Date.parse(from)) ||
      Date.parse(from) > now)
  )
    return null;
  if (
    to !== null &&
    (typeof to !== 'string' ||
      !Number.isFinite(Date.parse(to)) ||
      Date.parse(to) <= now)
  )
    return null;
  const scene = SEASONAL_SCENES.find(
    item => item === obj(theme.decorations)?.scene,
  );
  return scene
    ? { scene, endsAt: typeof to === 'string' ? Date.parse(to) : null }
    : null;
}

/** The shared account preference, not a local setting inherited across logins. */
export function readSeasonalPreference(response: unknown): boolean | null {
  const root = obj(response);
  const data = obj(root?.data);
  const appearance = obj((obj(data?.preferences) ?? data)?.appearance);
  if (root?.success !== true || !appearance) return null;
  return appearance.seasonalThemesEnabled === undefined
    ? true
    : typeof appearance.seasonalThemesEnabled === 'boolean'
      ? appearance.seasonalThemesEnabled
      : null;
}
