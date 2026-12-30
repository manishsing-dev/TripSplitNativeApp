// app/(app)/settings/appearance.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  ImageBackground,
  Platform,
  TextInput,
  useWindowDimensions,
  Pressable,
  Switch,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { useThemeStore } from '../../stores/theme.store';
import { useTheme } from '../../providers/ThemeProvider';
import { GlobalBackground } from '../../components/ui/GlobalBackground';
import { SeasonalPreferenceControl } from '../../components/theming/SeasonalPreferenceControl';
import { ImageRepositionModal } from '../../components/ui/ImageRepositionModal';
import { GlassCard } from '../../components/ui/GlassCard';
import { Card } from '../../components/ui/Card';
import { AmountText } from '../../components/ui/AmountText';
import { Chip } from '../../components/ui/Chip';
import AppIcon from '../../components/common/AppIcon';
import { haptics } from '../../utils/haptics';
import { appAlert, showConfirmDialog } from '../../utils/dialog';
import {
  fontFamilies,
  FontPreset,
  radius,
  resolveFontStyle,
  type Theme,
} from '../../theme';
import { ThemePreset, themePresets } from '../../theme/presets';
import { TripTabs } from '../../components/ui/TripTabs';

// ─── Image Repositories ──────────────────────────────────────────
const imageMap: Record<string, string> = {
  cover_1:
    'https://i.pinimg.com/1200x/9e/f5/5f/9ef55f04aeae4fedfb720cc428659782.jpg',
  cover_2:
    'https://i.pinimg.com/736x/da/d0/be/dad0be0a43fd47d48dc52b0a9b3adf3c.jpg',
  cover_3:
    'https://i.pinimg.com/736x/64/ab/11/64ab1199a3ef6815b1cd1b7b58859f5a.jpg',
  cover_4:
    'https://i.pinimg.com/736x/68/11/6b/68116be5b8fcd754b7f811625bd51223.jpg',
  cover_5:
    'https://i.pinimg.com/1200x/45/13/c2/4513c2e7cf4cbbc2577d0eb6785e1fe9.jpg',
  cover_6:
    'https://i.pinimg.com/1200x/2d/87/79/2d87790b9d4f16396c9bed95bf1343f8.jpg',
  cover_7:
    'https://i.pinimg.com/736x/39/c8/06/39c8063590b12a1e8c27f35eb6b2c7f0.jpg',
  cover_8:
    'https://i.pinimg.com/736x/01/d4/40/01d440614ae962bbe5b54da051dfc27d.jpg',
  cover_9:
    'https://i.pinimg.com/1200x/a3/02/d4/a302d4d027b7e43c2635bea8d9680607.jpg',
  cover_10:
    'https://i.pinimg.com/736x/12/7c/71/127c714a1c719f2680db43dd98e6748a.jpg',
  cover_11:
    'https://i.pinimg.com/736x/ae/ac/d9/aeacd9027fce6b19afb3e9fe9bb097c3.jpg',
  cover_12:
    'https://i.pinimg.com/736x/52/d3/54/52d35492cf45b6266e2c24fcdd5713db.jpg',
  cover_13:
    'https://i.pinimg.com/1200x/88/29/54/8829546ef2f649a4c4beb9a0bab9382d.jpg',
  cover_14:
    'https://i.pinimg.com/1200x/ae/1b/a7/ae1ba70eaaccbb87ecd9129aabc05e79.jpg',
  cover_15:
    'https://i.pinimg.com/1200x/ab/bb/c6/abbbc619d00d81b41cea7b2f17ef73e2.jpg',
  cover_16:
    'https://i.pinimg.com/736x/b3/47/5a/b3475ab7398470689b53ce400f97a1bd.jpg',
  cover_17:
    'https://i.pinimg.com/1200x/f5/96/80/f596803dc858121168946e738f531f3f.jpg',
  cover_18:
    'https://i.pinimg.com/1200x/61/4b/b1/614bb112b2b5baef1c5c4c6e6bfefb7c.jpg',
  cover_19:
    'https://i.pinimg.com/1200x/f0/f2/4e/f0f24ec832d61ecdef06a1d77c10a2be.jpg',
  cover_20:
    'https://i.pinimg.com/736x/35/c5/6f/35c56fd79802890c1f6cda755d473f44.jpg',
  cover_21:
    'https://i.pinimg.com/1200x/5c/9a/bf/5c9abf8f69767e7e67c674a4e1826f02.jpg',
  cover_22:
    'https://i.pinimg.com/1200x/90/b6/1a/90b61a2aab1a2d671d2c39119f979dd9.jpg',
  cover_23:
    'https://i.pinimg.com/1200x/d1/49/fd/d149fd4f50afd64497f7035f94b3050e.jpg',
  cover_24:
    'https://images.pexels.com/photos/38436258/pexels-photo-38436258.jpeg',
  cover_25:
    'https://images.pexels.com/photos/27429860/pexels-photo-27429860.jpeg',
  cover_26:
    'https://images.pexels.com/photos/10781049/pexels-photo-10781049.jpeg',
  cover_27:
    'https://images.pexels.com/photos/5887039/pexels-photo-5887039.jpeg',
  cover_28:
    'https://images.pexels.com/photos/34939151/pexels-photo-34939151.jpeg',
  cover_29:
    'https://images.pexels.com/photos/38247462/pexels-photo-38247462.jpeg',
  cover_80:
    'https://images.pexels.com/photos/2832081/pexels-photo-2832081.jpeg?auto=compress&cs=tinysrgb&w=1200',
};

const imageKeys = Object.keys(imageMap);

const isLightColor = (hex: string): boolean => {
  if (!hex || !hex.startsWith('#')) return false;
  const c = hex.replace('#', '');
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 175;
};

// ─── Curated Global Standard Palettes ────────────────────────────
interface PaletteItem {
  id: ThemePreset;
  label: string;
  sub: string;
  accentColor: string;
  surfaceColor: string;
  bgColor: string;
  isDark: boolean;
}

