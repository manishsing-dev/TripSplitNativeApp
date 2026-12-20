import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Animated,
  ScrollView,
  Image,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, usePathname } from 'expo-router';
import { useTheme } from '../../providers/ThemeProvider';
import {
  useAuthStore,
  getUserRoles,
  getUserActiveMode,
  isAdminUser,
} from '../../stores/auth.store';
import { useUnreadCount } from '../../hooks';
import { useUserJourneyState } from '../../hooks/useUserJourneyState';
import { useModeFlip } from '../navigation/ModeSwitchContext';
import { usePlatformFlags } from '../../hooks/usePlatformFlags';
import AppIcon from '../common/AppIcon';
import { radius, typeScale } from '@tripsplit/design-system';

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────
const SIDEBAR_EXPANDED = 272;
const SIDEBAR_COLLAPSED = 72;
const FLOAT_GAP = 12;
const CARD_RADIUS = radius.card;

// ─────────────────────────────────────────────────────────────────────────────
// NAV DATA
// ─────────────────────────────────────────────────────────────────────────────
interface NavItem {
  id: string;
  label: string;
  icon: string;
  route: string;
  match?: string[];
  badge?: number;
  tag?: 'new' | 'beta' | 'soon' | 'pro';
}

interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
  defaultOpen: boolean;
}

const PRIMARY: NavItem[] = [
  { id: 'dashboard', label: 'Home', icon: 'grid', route: '/dashboard' },
];

const SECTIONS: NavSection[] = [
  {
    id: 'trips',
    title: 'Trips',
    defaultOpen: true,
    items: [
      {
        id: 'trips',
        label: 'My Trips',
        icon: 'plane',
        route: '/home',
        match: ['/trips'],
      },
      {
        id: 'bookings',
        label: 'My Bookings',
        icon: 'calendar',
        route: '/bookings',
      },
      {
        id: 'reminders',
        label: 'Reminders',
        icon: 'bell',
        route: '/reminders',
      },
      { id: 'friends', label: 'Friends', icon: 'users', route: '/friends' },
      {
        id: 'invites',
        label: 'Invitations',
        icon: 'mail',
        route: '/invitations',
      },
    ],
  },
  {
    id: 'finance',
    title: 'Finance',
    defaultOpen: true,
    items: [
      {
        id: 'expenses',
        label: 'Expenses',
        icon: 'receipt',
        route: '/expenses',
      },
      {
        id: 'budget',
        label: 'Regular Expenses',
        icon: 'wallet',
        route: '/finance',
      },
      {
        id: 'Requests',
        label: 'Requests',
        icon: 'arrow-left-right',
        route: '/requests',
      },
      {
        id: 'transactions',
        label: 'Transactions',
        icon: 'banknote',
        route: '/finance/transactions',
      },
      {
        id: 'settlements',
        label: 'Settlements',
        icon: 'circle-check',
        route: '/settlements',
      },
      {
        id: 'analytics',
        label: 'Analytics',
        icon: 'bar-chart-2',
        route: '/analytics',
      },
      {
        id: 'insights',
        label: 'Insights',
        icon: 'sparkles',
        route: '/insights',
        tag: 'pro',
      },
    ],
  },
  {
    id: 'discover',
    title: 'Discover',
    defaultOpen: true,
    items: [
      {
        id: 'community-blueprints',
        label: 'Community Plans',
        icon: 'map',
        route: '/community',
        match: ['/community', '/blueprint'],
        tag: 'new',
      },
    ],
  },
  {
    id: 'merchant',
    title: 'Business Mode',
    defaultOpen: false,
    items: [
      {
        id: 'vendor',
        label: 'My Business',
        icon: 'store',
        route: '/(app)/(business-tabs)',
        tag: 'pro',
      },
    ],
  },
  {
    id: 'management',
    title: 'Platform Admin',
    defaultOpen: false,
    items: [
      {
        id: 'admin',
        label: 'Admin Console',
        icon: 'shield-check',
        route: '/admin/businesses',
        tag: 'pro',
      },
    ],
  },
];

