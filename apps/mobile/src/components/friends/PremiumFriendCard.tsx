import { currencyLines } from '../../formatters/dashboardBalances';
// components/friends/PremiumFriendCard.tsx
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import { haptics } from '../../utils/haptics';
import { Avatar } from '../ui/Avatar';
import AppIcon from '../common/AppIcon';
import type { Theme } from '../../theme';

interface PremiumFriendCardProps {
  friend: any;
  isSelected?: boolean;
  onPress: () => void;
  onAction?: (action: 'message' | 'trip' | 'settle' | 'more') => void;
}

export function PremiumFriendCard({
  friend,
  isSelected,
  onPress,
  onAction,
}: PremiumFriendCardProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const balance = Number(friend.settlementBalance || 0);
  const hasBalance = balance !== 0 || friend.settlementBalance == null;
  const isOwed = balance > 0;

  return (
    <Pressable
      onPress={() => {
        haptics.light();
        onPress();
      }}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: isSelected
            ? theme.colors.surfaceElevated
            : theme.colors.surface,
          borderColor: isSelected ? theme.colors.accent : theme.colors.border,
        },
        isSelected && styles.cardSelected,
        pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] },
      ]}
    >
      {/* Active Left Indicator Pill */}
      {isSelected && (
        <View
          style={[
            styles.activeIndicator,
            { backgroundColor: theme.colors.accent },
          ]}
        />
      )}

      {/* Main Single-Row Compact Content */}
      <View style={styles.cardContent}>
        <Avatar
          url={friend.photoURL}
          fallback={friend.displayName?.charAt(0)?.toUpperCase() || '?'}
          size="sm"
          online={friend.isOnline}
        />

        <View style={styles.infoCol}>
          <View style={styles.nameRow}>
            <Text
              style={[
                styles.nameText,
                {
                  color: isSelected
                    ? theme.colors.accent
                    : theme.colors.textPrimary,
                },
              ]}
              numberOfLines={1}
            >
              {friend.displayName}
            </Text>
            {friend.isFavorite && (
              <AppIcon name="star" size={12} color="#F59E0B" />
            )}
          </View>
          <View style={styles.subRow}>
            <Text
              style={[styles.handleText, { color: theme.colors.textTertiary }]}
              numberOfLines={1}
            >
              {friend.email || `@${friend.username || 'traveler'}`}
            </Text>
            {Boolean(friend.totalSharedTrips || friend.tripsTogether) && (
              <>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: theme.colors.textTertiary },
                  ]}
                />
                <Text
                  style={[
                    styles.tripsText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {friend.totalSharedTrips || friend.tripsTogether}{' '}
                  {(friend.totalSharedTrips || friend.tripsTogether) === 1
                    ? 'trip'
                    : 'trips'}
                </Text>
              </>
            )}
          </View>
        </View>

        <View style={styles.rightCol}>
          {hasBalance ? (
            <View
              style={[
                styles.balanceTag,
                {
                  backgroundColor: isOwed
                    ? 'rgba(16,185,129,0.12)'
                    : 'rgba(239,68,68,0.12)',
                },
              ]}
            >
              <Text
                style={[
                  styles.balanceText,
                  { color: isOwed ? '#059669' : '#DC2626' },
                ]}
              >
                {currencyLines(friend, 'settlementBalance')}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.balanceTag,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255,255,255,0.06)'
                    : '#F1F5F9',
                },
              ]}
            >
              <Text
                style={[
                  styles.balanceText,
                  { color: theme.colors.textTertiary },
                ]}
              >
                Settled
              </Text>
            </View>
          )}

          {onAction && (
            <Pressable
              onPress={e => {
                e.stopPropagation();
                haptics.light();
                onAction('more');
              }}
              style={[
                styles.moreBtn,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255,255,255,0.06)'
                    : 'rgba(0,0,0,0.04)',
                },
              ]}
              hitSlop={8}
            >
              <AppIcon
                name="more-horizontal"
                size={14}
                color={theme.colors.textSecondary}
              />
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    card: {
      position: 'relative',
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderWidth: 1,
      overflow: 'hidden',
      marginVertical: 3,

      ...Platform.select({
        web: {
          boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
          transition: 'all 0.15s ease',
          cursor: 'pointer',
        } as any,

        default: {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.05,
          shadowRadius: 4,
          elevation: 1,
        },
      }),
    },
    activeIndicator: {
      position: 'absolute',
      left: 0,
      top: 8,
      bottom: 8,
      width: 3.5,
      borderTopRightRadius: 3,
      borderBottomRightRadius: 3,
    },
    cardSelected: {
      borderWidth: 1.5,

      ...Platform.select({
        web: {
          boxShadow: '0 4px 16px rgba(0,0,0,0.14)',
        } as any,

        default: {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.12,
          shadowRadius: 6,
          elevation: 3,
        },
      }),
    },
    cardContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    infoCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    nameText: {
      fontSize: 13.5,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    subRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    handleText: {
      fontSize: 11,
      fontWeight: '500',
      flexShrink: 1,
    },
    tripsText: {
      fontSize: 11,
      fontWeight: '600',
    },
    dot: {
      width: 2.5,
      height: 2.5,
      borderRadius: 1.5,
    },
    rightCol: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginLeft: 'auto',
      flexShrink: 0,
    },
    moreBtn: {
      width: 26,
      height: 26,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    balanceTag: {
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
    },
    balanceText: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
  });
}
