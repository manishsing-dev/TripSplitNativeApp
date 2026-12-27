// apps/mobile/src/app/(app)/explore/compare.tsx
import React, { useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../../../providers/ThemeProvider';
import { Typography } from '../../../components/ui/Typography';
import { GlassCard } from '../../../components/ui/GlassCard';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { EmptyState } from '../../../components/ui/EmptyState';
import AppIcon from '../../../components/common/AppIcon';
import {
  useCompareBusinesses,
  useDestinationBusinesses,
} from '../../../hooks/useLocal';
import {
  reviewBusinessListingPrice,
  formatListingPrice,
} from '../../../utils/listingPrice';

export default function CompareScreen() {
  const params = useLocalSearchParams<{ ids?: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [idsInput, setIdsInput] = useState(params.ids || '');
  const { data: businesses = [], isLoading } = useCompareBusinesses(idsInput);

  // Recommendations for empty state or adding more
  const { data: popularInGoa = [] } = useDestinationBusinesses('Goa', 'India');

  const removeBusiness = (idToRemove: string) => {
    const remaining = idsInput
      .split(',')
      .map(id => id.trim())
      .filter(id => id && id !== idToRemove);
    setIdsInput(remaining.join(','));
  };

  const addBusiness = (newId: string) => {
    const existing = idsInput
      .split(',')
      .map(id => id.trim())
      .filter(Boolean);
    if (!existing.includes(newId)) {
      existing.push(newId);
      setIdsInput(existing.join(','));
    }
  };

  return (
    <GlobalBackground>
      <View
        style={[
          styles.container,
          { paddingTop: insets.top + (Platform.OS === 'web' ? 16 : 8) },
        ]}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <AppIcon
              name="arrow-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Typography
              variant="h2"
              weight="bold"
              style={{ color: theme.colors.textPrimary }}
            >
              Compare Options
            </Typography>
            <Typography
              variant="caption"
              style={{ color: theme.colors.textSecondary }}
            >
              Side-by-side amenity, pricing & review comparison
            </Typography>
          </View>
        </View>

        {businesses.length === 0 && !isLoading ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
            showsVerticalScrollIndicator={false}
          >
            <EmptyState
              icon="columns"
              title="No businesses selected for comparison"
              description="Pick options from the Explore directory, or tap below to compare top verified stays."
              actionLabel="Browse Stays & Activities"
              onAction={() => router.push('/(app)/explore' as any)}
            />

            {/* Quick 1-tap comparison presets */}
            {popularInGoa.length >= 2 && (
              <View style={{ marginTop: 24 }}>
                <Typography
                  variant="body"
                  weight="bold"
                  style={{ color: theme.colors.textPrimary, marginBottom: 4 }}
                >
                  ⚡ Suggested Comparison
                </Typography>
                <Typography
                  variant="caption"
                  style={{
                    color: theme.colors.textSecondary,
                    marginBottom: 12,
                  }}
                >
                  Compare top rated stays in Goa:
                </Typography>

                <GlassCard
                  variant="prominent"
                  padding="md"
                  style={styles.presetCard}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: theme.colors.textPrimary }}
                        numberOfLines={1}
                      >
                        1. {popularInGoa[0].businessName}
                      </Typography>
                      <Typography
                        variant="caption"
                        style={{ color: theme.colors.textSecondary }}
                      >
                        ★ {popularInGoa[0].rating?.toFixed(1) || '4.8'} ·{' '}
                        {popularInGoa[0].category}
                      </Typography>
                    </View>

                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: theme.colors.primary }}
                    >
                      VS
                    </Typography>

                    <View style={{ flex: 1 }}>
                      <Typography
                        variant="caption"
                        weight="bold"
                        style={{ color: theme.colors.textPrimary }}
                        numberOfLines={1}
                      >
                        2. {popularInGoa[1].businessName}
                      </Typography>
                      <Typography
                        variant="caption"
                        style={{ color: theme.colors.textSecondary }}
                      >
                        ★ {popularInGoa[1].rating?.toFixed(1) || '4.9'} ·{' '}
                        {popularInGoa[1].category}
                      </Typography>
                    </View>
                  </View>

                  <Button
                    title="Compare These Stays"
                    variant="primary"
                    size="sm"
                    onPress={() =>
                      setIdsInput(`${popularInGoa[0].id},${popularInGoa[1].id}`)
                    }
                    style={{ marginTop: 12 }}
                  />
                </GlassCard>
              </View>
            )}
          </ScrollView>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[
              styles.compareDeck,
              { paddingBottom: insets.bottom + 40 },
            ]}
          >
            {businesses.map((b: any) => {
              const coverMedia =
                b.media?.find(
                  (m: any) =>
                    m.mediaType === 'cover' ||
                    m.moderationStatus === 'APPROVED',
                ) || b.media?.[0];
              const imageUrl =
                coverMedia?.url ||
                'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600';

              return (
                <GlassCard
                  key={b.id}
                  variant="subtle"
                  padding="md"
                  style={styles.compareCard}
                >
                  {/* Top card header with close button */}
                  <View style={styles.cardHeader}>
                    <Badge label={b.category} variant="primary" />
                    <TouchableOpacity
                      onPress={() => removeBusiness(b.id)}
                      style={styles.closeBtn}
                    >
                      <AppIcon
                        name="x"
                        size={14}
                        color={theme.colors.textTertiary}
                      />
                    </TouchableOpacity>
                  </View>

                  {/* Thumbnail */}
                  <Image
                    source={{ uri: imageUrl }}
                    style={styles.thumbnail}
                    resizeMode="cover"
                  />

                  <Typography
                    variant="h3"
                    weight="bold"
                    style={{ color: theme.colors.textPrimary, marginTop: 8 }}
                    numberOfLines={2}
                  >
                    {b.businessName}
                  </Typography>

                  <Typography
                    variant="caption"
                    style={{ color: theme.colors.textSecondary, marginTop: 2 }}
                    numberOfLines={1}
                  >
                    📍 {b.city}, {b.country}
                  </Typography>

                  {/* Rating */}
                  <View style={[styles.statRow, { marginTop: 12 }]}>
                    <Typography
                      variant="caption"
                      style={{ color: theme.colors.textSecondary }}
                    >
                      Rating:
                    </Typography>
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: '#F59E0B' }}
                    >
                      ★ {b.rating ? b.rating.toFixed(1) : 'New'} (
                      {b.reviewCount || 0})
                    </Typography>
                  </View>

                  {/* Price */}
                  <View style={styles.statRow}>
                    <Typography
                      variant="caption"
                      style={{ color: theme.colors.textSecondary }}
                    >
                      Price:
                    </Typography>
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: theme.colors.primary }}
                    >
                      {formatListingPrice(reviewBusinessListingPrice(b))}
                    </Typography>
                  </View>

                  {/* Distance */}
                  {b.distanceKm !== undefined && (
                    <View style={styles.statRow}>
                      <Typography
                        variant="caption"
                        style={{ color: theme.colors.textSecondary }}
                      >
                        Distance:
                      </Typography>
                      <Typography
                        variant="caption"
                        style={{ color: theme.colors.textPrimary }}
                      >
                        {b.distanceKm.toFixed(1)} km
                      </Typography>
                    </View>
                  )}

                  {/* Verification */}
                  <View style={styles.statRow}>
                    <Typography
                      variant="caption"
                      style={{ color: theme.colors.textSecondary }}
                    >
                      Verification:
                    </Typography>
                    <Badge
                      label={
                        b.verificationStatus?.toUpperCase() === 'VERIFIED'
                          ? '✓ Verified'
                          : 'Standard'
                      }
                      variant={
                        b.verificationStatus?.toUpperCase() === 'VERIFIED'
                          ? 'verified'
                          : 'neutral'
                      }
                    />
                  </View>

                  <TouchableOpacity
                    onPress={() =>
                      router.push(`/(app)/explore/business/${b.id}` as any)
                    }
                    style={[
                      styles.viewBtn,
                      { backgroundColor: theme.colors.primary, marginTop: 16 },
                    ]}
                  >
                    <Typography
                      variant="caption"
                      weight="bold"
                      style={{ color: theme.colors.textInverse }}
                    >
                      View Full Details
                    </Typography>
                  </TouchableOpacity>
                </GlassCard>
              );
            })}

            {/* Add More Option Card */}
            {businesses.length < 4 && (
              <TouchableOpacity
                onPress={() => router.push('/(app)/explore' as any)}
                activeOpacity={0.8}
                style={[
                  styles.addCard,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.borderLight,
                  },
                ]}
              >
                <AppIcon name="plus" size={24} color={theme.colors.primary} />
                <Typography
                  variant="caption"
                  weight="bold"
                  style={{ color: theme.colors.textPrimary, marginTop: 8 }}
                >
                  Add Another Option
                </Typography>
                <Typography
                  variant="caption"
                  style={{
                    color: theme.colors.textSecondary,
                    textAlign: 'center',
                    marginTop: 4,
                  }}
                >
                  Browse Explore to add up to 4 places
                </Typography>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}
      </View>
    </GlobalBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  backBtn: {
    padding: 6,
  },
  presetCard: {
    borderRadius: 16,
  },
  compareDeck: {
    paddingHorizontal: 16,
    gap: 12,
  },
  compareCard: {
    width: 260,
    borderRadius: 20,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  closeBtn: {
    padding: 4,
  },
  thumbnail: {
    width: '100%',
    height: 120,
    borderRadius: 12,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  viewBtn: {
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  addCard: {
    width: 180,
    borderRadius: 20,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
});