const BUSINESS_PRIMARY: NavItem[] = [
  {
    id: 'business-cockpit',
    label: 'Business Cockpit',
    icon: 'grid',
    route: '/(app)/(business-tabs)/home',
    match: ['/(business-tabs)/home', '/BusinessHome'],
  },
  {
    id: 'business-bookings',
    label: 'Bookings & Requests',
    icon: 'calendar',
    route: '/(app)/(business-tabs)/bookings',
    match: [
      '/(business-tabs)/bookings',
      '/BusinessBookings',
      '/vendor/bookings',
    ],
  },
  {
    id: 'business-list',
    label: 'Businesses & Services',
    icon: 'store',
    route: '/(app)/(business-tabs)/businesses',
    match: ['/(business-tabs)/businesses', '/BusinessBusinesses'],
  },
  {
    id: 'business-org',
    label: 'Organization Portfolio',
    icon: 'award',
    route: '/(app)/vendor/organization',
    match: ['/vendor/organization', '/VendorOrganization'],
  },
];

const BUSINESS_SECTIONS: NavSection[] = [
  {
    id: 'business-ops',
    title: 'Operations & Finance',
    defaultOpen: true,
    items: [
      {
        id: 'business-inbox',
        label: 'Customer Inbox',
        icon: 'mail',
        route: '/(app)/(business-tabs)/inbox',
        match: ['/(business-tabs)/inbox', '/BusinessInbox'],
      },
      {
        id: 'business-payouts',
        label: 'Wallet, Payouts & GST',
        icon: 'wallet',
        route: '/(app)/vendor/payouts',
        match: ['/vendor/payouts', '/VendorPayouts'],
      },
      {
        id: 'business-account',
        label: 'Business Account & KYC',
        icon: 'shield',
        route: '/(app)/(business-tabs)/account',
        match: ['/(business-tabs)/account', '/BusinessAccount'],
      },
    ],
  },
  {
    id: 'management',
    title: 'Platform Admin',
    defaultOpen: false,
    items: [
      {
        id: 'admin',
        label: 'Admin Console',
        icon: 'shield-check',
        route: '/admin/businesses',
        tag: 'pro',
      },
    ],
  },
];

const SETTINGS_ITEMS: NavItem[] = [
  { id: 'profile', label: 'Profile', icon: 'user', route: '/profile' },
  {
    id: 'appearance',
    label: 'Appearance',
    icon: 'palette',
    route: '/appearance',
  },
  { id: 'privacy', label: 'Privacy', icon: 'lock', route: '/privacy' },
  ...(__DEV__
    ? [
        {
          id: 'dev-logs',
          label: 'Live Logs',
          icon: 'terminal',
          route: '/dev/logs',
        } as NavItem,
      ]
    : []),
];

