import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  RefreshControl,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../providers/ThemeProvider';
import { useReceipts, useTripReceipts } from '../../../hooks/useReceipts';
import { PrivateReceiptImage } from '../../../components/PrivateReceiptImage';
import { formatCurrency } from '../../../utils/formatters';
import { haptics } from '../../../utils/haptics';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import AppIcon from '../../../components/common/AppIcon';
import GlobalLoader from '../../../components/common/GlobalLoader';

const STATUS_FILTERS = [
  'ALL',
  'COMPLETED',
  'PROCESSING',
  'REVIEWED',
  'FAILED',
] as const;

type ReceiptStatusFilter = (typeof STATUS_FILTERS)[number];

interface ReceiptItem {
  _id?: string;
  receiptId: string;
  tripId?: string;
  status?: string;
  createdAt?: string;
  extractedTotal?: number;
  image?: {
    originalUrl?: string;
    thumbnailUrl?: string;
  };
  ocrData?: {
    merchantName?: string;
    totalAmount?: number;
    currency?: string;
    confidence?: number;
    extractedItems?: unknown[];
  };
}

function getStatusVariant(
  status?: string,
): 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'COMPLETED':
    case 'REVIEWED':
      return 'success';
    case 'PROCESSING':
    case 'UPLOADED':
      return 'info';
    case 'FAILED':
      return 'danger';
    default:
      return 'warning';
  }
}

