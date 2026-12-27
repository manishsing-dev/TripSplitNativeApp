import React, { useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Text,
  Platform,
  ScrollView,
} from 'react-native';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import { Badge } from '../../../../../components/ui/Badge';
import { EmptyState } from '../../../../../components/ui/EmptyState';
import { BusinessOffer } from '../../../../../types/local.types';
import {
  offerDisplayState,
  offerDateLabel,
  type OfferDisplayState,
} from '../../../../../utils/vendorOffer';
import { haptics } from '../../../../../utils/haptics';

interface OffersTabProps {
  offers: BusinessOffer[];
  isLoading?: boolean;
  unavailable?: boolean;
  onRetry?: () => void;
  onAddOffer: () => void;
  onToggleStatus: (offerId: string, currentStatus: string) => void;
  onDeleteOffer: (offerId: string) => void;
}

type OfferStatusFilter = 'ALL' | OfferDisplayState;

export function OffersTab({
  offers,
  isLoading = false,
  unavailable = false,
  onRetry,
  onAddOffer,
  onToggleStatus,
  onDeleteOffer,
}: OffersTabProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<OfferStatusFilter>('ALL');

  const safeOffers: BusinessOffer[] = useMemo(() => {
    if (Array.isArray(offers)) return offers;
    const raw = offers as any;
    if (Array.isArray(raw?.offers)) return raw.offers;
    if (Array.isArray(raw?.data)) return raw.data;
    return [];
  }, [offers]);

  const now = Date.now();
  const counts = {
    ALL: safeOffers.length,
    ACTIVE: safeOffers.filter(o => offerDisplayState(o, now) === 'ACTIVE')
      .length,
    PAUSED: safeOffers.filter(o => offerDisplayState(o, now) === 'PAUSED')
      .length,
    SCHEDULED: safeOffers.filter(o => offerDisplayState(o, now) === 'SCHEDULED')
      .length,
    EXPIRED: safeOffers.filter(o => offerDisplayState(o, now) === 'EXPIRED')
      .length,
    UNKNOWN: safeOffers.filter(o => offerDisplayState(o, now) === 'UNKNOWN')
      .length,
  };
  const filteredOffers = safeOffers.filter(
    o => filter === 'ALL' || offerDisplayState(o, now) === filter,
  );

  if (unavailable)
    return (
      <EmptyState
        icon="alert-circle"
        title="Offers unavailable"
        description="The offer list could not be verified. Retry before editing offers."
        actionLabel="Retry"
        onAction={onRetry}
      />
    );
  if (isLoading)
    return (
      <EmptyState
        icon="clock"
        title="Loading offers"
        description="Checking current promotions…"
      />
    );

  return (
    <View style={styles.container}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
            Promotions & Deals ({safeOffers.length})
          </Text>
          <Text
            style={[styles.subtitle, { color: theme.colors.textSecondary }]}
          >
            Seasonal packages, discount vouchers, and limited-time rates
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            haptics.light();
            onAddOffer();
          }}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
        >
          <AppIcon name="plus" size={13} color={theme.colors.textInverse} />
          <Text
            style={[styles.addBtnText, { color: theme.colors.textInverse }]}
          >
            New Offer
          </Text>
        </TouchableOpacity>
      </View>

      {/* Filter Tabs Strip */}
      {safeOffers.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          {(
            [
              { key: 'ALL', label: 'All' },
              { key: 'ACTIVE', label: 'Active' },
              { key: 'SCHEDULED', label: 'Scheduled' },
              { key: 'PAUSED', label: 'Paused' },
              { key: 'EXPIRED', label: 'Expired' },
              { key: 'UNKNOWN', label: 'Needs review' },
            ] as const
          )
            .filter(tab => tab.key !== 'UNKNOWN' || counts.UNKNOWN > 0)
            .map(tab => {
              const isSelected = filter === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  activeOpacity={0.8}
                  onPress={() => {
                    haptics.selection();
                    setFilter(tab.key);
                  }}
                  style={[
                    styles.filterTab,
                    {
                      backgroundColor: isSelected
                        ? theme.colors.primary
                        : theme.colors.surface,
                      borderColor: isSelected
                        ? theme.colors.primary
                        : theme.colors.borderLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      {
                        color: isSelected
                          ? theme.colors.textInverse
                          : theme.colors.textPrimary,
                      },
                    ]}
                  >
                    {tab.label} ({counts[tab.key]})
                  </Text>
                </TouchableOpacity>
              );
            })}
        </ScrollView>
      )}

      {/* Offers Feed */}
      {filteredOffers.length === 0 ? (
        <EmptyState
          icon="tag"
          title={
            safeOffers.length === 0
              ? 'No promotional deals yet'
              : `No ${filter.toLowerCase()} offers`
          }
          description={
            safeOffers.length === 0
              ? 'Create special discount packages or seasonal promotions to attract reservations.'
              : `You do not have any promotional deals currently in "${filter.toLowerCase()}" status.`
          }
          actionLabel={
            safeOffers.length === 0
              ? 'Create First Offer'
              : filter !== 'ALL'
                ? 'Show All Deals'
                : undefined
          }
          onAction={
            safeOffers.length === 0
              ? onAddOffer
              : filter !== 'ALL'
                ? () => setFilter('ALL')
                : undefined
          }
        />
      ) : (
        filteredOffers.map(offer => {
          const state = offerDisplayState(offer, now);
          const isActive = state === 'ACTIVE';
          const isEnabled = offer.status === 'active';
          const canToggle = state !== 'UNKNOWN' && state !== 'EXPIRED';
          return (
            <View
              key={offer.id}
              style={[
                styles.offerCard,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <View style={styles.offerHeader}>
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                >
                  <Badge
                    label={offer.discountType || 'SPECIAL PROMO'}
                    variant={isActive ? 'warning' : 'neutral'}
                  />
                  <Badge
                    label={state === 'UNKNOWN' ? 'NEEDS REVIEW' : state}
                    variant={isActive ? 'verified' : 'neutral'}
                  />
                </View>

                <TouchableOpacity
                  onPress={() => {
                    haptics.light();
                    onDeleteOffer(offer.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete offer ${offer.title}`}
                  style={styles.deleteBtn}
                >
                  <AppIcon
                    name="trash-2"
                    size={14}
                    color={theme.colors.danger}
                  />
                </TouchableOpacity>
              </View>

              <Text
                style={[styles.offerTitle, { color: theme.colors.textPrimary }]}
              >
                {offer.title}
              </Text>

              {offer.description ? (
                <Text
                  style={[
                    styles.offerDescription,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {offer.description}
                </Text>
              ) : null}

              <View style={styles.offerFooter}>
                <Text
                  style={[
                    styles.expiryText,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  {offer.startAt
                    ? `Starts: ${offerDateLabel(offer.startAt)}\n`
                    : ''}
                  {offer.endAt
                    ? `Ends: ${offerDateLabel(offer.endAt)}`
                    : 'No end date'}
                </Text>

                {canToggle && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`${isEnabled ? 'Pause' : 'Activate'} offer ${offer.title}`}
                    onPress={() => {
                      haptics.selection();
                      onToggleStatus(offer.id, offer.status);
                    }}
                    style={[
                      styles.toggleBtn,
                      {
                        backgroundColor: theme.colors.primaryBg,
                        borderColor: theme.colors.borderLight,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.toggleBtnText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {isEnabled ? 'Pause Deal' : 'Activate Deal'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    marginBottom: 4,
  },
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  offerCard: {
    borderRadius: 16,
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
  offerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deleteBtn: {
    padding: 4,
  },
  offerTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 10,
  },
  offerDescription: {
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  offerFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(150, 150, 150, 0.1)',
  },
  expiryText: {
    fontSize: 11,
  },
  toggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