// ─────────────────────────────────────────────────────────────────────────────
// HELPER
// ─────────────────────────────────────────────────────────────────────────────
function isActive(pathname: string, item: NavItem): boolean {
  if (item.route === '/finance' && pathname.startsWith('/finance/transactions'))
    return false;
  if (pathname === item.route) return true;
  if (pathname.startsWith(item.route + '/')) return true;
  if (item.match) return item.match.some(m => pathname.startsWith(m));
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// NAV ROW
// ─────────────────────────────────────────────────────────────────────────────
function NavRow({
  item,
  active,
  collapsed,
  onPress,
  theme,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onPress: () => void;
  theme: any;
}) {
  const [hovered, setHovered] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const onPressIn = () =>
    Animated.spring(scaleAnim, {
      toValue: 0.96,
      useNativeDriver: true,
      tension: 400,
      friction: 20,
    }).start();
  const onPressOut = () =>
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 400,
      friction: 20,
    }).start();

  const activeBg = theme.isDark
    ? theme.colors.surfaceElevated
    : theme.colors.surfaceMuted;
  const hoverBg = theme.isDark
    ? theme.colors.surfaceElevated
    : theme.colors.surfaceMuted;

  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        accessibilityLabel={item.label}
        {...(Platform.OS === 'web' ? ({ title: item.label } as any) : {})}
        style={[
          rowStyles.row,
          collapsed && rowStyles.colRow,
          active && {
            backgroundColor: activeBg,
            borderColor: theme.colors.border,
          },
          hovered && !active && { backgroundColor: hoverBg },
          Platform.OS === 'web' && ({ cursor: 'pointer' } as any),
        ]}
      >
        {active && (
          <View
            style={[rowStyles.bar, { backgroundColor: theme.colors.accent }]}
          />
        )}
        <View
          style={[
            rowStyles.iconBubble,
            {
              backgroundColor: active ? theme.colors.surface : 'transparent',
              borderColor: active ? theme.colors.border : 'transparent',
              borderWidth: active ? 1 : 0,
            },
          ]}
        >
          <AppIcon
            name={item.icon}
            size={18}
            color={active ? theme.colors.accent : theme.colors.textPrimary}
          />
        </View>
        {!collapsed && (
          <>
            <Text
              style={[
                rowStyles.label,
                {
                  color: active
                    ? theme.colors.accent
                    : theme.colors.textPrimary,
                  fontWeight: active ? '700' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {item.label}
            </Text>
            {item.badge !== undefined && item.badge > 0 && (
              <View
                style={[
                  rowStyles.badge,
                  { backgroundColor: theme.colors.negative },
                ]}
              >
                <Text style={rowStyles.badgeText}>
                  {item.badge > 99 ? '99+' : item.badge}
                </Text>
              </View>
            )}
            {item.tag && !item.badge && (
              <View
                style={[
                  rowStyles.tag,
                  {
                    backgroundColor: theme.colors.surface,
                    borderWidth: 1,
                    borderColor:
                      item.tag === 'pro'
                        ? theme.colors.accent
                        : theme.colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    rowStyles.tagText,
                    {
                      color:
                        item.tag === 'pro'
                          ? theme.colors.accent
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {item.tag.toUpperCase()}
                </Text>
              </View>
            )}
          </>
        )}
        {collapsed && item.badge !== undefined && item.badge > 0 && (
          <View
            style={[
              rowStyles.collapsedDot,
              { backgroundColor: theme.colors.negative },
            ]}
          />
        )}
      </Pressable>
    </Animated.View>
  );
}

const rowStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    marginHorizontal: 10,
    marginVertical: 2,
    paddingVertical: 6,
    paddingHorizontal: 10,
    minHeight: 44,
    gap: 10,
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  colRow: { justifyContent: 'center', paddingHorizontal: 0 },
  bar: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 2,
  },
  iconBubble: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1, fontSize: 14.5, lineHeight: 20, letterSpacing: -0.1 },
  badge: {
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  tag: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  tagText: {
    ...typeScale.micro,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  collapsedDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION HEADER
// ─────────────────────────────────────────────────────────────────────────────
function SectionGroup({
  section,
  collapsed,
  pathname,
  onNavigate,
  theme,
  isOpen,
  onToggle,
}: {
  section: NavSection;
  collapsed: boolean;
  pathname: string;
  onNavigate: (r: string) => void;
  theme: any;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const arrowAnim = useRef(new Animated.Value(isOpen ? 1 : 0)).current;
  const heightAnim = useRef(new Animated.Value(isOpen ? 1 : 0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(arrowAnim, {
        toValue: isOpen ? 1 : 0,
        useNativeDriver: true,
        tension: 240,
        friction: 20,
      }),
      Animated.timing(heightAnim, {
        toValue: isOpen ? 1 : 0,
        duration: 220,
        useNativeDriver: false,
      }),
    ]).start();
  }, [isOpen, arrowAnim, heightAnim]);

  const arrowDeg = arrowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '90deg'],
  });
  const maxHeight = heightAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, section.items.length * 48],
  });

  if (collapsed) {
    return (
      <>
        <View style={{ alignItems: 'center', paddingVertical: 6 }}>
          <View
            style={[
              sgStyles.collapsedDot,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(255,255,255,0.15)'
                  : 'rgba(0,0,0,0.12)',
              },
            ]}
          />
        </View>
        {section.items.map(item => (
          <NavRow
            key={item.id}
            item={item}
            active={isActive(pathname, item)}
            collapsed={true}
            onPress={() => onNavigate(item.route)}
            theme={theme}
          />
        ))}
      </>
    );
  }

  return (
    <View style={sgStyles.wrap}>
      <TouchableOpacity
        onPress={onToggle}
        style={sgStyles.header}
        activeOpacity={0.7}
      >
        <Text style={[sgStyles.title, { color: theme.colors.textSecondary }]}>
          {section.title}
          <Text style={{ fontWeight: '500', opacity: 0.8 }}>
            {' '}
            · {section.items.length}
          </Text>
        </Text>
        <Animated.Text
          style={[
            sgStyles.arrow,
            {
              color: theme.colors.textSecondary,
              transform: [{ rotate: arrowDeg }],
            },
          ]}
        >
          ›
        </Animated.Text>
      </TouchableOpacity>
      <Animated.View style={{ overflow: 'hidden', maxHeight }}>
        {section.items.map(item => (
          <NavRow
            key={item.id}
            item={item}
            active={isActive(pathname, item)}
            collapsed={false}
            onPress={() => onNavigate(item.route)}
            theme={theme}
          />
        ))}
      </Animated.View>
    </View>
  );
}