export default function ReceiptsGalleryScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  const isDesktop = Platform.OS === 'web' && width > 768;

  const [statusFilter, setStatusFilter] = useState<ReceiptStatusFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  const userQuery = useReceipts(
    statusFilter === 'ALL' ? undefined : { status: statusFilter },
  );
  const tripQuery = useTripReceipts(tripId || '');

  const activeQuery = tripId ? tripQuery : userQuery;
  const receipts: ReceiptItem[] = useMemo(() => {
    const raw = (activeQuery.data as { receipts?: ReceiptItem[] } | undefined)
      ?.receipts;
    if (!Array.isArray(raw)) return [];
    if (tripId && statusFilter !== 'ALL') {
      return raw.filter(item => item.status === statusFilter);
    }
    return raw;
  }, [activeQuery.data, tripId, statusFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptics.light();
    await activeQuery.refetch();
    setRefreshing(false);
  }, [activeQuery]);

  return (
    <GlobalBackground>
      <View style={styles.root}>
        <View
          style={[
            styles.header,
            {
              paddingTop: Platform.OS === 'web' ? 16 : insets.top + 12,
              borderBottomColor: theme.colors.borderLight,
              backgroundColor: theme.colors.surface,
            },
          ]}
        >
          <Pressable
            onPress={() => router.back()}
            style={[
              styles.iconBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            <AppIcon
              name="arrow-left"
              size={20}
              color={theme.colors.textPrimary}
            />
          </Pressable>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text
              style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
            >
              {tripId ? 'Trip Receipts' : 'My Receipts'}
            </Text>
            <Text
              style={[styles.headerSub, { color: theme.colors.textSecondary }]}
            >
              {receipts.length} uploaded receipts
            </Text>
          </View>

          <Pressable
            onPress={() => router.push('/(app)/receipts/upload' as never)}
            style={[
              styles.uploadChip,
              { backgroundColor: theme.colors.accent },
            ]}
          >
            <AppIcon name="plus" size={16} color={theme.colors.accentOn} />
            <Text
              style={[styles.uploadChipText, { color: theme.colors.accentOn }]}
            >
              Scan
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filterContent}
        >
          {STATUS_FILTERS.map(filter => {
            const active = statusFilter === filter;
            return (
              <Pressable
                key={filter}
                onPress={() => {
                  haptics.selection();
                  setStatusFilter(filter);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? theme.colors.accent
                      : theme.colors.surface,
                    borderColor: active
                      ? theme.colors.accent
                      : theme.colors.borderLight,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    {
                      color: active
                        ? theme.colors.accentOn
                        : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {filter}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            isDesktop && styles.desktopContent,
            { paddingBottom: insets.bottom + 36 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {activeQuery.isLoading ? (
            <View style={styles.centerBox}>
              <GlobalLoader
                variant="inline"
                size="large"
                color={theme.colors.accent}
              />
              <Text
                style={[
                  styles.loadingLabel,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Loading receipts...
              </Text>
            </View>
          ) : receipts.length === 0 ? (
            <EmptyState
              icon="file-text"
              title="No Receipts Found"
              description="Upload or scan a receipt photo to track OCR items and convert them into trip expenses."
              actionLabel="Upload Receipt"
              onAction={() => router.push('/(app)/receipts/upload' as never)}
            />
          ) : (
            <View style={styles.listGap}>
              {receipts.map(item => {
                const thumb = item.receiptId;
                const merchant =
                  item.ocrData?.merchantName || 'Scanned Receipt';
                const total =
                  item.ocrData?.totalAmount ?? item.extractedTotal ?? 0;
                const currency = item.ocrData?.currency || 'INR';

                return (
                  <Pressable
                    key={item.receiptId || item._id}
                    onPress={() => {
                      haptics.selection();
                      router.push(`/(app)/receipts/${item.receiptId}` as never);
                    }}
                  >
                    <Card variant="outlined" padding={14}>
                      <View style={styles.cardRow}>
                        {thumb ? (
                          <PrivateReceiptImage
                            receiptId={thumb}
                            thumbnail
                            style={[
                              styles.thumb,
                              { backgroundColor: theme.colors.surfaceElevated },
                            ]}
                            resizeMode="cover"
                          />
                        ) : (
                          <View
                            style={[
                              styles.thumb,
                              styles.thumbPlaceholder,
                              { backgroundColor: theme.colors.surfaceElevated },
                            ]}
                          >
                            <AppIcon
                              name="file-text"
                              size={22}
                              color={theme.colors.textTertiary}
                            />
                          </View>
                        )}

                        <View style={styles.cardBody}>
                          <View style={styles.cardTop}>
                            <Text
                              style={[
                                styles.merchantTitle,
                                { color: theme.colors.textPrimary },
                              ]}
                              numberOfLines={1}
                            >
                              {merchant}
                            </Text>
                            <Badge
                              label={item.status || 'UPLOADED'}
                              variant={getStatusVariant(item.status)}
                            />
                          </View>

                          <Text
                            style={[
                              styles.amountText,
                              { color: theme.colors.accent },
                            ]}
                          >
                            {total > 0
                              ? formatCurrency(total, currency)
                              : 'Amount pending OCR'}
                          </Text>

                          <View style={styles.metaRow}>
                            <Text
                              style={[
                                styles.metaText,
                                { color: theme.colors.textTertiary },
                              ]}
                            >
                              {item.ocrData?.extractedItems?.length || 0} items
                            </Text>
                            {typeof item.ocrData?.confidence === 'number' &&
                            item.ocrData.confidence > 0 ? (
                              <Text
                                style={[
                                  styles.metaText,
                                  { color: theme.colors.textSecondary },
                                ]}
                              >
                                · {Math.round(item.ocrData.confidence)}% conf
                              </Text>
                            ) : null}
                            {item.createdAt ? (
                              <Text
                                style={[
                                  styles.metaText,
                                  { color: theme.colors.textTertiary },
                                ]}
                              >
                                ·{' '}
                                {new Date(item.createdAt).toLocaleDateString()}
                              </Text>
                            ) : null}
                          </View>
                        </View>

                        <AppIcon
                          name="chevron-right"
                          size={18}
                          color={theme.colors.textTertiary}
                        />
                      </View>
                    </Card>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>
    </GlobalBackground>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  uploadChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  uploadChipText: { fontSize: 13, fontWeight: '700' },
  filterScroll: { maxHeight: 54 },
  filterContent: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterText: { fontSize: 12, fontWeight: '700' },
  scrollContent: { padding: 16 },
  desktopContent: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
  },
  centerBox: {
    paddingVertical: 56,
    alignItems: 'center',
    gap: 12,
  },
  loadingLabel: { fontSize: 14, fontWeight: '600' },
  listGap: { gap: 10 },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumb: {
    width: 58,
    height: 58,
    borderRadius: 12,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, gap: 4 },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  merchantTitle: { fontSize: 15, fontWeight: '700', flex: 1 },
  amountText: { fontSize: 14, fontWeight: '800' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 11, fontWeight: '500' },
});