const THEME_PALETTES: PaletteItem[] = [
  // ── Dark Themes (OLED & Low Fatigue) ──────────────────────────
  {
    id: 'dark',
    label: 'AMOLED Mint',
    sub: 'Pure #000000 black with crisp emerald-mint accent',
    accentColor: '#00E0A1',
    surfaceColor: '#0B0B0C',
    bgColor: '#000000',
    isDark: true,
  },
  {
    id: 'obsidian',
    label: 'Obsidian Gold',
    sub: 'Stealth OLED black with champagne gold',
    accentColor: '#F59E0B',
    surfaceColor: '#111115',
    bgColor: '#050507',
    isDark: true,
  },
  {
    id: 'midnight',
    label: 'Midnight Indigo',
    sub: 'Modern fintech indigo on deep slate onyx',
    accentColor: '#6366F1',
    surfaceColor: '#1E293B',
    bgColor: '#0F172A',
    isDark: true,
  },
  {
    id: 'retreat-dark',
    label: 'Emerald Retreat · Night',
    sub: 'Deep evergreen, muted sage and warm gold',
    accentColor: themePresets['retreat-dark'].colors.primary,
    surfaceColor: themePresets['retreat-dark'].colors.surface,
    bgColor: themePresets['retreat-dark'].colors.background,
    isDark: true,
  },
  {
    id: 'emerald',
    label: 'Cyber Emerald',
    sub: 'Alpine shadow with luminous mint glow',
    accentColor: '#10B981',
    surfaceColor: '#0A1F17',
    bgColor: '#04120D',
    isDark: true,
  },
  {
    id: 'amethyst',
    label: 'Royal Amethyst',
    sub: 'Imperial velvet with electric violet glow',
    accentColor: '#A855F7',
    surfaceColor: '#120E22',
    bgColor: '#080612',
    isDark: true,
  },

  // ── Light Themes (Crisp & High Contrast) ──────────────────────
  {
    id: 'light',
    label: 'Clean Light',
    sub: 'Pure #FFFFFF canvas with crisp emerald accent',
    accentColor: '#00B37E',
    surfaceColor: '#FFFFFF',
    bgColor: '#FFFFFF',
    isDark: false,
  },

  // ── Light Themes (Crisp & High Contrast) ──────────────────────
  {
    id: 'titanium',
    label: 'Studio Titanium',
    sub: 'Crisp studio paper with cobalt royal accent',
    accentColor: '#2563EB',
    surfaceColor: '#FFFFFF',
    bgColor: '#F8FAFC',
    isDark: false,
  },
  {
    id: 'monochrome',
    label: 'Nordic Minimal',
    sub: 'Pure Swiss grayscale and sharp ink contrast',
    accentColor: '#18181B',
    surfaceColor: '#FFFFFF',
    bgColor: '#FAFAFA',
    isDark: false,
  },
  {
    id: 'ocean',
    label: 'Pacific Ocean',
    sub: 'Breezy marine cyan & cool porcelain',
    accentColor: '#0284C7',
    surfaceColor: '#FFFFFF',
    bgColor: '#F0F9FF',
    isDark: false,
  },
  {
    id: 'sunset',
    label: 'Sunset Horizon',
    sub: 'Warm terracotta coral & sunlit linen',
    accentColor: '#EA580C',
    surfaceColor: '#FFFFFF',
    bgColor: '#FFF7ED',
    isDark: false,
  },
  {
    id: 'retreat',
    label: 'Emerald Retreat',
    sub: 'Botanical green, sage, ivory and brushed gold',
    accentColor: themePresets['retreat'].colors.primary,
    surfaceColor: themePresets['retreat'].colors.surface,
    bgColor: themePresets['retreat'].colors.background,
    isDark: false,
  },
  {
    id: 'forest',
    label: 'Morning Sage',
    sub: 'Botanical pine sage & fresh earthy moss',
    accentColor: '#059669',
    surfaceColor: '#FFFFFF',
    bgColor: '#F0FDF4',
    isDark: false,
  },
  {
    id: 'gold',
    label: 'Royal Champagne',
    sub: 'Luxury warm amber & ivory linen',
    accentColor: '#D97706',
    surfaceColor: '#FFFFFF',
    bgColor: '#FEFCE8',
    isDark: false,
  },
  {
    id: 'rose',
    label: 'Velvet Rose',
    sub: 'Subtle blush coral & berry warmth',
    accentColor: '#E11D48',
    surfaceColor: '#FFFFFF',
    bgColor: '#FFF1F2',
    isDark: false,
  },
  {
    id: 'aurora',
    label: 'Northern Aurora',
    sub: 'Glacier mint & luminous teal breeze',
    accentColor: '#0D9488',
    surfaceColor: '#FFFFFF',
    bgColor: '#F0FDFA',
    isDark: false,
  },
  {
    id: 'light',
    label: 'Classic Light',
    sub: 'Standard clean daylight interface',
    accentColor: '#6366F1',
    surfaceColor: '#FFFFFF',
    bgColor: '#F8FAFC',
    isDark: false,
  },
];

const PRESET_SOLID_COLORS = [
  '#050507', // OLED Pitch Black
  '#09090B', // Zinc 950 Onyx
  '#0F172A', // Slate 950 Deep Midnight
  '#18181B', // Modern Carbon Graphite
  '#0B132B', // Deep Abyss Navy
  '#0A1C16', // Alpine Forest Shadow
  '#181124', // Velvet Twilight Plum
  '#FFFFFF', // Studio Pure White
  '#F8FAFC', // Slate 50 Crisp Paper
  '#F1F5F9', // Slate 100 Cool Porcelain
  '#FAF5EE', // Warm Alabaster Linen
  '#F0FDFA', // Mint Whisper
];

const CUSTOM_COLORS_STORAGE_KEY = '@app_custom_colors';

