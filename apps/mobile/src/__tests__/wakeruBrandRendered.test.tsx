import React from 'react';
import { Image, ImageBackground, Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import AppLogo from '../components/common/AppLogo';
import SharedAppLogo from '../shared/components/AppLogo';
import { WakeruLogo } from '../components/ui/WakeruLogo';
import {
  imageMap,
  isCuratedWallpaper,
  resolveWallpaperSource,
  wallpaperLabel,
  WAKERU_MOUNTAIN_NIGHT,
} from '../theme/wallpapers';

jest.mock('../../assets/brand/wakeru-mark.png', () => 101);
jest.mock('../../assets/brand/wakeru-mountain-night.jpg', () => 202);

it('renders the supplied mark from both logo import paths and onboarding brand lockup', () => {
  expect(SharedAppLogo).toBe(AppLogo);
  const plain = render(<AppLogo size={48} />);
  expect(plain.UNSAFE_getByType(Image).props.source).toBe(101);
  plain.unmount();
  const lockup = render(<WakeruLogo size={42} />);
  expect(lockup.UNSAFE_getByType(Image).props.source).toBe(101);
  expect(screen.getByText('Wakeru')).toBeTruthy();
  lockup.rerender(<WakeruLogo size={42} showText={false} />);
  expect(screen.queryByText('Wakeru')).toBeNull();
});

it('resolves the stable opt-in wallpaper as a local bundled source while retaining remote and custom choices', () => {
  expect(WAKERU_MOUNTAIN_NIGHT).toBe('wakeru-mountain-night');
  expect(wallpaperLabel(WAKERU_MOUNTAIN_NIGHT)).toBe('Wakeru Mountain Night');
  expect(isCuratedWallpaper(WAKERU_MOUNTAIN_NIGHT)).toBe(true);
  expect(resolveWallpaperSource(WAKERU_MOUNTAIN_NIGHT)).toBe(202);
  expect(imageMap[WAKERU_MOUNTAIN_NIGHT]).toBe(202);
  expect(resolveWallpaperSource('cover_1')).toEqual({
    uri: 'https://i.pinimg.com/1200x/9e/f5/5f/9ef55f04aeae4fedfb720cc428659782.jpg',
  });
  expect(resolveWallpaperSource('https://example.test/custom.jpg')).toEqual({
    uri: 'https://example.test/custom.jpg',
  });
  expect(resolveWallpaperSource(null)).toBeNull();
  expect(isCuratedWallpaper('constructor')).toBe(false);
  expect(resolveWallpaperSource('constructor')).toEqual({ uri: 'constructor' });
});

const mockValues = new Map<string, string>();
const mockUpdatePreferences = jest.fn().mockResolvedValue({});
jest.mock('../utils/storage', () => ({
  storage: {
    getString: (key: string) => mockValues.get(key),
    getNumber: () => undefined,
    getBoolean: () => undefined,
    setString: (key: string, value: string) => mockValues.set(key, value),
    delete: (key: string) => mockValues.delete(key),
  },
}));
jest.mock('../services/api', () => ({
  authApi: {
    updatePreferences: (...args: unknown[]) => mockUpdatePreferences(...args),
  },
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: { background: '#FFFFFF' }, isDark: false }),
}));
jest.mock('@tripsplit/design-system', () => ({
  ...jest.requireActual('@tripsplit/design-system'),
  useShellMode: () => 'traveler',
}));
jest.mock(
  'expo-video',
  () => ({ useVideoPlayer: () => null, VideoView: () => null }),
  { virtual: true },
);
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: () => null,
  Circle: () => null,
  Path: () => null,
}));

it('keeps existing defaults and renders the local wallpaper only after the saved choice is selected', () => {
  jest.useFakeTimers();
  const { useThemeStore, cancelThemePreferenceSync } =
    require('../state/theme.store') as typeof import('../state/theme.store');
  const { GlobalBackground } =
    require('../components/ui/GlobalBackground') as typeof import('../components/ui/GlobalBackground');
  try {
    expect(useThemeStore.getState().backgroundImage).toBe('cover_1');
    expect(useThemeStore.getState().backgroundType).toBe('color');
    const view = render(
      <GlobalBackground>
        <Text>Traveler workspace</Text>
      </GlobalBackground>,
    );
    expect(view.UNSAFE_queryByType(ImageBackground)).toBeNull();
    act(() => {
      useThemeStore.getState().setBackgroundType('image');
      useThemeStore.getState().setBackgroundImage(WAKERU_MOUNTAIN_NIGHT);
    });
    expect(view.UNSAFE_getByType(ImageBackground).props.source).toBe(202);
    expect(mockValues.get('backgroundImage')).toBe(WAKERU_MOUNTAIN_NIGHT);
    act(() => {
      jest.advanceTimersByTime(1600);
    });
    expect(mockUpdatePreferences).toHaveBeenCalledWith(
      expect.objectContaining({
        appearance: expect.objectContaining({
          backgroundImage: WAKERU_MOUNTAIN_NIGHT,
        }),
      }),
    );
    view.rerender(
      <GlobalBackground disableWallpaper>
        <Text>Business workspace</Text>
      </GlobalBackground>,
    );
    expect(view.UNSAFE_queryByType(ImageBackground)).toBeNull();
    expect(mockValues.get('backgroundImage')).toBe(WAKERU_MOUNTAIN_NIGHT);
    view.unmount();
  } finally {
    cancelThemePreferenceSync();
    jest.useRealTimers();
  }
});