const sgStyles = StyleSheet.create({
  wrap: { marginTop: 4 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  title: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  arrow: { fontSize: 16, fontWeight: '800', lineHeight: 16 },
  collapsedDot: { width: 20, height: 1.5, borderRadius: 1 },
});

// ─────────────────────────────────────────────────────────────────────────────
// USER HERO
// ─────────────────────────────────────────────────────────────────────────────
function UserHero({
  user,
  theme,
  collapsed,
  onPress,
  unreadCount = 0,
  onNotificationsPress,
  onToggleCollapse,
}: {
  user: any;
  theme: any;
  collapsed: boolean;
  onPress: () => void;
  unreadCount?: number;
  onNotificationsPress?: () => void;
  onToggleCollapse?: () => void;
}) {
  const avatarUri = user?.avatar || user?.photoURL;
  const initials = user?.displayName
    ? user.displayName
        .split(' ')
        .map((n: string) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : '?';

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const greetingEmoji = hour < 12 ? '☀️' : hour < 17 ? '👋' : '🌙';

  if (collapsed) {
    return (
      <View style={heroStyles.collapsedHero}>
        <TouchableOpacity
          onPress={onPress}
          style={{ padding: 4 }}
          activeOpacity={0.8}
        >
          <View
            style={[
              heroStyles.avatarRing,
              { borderColor: `${theme.colors.accent}70` },
            ]}
          >
            {avatarUri ? (
              <Image
                source={{ uri: avatarUri }}
                style={heroStyles.avatar as any}
              />
            ) : (
              <View
                style={[
                  heroStyles.avatar,
                  heroStyles.fallback,
                  { backgroundColor: theme.colors.accent },
                ]}
              >
                <Text
                  style={[
                    heroStyles.initials,
                    { color: theme.colors.accentOn },
                  ]}
                >
                  {initials}
                </Text>
              </View>
            )}
            <View
              style={[
                heroStyles.onlineDot,
                {
                  backgroundColor: theme.colors.positive,
                  borderColor: theme.colors.surface,
                },
              ]}
            />
          </View>
        </TouchableOpacity>

        {onNotificationsPress && (
          <TouchableOpacity
            onPress={onNotificationsPress}
            style={[
              heroStyles.collapsedActionBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
            accessibilityLabel="Notifications"
            {...(Platform.OS === 'web'
              ? ({ title: 'Notifications' } as any)
              : {})}
          >
            <AppIcon
              name="bell"
              size={16}
              color={
                unreadCount > 0
                  ? theme.colors.accent
                  : theme.colors.textSecondary
              }
            />
            {unreadCount > 0 && (
              <View
                style={[
                  heroStyles.collapsedNotifDot,
                  { backgroundColor: theme.colors.negative },
                ]}
              />
            )}
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <View style={heroStyles.heroWrapper}>
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.85}
        style={heroStyles.hero}
      >
        <View
          style={[
            heroStyles.avatarRing,
            { borderColor: `${theme.colors.accent}70` },
          ]}
        >
          {avatarUri ? (
            <Image
              source={{ uri: avatarUri }}
              style={heroStyles.avatar as any}
            />
          ) : (
            <View
              style={[
                heroStyles.avatar,
                heroStyles.fallback,
                { backgroundColor: theme.colors.accent },
              ]}
            >
              <Text
                style={[heroStyles.initials, { color: theme.colors.accentOn }]}
              >
                {initials}
              </Text>
            </View>
          )}
          <View
            style={[
              heroStyles.onlineDot,
              {
                backgroundColor: theme.colors.positive,
                borderColor: theme.colors.surface,
              },
            ]}
          />
        </View>
        <View style={heroStyles.info}>
          <Text
            style={[heroStyles.greeting, { color: theme.colors.textTertiary }]}
          >
            {greeting} {greetingEmoji}
          </Text>
          <Text
            style={[heroStyles.name, { color: theme.colors.textPrimary }]}
            numberOfLines={1}
          >
            {user?.displayName || 'Traveler'}
          </Text>
        </View>
      </TouchableOpacity>

      <View style={heroStyles.heroActions}>
        {onNotificationsPress && (
          <TouchableOpacity
            onPress={onNotificationsPress}
            style={[
              heroStyles.actionBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              },
            ]}
            accessibilityLabel="Notifications"
            {...(Platform.OS === 'web'
              ? ({ title: 'Notifications' } as any)
              : {})}
          >
            <AppIcon
              name="bell"
              size={16}
              color={
                unreadCount > 0
                  ? theme.colors.accent
                  : theme.colors.textSecondary
              }
            />
            {unreadCount > 0 && (
              <View
                style={[
                  heroStyles.notifBadge,
                  { backgroundColor: theme.colors.negative },
                ]}
              >
                <Text style={heroStyles.notifBadgeText}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        )}

        {onToggleCollapse && (
          <TouchableOpacity
            onPress={onToggleCollapse}
            style={[
              heroStyles.actionBtn,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(255,255,255,0.08)'
                  : 'rgba(0,0,0,0.06)',
              },
            ]}
            accessibilityLabel="Collapse sidebar"
            {...(Platform.OS === 'web'
              ? ({ title: 'Collapse sidebar' } as any)
              : {})}
          >
            <AppIcon
              name="chevron-left"
              size={16}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const heroStyles = StyleSheet.create({
  heroWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 8,
  },
  hero: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  collapsedHero: {
    alignItems: 'center',
    paddingTop: 16,
    paddingBottom: 8,
    gap: 10,
  },
  collapsedActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    padding: 2,
    position: 'relative',
  },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 13, fontWeight: '900' },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: '#FFF',
  },
  info: { flex: 1 },
  greeting: { fontSize: 11.5, fontWeight: '600', marginBottom: 1 },
  name: { fontSize: 15, fontWeight: '900', letterSpacing: -0.3 },
  notifBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBadgeText: { color: '#FFF', fontSize: 8.5, fontWeight: '900' as const },
  collapsedNotifDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// SECTION LABEL
// ─────────────────────────────────────────────────────────────────────────────
function SectionLabel({
  label,
  count,
  collapsed,
  theme,
}: {
  label: string;
  count: number;
  collapsed: boolean;
  theme: any;
}) {
  if (collapsed) return null;
  return (
    <View style={slStyles.row}>
      <Text style={[slStyles.label, { color: theme.colors.textTertiary }]}>
        {label}
        <Text style={{ opacity: 0.6, fontWeight: '500' }}> · {count}</Text>
      </Text>
    </View>
  );
}
const slStyles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// DIVIDER
// ─────────────────────────────────────────────────────────────────────────────
function Divider({ theme }: { theme: any }) {
  return (
    <View style={[divStyles.line, { backgroundColor: theme.colors.border }]} />
  );
}
const divStyles = StyleSheet.create({
  line: { height: 1, marginHorizontal: 14, marginVertical: 8 },
});

// ─────────────────────────────────────────────────────────────────────────────
// CREATE FAB
// ─────────────────────────────────────────────────────────────────────────────
function CreateFAB({
  collapsed,
  theme,
  onPress,
  isBusinessMode = false,
}: {
  collapsed: boolean;
  theme: any;
  onPress: () => void;
  isBusinessMode?: boolean;
}) {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const bg = isBusinessMode ? theme.colors.businessAccent : theme.colors.accent;
  const fg = isBusinessMode
    ? theme.colors.businessAccentOn
    : theme.colors.accentOn;
  const fabTitle = isBusinessMode ? 'Add Business' : 'Create new';
  const fabSubtitle = isBusinessMode
    ? 'Launch storefront'
    : 'Trip or invite link';

  const onPressIn = () =>
    Animated.spring(scaleAnim, {
      toValue: 0.95,
      useNativeDriver: true,
      tension: 300,
      friction: 20,
    }).start();
  const onPressOut = () =>
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 300,
      friction: 20,
    }).start();

  return (
    <Animated.View
      style={[
        { transform: [{ scale: scaleAnim }] },
        collapsed
          ? { alignItems: 'center', paddingVertical: 12 }
          : { paddingHorizontal: 12, paddingVertical: 12 },
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityLabel={fabTitle}
        {...(Platform.OS === 'web' ? ({ title: fabTitle } as any) : {})}
        style={[
          collapsed ? fabStyles.collapsedBtn : fabStyles.btn,
          { backgroundColor: bg },
          Platform.OS === 'web' && ({ cursor: 'pointer' } as any),
        ]}
      >
        <AppIcon name="plus" size={20} color={fg} />
        {!collapsed && (
          <View>
            <Text style={[fabStyles.fabLabel, { color: fg }]}>{fabTitle}</Text>
            <Text style={[fabStyles.fabSub, { color: fg, opacity: 0.82 }]}>
              {fabSubtitle}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const fabStyles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: radius.button,
    height: 52,
    paddingHorizontal: 18,
    overflow: 'hidden',
  },
  collapsedBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fabLabel: { fontSize: 15, fontWeight: '700' },
  fabSub: {
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1,
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// ROOT COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export interface AppSidebarProps {
  open: boolean;
  collapsed: boolean;
  isDesktop?: boolean;
  onClose: () => void;
  onToggleCollapsed: () => void;
}

export function AppSidebar({
  open,
  collapsed,
  isDesktop,
  onClose,
  onToggleCollapsed,
}: AppSidebarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const user = useAuthStore(s => s.user);
  const { switchModeWithFlip } = useModeFlip();
  const router = useRouter();
  const { data: unreadCount = 0 } = useUnreadCount();
  const roles = getUserRoles(user);
  const activeMode = getUserActiveMode(user);
  const hasVendorRole = roles.includes('vendor');
  const isAdmin = isAdminUser(user);
  const { marketplaceEnabled } = usePlatformFlags();
  const lowerPath = (pathname || '').toLowerCase();
  const isBusinessMode =
    activeMode === 'vendor' ||
    lowerPath.startsWith('/(app)/(business-tabs)') ||
    lowerPath.startsWith('/(business-tabs)') ||
    lowerPath.startsWith('/(app)/vendor') ||
    lowerPath.startsWith('/vendor') ||
    lowerPath.includes('business-tabs');
  const primaryItems = isBusinessMode ? BUSINESS_PRIMARY : PRIMARY;
  const activeSectionsSource = isBusinessMode ? BUSINESS_SECTIONS : SECTIONS;
  const visibleSections = React.useMemo(
    () =>
      activeSectionsSource
        .filter(s => s.id !== 'management' || isAdmin)
        .map(s =>
          isBusinessMode || marketplaceEnabled
            ? s
            : {
                ...s,
                items: s.items.filter(
                  i => i.id !== 'bookings' && i.id !== 'vendor',
                ),
              },
        )
        .filter(s => s.items.length > 0),
    [activeSectionsSource, isAdmin, isBusinessMode, marketplaceEnabled],
  );

  // Animation values
  const slideAnim = useRef(new Animated.Value(-SIDEBAR_EXPANDED - 40)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const widthAnim = useRef(
    new Animated.Value(collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED),
  ).current;

  const journey = useUserJourneyState();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(
    () =>
      Object.fromEntries(
        [...SECTIONS, ...BUSINESS_SECTIONS].map(s => [
          s.id,
          journey.isNewUser
            ? s.id === 'trips' || s.id === 'finance'
            : s.defaultOpen,
        ]),
      ),
  );
  const toggleSection = useCallback((id: string) => {
    setOpenSections(prev => ({ ...prev, [id]: !prev[id] }));
  }, []);

  // Sync open state
  useEffect(() => {
    Animated.parallel([
      Animated.spring(slideAnim, {
        toValue: open ? 0 : -SIDEBAR_EXPANDED - 40,
        useNativeDriver: false,
        tension: 220,
        friction: 24,
      }),
      Animated.timing(backdropAnim, {
        toValue: open ? 1 : 0,
        duration: 220,
        useNativeDriver: false,
      }),
    ]).start();
  }, [open, backdropAnim, slideAnim]);

  // Sync collapse state
  useEffect(() => {
    Animated.spring(widthAnim, {
      toValue: collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED,
      useNativeDriver: false,
      tension: 180,
      friction: 22,
    }).start();
  }, [collapsed, widthAnim]);

  const navigate = useCallback(
    (route: string) => {
      if (!isDesktop) {
        onClose();
      }
      router.push(route as any);
    },
    [isDesktop, onClose, router],
  );

  // Layout Offsets: clean floating position from top to bottom
  const topOffset = insets.top + 16;
  const bottomOffset = Math.max(insets.bottom + FLOAT_GAP + 16, FLOAT_GAP + 16);

  return (
    <>
      {/* ── Backdrop ── */}
      {!isDesktop && (
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          style={[
            StyleSheet.absoluteFill,
            rootStyles.backdrop,
            { backgroundColor: theme.colors.overlay, opacity: backdropAnim },
          ]}
        >
          <TouchableOpacity
            style={{ flex: 1 }}
            onPress={onClose}
            activeOpacity={1}
          />
        </Animated.View>
      )}

      {/* ── Floating sidebar card ── */}
      <Animated.View
        style={[
          rootStyles.floatingCard,
          {
            top: topOffset,
            bottom: bottomOffset,
            left: FLOAT_GAP,
            width: widthAnim,
            transform: [{ translateX: slideAnim }],
          },
          !theme.isDark && {
            shadowColor: '#0A0A0B',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.06,
            shadowRadius: 12,
            elevation: 2,
          },
        ]}
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: CARD_RADIUS,
            overflow: 'hidden',
            backgroundColor: theme.colors.surface,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }}
        >
          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            contentContainerStyle={{
              paddingBottom: Math.max(insets.bottom + 84, 92),
            }}
            showsVerticalScrollIndicator={false}
          >
            {/* User Hero */}
            <UserHero
              user={user}
              theme={theme}
              collapsed={collapsed}
              onPress={() => navigate('/profile')}
              unreadCount={unreadCount}
              onNotificationsPress={() => navigate('/notifications')}
              onToggleCollapse={onToggleCollapsed}
            />

            {!collapsed && (
              <View
                style={{
                  flexDirection: 'row',
                  marginHorizontal: 14,
                  marginBottom: 10,
                  padding: 3,
                  borderRadius: 10,
                  backgroundColor: theme.colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  gap: 4,
                }}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Switch to Traveler Mode"
                  onPress={() => {
                    if (!isDesktop) onClose();
                    switchModeWithFlip('customer');
                  }}
                  style={{
                    flex: 1,
                    paddingVertical: 6,
                    borderRadius: 7,
                    alignItems: 'center',
                    backgroundColor:
                      activeMode === 'customer'
                        ? theme.colors.accent
                        : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color:
                        activeMode === 'customer'
                          ? theme.colors.accentOn
                          : theme.colors.textSecondary,
                    }}
                  >
                    Traveler
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Switch to Business Mode"
                  onPress={() => {
                    if (!isDesktop) onClose();
                    if (hasVendorRole) {
                      switchModeWithFlip('vendor');
                    } else {
                      navigate('/(app)/vendor/business/create');
                    }
                  }}
                  style={{
                    flex: 1,
                    paddingVertical: 6,
                    borderRadius: 7,
                    alignItems: 'center',
                    backgroundColor:
                      activeMode === 'vendor'
                        ? theme.colors.businessAccent
                        : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color:
                        activeMode === 'vendor'
                          ? theme.colors.businessAccentOn
                          : theme.colors.textSecondary,
                    }}
                  >
                    Business
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            <Divider theme={theme} />

            {/* Menu */}
            <SectionLabel
              label={isBusinessMode ? 'Business Menu' : 'Menu'}
              count={primaryItems.length}
              collapsed={collapsed}
              theme={theme}
            />
            {primaryItems.map(item => (
              <NavRow
                key={item.id}
                item={item}
                active={isActive(pathname, item)}
                collapsed={collapsed}
                onPress={() => navigate(item.route)}
                theme={theme}
              />
            ))}

            {/* Dynamic Sections */}
            {visibleSections.map(section => (
              <SectionGroup
                key={section.id}
                section={section}
                collapsed={collapsed}
                pathname={pathname}
                onNavigate={navigate}
                theme={theme}
                isOpen={openSections[section.id]}
                onToggle={() => toggleSection(section.id)}
              />
            ))}

            <Divider theme={theme} />

            {/* Settings */}
            {(() => {
              const settingsList = isBusinessMode
                ? SETTINGS_ITEMS.filter(i => i.id !== 'profile')
                : [
                    ...SETTINGS_ITEMS,
                    {
                      id: 'achievements',
                      label: 'Achievements',
                      icon: 'award',
                      route: '/achievements',
                    },
                  ];
              return (
                <>
                  <SectionLabel
                    label={isBusinessMode ? 'Settings' : 'Profile'}
                    count={settingsList.length}
                    collapsed={collapsed}
                    theme={theme}
                  />
                  {settingsList.map(item => (
                    <NavRow
                      key={item.id}
                      item={item}
                      active={isActive(pathname, item)}
                      collapsed={collapsed}
                      onPress={() => navigate(item.route)}
                      theme={theme}
                    />
                  ))}
                </>
              );
            })()}
          </ScrollView>

          {/* Bottom Fixed FAB Area - Positioned absolutely over the ScrollView */}
          <View
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
              backgroundColor: theme.colors.surface,
            }}
          >
            <CreateFAB
              collapsed={collapsed}
              theme={theme}
              isBusinessMode={isBusinessMode}
              onPress={() =>
                navigate(
                  isBusinessMode
                    ? '/(app)/vendor/business/create'
                    : '/quick-actions',
                )
              }
            />
          </View>
        </View>

        {/* Collapse toggle tab */}
        <TouchableOpacity
          onPress={onToggleCollapsed}
          style={[
            rootStyles.collapseTab,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.borderStrong,
            },
          ]}
          activeOpacity={0.7}
        >
          <AppIcon
            name={collapsed ? 'chevron-right' : 'chevron-left'}
            size={15}
            color={theme.colors.textPrimary}
          />
        </TouchableOpacity>
      </Animated.View>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ROOT STYLES
// ─────────────────────────────────────────────────────────────────────────────
const rootStyles = StyleSheet.create({
  backdrop: { zIndex: 150 },
  floatingCard: {
    position: 'absolute',
    zIndex: 200,
    borderRadius: CARD_RADIUS,
  },
  collapseTab: {
    position: 'absolute',
    right: -14,
    top: '50%',
    marginTop: -18,
    width: 26,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  collapseTabIcon: {
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 18,
  },
});