// ─── Segmented Selector ──────────────────────────────────────
function BentoSegmentControl({
  options,
  activeValue,
  onChange,
}: {
  options: { label: string; value: string; icon: string }[];
  activeValue: string;
  onChange: (val: any) => void;
}) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.segmentContainer,
        options.length > 3 && { flexWrap: 'wrap' },
        {
          backgroundColor: theme.isDark
            ? 'rgba(255,255,255,0.06)'
            : 'rgba(15,23,42,0.05)',
        },
      ]}
    >
      {options.map(opt => {
        const isActive = activeValue === opt.value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="radio"
            accessibilityLabel={opt.label}
            accessibilityState={{ checked: isActive }}
            onPress={() => {
              haptics.light();
              onChange(opt.value);
            }}
            style={[
              styles.segmentItem,
              options.length > 3 && { flexBasis: '47%', minHeight: 44 },
              isActive && [
                styles.segmentItemActive,
                {
                  backgroundColor: theme.colors.surface,
                  shadowColor: '#000',
                },
              ],
            ]}
          >
            <AppIcon
              name={opt.icon as any}
              size={15}
              color={
                isActive ? theme.colors.primary : theme.colors.textSecondary
              }
            />
            <Text
              style={[
                styles.segmentLabel,
                {
                  color: isActive
                    ? theme.colors.textPrimary
                    : theme.colors.textSecondary,
                  fontWeight: isActive ? '800' : '600',
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ─── Main Appearance Screen ──────────────────────────────────
export default function AppearanceScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const isDesktop = width >= 900;
  const stylesDynamic = useMemo(
    () => createDynamicStyles(theme, isDesktop),
    [theme, isDesktop],
  );

  const {
    backgroundType,
    backgroundImage,
    backgroundBlur,
    backgroundColor,
    backgroundImagePosition,
    mode,
    preset,
    setPreset,
    setBackgroundType,
    setBackgroundImage,
    setBackgroundBlur,
    setBackgroundColor,
    setBackgroundImagePosition,
    setMode,
    fontPreset,
    setFontPreset,
    cardStyle,
    setCardStyle,
    backgroundPattern,
    setBackgroundPatternEnabled,
    resetToDefaults,
  } = useThemeStore();

  const [activeCategory, setActiveCategory] = useState<
    'theme' | 'canvas' | 'typography'
  >('theme');
  const [showMobilePreview, setShowMobilePreview] = useState(true);
  const [isRepositionVisible, setIsRepositionVisible] = useState(false);
  const [customHex, setCustomHex] = useState(backgroundColor || '#0F172A');
  const [customColors, setCustomColors] = useState<string[]>([]);
  const [imageUrl, setImageUrl] = useState('');

  useEffect(() => {
    loadCustomColors();
  }, []);

  useEffect(() => {
    if (backgroundColor) setCustomHex(backgroundColor);
  }, [backgroundColor]);

  useEffect(() => {
    if (backgroundImage && !imageMap[backgroundImage]) {
      setImageUrl(backgroundImage);
    }
  }, [backgroundImage]);

  const loadCustomColors = async () => {
    try {
      const saved = await AsyncStorage.getItem(CUSTOM_COLORS_STORAGE_KEY);
      if (saved) setCustomColors(JSON.parse(saved));
    } catch {
      /* noop */
    }
  };

  const saveCustomColor = async (color: string) => {
    if (!/^#[0-9A-F]{6}$/i.test(color)) {
      appAlert(
        'Invalid Format',
        'Please enter a valid 6-digit hex code (e.g., #2563EB)',
      );
      return;
    }
    try {
      setBackgroundColor(color);
      const updated = [color, ...customColors.filter(c => c !== color)].slice(
        0,
        8,
      );
      setCustomColors(updated);
      await AsyncStorage.setItem(
        CUSTOM_COLORS_STORAGE_KEY,
        JSON.stringify(updated),
      );
    } catch {
      /* noop */
    }
  };

  const deleteCustomColor = async (color: string) => {
    try {
      const updated = customColors.filter(c => c !== color);
      setCustomColors(updated);
      await AsyncStorage.setItem(
        CUSTOM_COLORS_STORAGE_KEY,
        JSON.stringify(updated),
      );
      if (backgroundColor === color) {
        setBackgroundColor(PRESET_SOLID_COLORS[0]);
        setCustomHex(PRESET_SOLID_COLORS[0]);
      }
    } catch {
      /* noop */
    }
  };

  const isImageMode = backgroundType === 'image';
  const previewUri =
    isImageMode && backgroundImage
      ? imageMap[backgroundImage] || backgroundImage
      : null;

  const handleCustomImageSubmit = () => {
    if (imageUrl.trim()) {
      haptics.medium();
      setBackgroundImage(imageUrl.trim());
    }
  };

  const handleResetToDefaults = () => {
    haptics.medium();
    showConfirmDialog({
      title: 'Reset Appearance',
      message:
        'Restore interface theme, fonts, card style, and solid black/white defaults?',
      confirmLabel: 'Reset Defaults',
      destructive: true,
      onConfirm: () => {
        resetToDefaults();
        haptics.success();
      },
    });
  };

  // ─── Live Frame Mockup ──────────────────────────────────────
  const renderPreviewFrame = () => {
    const scrimColor = theme.isDark
      ? 'rgba(0, 0, 0, 0.52)'
      : 'rgba(255, 255, 255, 0.55)';

    const sampleCard = (
      <View style={styles.mockContent}>
        <Card
          variant="outlined"
          padding={16}
          style={{
            borderRadius: radius.card,
          }}
        >
          <View style={styles.mockCardHeader}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text
                style={{
                  fontSize: 10,
                  textTransform: 'uppercase',
                  letterSpacing: 1.4,
                  marginBottom: 2,
                  color: theme.colors.accent,
                  ...resolveFontStyle(fontPreset || 'system', 'label', '600'),
                }}
              >
                ACTIVE ITINERARY
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.mockCardTitle,
                  {
                    color: theme.colors.textPrimary,
                    ...resolveFontStyle(
                      fontPreset || 'system',
                      'display',
                      '700',
                    ),
                  },
                ]}
              >
                🌴 Tokyo & Kyoto
              </Text>
            </View>
            <AmountText
              amount={2450}
              currency="USD"
              polarity="positive"
              variant="heading"
            />
          </View>
          <View style={[styles.mockTagRow, { marginTop: 10 }]}>
            <Chip label="4 Travelers" tone="neutral" />
            <Chip label="Settled" tone="positive" />
          </View>
        </Card>
      </View>
    );

    return (
      <View style={[styles.phoneFrame, { borderColor: theme.colors.border }]}>
        {isImageMode && previewUri ? (
          <ImageBackground
            source={{ uri: previewUri }}
            style={styles.mockBackground}
            blurRadius={Math.round((backgroundBlur / 100) * 24)}
            resizeMode="cover"
          >
            <View
              style={[StyleSheet.absoluteFill, { backgroundColor: scrimColor }]}
            />
            <View style={styles.mockTopRow}>
              <View style={styles.mockLivePill}>
                <AppIcon name="sparkles" size={12} color="#FFFFFF" />
                <Text style={styles.mockLiveText}>Live Preview</Text>
              </View>

              <Pressable
                onPress={() => setIsRepositionVisible(true)}
                style={styles.mockRepositionBtn}
              >
                <AppIcon name="crop" size={12} color="#FFFFFF" />
                <Text style={styles.mockRepositionText}>Adjust</Text>
              </Pressable>
            </View>
            {sampleCard}
          </ImageBackground>
        ) : (
          <View
            style={[
              styles.mockBackground,
              { backgroundColor: backgroundColor || theme.colors.background },
            ]}
          >
            <View style={styles.mockTopRow}>
              <View
                style={[
                  styles.mockLivePill,
                  {
                    backgroundColor: theme.isDark
                      ? theme.colors.surfaceElevated
                      : theme.colors.surfaceMuted,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <AppIcon
                  name={backgroundType === 'video' ? 'video' : 'palette'}
                  size={12}
                  color={theme.colors.accent}
                />
                <Text
                  style={[
                    styles.mockLiveText,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {backgroundType === 'video'
                    ? 'Video Backdrop'
                    : 'Solid Canvas'}
                </Text>
              </View>
            </View>
            {sampleCard}
          </View>
        )}
      </View>
    );
  };

  // ─── Reusable Card Panel ───────────────────────────────────
  const AppearancePanel = ({
    children,
    style,
  }: {
    children: React.ReactNode;
    style?: any;
  }) => (
    <Card variant="outlined" padding={18} style={[styles.panelCard, style]}>
      {children}
    </Card>
  );

  // ─── Control Panels ─────────────────────────────────────────
  const renderControlPanels = () => (
    <View style={styles.controlsStack}>
      {/* ── Always-visible Quick Mode Switcher ── */}
      <AppearancePanel>
        <View style={styles.panelHeader}>
          <View
            style={[
              styles.panelIconAura,
              {
                backgroundColor: theme.isDark
                  ? theme.colors.surfaceElevated
                  : theme.colors.surfaceMuted,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon name="sun" size={16} color={theme.colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[styles.panelTitle, { color: theme.colors.textPrimary }]}
            >
              Interface Mode
            </Text>
            <Text
              style={[styles.panelSub, { color: theme.colors.textSecondary }]}
            >
              Light, AMOLED dark, or follow system
            </Text>
          </View>
        </View>

        <BentoSegmentControl
          activeValue={mode}
          onChange={setMode}
          options={[
            { label: 'Light', value: 'light', icon: 'sun' },
            { label: 'Dark', value: 'dark', icon: 'moon' },
            { label: 'System', value: 'system', icon: 'smartphone' },
          ]}
        />
      </AppearancePanel>

      {/* ── Top Category Tabs ── */}
      <View style={styles.categoryTabsWrap}>
        <TripTabs<'theme' | 'canvas' | 'typography'>
          tabs={[
            { id: 'theme', label: 'Themes', icon: 'sparkles' },
            { id: 'typography', label: 'Style', icon: 'type' },
            { id: 'canvas', label: 'Backdrop', icon: 'image' },
          ]}
          activeTab={activeCategory}
          onChange={tab => {
            haptics.selection();
            setActiveCategory(tab);
          }}
          variant="segmented"
          size="md"
        />
      </View>

      {/* ── TAB 1: THEME & PALETTES ── */}
      {activeCategory === 'theme' && (
        <Animated.View
          entering={FadeInDown.duration(200)}
          style={styles.categoryStack}
        >
          {/* Curated Theme Palettes */}
          <AppearancePanel>
            <View style={styles.panelHeader}>
              <View
                style={[
                  styles.panelIconAura,
                  { backgroundColor: `${theme.colors.primary}18` },
                ]}
              >
                <AppIcon
                  name="sparkles"
                  size={16}
                  color={theme.colors.primary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.panelTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Curated Theme Palettes
                </Text>
                <Text
                  style={[
                    styles.panelSub,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  Signature palettes designed for beauty and contrast
                </Text>
              </View>
            </View>

            {/* Dark Palettes Section */}
            <View style={styles.paletteSection}>
              <View style={styles.sectionHeaderRow}>
                <AppIcon name="moon" size={13} color={theme.colors.primary} />
                <Text
                  style={[
                    styles.sectionHeaderText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  DARK PALETTES (OLED & Low Fatigue)
                </Text>
              </View>

              <View style={{ gap: 8 }}>
                {THEME_PALETTES.filter(p => p.isDark).map(pal => {
                  const isSelected = preset === pal.id;
                  return (
                    <Pressable
                      key={pal.id}
                      onPress={() => {
                        haptics.selection();
                        setPreset(pal.id);
                      }}
                      style={[
                        styles.paletteCard,
                        {
                          backgroundColor: isSelected
                            ? theme.isDark
                              ? theme.colors.surfaceElevated
                              : theme.colors.surfaceMuted
                            : theme.colors.surface,
                          borderColor: isSelected
                            ? pal.accentColor
                            : theme.colors.border,
                          borderWidth: isSelected ? 2 : 1,
                        },
                      ]}
                    >
                      <View style={styles.paletteCardLeft}>
                        {/* 3-Dot Palette Swatch */}
                        <View style={styles.swatchStack}>
                          <View
                            style={[
                              styles.microSwatch,
                              {
                                backgroundColor: pal.accentColor,
                                zIndex: 3,
                              },
                            ]}
                          />
                          <View
                            style={[
                              styles.microSwatch,
                              {
                                backgroundColor: pal.surfaceColor,
                                zIndex: 2,
                                marginLeft: -6,
                              },
                            ]}
                          />
                          <View
                            style={[
                              styles.microSwatch,
                              {
                                backgroundColor: pal.bgColor,
                                zIndex: 1,
                                marginLeft: -6,
                              },
                            ]}
                          />
                        </View>

                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text
                            style={[
                              styles.paletteTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {pal.label}
                          </Text>
                          <Text
                            style={[
                              styles.paletteSub,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            {pal.sub}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.checkCircle,
                          {
                            borderColor: isSelected
                              ? pal.accentColor
                              : theme.colors.borderLight,
                            backgroundColor: isSelected
                              ? pal.accentColor
                              : 'transparent',
                          },
                        ]}
                      >
                        {isSelected && (
                          <AppIcon name="check" size={12} color="#FFFFFF" />
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Light Palettes Section */}
            <View style={[styles.paletteSection, { marginTop: 14 }]}>
              <View style={styles.sectionHeaderRow}>
                <AppIcon name="sun" size={13} color={theme.colors.primary} />
                <Text
                  style={[
                    styles.sectionHeaderText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  LIGHT PALETTES (Crisp Paper & Sunlight)
                </Text>
              </View>

              <View style={{ gap: 8 }}>
                {THEME_PALETTES.filter(p => !p.isDark).map(pal => {
                  const isSelected = preset === pal.id;
                  return (
                    <Pressable
                      key={pal.id}
                      onPress={() => {
                        haptics.selection();
                        setPreset(pal.id);
                      }}
                      style={[
                        styles.paletteCard,
                        {
                          backgroundColor: isSelected
                            ? theme.isDark
                              ? theme.colors.surfaceElevated
                              : theme.colors.surfaceMuted
                            : theme.colors.surface,
                          borderColor: isSelected
                            ? pal.accentColor
                            : theme.colors.border,
                          borderWidth: isSelected ? 2 : 1,
                        },
                      ]}
                    >
                      <View style={styles.paletteCardLeft}>
                        {/* 3-Dot Palette Swatch */}
                        <View style={styles.swatchStack}>
                          <View
                            style={[
                              styles.microSwatch,
                              {
                                backgroundColor: pal.accentColor,
                                zIndex: 3,
                              },
                            ]}
                          />
                          <View
                            style={[
                              styles.microSwatch,
                              {
                                backgroundColor: pal.surfaceColor,
                                zIndex: 2,
                                marginLeft: -6,
                              },
                            ]}
                          />
                          <View
                            style={[
                              styles.microSwatch,
                              {
                                backgroundColor: pal.bgColor,
                                zIndex: 1,
                                marginLeft: -6,
                              },
                            ]}
                          />
                        </View>

                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text
                            style={[
                              styles.paletteTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {pal.label}
                          </Text>
                          <Text
                            style={[
                              styles.paletteSub,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            {pal.sub}
                          </Text>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.checkCircle,
                          {
                            borderColor: isSelected
                              ? pal.accentColor
                              : theme.colors.borderLight,
                            backgroundColor: isSelected
                              ? pal.accentColor
                              : 'transparent',
                          },
                        ]}
                      >
                        {isSelected && (
                          <AppIcon name="check" size={12} color="#FFFFFF" />
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </AppearancePanel>
        </Animated.View>
      )}

      {/* ── TAB 2: TYPOGRAPHY & CARDS ── */}
      {activeCategory === 'typography' && (
        <Animated.View
          entering={FadeInDown.duration(200)}
          style={styles.categoryStack}
        >
          {/* Card Material Style Panel */}
          <AppearancePanel>
            <View style={styles.panelHeader}>
              <View
                style={[
                  styles.panelIconAura,
                  { backgroundColor: `${theme.colors.primary}18` },
                ]}
              >
                <AppIcon name="layers" size={16} color={theme.colors.primary} />
              </View>
              <View>
                <Text
                  style={[
                    styles.panelTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Card Surface Materials
                </Text>
                <Text
                  style={[
                    styles.panelSub,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  Choose the same four card materials as the web app
                </Text>
              </View>
            </View>

            <BentoSegmentControl
              activeValue={cardStyle}
              onChange={val => {
                haptics.selection();
                setCardStyle(val);
              }}
              options={[
                { label: 'Frosted Glass', value: 'glass', icon: 'droplet' },
                { label: 'Solid', value: 'solid', icon: 'square' },
                { label: 'Soft Tint', value: 'soft', icon: 'feather' },
                { label: 'Outlined', value: 'outlined', icon: 'square' },
              ]}
            />

            {/* Glass Blur Intensity Slider */}
            <View style={{ marginTop: 10 }}>
              <View style={styles.sliderHeaderRow}>
                <Text
                  style={[
                    styles.sliderHeaderLabel,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Glass Refraction & Blur
                </Text>
                <View
                  style={[
                    styles.percentBadge,
                    { backgroundColor: `${theme.colors.primary}18` },
                  ]}
                >
                  <Text
                    style={[
                      styles.percentBadgeText,
                      { color: theme.colors.primary },
                    ]}
                  >
                    {Math.round(backgroundBlur)}%
                  </Text>
                </View>
              </View>

              <View style={styles.sliderRow}>
                <AppIcon
                  name="eye"
                  size={15}
                  color={theme.colors.textTertiary}
                />
                <Slider
                  style={{ flex: 1 }}
                  minimumValue={0}
                  maximumValue={100}
                  step={1}
                  value={backgroundBlur}
                  onValueChange={setBackgroundBlur}
                  minimumTrackTintColor={theme.colors.primary}
                  maximumTrackTintColor={
                    theme.isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'
                  }
                  thumbTintColor={theme.colors.primary}
                />
                <AppIcon
                  name="eye-off"
                  size={15}
                  color={theme.colors.textTertiary}
                />
              </View>

              {/* Step Chips */}
              <View style={styles.blurChipsRow}>
                {[0, 25, 50, 75, 100].map(val => {
                  const isSelected = Math.abs(backgroundBlur - val) < 4;
                  return (
                    <Pressable
                      key={val}
                      onPress={() => {
                        haptics.light();
                        setBackgroundBlur(val);
                      }}
                      style={[
                        styles.blurChip,
                        {
                          backgroundColor: isSelected
                            ? `${theme.colors.primary}20`
                            : theme.isDark
                              ? 'rgba(255,255,255,0.04)'
                              : 'rgba(0,0,0,0.03)',
                          borderColor: isSelected
                            ? theme.colors.primary
                            : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.blurChipText,
                          {
                            color: isSelected
                              ? theme.colors.primary
                              : theme.colors.textSecondary,
                            fontWeight: isSelected ? '800' : '600',
                          },
                        ]}
                      >
                        {val}%
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </AppearancePanel>

          {/* Typography Studio Panel */}
          <AppearancePanel>
            <View style={styles.panelHeader}>
              <View
                style={[
                  styles.panelIconAura,
                  { backgroundColor: `${theme.colors.primary}18` },
                ]}
              >
                <AppIcon name="type" size={16} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.panelTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Typography & Font Family
                </Text>
                <Text
                  style={[
                    styles.panelSub,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  Select the primary typeface for headers and content
                </Text>
              </View>
            </View>

            <View
              style={{
                padding: 14,
                borderRadius: 14,
                backgroundColor: theme.isDark
                  ? theme.colors.surfaceElevated
                  : theme.colors.surfaceMuted,
                borderWidth: 1,
                borderColor: theme.colors.border,
                marginBottom: 12,
                gap: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 10.5,
                  textTransform: 'uppercase',
                  letterSpacing: 1.6,
                  color: theme.colors.accent,
                  ...resolveFontStyle(fontPreset || 'system', 'label', '600'),
                }}
              >
                WIDE-TRACKED KICKER ·{' '}
                {fontFamilies[fontPreset || 'system']?.label.toUpperCase()}
              </Text>
              <Text
                style={{
                  fontSize: 22,
                  lineHeight: 28,
                  color: theme.colors.textPrimary,
                  ...resolveFontStyle(fontPreset || 'system', 'display', '700'),
                }}
              >
                Kyoto Autumn Escape
              </Text>
              <Text
                style={{
                  fontSize: 13,
                  lineHeight: 19,
                  color: theme.colors.textSecondary,
                  ...resolveFontStyle(fontPreset || 'system', 'sans', '400'),
                }}
              >
                Buttons, tabs, and split ledgers stay crisp across every screen.
              </Text>
            </View>

            <View style={{ gap: 8, marginTop: 4 }}>
              {(Object.keys(fontFamilies) as FontPreset[]).map(key => {
                const font = fontFamilies[key];
                const isSelected = (fontPreset || 'system') === key;
                const displayFontStyle = resolveFontStyle(
                  key,
                  'display',
                  '700',
                );
                const sansFontStyle = resolveFontStyle(key, 'sans', '400');
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      haptics.selection();
                      setFontPreset(key);
                    }}
                    style={[
                      styles.paletteCard,
                      {
                        backgroundColor: isSelected
                          ? theme.colors.surfaceElevated
                          : theme.colors.surface,
                        borderColor: isSelected
                          ? theme.colors.accent
                          : theme.colors.border,
                        borderWidth: isSelected ? 2 : 1,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, marginRight: 12 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                        }}
                      >
                        <Text
                          style={[
                            styles.paletteTitle,
                            {
                              color: theme.colors.textPrimary,
                              ...displayFontStyle,
                            },
                          ]}
                        >
                          {font.label}
                        </Text>
                        {key === 'system' && (
                          <View
                            style={{
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              borderRadius: 6,
                              backgroundColor: `${theme.colors.primary}18`,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 9.5,
                                color: theme.colors.primary,
                                letterSpacing: 1.1,
                                textTransform: 'uppercase',
                                ...resolveFontStyle(key, 'label', '700'),
                              }}
                            >
                              DEFAULT
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text
                        style={[
                          styles.paletteSub,
                          {
                            color: theme.colors.textSecondary,
                            marginTop: 2,
                            ...sansFontStyle,
                          },
                        ]}
                      >
                        {font.preview}
                      </Text>
                      <Text
                        style={{
                          fontSize: 10.5,
                          color: theme.colors.textTertiary,
                          marginTop: 3,
                          ...sansFontStyle,
                        }}
                      >
                        {font.description}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.checkCircle,
                        {
                          borderColor: isSelected
                            ? theme.colors.primary
                            : theme.colors.borderLight,
                          backgroundColor: isSelected
                            ? theme.colors.primary
                            : 'transparent',
                        },
                      ]}
                    >
                      {isSelected && (
                        <AppIcon name="check" size={12} color="#FFFFFF" />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </AppearancePanel>
        </Animated.View>
      )}

      {/* ── TAB 3: CANVAS & WALLPAPER ── */}
      {activeCategory === 'canvas' && (
        <Animated.View
          entering={FadeInDown.duration(200)}
          style={styles.categoryStack}
        >
          {/* Background Canvas Mode */}
          <AppearancePanel>
            <View style={styles.panelHeader}>
              <View
                style={[
                  styles.panelIconAura,
                  { backgroundColor: `${theme.colors.primary}18` },
                ]}
              >
                <AppIcon name="image" size={16} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.panelTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Canvas Background (Optional)
                </Text>
                <Text
                  style={[
                    styles.panelSub,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  Pure solid #000000 / #FFFFFF is active by default — opt in to
                  scenic wallpapers below
                </Text>
              </View>
            </View>

            <BentoSegmentControl
              activeValue={backgroundType}
              onChange={setBackgroundType}
              options={[
                { label: 'Solid Color', value: 'color', icon: 'palette' },
                { label: 'Photo Wallpaper', value: 'image', icon: 'image' },
              ]}
            />

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginTop: 14,
                paddingTop: 14,
                borderTopWidth: 1,
                borderTopColor: theme.colors.borderLight,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.panelTitle,
                    { color: theme.colors.textPrimary, fontSize: 13.5 },
                  ]}
                >
                  Decorative Background Patterns
                </Text>
                <Text
                  style={[
                    styles.panelSub,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  Add subtle geometric orbital curves across your Wakeru canvas
                </Text>
              </View>
              <Switch
                value={Boolean(backgroundPattern?.enabled)}
                onValueChange={val => {
                  haptics.selection();
                  setBackgroundPatternEnabled(val);
                }}
                trackColor={{
                  false: theme.colors.borderStrong,
                  true: theme.colors.accent,
                }}
                thumbColor="#FFFFFF"
                testID="appearance-bg-pattern-switch"
              />
            </View>
            <SeasonalPreferenceControl />
          </AppearancePanel>

          {/* Photo Wallpaper Controls */}
          {isImageMode && (
            <>
              {/* Curated Wallpapers Carousel */}
              <AppearancePanel>
                <View style={styles.panelHeader}>
                  <View
                    style={[
                      styles.panelIconAura,
                      { backgroundColor: '#ECFDF5' },
                    ]}
                  >
                    <AppIcon name="image" size={16} color="#10B981" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.panelTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Curated Scenic Wallpapers
                    </Text>
                    <Text
                      style={[
                        styles.panelSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      {imageKeys.length} high-resolution travel destinations
                    </Text>
                  </View>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.galleryScroll}
                >
                  {imageKeys.map(key => {
                    const isSelected = backgroundImage === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => {
                          haptics.light();
                          setBackgroundImage(key);
                          setImageUrl('');
                        }}
                        style={[
                          styles.galleryThumb,
                          isSelected && {
                            borderColor: theme.colors.primary,
                            borderWidth: 2.5,
                          },
                        ]}
                      >
                        <Image
                          source={{ uri: imageMap[key] }}
                          style={styles.thumbImage}
                          resizeMode="cover"
                        />
                        {isSelected && (
                          <View
                            style={[
                              styles.selectedPill,
                              { backgroundColor: theme.colors.primary },
                            ]}
                          >
                            <AppIcon name="check" size={12} color="#FFFFFF" />
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </AppearancePanel>

              {/* Custom Image URL */}
              <AppearancePanel>
                <View style={styles.panelHeader}>
                  <View
                    style={[
                      styles.panelIconAura,
                      { backgroundColor: '#EFF6FF' },
                    ]}
                  >
                    <AppIcon name="link" size={16} color="#2563EB" />
                  </View>
                  <View>
                    <Text
                      style={[
                        styles.panelTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Custom Photo URL
                    </Text>
                    <Text
                      style={[
                        styles.panelSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      Load direct image link from Unsplash, Pinterest, etc.
                    </Text>
                  </View>
                </View>

                <View style={styles.urlInputRow}>
                  <TextInput
                    style={[
                      styles.textInput,
                      {
                        color: theme.colors.textPrimary,
                        backgroundColor: theme.isDark
                          ? 'rgba(255,255,255,0.04)'
                          : 'rgba(0,0,0,0.03)',
                        borderColor: theme.colors.borderLight,
                      },
                    ]}
                    value={imageUrl}
                    onChangeText={setImageUrl}
                    placeholder="https://images.unsplash.com/..."
                    placeholderTextColor={theme.colors.textTertiary}
                    autoCapitalize="none"
                    returnKeyType="done"
                    onSubmitEditing={handleCustomImageSubmit}
                  />
                  <Pressable
                    onPress={handleCustomImageSubmit}
                    style={[
                      styles.applyBtn,
                      { backgroundColor: theme.colors.primary },
                    ]}
                  >
                    <AppIcon name="check" size={16} color="#FFFFFF" />
                  </Pressable>
                </View>
              </AppearancePanel>
            </>
          )}

          {/* Solid Color Controls */}
          {!isImageMode && (
            <>
              {/* Presets */}
              <AppearancePanel>
                <View style={styles.panelHeader}>
                  <View
                    style={[
                      styles.panelIconAura,
                      { backgroundColor: '#EDE9FE' },
                    ]}
                  >
                    <AppIcon name="palette" size={16} color="#8B5CF6" />
                  </View>
                  <View>
                    <Text
                      style={[
                        styles.panelTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Solid Color Fills
                    </Text>
                    <Text
                      style={[
                        styles.panelSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      Curated OLED black, deep midnight and daylight fills
                    </Text>
                  </View>
                </View>

                <View style={styles.swatchGrid}>
                  {PRESET_SOLID_COLORS.map(c => {
                    const isSelected = backgroundColor === c;
                    return (
                      <Pressable
                        key={c}
                        onPress={() => {
                          haptics.light();
                          setBackgroundColor(c);
                          setCustomHex(c);
                        }}
                        style={[
                          styles.swatchCircle,
                          { backgroundColor: c },
                          isSelected && {
                            borderColor: theme.colors.primary,
                            borderWidth: 3,
                          },
                        ]}
                      >
                        {isSelected && (
                          <AppIcon
                            name="check"
                            size={16}
                            color={isLightColor(c) ? '#09090B' : '#FFFFFF'}
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </AppearancePanel>

              {/* Custom Hex Code */}
              <AppearancePanel>
                <View style={styles.panelHeader}>
                  <View
                    style={[
                      styles.panelIconAura,
                      { backgroundColor: '#EFF6FF' },
                    ]}
                  >
                    <AppIcon name="edit" size={16} color="#2563EB" />
                  </View>
                  <View>
                    <Text
                      style={[
                        styles.panelTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Custom Hex Fill
                    </Text>
                    <Text
                      style={[
                        styles.panelSub,
                        { color: theme.colors.textTertiary },
                      ]}
                    >
                      Enter a 6-digit hex color code
                    </Text>
                  </View>
                </View>

                <View style={styles.urlInputRow}>
                  <View
                    style={[
                      styles.hexColorIndicator,
                      { backgroundColor: customHex },
                    ]}
                  />
                  <TextInput
                    style={[
                      styles.textInput,
                      {
                        color: theme.colors.textPrimary,
                        backgroundColor: theme.isDark
                          ? theme.colors.surfaceElevated
                          : theme.colors.surfaceMuted,
                        borderColor: theme.colors.border,
                      },
                    ]}
                    value={customHex}
                    onChangeText={t => {
                      setCustomHex(t);
                      if (/^#[0-9A-F]{6}$/i.test(t)) setBackgroundColor(t);
                    }}
                    maxLength={7}
                    placeholder="#000000"
                    placeholderTextColor={theme.colors.textTertiary}
                    keyboardAppearance={theme.isDark ? 'dark' : 'light'}
                    autoCapitalize="characters"
                  />
                  <Pressable
                    onPress={() => saveCustomColor(customHex)}
                    style={[
                      styles.applyBtn,
                      { backgroundColor: theme.colors.accent },
                    ]}
                  >
                    <AppIcon
                      name="check"
                      size={16}
                      color={theme.colors.accentOn}
                    />
                  </Pressable>
                </View>
              </AppearancePanel>
            </>
          )}
        </Animated.View>
      )}
    </View>
  );

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>

      {/* Navigation Header */}
      <View
        style={[
          styles.headerBar,
          {
            paddingTop: Platform.OS === 'web' ? 20 : insets.top + 10,
            borderBottomColor: theme.colors.borderLight,
          },
        ]}
      >
        <View style={styles.headerInner}>
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => {
                haptics.light();
                router.back();
              }}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderLight,
                },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="arrow-left"
                size={18}
                color={theme.colors.textPrimary}
              />
            </Pressable>

            <View>
              <Text
                style={[
                  styles.headerTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Appearance
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.colors.textTertiary }]}
              >
                Interface theme & aesthetics
              </Text>
            </View>
          </View>

          {/* Reset Defaults Action Button */}
          <Pressable
            onPress={handleResetToDefaults}
            style={({ pressed }) => [
              styles.resetHeaderBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderLight,
              },
              pressed && { opacity: 0.7 },
            ]}
            hitSlop={8}
          >
            <AppIcon
              name="rotate-ccw"
              size={13}
              color={theme.colors.textSecondary}
            />
            <Text
              style={[
                styles.resetHeaderBtnText,
                { color: theme.colors.textPrimary },
              ]}
            >
              Reset
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Responsive Content */}
      {isDesktop ? (
        <View style={stylesDynamic.desktopSplitWrapper}>
          <ScrollView
            style={styles.desktopControlsCol}
            contentContainerStyle={[
              styles.desktopControlsContent,
              { paddingBottom: insets.bottom + 80 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {renderControlPanels()}
          </ScrollView>

          <View style={styles.desktopPreviewCol}>
            <View style={styles.desktopStickyWrapper}>
              <Text
                style={[
                  styles.previewSectionTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Live Canvas Mockup
              </Text>
              {renderPreviewFrame()}
            </View>
          </View>
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 80 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Mobile Preview Frame */}
          <View style={styles.mobilePreviewWrapper}>
            <View style={styles.mobilePreviewHeader}>
              <View style={styles.mobilePreviewTitleWrap}>
                <AppIcon
                  name="sparkles"
                  size={13}
                  color={theme.colors.primary}
                />
                <Text
                  style={[
                    styles.previewSectionTitle,
                    { color: theme.colors.textPrimary, marginBottom: 0 },
                  ]}
                >
                  Live Visual Preview
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  haptics.light();
                  setShowMobilePreview(!showMobilePreview);
                }}
                style={({ pressed }) => [
                  styles.togglePreviewBtn,
                  pressed && { opacity: 0.7 },
                ]}
                hitSlop={8}
                accessibilityLabel="Toggle live preview"
              >
                <AppIcon
                  name={showMobilePreview ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={theme.colors.textSecondary}
                />
              </Pressable>
            </View>

            {showMobilePreview ? (
              renderPreviewFrame()
            ) : (
              <Pressable
                onPress={() => {
                  haptics.light();
                  setShowMobilePreview(true);
                }}
                style={[
                  styles.miniPreviewBar,
                  {
                    backgroundColor: theme.colors.card,
                    borderColor: theme.colors.borderLight,
                  },
                ]}
              >
                <View
                  style={[
                    styles.miniColorDot,
                    { backgroundColor: theme.colors.primary },
                  ]}
                />
                <Text
                  style={[
                    styles.miniPreviewText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Active:{' '}
                  <Text
                    style={{
                      fontWeight: '800',
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {preset || 'obsidian'}
                  </Text>{' '}
                  • Tap to show preview
                </Text>
              </Pressable>
            )}
          </View>

          {renderControlPanels()}
        </ScrollView>
      )}

      {/* Wallpaper Reposition Modal */}
      <ImageRepositionModal
        visible={isRepositionVisible}
        imageUri={previewUri}
        initialPosition={backgroundImagePosition}
        onCancel={() => setIsRepositionVisible(false)}
        onSave={pos => {
          setBackgroundImagePosition(pos);
          setIsRepositionVisible(false);
        }}
        accentColor={theme.colors.primary}
      />
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  scrollView: { flex: 1 },
  scrollContent: { padding: 16, gap: 16 },

  headerBar: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    zIndex: 10,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    maxWidth: 1300,
    alignSelf: 'center',
    width: '100%',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  resetHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  resetHeaderBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Segment Selector
  segmentContainer: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  segmentItemActive: {
    ...Platform.select({
      web: {
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
      } as any,
      default: {
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.12,
        shadowRadius: 6,
        elevation: 3,
      },
    }),
  },
  segmentLabel: {
    fontSize: 12,
    letterSpacing: -0.2,
  },

  // Panel Cards
  controlsStack: {
    gap: 14,
  },
  panelCard: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    gap: 14,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  panelIconAura: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  panelSub: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },

  // Palette List
  paletteSection: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  sectionHeaderText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  paletteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
  },
  paletteCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  swatchStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  microSwatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  paletteTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  paletteSub: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 15,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Sliders & Chips
  sliderHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  sliderHeaderLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  percentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  percentBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  blurChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  blurChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  blurChipText: {
    fontSize: 11.5,
  },

  // Gallery
  galleryScroll: {
    gap: 10,
  },
  galleryThumb: {
    width: 100,
    height: 140,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    position: 'relative',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  selectedPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Custom Input
  urlInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hexColorIndicator: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  textInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  applyBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Swatches
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  swatchCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },

  // Mock Frame Preview
  phoneFrame: {
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    height: 300,
  },
  mockBackground: {
    width: '100%',
    height: '100%',
    justifyContent: 'space-between',
  },
  mockTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
  },
  mockLivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  mockLiveText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  mockRepositionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  mockRepositionText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  mockContent: {
    padding: 14,
  },
  mockCard: {
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  mockCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mockCardTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  mockCardAmount: {
    fontSize: 13,
    fontWeight: '900',
  },
  mockTagRow: {
    flexDirection: 'row',
    gap: 6,
  },
  mockTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  mockTagText: {
    fontSize: 9.5,
    fontWeight: '700',
  },

  previewSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 10,
  },
  mobilePreviewWrapper: {
    marginBottom: 12,
  },
  categoryTabsWrap: {
    marginBottom: 4,
  },
  categoryStack: {
    gap: 14,
  },
  mobilePreviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  mobilePreviewTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  togglePreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  miniPreviewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  miniColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  miniPreviewText: {
    fontSize: 12,
    fontWeight: '500',
  },
  desktopControlsCol: {
    flex: 1.4,
  },
  desktopControlsContent: {
    paddingRight: 12,
  },
  desktopPreviewCol: {
    flex: 1,
  },
  desktopStickyWrapper: {
    position: 'sticky' as any,
    top: 20,
  },
});

function createDynamicStyles(_theme: Theme, _isDesktop: boolean) {
  return StyleSheet.create({
    desktopSplitWrapper: {
      flex: 1,
      flexDirection: 'row',
      maxWidth: 1300,
      alignSelf: 'center',
      width: '100%',
      paddingHorizontal: 20,
      paddingTop: 16,
      gap: 20,
    },
  });
}
