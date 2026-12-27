import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../providers/ThemeProvider';
import AppIcon from '../common/AppIcon';
import { UniversalServiceCard } from '../local/UniversalServiceCard';
import { Typography } from '../ui/Typography';
import { haptics } from '../../utils/haptics';
import {
  bookingSnapshotMoney,
  serverCurrencyExponent,
} from '../../utils/bookingSnapshotMoney';
import { exactMinorV1 } from '../../utils/money/exactExpenseV1';

export interface LiveListingPreviewBannerProps {
  businessName?: string;
  category?: string;
  city?: string;
  coverPhotoUrl?: string | null;
  isVerified?: boolean;
  reviewCount?: number;
  rating?: number;
  serviceName?: string;
  serviceType?: string;
  basePriceMajor?: number | string;
  currency?: string;
  priceUnit?: string;
  attributes?: Record<string, any>;
  defaultExpanded?: boolean;
  testID?: string;
}

/**
 * Collapsible real-time traveler preview powered by UniversalServiceCard.
 * Displays the "New Listing" draft state when reviewCount === 0 and falls
 * back to category placeholder artwork until a cover photo is attached.
 */
export function LiveListingPreviewBanner({
  businessName,
  category = 'stay',
  city,
  coverPhotoUrl,
  isVerified = false,
  reviewCount = 0,
  rating,
  serviceName,
  serviceType,
  basePriceMajor,
  currency,
  priceUnit,
  attributes,
  defaultExpanded = true,
  testID = 'storefront-live-preview',
}: LiveListingPreviewBannerProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(defaultExpanded);

  const rawPrice = String(basePriceMajor ?? '').trim();
  const exponent = serverCurrencyExponent(currency);
  const exactMinor =
    exponent !== null && /^\d+(?:\.\d+)?$/.test(rawPrice)
      ? exactMinorV1(Number(rawPrice), exponent)
      : null;
  const price = bookingSnapshotMoney(exactMinor, currency);

  const syntheticBusiness = useMemo(
    () =>
      ({
        id: 'draft-preview',
        businessName: businessName?.trim() || 'Your Storefront Listing',
        category: category || 'stay',
        city: city?.trim() || 'Your Destination',
        isVerified,
        reviewCount,
        rating: reviewCount > 0 ? rating : undefined,
        media: coverPhotoUrl ? [{ url: coverPhotoUrl }] : [],
        attributes: attributes || {},
      }) as any,
    [
      attributes,
      businessName,
      category,
      city,
      coverPhotoUrl,
      isVerified,
      rating,
      reviewCount,
    ],
  );

  const syntheticService = useMemo(
    () =>
      ({
        id: 'draft-service-preview',
        serviceName: serviceName?.trim() || 'Signature Experience',
        serviceType: serviceType || 'package',
        basePriceMinor: price?.minor,
        currency: price?.currency,
        priceUnit: priceUnit || 'per unit',
        attributes: attributes || {},
      }) as any,
    [
      attributes,
      price?.minor,
      price?.currency,
      priceUnit,
      serviceName,
      serviceType,
    ],
  );

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <Pressable
        onPress={() => {
          haptics.selection();
          setExpanded(prev => !prev);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        testID={`${testID}-toggle`}
        style={styles.headerRow}
      >
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: theme.colors.primaryBg },
            ]}
          >
            <AppIcon name="eye" size={15} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="body"
              weight="bold"
              style={{ color: theme.colors.textPrimary, fontSize: 14 }}
            >
              Live Traveler Card Preview
            </Typography>
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary, fontSize: 11 }}
              numberOfLines={1}
            >
              Updates live as you enter pricing, title & photos
            </Typography>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View
            style={[
              styles.liveBadge,
              {
                backgroundColor: theme.colors.successBg,
              },
            ]}
          >
            <Text
              style={[styles.liveBadgeText, { color: theme.colors.success }]}
            >
              LIVE
            </Text>
          </View>
          <AppIcon
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={theme.colors.textSecondary}
          />
        </View>
      </Pressable>

      {expanded ? (
        <View style={styles.cardWrap}>
          <UniversalServiceCard
            variant="editorial"
            business={syntheticBusiness}
            service={syntheticService}
            onPress={() => {}}
            onActionPress={() => {}}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 12,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  liveBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  cardWrap: {
    paddingTop: 4,
  },
});

export default LiveListingPreviewBanner;
