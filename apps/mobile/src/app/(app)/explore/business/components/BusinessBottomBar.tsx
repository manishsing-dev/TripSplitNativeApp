import React from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { tabularNumbersStyle } from '@tripsplit/design-system';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import {
  bookingSnapshotMoney,
  formatBookingSnapshotMoney,
} from '../../../../../utils/bookingSnapshotMoney';
import { haptics } from '../../../../../utils/haptics';

interface BusinessBottomBarProps {
  insetsBottom: number;
  startingPriceMinor?: number;
  currency?: string;
  isOwnListing?: boolean;
  isPreviewAsCustomer?: boolean;
  isVendorPreview?: boolean;
  onCall: () => void;
  onWhatsApp: () => void;
  onMessage?: () => void;
  onDirections: () => void;
  onRequestBooking: () => void;
  onPreviewAsCustomer?: () => void;
  onManageListing?: () => void;
}

export function BusinessBottomBar({
  insetsBottom,
  startingPriceMinor,
  currency,
  isOwnListing = false,
  isPreviewAsCustomer = false,
  isVendorPreview = false,
  onCall,
  onWhatsApp,
  onMessage,
  onDirections,
  onRequestBooking,
  onPreviewAsCustomer,
  onManageListing,
}: BusinessBottomBarProps) {
  const theme = useTheme();

  const formattedPrice =
    bookingSnapshotMoney(startingPriceMinor, currency) &&
    startingPriceMinor! > 0
      ? formatBookingSnapshotMoney(startingPriceMinor, currency)
      : null;

  return (
    <View
      style={[
        styles.dockedContainer,
        {
          paddingBottom: Math.max(insetsBottom, 12),
          backgroundColor: theme.colors.card,
          borderTopColor: theme.colors.border,
        },
      ]}
    >
      {/* Quick Concierge Actions */}
      <View style={styles.quickActions}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => {
            haptics.light();
            onCall();
          }}
          style={[
            styles.actionCircleBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderLight,
            },
          ]}
          accessibilityLabel="Call Host"
        >
          <AppIcon name="phone" size={17} color={theme.colors.textPrimary} />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => {
            haptics.light();
            onWhatsApp();
          }}
          style={[
            styles.actionCircleBtn,
            {
              backgroundColor: theme.colors.successLight,
              borderColor: theme.colors.successBorder,
            },
          ]}
          accessibilityLabel="WhatsApp Host"
        >
          <AppIcon
            name="message-circle"
            size={17}
            color={theme.colors.success}
          />
        </TouchableOpacity>

        {!isOwnListing && onMessage ? (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              haptics.light();
              onMessage();
            }}
            style={[
              styles.actionCircleBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderLight,
              },
            ]}
            accessibilityLabel="In-app Message Host"
          >
            <AppIcon name="mail" size={17} color={theme.colors.accent} />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => {
            haptics.light();
            onDirections();
          }}
          style={[
            styles.actionCircleBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderLight,
            },
          ]}
          accessibilityLabel="Get Directions"
        >
          <AppIcon
            name="navigation"
            size={17}
            color={theme.colors.textPrimary}
          />
        </TouchableOpacity>
      </View>

      {/* Starting Rate or Primary CTA */}
      <View style={styles.ctaWrap}>
        {formattedPrice && (
          <View style={styles.pricePreviewCol}>
            <Text
              style={[styles.fromText, { color: theme.colors.textSecondary }]}
            >
              Total Price
            </Text>
            <Text
              style={[
                styles.rateText,
                tabularNumbersStyle,
                {
                  color: theme.colors.textPrimary,
                },
              ]}
            >
              {formattedPrice}
            </Text>
          </View>
        )}

        {isVendorPreview ? (
          <View
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            testID="business-preview-only-cta"
            style={[
              styles.reserveCtaBtn,
              styles.previewOnlyBtn,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <AppIcon name="eye" size={14} color={theme.colors.textSecondary} />
            <Text
              style={[
                styles.reserveCtaText,
                { color: theme.colors.textSecondary },
              ]}
            >
              Preview Only
            </Text>
          </View>
        ) : isOwnListing ? (
          <View style={styles.ownerActionsRow}>
            {isPreviewAsCustomer && onManageListing ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  haptics.selection();
                  onManageListing();
                }}
                style={[
                  styles.previewCtaBtn,
                  { backgroundColor: theme.colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.previewCtaText,
                    { color: theme.colors.textInverse },
                  ]}
                >
                  Manage
                </Text>
              </TouchableOpacity>
            ) : onPreviewAsCustomer ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  haptics.selection();
                  onPreviewAsCustomer();
                }}
                style={[
                  styles.previewCtaBtn,
                  { backgroundColor: theme.colors.primary },
                ]}
              >
                <Text
                  style={[
                    styles.previewCtaText,
                    { color: theme.colors.textInverse },
                  ]}
                >
                  Preview
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              haptics.selection();
              onRequestBooking();
            }}
            style={[
              styles.reserveCtaBtn,
              { backgroundColor: theme.colors.primary },
            ]}
          >
            <Text
              style={[styles.reserveCtaText, { color: theme.colors.accentOn }]}
            >
              Book Now →
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dockedContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    zIndex: 100,
  },
  quickActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  previewOnlyBtn: {
    borderWidth: 1,
    gap: 6,
    opacity: 0.9,
  },
  ctaWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },
  pricePreviewCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingLeft: 4,
  },
  fromText: {
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  rateText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  reserveCtaBtn: {
    flex: 1,
    borderRadius: 24,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  reserveCtaText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  ownerActionsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  ownListingPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  ownListingPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  previewCtaBtn: {
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  previewCtaText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
