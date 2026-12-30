import { create } from 'zustand';
import { Appearance, Platform } from 'react-native';
import { storage } from '../utils/storage';
import {
  ThemePreset,
  themePresets,
  themeMeta,
  darkForestTheme,
  darkAuroraTheme,
} from '../theme/presets';
import {
  lightTheme,
  Theme,
  FontPreset,
  fontFamilies,
  buildFontFamilyTokens,
} from '../theme';
import { authApi } from '../services/api';

type ThemeMode = 'light' | 'dark' | 'system';
type BackgroundType = 'color' | 'image' | 'video';
export type CardStyle = 'solid' | 'glass' | 'soft' | 'outlined';
export type CardSurfaceStyle = CardStyle;
function isCardStyle(value: unknown): value is CardStyle {
  return (
    value === 'solid' ||
    value === 'glass' ||
    value === 'soft' ||
    value === 'outlined'
  );
}
function readStoredCardStyle(): CardStyle {
  const canonical = storage.getString('cardSurfaceStyle');
  const legacy = storage.getString('cardStyle');
  return isCardStyle(canonical)
    ? canonical
    : isCardStyle(legacy)
      ? legacy
      : 'solid';
}

export type ImagePosition = { x: number; y: number; scale: number };
export interface BackgroundPatternPreference {
  enabled: boolean;
  style: 'geometric-orbit';
}

interface ThemeStore {
  mode: ThemeMode;
  preset: ThemePreset;
  isDark: boolean;
  theme: Theme;
  fontPreset: FontPreset;
  cardStyle: CardStyle;
  backgroundType: BackgroundType;
  backgroundColor: string | null;
  fontColor: string | null;
  backgroundImage: string | null;
  backgroundVideo: string | null;
  backgroundBlur: number;
  backgroundImagePosition: ImagePosition;
  backgroundPattern: BackgroundPatternPreference;

  setMode: (mode: ThemeMode) => void;
  setPreset: (preset: ThemePreset) => void;
  setFontPreset: (font: FontPreset) => void;
  setCardStyle: (style: CardStyle) => void;
  toggleTheme: () => void;
  syncWithSystem: () => void;
  cyclePreset: () => void;
  setBackgroundType: (type: BackgroundType) => void;
  setBackgroundColor: (color: string | null) => void;
  setFontColor: (color: string | null) => void;
  setBackgroundImage: (image: string | null) => void;
  setBackgroundVideo: (video: string | null) => void;
  setBackgroundBlur: (blur: number) => void;
  setBackgroundImagePosition: (position: ImagePosition) => void;
  setBackgroundPatternEnabled: (enabled: boolean) => void;
  resetToDefaults: () => void;
  rehydrateFromStorage: () => void;
  hydrateFromBackend: (appearance?: any, themeMode?: ThemeMode) => void;
}

const PRESETS: ThemePreset[] = [
  'obsidian',
  'emerald',
  'amethyst',
  'titanium',
  'retreat',
  'retreat-dark',
  'midnight',
  'aurora',
  'ocean',
  'sunset',
  'forest',
  'gold',
  'rose',
  'monochrome',
  'light',
  'dark',
];

function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return Appearance.getColorScheme() === 'dark';
}

