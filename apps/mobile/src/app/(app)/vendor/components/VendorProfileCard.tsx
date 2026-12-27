import React from 'react';
import { View, StyleSheet, Text, Platform, Pressable } from 'react-native';
import { useTheme } from '../../../../providers/ThemeProvider';
import AppIcon from '../../../../components/common/AppIcon';
import { VendorProfile } from '../../../../types/local.types';
import { formatDate } from '../../../../utils/formatters';

interface VendorProfileCardProps {
  profile?: VendorProfile | null;
  userEmail?: string;
  userName?: string;
  onRefresh?: () => void;
}

export function VendorProfileCard({
  profile,
  userEmail,
  userName,
  onRefresh,
}: VendorProfileCardProps) {
  const theme = useTheme();

  const status =
    typeof profile?.status === 'string' ? profile.status.toUpperCase() : '';
  if (!profile || !['ACTIVE', 'SUSPENDED'].includes(status)) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.borderLight,
          },
        ]}
      >
        <Text
          accessibilityRole="alert"
          style={{ color: theme.colors.textPrimary, fontWeight: '700' }}
        >
          Business account unavailable
        </Text>
        <Text style={{ color: theme.colors.textSecondary, marginTop: 6 }}>
          Verify your current partner account before viewing its status.
        </Text>
        {onRefresh && (
          <Pressable
            accessibilityRole="button"
            onPress={onRefresh}
            hitSlop={8}
            style={{ paddingVertical: 12 }}
          >
            <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>
              Retry
            </Text>
          </Pressable>
        )}
      </View>
    );
  }
  const displayName = profile.name || userName || 'Business Partner';
  const displayEmail = profile.email || userEmail || 'Email unavailable';
  const isActive = status === 'ACTIVE';
  const initial = displayName.charAt(0).toUpperCase() || 'B';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.borderLight,
        },
      ]}
    >
      <View style={styles.row}>
        {/* Monogram Crest Avatar */}
        <View
          style={[
            styles.avatarBox,
            {
              backgroundColor: theme.colors.primary,
              borderColor: theme.colors.borderLight,
            },
          ]}
        >
          <Text
            style={[
              styles.avatarInitial,
              {
                color: theme.colors.textInverse,
                fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
              },
            ]}
          >
            {initial}
          </Text>
        </View>

        {/* Partner Info */}
        <View style={styles.infoCol}>
          <View style={styles.nameRow}>
            <Text
              style={[styles.nameText, { color: theme.colors.textPrimary }]}
              numberOfLines={1}
            >
              {displayName}
            </Text>
            {isActive ? (
              <View style={styles.verifiedIconWrap}>
                <AppIcon
                  name="check-circle"
                  size={14}
                  color={theme.colors.success}
                />
              </View>
            ) : null}
          </View>

          <Text
            style={[styles.emailText, { color: theme.colors.textSecondary }]}
            numberOfLines={1}
          >
            {displayEmail}
          </Text>

          <View style={styles.partnerBadgeRow}>
            <View
              style={[
                styles.partnerPill,
                {
                  backgroundColor: !isActive
                    ? theme.colors.dangerBg
                    : theme.colors.primaryBg,
                  borderColor: !isActive
                    ? theme.colors.danger
                    : theme.colors.primary,
                },
              ]}
            >
              <Text
                style={[
                  styles.partnerPillText,
                  {
                    color: !isActive
                      ? theme.colors.danger
                      : theme.colors.primary,
                  },
                ]}
              >
                {!isActive ? 'Account Paused' : 'Partner Account'}
              </Text>
            </View>
            {profile?.createdAt ? (
              <Text
                style={[styles.sinceText, { color: theme.colors.textTertiary }]}
              >
                Member since {formatDate(profile.createdAt)}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Active Status Pill */}
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: isActive
                ? theme.colors.successBg
                : theme.colors.dangerBg,
              borderColor: isActive
                ? theme.colors.success
                : theme.colors.danger,
            },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: isActive
                  ? theme.colors.success
                  : theme.colors.danger,
              },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              {
                color: isActive ? theme.colors.success : theme.colors.danger,
              },
            ]}
          >
            {isActive ? 'ACTIVE' : 'SUSPENDED'}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    marginBottom: 14,
    borderWidth: 1,
    padding: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 20,
    fontWeight: '800',
  },
  infoCol: {
    flex: 1,
    marginHorizontal: 12,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  nameText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  verifiedIconWrap: {
    paddingTop: 1,
  },
  emailText: {
    fontSize: 12,
    marginTop: 2,
  },
  partnerBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  partnerPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  partnerPillText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  sinceText: {
    fontSize: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
