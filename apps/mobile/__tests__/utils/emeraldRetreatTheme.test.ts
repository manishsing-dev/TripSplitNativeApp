import { themePresets as sharedPresets } from '@tripsplit/design-system';
import { themeMeta, themePresets } from '../../src/theme/presets';

const mockValues = new Map<string, string>();
const mockUpdatePreferences = jest.fn().mockResolvedValue({});
jest.mock('../../src/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockValues.get(key),
    getNumber: () => undefined,
    getBoolean: () => undefined,
    setString: (key: string, value: string) => mockValues.set(key, value),
    delete: (key: string) => mockValues.delete(key),
  },
}));
jest.mock('../../src/services/api', () => ({
  authApi: {
    updatePreferences: (...args: unknown[]) => mockUpdatePreferences(...args),
  },
}));

const { cancelThemePreferenceSync, useThemeStore } =
  require('../../src/state/theme.store') as typeof import('../../src/state/theme.store');

function luminance(hex: string) {
  const values = [1, 3, 5]
    .map(n => Number.parseInt(hex.slice(n, n + 2), 16) / 255)
    .map(n => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
}

function contrast(a: string, b: string) {
  const values = [a, b].map(luminance);
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}

describe('Optional Emerald Retreat', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockUpdatePreferences.mockClear();
  });
  afterEach(() => {
    cancelThemePreferenceSync();
    jest.useRealTimers();
  });
  it.each([
    ['retreat', 'light', '#F4F1E7', '#24513A', '#785820'],
    ['retreat-dark', 'dark', '#132A21', '#B6D1A8', '#D8BD7F'],
  ] as const)(
    'uses one actual native palette and round-trips the selected %s ID',
    (id, mode, bg, primary, gold) => {
      const theme = themePresets[id];
      expect(theme).toBe(sharedPresets[id]);
      expect(themeMeta[id].isDark).toBe(mode === 'dark');
      expect(theme.colors.background).toBe(bg);
      expect(theme.colors.primary).toBe(primary);
      expect(theme.colors.accent).toBe(primary);
      expect(theme.colors.secondary).toBe(gold);
      expect(theme.colors.card).toBe(theme.colors.surface);
      expect(theme.colors.fontColor).toBe(theme.colors.textPrimary);
      for (const surface of [
        theme.colors.background,
        theme.colors.surface,
        theme.colors.surfaceMuted,
        theme.colors.surfaceElevated,
      ]) {
        for (const text of [
          theme.colors.textPrimary,
          theme.colors.textSecondary,
          theme.colors.textTertiary,
          theme.colors.textLink,
        ]) {
          expect(contrast(surface, text)).toBeGreaterThanOrEqual(4.5);
        }
      }
      for (const control of [
        theme.colors.primary,
        theme.colors.primaryLight,
        theme.colors.primaryDark,
      ]) {
        expect(contrast(control, theme.colors.accentOn)).toBeGreaterThanOrEqual(
          4.5,
        );
      }
      useThemeStore.getState().setPreset(id);
      expect(useThemeStore.getState().mode).toBe(mode);
      expect(useThemeStore.getState().theme.colors.primary).toBe(primary);
      expect(mockValues.get('themePreset')).toBe(id);
      jest.advanceTimersByTime(1600);
      expect(mockUpdatePreferences).toHaveBeenCalledWith(
        expect.objectContaining({
          theme: mode,
          appearance: expect.objectContaining({ themePreset: id }),
        }),
      );
      useThemeStore.getState().hydrateFromBackend({ themePreset: id }, mode);
      expect(useThemeStore.getState().preset).toBe(id);
      expect(useThemeStore.getState().theme.colors.background).toBe(bg);
    },
  );
});
