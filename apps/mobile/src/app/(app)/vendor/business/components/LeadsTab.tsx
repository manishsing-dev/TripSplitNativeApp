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
import { formatDate } from '../../../../../utils/formatters';
import { haptics } from '../../../../../utils/haptics';

import {
  leadChannelLabels,
  type LeadChannel,
  type VendorLeadsPage,
} from '../../../../../utils/vendorLeadsPage';

interface LeadsTabProps {
  page: number;
  data?: VendorLeadsPage;
  loading: boolean;
  unavailable: boolean;
  onPageChange: (page: number) => void;
  onRetry: () => void;
}

type LeadFilter = 'all' | LeadChannel;
const filters: LeadFilter[] = [
  'all',
  'call',
  'whatsapp',
  'directions',
  'enquiry',
  'availability_request',
  'other',
];
const labels: Record<LeadFilter, string> = {
  all: 'All',
  call: 'Calls',
  whatsapp: 'WhatsApp',
  directions: 'Directions',
  enquiry: 'Enquiries',
  availability_request: 'Availability',
  other: 'Other',
};

export function LeadsTab({
  page,
  data,
  loading,
  unavailable,
  onPageChange,
  onRetry,
}: LeadsTabProps) {
  const theme = useTheme();
  const [filter, setFilter] = useState<LeadFilter>('all');
  const rows = data?.leads;
  const visible = useMemo(
    () =>
      (rows || []).filter(row => filter === 'all' || row.channel === filter),
    [rows, filter],
  );
  if (unavailable)
    return (
      <EmptyState
        icon="alert-circle"
        title="Activity unavailable"
        description="We couldn't verify the current listing's activity. Retry before reviewing it."
        actionLabel="Retry"
        onAction={onRetry}
      />
    );
  if (loading || !data || data.pagination.page !== page)
    return (
      <EmptyState
        icon="clock"
        title="Loading activity"
        description="Checking this listing's latest interactions."
      />
    );
  const { total, totalPages, limit } = data.pagination;
  const first = rows?.length ? (page - 1) * limit + 1 : 0;
  const last = rows?.length ? first + rows.length - 1 : 0;
  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
          Traveler Activity ({total})
        </Text>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          Intent logs, not confirmed calls, messages or bookings.
        </Text>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          {total === 0
            ? 'No recorded activity'
            : rows?.length
              ? `Showing ${first}–${last} of ${total}. Filters apply to this page.`
              : `No activity on this page. ${total} total; choose a different page.`}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterStrip}
      >
        {filters.map(key => {
          const count = data.leads.filter(
            row => key === 'all' || row.channel === key,
          ).length;
          const selected = filter === key;
          return (
            <TouchableOpacity
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                haptics.selection();
                setFilter(key);
              }}
              style={[
                styles.filterTab,
                {
                  backgroundColor: selected
                    ? theme.colors.primary
                    : theme.colors.surface,
                  borderColor: selected
                    ? theme.colors.primary
                    : theme.colors.borderLight,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterTabText,
                  {
                    color: selected
                      ? theme.colors.textInverse
                      : theme.colors.textPrimary,
                  },
                ]}
              >
                {labels[key]} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {visible.length === 0 ? (
        <EmptyState
          icon="activity"
          title={
            total === 0
              ? 'No recorded interactions'
              : 'No matching activity on this page'
          }
          description={
            total === 0
              ? 'Traveler activity will appear when the listing records an interaction.'
              : 'Try another filter or page.'
          }
          actionLabel={filter !== 'all' ? 'Show all on this page' : undefined}
          onAction={filter !== 'all' ? () => setFilter('all') : undefined}
        />
      ) : (
        visible.map(lead => {
          const isCall = lead.channel === 'call',
            isWhatsApp = lead.channel === 'whatsapp';
          return (
            <View
              key={lead.id}
              style={[
                styles.leadCard,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <View style={styles.cardRow}>
                <View
                  style={[
                    styles.iconCircle,
                    {
                      backgroundColor: isWhatsApp
                        ? theme.colors.successBg
                        : isCall
                          ? theme.colors.infoLight
                          : theme.colors.primaryBg,
                    },
                  ]}
                >
                  <AppIcon
                    name={
                      isWhatsApp
                        ? 'message-circle'
                        : isCall
                          ? 'phone'
                          : lead.channel === 'directions'
                            ? 'navigation'
                            : 'activity'
                    }
                    size={16}
                    color={
                      isWhatsApp
                        ? theme.colors.success
                        : isCall
                          ? theme.colors.info
                          : theme.colors.primary
                    }
                  />
                </View>
                <View style={styles.infoCol}>
                  <Text
                    style={[
                      styles.leadTitle,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {leadChannelLabels[lead.channel]}
                  </Text>
                  <Text
                    style={[
                      styles.leadDate,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    Logged:{' '}
                    {lead.createdAt
                      ? formatDate(lead.createdAt)
                      : 'Date unavailable'}
                  </Text>
                </View>
                <Badge
                  label={
                    lead.status === 'unknown'
                      ? 'Status unavailable'
                      : lead.status.toUpperCase()
                  }
                  variant="neutral"
                />
              </View>
            </View>
          );
        })
      )}
      {(totalPages > 1 || page > 1) && (
        <View style={styles.pagination}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Previous activity page"
            accessibilityState={{ disabled: page <= 1 }}
            disabled={page <= 1}
            style={[
              styles.filterTab,
              {
                borderColor: theme.colors.borderLight,
                opacity: page <= 1 ? 0.5 : 1,
              },
            ]}
            onPress={() => {
              setFilter('all');
              onPageChange(page - 1);
            }}
          >
            <Text style={{ color: theme.colors.textPrimary }}>Previous</Text>
          </TouchableOpacity>
          <Text style={{ color: theme.colors.textSecondary }}>
            Page {page} of {Math.max(1, totalPages)}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Next activity page"
            accessibilityState={{ disabled: page >= totalPages }}
            disabled={page >= totalPages}
            style={[
              styles.filterTab,
              {
                borderColor: theme.colors.borderLight,
                opacity: page >= totalPages ? 0.5 : 1,
              },
            ]}
            onPress={() => {
              setFilter('all');
              onPageChange(page + 1);
            }}
          >
            <Text style={{ color: theme.colors.textPrimary }}>Next</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  headerRow: {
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
  filterStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    marginBottom: 6,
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
  leadCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
  },
  leadTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  leadDate: {
    fontSize: 11,
    marginTop: 2,
  },
});
