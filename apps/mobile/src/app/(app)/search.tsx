import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ScrollView,
  Text,
  TextInput,
  Pressable,
  View,
  StyleSheet,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../providers/ThemeProvider';
import { useAuthStore } from '../../stores/auth.store';
import { useRegionStore } from '../../stores/region.store';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../db/sessionEpoch';
import { tripsApi } from '../../services/api/trips.api';
import { expensesApi } from '../../services/api/expenses.api';
import { uploadApi } from '../../services/api/upload.api';
import { settlementsApi } from '../../services/api/settlements.api';
import { useScopedTravelSearch } from '../../hooks/useScopedTravelSearch';
import type {
  SearchHit,
  TravelSearchApi,
} from '../../utils/scopedTravelSearch';
import {
  readSearchReceiptPreview,
  type SearchReceiptPreview,
} from '../../utils/readSearchReceiptPreview';
import { GlobalBackground } from '../../components/ui/GlobalBackground';
import AppIcon from '../../components/common/AppIcon';
const api: TravelSearchApi = {
  trips: (term, page) =>
    tripsApi.getMyTrips({
      searchName: term,
      page,
      limit: 20,
      includeStats: 'false',
    }),
  trip: id => tripsApi.getTrip(id),
  expenses: (id, term, page) =>
    expensesApi.getTripExpenses(id, {
      search: term,
      page,
      limit: 20,
      view: 'summary',
    }),
  receipts: (id, page) =>
    uploadApi.getTripReceipts(id, { page, limit: 20, view: 'summary' }),
  settlement: id => settlementsApi.getSettlement(id),
};
const titles = {
  trips: 'Trips',
  people: 'Trip members',
  expenses: 'Expenses',
  receipts: 'My receipts',
  transfers: 'My transfers',
};
const kinds = {
  trip: 'Trip',
  person: 'Trip member',
  expense: 'Expense',
  receipt: 'Receipt',
  transfer: 'Transfer',
};
export default function TravelSearch() {
  const user = useAuthStore(s => s.user),
    region = useRegionStore(s => s.regionCode),
    epoch = useSyncExternalStore(
      onSyncAccountChange,
      getSessionEpoch,
      getSessionEpoch,
    ),
    owner = getSyncAccountId(),
    theme = useTheme();
  if (!user?._id || owner !== user._id)
    return (
      <GlobalBackground>
        <View style={{ padding: 24 }}>
          <Text style={{ color: theme.colors.textPrimary }}>
            Sign in to search your trips online.
          </Text>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: theme.colors.primary }}>Back</Text>
          </Pressable>
        </View>
      </GlobalBackground>
    );
  return (
    <SearchScreen
      key={JSON.stringify([owner, region, epoch])}
      owner={owner}
      region={region}
      epoch={epoch}
    />
  );
}
function SearchScreen({
  owner,
  region,
  epoch,
}: {
  owner: string;
  region: string;
  epoch: number;
}) {
  const { colors } = useTheme(),
    insets = useSafeAreaInsets(),
    current = useCallback(
      () =>
        getSyncAccountId() === owner &&
        useAuthStore.getState().user?._id === owner &&
        getSessionEpoch() === epoch &&
        useRegionStore.getState().regionCode === region,
      [owner, region, epoch],
    ),
    search = useScopedTravelSearch(api, owner, current);
  const [preview, setPreview] = useState<
      SearchReceiptPreview | null | undefined
    >(),
    [previewLoading, setPreviewLoading] = useState(false),
    generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const close = () => {
    generation.current++;
    setPreview(undefined);
    setPreviewLoading(false);
  };
  async function receiptPreview(receiptId: string, tripId: string) {
    const request = ++generation.current,
      valid = () => current() && generation.current === request;
    setPreview(undefined);
    setPreviewLoading(true);
    const value = await readSearchReceiptPreview(
      { trip: api.trip, receipt: id => uploadApi.getReceipt(id) },
      owner,
      tripId,
      receiptId,
      valid,
    );
    if (valid()) {
      setPreview(value);
      setPreviewLoading(false);
    }
  }
  const open = (item: SearchHit) => {
    if (!current()) return;
    const id = encodeURIComponent(item.id);
    if (item.kind === 'trip') router.push(`/(app)/trips/${id}`);
    else if (search.tripId) {
      const trip = encodeURIComponent(search.tripId);
      if (item.kind === 'person') router.push(`/(app)/person/${id}`);
      else if (item.kind === 'expense') router.push(`/(app)/expenses/${id}`);
      else if (item.kind === 'receipt') receiptPreview(item.id, search.tripId);
      else router.push(`/(app)/settlements/${trip}`);
    }
  };
  const action = (title: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        { borderColor: colors.border, opacity: disabled ? 0.45 : 1 },
      ]}
    >
      <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
        {title}
      </Text>
    </Pressable>
  );
  const surface = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  };
  return (
    <GlobalBackground>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={styles.back}
          >
            <AppIcon name="arrow-left" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text style={[styles.heading, { color: colors.textPrimary }]}>
            Search travel
          </Text>
        </View>
        <Text style={{ color: colors.textSecondary }}>
          Find an authorized trip, then search its members, expenses, your
          receipts and your transfers. Results are limited to requested pages.
        </Text>
        <View style={[styles.card, surface]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
            {search.tripId ? 'Search within selected trip' : 'Search my trips'}
          </Text>
          <TextInput
            accessibilityLabel="Search travel"
            value={search.term}
            onChangeText={value => {
              close();
              search.changeTerm(value);
            }}
            maxLength={80}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={
              search.tripId ? 'Name, merchant, category or status' : 'Trip name'
            }
            placeholderTextColor={colors.textSecondary}
            style={[
              styles.input,
              { color: colors.textPrimary, borderColor: colors.border },
            ]}
          />
          {search.tripId && (
            <View style={styles.row}>
              <Text style={{ color: colors.textPrimary }}>
                {search.result?.tripTitle || 'Selected trip'}
              </Text>
              {action('Search other trips', () => {
                close();
                search.selectTrip(undefined);
              })}
            </View>
          )}
          {search.focus &&
            action('Back to all result types', () => {
              close();
              search.showAll();
            })}
        </View>
        {(previewLoading || preview !== undefined) && (
          <View
            style={[styles.card, surface]}
            accessibilityLabel="Read-only receipt preview"
          >
            <View style={styles.row}>
              <Text style={[styles.subtitle, { color: colors.textPrimary }]}>
                Receipt preview
              </Text>
              {action('Close preview', close)}
            </View>
            {previewLoading ? (
              <Text style={{ color: colors.textSecondary }}>
                Checking current receipt ownership…
              </Text>
            ) : preview ? (
              <>
                <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
                  {preview.title}
                </Text>
                <Text style={{ color: colors.textSecondary }}>
                  {preview.status} · {preview.date}
                </Text>
                <Text style={{ color: colors.textPrimary }}>
                  OCR total: {preview.total}
                </Text>
                <Text style={{ color: colors.textSecondary }}>
                  Read only. No receipt or expense changes are made.
                </Text>
              </>
            ) : (
              <Text style={{ color: colors.textSecondary }}>
                This receipt could not be verified for your current trip and
                account.
              </Text>
            )}
          </View>
        )}
        {search.needsTerm ? (
          <Text style={{ color: colors.textSecondary }}>
            Enter at least two characters.
          </Text>
        ) : search.loading ? (
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: colors.textSecondary }}
          >
            Checking current search scope…
          </Text>
        ) : search.result?.denied ? (
          <View style={[styles.card, surface]}>
            <Text style={{ color: colors.textPrimary }}>
              Trip membership could not be verified.
            </Text>
            {action('Retry', () => {
              close();
              search.retry();
            })}
          </View>
        ) : search.result === null ? (
          <View style={styles.row}>
            <Text style={{ color: colors.textPrimary }}>
              Search unavailable.
            </Text>
            {action('Retry', () => {
              close();
              search.retry();
            })}
          </View>
        ) : (
          search.result?.groups.map(group => (
            <View key={group.kind} style={[styles.card, surface]}>
              <View style={styles.row}>
                <Text style={[styles.subtitle, { color: colors.textPrimary }]}>
                  {titles[group.kind]}
                </Text>
                <Text style={{ color: colors.textSecondary }}>
                  Page {group.page}
                </Text>
              </View>
              {group.notice && (
                <Text style={{ color: colors.textSecondary }}>
                  {group.notice}
                </Text>
              )}
              {!group.hits.length && !group.notice && (
                <Text style={{ color: colors.textSecondary }}>
                  No matching results in this page.
                </Text>
              )}
              {group.hits.map(item => (
                <View
                  key={item.id}
                  style={[styles.result, { borderColor: colors.border }]}
                >
                  <Text
                    style={{ color: colors.textPrimary, fontWeight: '600' }}
                  >
                    {item.title}
                  </Text>
                  <Text style={{ color: colors.textSecondary }}>
                    {kinds[item.kind]}
                    {item.detail ? ` · ${item.detail}` : ''}
                  </Text>
                  <View style={styles.row}>
                    {action(
                      item.kind === 'transfer'
                        ? 'Open ledger'
                        : item.kind === 'receipt'
                          ? 'Preview receipt'
                          : 'Open',
                      () => open(item),
                    )}
                    {!search.tripId &&
                      item.kind === 'trip' &&
                      action('Search within', () => search.selectTrip(item.id))}
                  </View>
                </View>
              ))}
              {['trips', 'expenses', 'receipts'].includes(group.kind) &&
                (!search.tripId || group.kind !== 'trips') && (
                  <View style={styles.row}>
                    {action(
                      'Previous',
                      () => {
                        close();
                        search.changePage(group.kind, group.page - 1);
                      },
                      group.page <= 1,
                    )}
                    {action(
                      'Next',
                      () => {
                        close();
                        search.changePage(group.kind, group.page + 1);
                      },
                      group.hasNext !== true || group.page >= 100,
                    )}
                    {group.hasNext === null && (
                      <Text style={{ color: colors.textSecondary }}>
                        Pagination not verified.
                      </Text>
                    )}
                  </View>
                )}
            </View>
          ))
        )}
      </ScrollView>
    </GlobalBackground>
  );
}
const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, gap: 14 },
  heading: { fontSize: 24, fontWeight: '700' },
  subtitle: { fontSize: 17, fontWeight: '700' },
  back: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  action: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  result: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
    gap: 8,
  },
});