function getLuminance(hex: string): number {
  if (!hex || typeof hex !== 'string') return 0;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function isSafeFontColor(
  fontHex: string,
  isDarkSurface: boolean,
): boolean {
  const lum = getLuminance(fontHex);
  // High contrast safety: in dark mode, font must have luminance >= 0.45.
  // In light mode, font must have luminance <= 0.50.
  return isDarkSurface ? lum >= 0.45 : lum <= 0.5;
}

function resolveTheme(
  mode: ThemeMode,
  preset: ThemePreset,
  fontColor?: string | null,
  fontPreset: FontPreset = 'system',
): Theme {
  const isDark = resolveIsDark(mode);
  let base: Theme;
  if (preset === 'forest' && isDark) {
    base = darkForestTheme;
  } else if (preset === 'aurora' && isDark) {
    base = darkAuroraTheme;
  } else if (!['light', 'dark'].includes(preset)) {
    base =
      themePresets[preset] || (isDark ? themePresets.dark : themePresets.light);
  } else if (isDark) {
    base = themePresets.dark;
  } else {
    base = themePresets.light;
  }

  const resolvedFontTokens = buildFontFamilyTokens(fontPreset);

  base = {
    ...base,
    typography: {
      ...base.typography,
      fontFamily: resolvedFontTokens,
    },
  };

  const isDarkSurface = (base as any).isDark ?? isDark;
  if (fontColor && isSafeFontColor(fontColor, isDarkSurface)) {
    return {
      ...base,
      colors: {
        ...base.colors,
        fontColor,
        textPrimary: fontColor,
      },
    };
  }
  return base;
}

// Load initial values from storage or set defaults
const storedMode = (storage.getString('themeMode') as ThemeMode) || 'system';
const storedPreset =
  (storage.getString('themePreset') as ThemePreset) ||
  (resolveIsDark(storedMode) ? 'dark' : 'light');
const storedFontPreset =
  (storage.getString('fontPreset') as FontPreset) || 'system';
const storedCardStyle = readStoredCardStyle();
const storedBackgroundType =
  (storage.getString('backgroundType') as BackgroundType) || 'color';
const storedBackgroundColor = storage.getString('backgroundColor') || null;
let storedFontColor = storage.getString('fontColor') || null;

// Self-heal clashing stored font colors (e.g. #000000 on dark theme)
if (
  storedFontColor &&
  !isSafeFontColor(storedFontColor, resolveIsDark(storedMode))
) {
  storage.delete('fontColor');
  storedFontColor = null;
}
const storedBackgroundImage = storage.getString('backgroundImage') || 'cover_1';
const storedBackgroundVideo = storage.getString('backgroundVideo') || null;
const storedBackgroundBlur = storage.getNumber('backgroundBlur') ?? 50; // Default blur (50%)
const storedBackgroundPatternEnabled =
  storage.getBoolean('backgroundPatternEnabled') ?? false;
let storedBackgroundImagePosition: ImagePosition = { x: 0, y: 0, scale: 1 };
try {
  const parsed = storage.getString('backgroundImagePosition');
  if (parsed) storedBackgroundImagePosition = JSON.parse(parsed);
} catch (e) {}

let syncTimeout: ReturnType<typeof setTimeout> | null = null;
export const cancelThemePreferenceSync = () => {
  if (syncTimeout) {
    clearTimeout(syncTimeout);
    syncTimeout = null;
  }
};
const syncWithBackend = (state: ThemeStore) => {
  cancelThemePreferenceSync();
  syncTimeout = setTimeout(async () => {
    try {
      await authApi.updatePreferences({
        theme: state.mode,
        appearance: {
          themePreset: state.preset,
          fontPreset: state.fontPreset,
          cardStyle: state.cardStyle,
          cardSurfaceStyle: state.cardStyle,
          backgroundType: state.backgroundType,
          backgroundColor: state.backgroundColor,
          fontColor: state.fontColor,
          backgroundImage: state.backgroundImage,
          backgroundVideo: state.backgroundVideo,
          backgroundBlur: state.backgroundBlur,
          backgroundImagePosition: state.backgroundImagePosition,
          backgroundPattern: state.backgroundPattern,
        },
      });
    } catch (e) {
      console.error('Failed to sync appearance preferences', e);
    }
  }, 1500);
};

export const useThemeStore = create<ThemeStore>((set, get) => ({
  mode: storedMode,
  preset: storedPreset,
  fontPreset: storedFontPreset,
  cardStyle: storedCardStyle,
  isDark: resolveIsDark(storedMode),
  theme: resolveTheme(
    storedMode,
    storedPreset,
    storedFontColor,
    storedFontPreset,
  ),
  backgroundType: storedBackgroundType,
  backgroundColor: storedBackgroundColor,
  fontColor: storedFontColor,
  backgroundImage: storedBackgroundImage,
  backgroundVideo: storedBackgroundVideo,
  backgroundBlur: storedBackgroundBlur,
  backgroundImagePosition: storedBackgroundImagePosition,
  backgroundPattern: {
    enabled: storedBackgroundPatternEnabled,
    style: 'geometric-orbit',
  },

  setMode: (mode: ThemeMode) => {
    storage.setString('themeMode', mode);
    const isDark = resolveIsDark(mode);
    const newPreset: ThemePreset = isDark ? 'dark' : 'light';
    storage.setString('themePreset', newPreset);
    storage.delete('fontColor');
    set({
      mode,
      preset: newPreset,
      isDark,
      fontColor: null,
      theme: resolveTheme(mode, newPreset, null, get().fontPreset),
    });
    syncWithBackend(get());
  },

  setCardStyle: (cardStyle: CardStyle) => {
    storage.setString('cardStyle', cardStyle);
    storage.setString('cardSurfaceStyle', cardStyle);
    set({ cardStyle });
    syncWithBackend(get());
  },

  setPreset: (preset: ThemePreset) => {
    storage.setString('themePreset', preset);
    const meta = themeMeta[preset];
    const isDarkPreset = meta ? meta.isDark : true;
    const newMode: ThemeMode = isDarkPreset ? 'dark' : 'light';
    storage.setString('themeMode', newMode);
    storage.delete('fontColor');
    set({
      preset,
      mode: newMode,
      isDark: isDarkPreset,
      fontColor: null,
      theme: resolveTheme(newMode, preset, null, get().fontPreset),
    });
    syncWithBackend(get());
  },

  setFontPreset: (fontPreset: FontPreset) => {
    storage.setString('fontPreset', fontPreset);
    const { mode, preset, fontColor } = get();
    set({
      fontPreset,
      theme: resolveTheme(mode, preset, fontColor, fontPreset),
    });
    syncWithBackend(get());
  },

  toggleTheme: () => {
    const { isDark, preset, fontColor, fontPreset } = get();
    if (!['light', 'dark'].includes(preset)) {
      const newMode: ThemeMode = isDark ? 'light' : 'dark';
      storage.setString('themeMode', newMode);
      storage.setString('themePreset', newMode);
      set({
        mode: newMode,
        preset: newMode,
        isDark: !isDark,
        theme: resolveTheme(newMode, newMode, fontColor, fontPreset),
      });
      syncWithBackend(get());
    } else {
      const newPreset: ThemePreset = isDark ? 'light' : 'dark';
      storage.setString('themePreset', newPreset);
      storage.setString('themeMode', newPreset);
      set({
        mode: newPreset,
        preset: newPreset,
        isDark: !isDark,
        theme: resolveTheme(newPreset, newPreset, fontColor, fontPreset),
      });
      syncWithBackend(get());
    }
  },

  syncWithSystem: () => {
    const { mode, preset, fontColor, fontPreset } = get();
    if (mode === 'system' && ['light', 'dark'].includes(preset)) {
      set({
        isDark: Appearance.getColorScheme() === 'dark',
        theme: resolveTheme('system', preset, fontColor, fontPreset),
      });
    }
  },

  cyclePreset: () => {
    const { preset } = get();
    const idx = PRESETS.indexOf(preset);
    const next = PRESETS[(idx + 1) % PRESETS.length];
    get().setPreset(next);
  },

  setBackgroundType: (type: BackgroundType) => {
    storage.setString('backgroundType', type);
    set({ backgroundType: type });
    syncWithBackend(get());
  },

  setBackgroundColor: (color: string | null) => {
    if (color) {
      storage.setString('backgroundColor', color);
    } else {
      storage.delete('backgroundColor');
    }
    set({ backgroundColor: color });
    syncWithBackend(get());
  },

  setFontColor: (color: string | null) => {
    if (color) {
      storage.setString('fontColor', color);
    } else {
      storage.delete('fontColor');
    }
    const { mode, preset, fontPreset } = get();
    set({
      fontColor: color,
      theme: resolveTheme(mode, preset, color, fontPreset),
    });
    syncWithBackend(get());
  },

  setBackgroundImage: (image: string | null) => {
    if (image) {
      storage.setString('backgroundImage', image);
    } else {
      storage.delete('backgroundImage');
    }
    set({ backgroundImage: image });
    syncWithBackend(get());
  },

  setBackgroundVideo: (video: string | null) => {
    if (video) {
      storage.setString('backgroundVideo', video);
    } else {
      storage.delete('backgroundVideo');
    }
    set({ backgroundVideo: video });
    syncWithBackend(get());
  },

  setBackgroundBlur: (blur: number) => {
    storage.setNumber('backgroundBlur', blur);
    set({ backgroundBlur: blur });
    syncWithBackend(get());
  },

  setBackgroundImagePosition: (position: ImagePosition) => {
    storage.setString('backgroundImagePosition', JSON.stringify(position));
    set({ backgroundImagePosition: position });
    syncWithBackend(get());
  },

  setBackgroundPatternEnabled: (enabled: boolean) => {
    storage.setBoolean('backgroundPatternEnabled', enabled);
    set({
      backgroundPattern: {
        enabled: Boolean(enabled),
        style: 'geometric-orbit',
      },
    });
    syncWithBackend(get());
  },

  resetToDefaults: () => {
    cancelThemePreferenceSync();
    storage.delete('themePreset');
    storage.delete('themeMode');
    storage.delete('fontColor');
    storage.delete('fontPreset');
    storage.delete('cardStyle');
    storage.delete('cardSurfaceStyle');
    storage.delete('backgroundColor');
    storage.delete('backgroundImage');
    storage.delete('backgroundVideo');
    storage.delete('backgroundBlur');
    storage.delete('backgroundImagePosition');
    storage.setBoolean('backgroundPatternEnabled', false);

    const defaultMode: ThemeMode = 'system';
    const defaultPreset: ThemePreset = resolveIsDark(defaultMode)
      ? 'dark'
      : 'light';
    const defaultFont: FontPreset = 'system';
    const defaultCard: CardStyle = 'solid';

    storage.setString('themeMode', defaultMode);
    storage.setString('themePreset', defaultPreset);
    storage.setString('fontPreset', defaultFont);
    storage.setString('cardStyle', defaultCard);
    storage.setString('cardSurfaceStyle', defaultCard);
    storage.setString('backgroundType', 'color');

    set({
      mode: defaultMode,
      preset: defaultPreset,
      fontPreset: defaultFont,
      cardStyle: defaultCard,
      fontColor: null,
      backgroundColor: null,
      backgroundImage: 'cover_1',
      backgroundVideo: null,
      backgroundBlur: 50,
      backgroundType: 'color',
      backgroundImagePosition: { x: 0, y: 0, scale: 1 },
      backgroundPattern: { enabled: false, style: 'geometric-orbit' },
      isDark: resolveIsDark(defaultMode),
      theme: resolveTheme(defaultMode, defaultPreset, null, defaultFont),
    });
    syncWithBackend(get());
  },

  rehydrateFromStorage: () => {
    const storedMode =
      (storage.getString('themeMode') as ThemeMode) || 'system';
    const storedPreset =
      (storage.getString('themePreset') as ThemePreset) ||
      (resolveIsDark(storedMode) ? 'dark' : 'light');
    const storedFontPreset =
      (storage.getString('fontPreset') as FontPreset) || 'system';
    const storedCardStyle = readStoredCardStyle();
    const storedBackgroundType =
      (storage.getString('backgroundType') as BackgroundType) || 'color';
    const storedBackgroundColor = storage.getString('backgroundColor') || null;
    let storedFontColor = storage.getString('fontColor') || null;
    const isDark = resolveIsDark(storedMode);

    if (storedFontColor && !isSafeFontColor(storedFontColor, isDark)) {
      storage.delete('fontColor');
      storedFontColor = null;
    }

    const storedBackgroundImage =
      storage.getString('backgroundImage') || 'cover_1';
    const storedBackgroundVideo = storage.getString('backgroundVideo') || null;
    const storedBackgroundBlur = storage.getNumber('backgroundBlur') ?? 50;
    let storedBackgroundImagePosition: ImagePosition = {
      x: 0,
      y: 0,
      scale: 1,
    };
    try {
      const parsed = storage.getString('backgroundImagePosition');
      if (parsed) storedBackgroundImagePosition = JSON.parse(parsed);
    } catch (e) {}

    const theme = resolveTheme(
      storedMode,
      storedPreset,
      storedFontColor,
      storedFontPreset,
    );

    set({
      mode: storedMode,
      preset: storedPreset,
      fontPreset: storedFontPreset,
      cardStyle: storedCardStyle,
      backgroundType: storedBackgroundType,
      backgroundColor: storedBackgroundColor,
      fontColor: storedFontColor,
      backgroundImage: storedBackgroundImage,
      backgroundVideo: storedBackgroundVideo,
      backgroundBlur: storedBackgroundBlur,
      backgroundImagePosition: storedBackgroundImagePosition,
      backgroundPattern: {
        enabled: storage.getBoolean('backgroundPatternEnabled') ?? false,
        style: 'geometric-orbit',
      },
      isDark,
      theme,
    });
  },

  hydrateFromBackend: (appearance?: any, themeMode?: ThemeMode) => {
    let hasUpdates = false;
    const updates: Partial<ThemeStore> = {};

    let currentMode = get().mode;
    let currentPreset = get().preset;
    let currentFontPreset = get().fontPreset;

    if (themeMode && ['light', 'dark', 'system'].includes(themeMode)) {
      updates.mode = themeMode;
      currentMode = themeMode;
      storage.setString('themeMode', themeMode);
      const isDark = resolveIsDark(themeMode);
      updates.isDark = isDark;
      hasUpdates = true;
    }

    if (appearance) {
      if (appearance.themePreset !== undefined) {
        updates.preset = appearance.themePreset;
        currentPreset = appearance.themePreset;
        storage.setString('themePreset', appearance.themePreset);
        hasUpdates = true;
      }
      if (appearance.fontPreset !== undefined) {
        updates.fontPreset = appearance.fontPreset;
        currentFontPreset = appearance.fontPreset;
        storage.setString('fontPreset', appearance.fontPreset);
        hasUpdates = true;
      }
      const resolvedCardStyle = isCardStyle(appearance.cardSurfaceStyle)
        ? appearance.cardSurfaceStyle
        : appearance.cardStyle;
      if (isCardStyle(resolvedCardStyle)) {
        updates.cardStyle = resolvedCardStyle;
        storage.setString('cardStyle', resolvedCardStyle);
        storage.setString('cardSurfaceStyle', resolvedCardStyle);
        hasUpdates = true;
      }
      if (appearance.backgroundType !== undefined) {
        updates.backgroundType = appearance.backgroundType;
        storage.setString('backgroundType', appearance.backgroundType);
        hasUpdates = true;
      }
      if (appearance.backgroundColor !== undefined) {
        updates.backgroundColor = appearance.backgroundColor;
        if (appearance.backgroundColor)
          storage.setString('backgroundColor', appearance.backgroundColor);
        else storage.delete('backgroundColor');
        hasUpdates = true;
      }
      if (appearance.fontColor !== undefined) {
        let safeFont = appearance.fontColor;
        if (
          safeFont &&
          !isSafeFontColor(safeFont, resolveIsDark(currentMode))
        ) {
          safeFont = null;
        }
        updates.fontColor = safeFont;
        if (safeFont) storage.setString('fontColor', safeFont);
        else storage.delete('fontColor');
        hasUpdates = true;
      }
      if (appearance.backgroundImage !== undefined) {
        updates.backgroundImage = appearance.backgroundImage;
        if (appearance.backgroundImage)
          storage.setString('backgroundImage', appearance.backgroundImage);
        else storage.delete('backgroundImage');
        hasUpdates = true;
      }
      if (appearance.backgroundVideo !== undefined) {
        updates.backgroundVideo = appearance.backgroundVideo;
        if (appearance.backgroundVideo)
          storage.setString('backgroundVideo', appearance.backgroundVideo);
        else storage.delete('backgroundVideo');
        hasUpdates = true;
      }
      if (appearance.backgroundBlur !== undefined) {
        updates.backgroundBlur = appearance.backgroundBlur;
        storage.setNumber('backgroundBlur', appearance.backgroundBlur);
        hasUpdates = true;
      }
      if (appearance.backgroundImagePosition !== undefined) {
        updates.backgroundImagePosition = appearance.backgroundImagePosition;
        storage.setString(
          'backgroundImagePosition',
          JSON.stringify(appearance.backgroundImagePosition),
        );
        hasUpdates = true;
      }
      if (appearance.backgroundPattern !== undefined) {
        const bpEnabled = Boolean(appearance.backgroundPattern?.enabled);
        updates.backgroundPattern = {
          enabled: bpEnabled,
          style: 'geometric-orbit',
        };
        storage.setBoolean('backgroundPatternEnabled', bpEnabled);
        hasUpdates = true;
      }
    }

    if (hasUpdates) {
      if (updates.mode || updates.preset || updates.fontPreset) {
        updates.theme = resolveTheme(
          currentMode,
          currentPreset,
          updates.fontColor !== undefined ? updates.fontColor : get().fontColor,
          currentFontPreset,
        );
      }
      set(updates);
    }
  },
}));

// Listen for system appearance changes
Appearance.addChangeListener(() => {
  useThemeStore.getState().syncWithSystem();
});

export default useThemeStore;
