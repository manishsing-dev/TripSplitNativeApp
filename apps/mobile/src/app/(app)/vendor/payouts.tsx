import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BusinessThemeScope } from '@tripsplit/design-system';
import { useTheme } from '../../../providers/ThemeProvider';
import {
  useVendorInvoices,
  useVendorLedger,
  useVendorPayouts,
} from '../../../hooks/useLocal';
import {
  BottomSheet,
  Card,
  EmptyState,
  RetryErrorState,
  SectionHeader,
  Skeleton,
  StatCard,
  StatusChip,
} from '../../../components/ui';
import AppIcon from '../../../components/common/AppIcon';
import { formatDate, minorStringToMajor } from '../../../utils/formatters';
import {
  formatRecordedMinor,
  reviewVendorPayoutResponse,
  vendorRecordedWallet,
  vendorReservationValues,
} from '../../../utils/vendorPayoutReview';
import { useRegionStore } from '../../../stores/region.store';
import { getSessionEpoch, onSyncAccountChange } from '../../../db/sessionEpoch';
import { normalizeApiError } from '../../../utils/error';
import { haptics } from '../../../utils/haptics';
import {
  VendorInvoice,
  VendorPayoutSettlementItem,
  VendorWalletLedgerEntry,
} from '../../../types/local.types';

export { minorStringToMajor };

export default function VendorPayoutsScreen() {
  const epoch = React.useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const region = useRegionStore(s => s.regionCode);
  return (
    <BusinessThemeScope>
      <VendorPayoutsInner key={`${epoch}:${region}`} />
    </BusinessThemeScope>
  );
}

function VendorPayoutsInner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const {
    data: payoutsData,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useVendorPayouts();
  const region = useRegionStore(s => s.regionCode);
  const proof = reviewVendorPayoutResponse(payoutsData, region);
  const existing = proof ? payoutsData?.payoutAccount : null;
  const { data: ledgerData } = useVendorLedger(1, 15);
  const { data: invoicesRaw } = useVendorInvoices();
  const [selectedInvoice, setSelectedInvoice] = useState<VendorInvoice | null>(
    null,
  );
  const invoices =
    proof && Array.isArray(invoicesRaw)
      ? invoicesRaw.filter(
          inv =>
            inv.vendorAccountId === proof.vendorAccountId &&
            inv.regionCode === region,
        )
      : [];
  const walletLedgerItems: VendorWalletLedgerEntry[] =
    proof && Array.isArray(ledgerData?.items)
      ? ledgerData.items.filter(
          row =>
            row.vendorAccountId === proof.vendorAccountId &&
            row.regionCode === region,
        )
      : [];
  const settlements: VendorPayoutSettlementItem[] =
    proof && Array.isArray(payoutsData?.recentSettlements)
      ? payoutsData.recentSettlements
      : [];
  const walletAvailableText = vendorRecordedWallet(
    proof ? payoutsData : null,
    'walletBalanceMinor',
  );
  const escrowPendingText = vendorRecordedWallet(
    proof ? payoutsData : null,
    'pendingEscrowMinor',
  );
  const currentInvoice =
    selectedInvoice &&
    proof &&
    selectedInvoice.vendorAccountId === proof.vendorAccountId &&
    invoices.some(i => i.id === selectedInvoice.id)
      ? selectedInvoice
      : null;
  const settings = [
    ['Account holder', existing?.accountHolderName],
    ['Bank', existing?.bankName],
    [
      'Masked account',
      existing?.accountNumberLast4
        ? `•••• ${existing.accountNumberLast4}`
        : undefined,
    ],
    ['Bank country', existing?.bankCountry],
    ['Recorded schedule', existing?.payoutSchedule],
    ['Recorded currency', existing?.payoutCurrency],
  ];

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 12) + 6,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.background,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            haptics.light();
            router.back();
          }}
          hitSlop={10}
          style={[
            styles.backBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <AppIcon
            name="arrow-left"
            size={18}
            color={theme.colors.textPrimary}
          />
        </Pressable>

        <View style={styles.headerTextCol}>
          <Text
            style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
          >
            Payouts & Settlement
          </Text>
          <Text
            style={[styles.headerSub, { color: theme.colors.textSecondary }]}
          >
            Bank, UPI & booking earnings
          </Text>
        </View>

        <StatusChip variant="under_review" label="Review required" />
      </View>

      {isLoading && !payoutsData ? (
        <View style={styles.content}>
          <Skeleton height={110} borderRadius={16} />
          <Skeleton height={240} borderRadius={16} />
        </View>
      ) : error && !payoutsData ? (
        <View style={styles.errorWrap}>
          <RetryErrorState
            title="Could not load payout account"
            message={normalizeApiError(error).message}
            onRetry={() => refetch()}
            isRetrying={isRefetching}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 24) + 32 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => refetch()}
              tintColor={theme.colors.businessAccent}
              colors={[theme.colors.businessAccent]}
            />
          }
        >
          {/* Earnings KPI Grid */}
          <View style={styles.kpiRow}>
            <StatCard
              icon="wallet"
              title="Recorded Wallet"
              amount={walletAvailableText}
              subtitle="Recorded ledger only"
              style={{ flex: 1 }}
            />
            <StatCard
              icon="clock"
              title="Recorded Escrow"
              amount={escrowPendingText}
              subtitle="Verification required"
              style={{ flex: 1 }}
            />
          </View>

          <View style={styles.kpiRow}>
            <StatCard
              icon="check-circle"
              title="Completed Reservations"
              amount={vendorReservationValues(
                proof ? payoutsData : null,
                'completed',
              )}
              subtitle="Recorded prices, not payouts"
              style={{ flex: 1 }}
            />
            <StatCard
              icon="calendar"
              title="Upcoming Confirmed"
              amount={vendorReservationValues(
                proof ? payoutsData : null,
                'upcoming',
              )}
              subtitle="Recorded reservation prices"
              style={{ flex: 1 }}
            />
          </View>

          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="Payout operations unavailable"
              subtitle="Provider verification and transfer review required"
            />
            <Text
              style={[styles.ledgerSub, { color: theme.colors.textSecondary }]}
            >
              No withdrawal, release or provider account change can be initiated
              here. Recorded values do not prove funds are available or paid.
            </Text>
            <SectionHeader
              title="Recorded payout account"
              subtitle="Read-only settings"
            />
            {settings.map(([label, value]) => (
              <View key={label} style={styles.ledgerRow}>
                <Text
                  style={[
                    styles.ledgerSub,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {label}
                </Text>
                <Text
                  style={[
                    styles.ledgerTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {value || 'Unavailable'}
                </Text>
              </View>
            ))}
          </Card>

          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="Recent Booking Ledger"
              subtitle={`${vendorReservationValues(proof ? payoutsData : null, 'month')} · recorded reservation prices this month`}
            />

            {settlements.length === 0 ? (
              <EmptyState
                icon="wallet"
                title={
                  proof
                    ? 'No recorded reservations'
                    : 'Reservation history unavailable'
                }
                description="Recorded reservation prices are not proof of captured funds."
              />
            ) : (
              settlements.map((item, idx) => {
                const isCompleted =
                  String(item.status || '').toLowerCase() === 'completed';
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.ledgerRow,
                      idx < settlements.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: theme.colors.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={[
                          styles.ledgerTitle,
                          { color: theme.colors.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        #{item.bookingReference} ·{' '}
                        {item.business?.businessName || 'Business'}
                      </Text>
                      <Text
                        style={[
                          styles.ledgerSub,
                          { color: theme.colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {item.service?.serviceName || 'Reservation'} ·{' '}
                        {(() => {
                          const ts =
                            item.completedAt ||
                            item.confirmedAt ||
                            item.updatedAt;
                          return ts ? formatDate(ts) : 'Recent';
                        })()}
                      </Text>
                    </View>
                    <View style={styles.ledgerRight}>
                      <Text
                        style={[
                          styles.ledgerAmount,
                          { color: theme.colors.textPrimary },
                        ]}
                      >
                        {formatRecordedMinor(
                          item.priceSnapshotMinor,
                          item.currency,
                        )}
                      </Text>
                      <StatusChip
                        variant={'neutral'}
                        label={
                          isCompleted
                            ? 'Completed reservation'
                            : 'Confirmed reservation'
                        }
                      />
                    </View>
                  </View>
                );
              })
            )}
          </Card>

          {/* Double-Entry Wallet Ledger */}
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="Double-Entry Wallet Ledger"
              subtitle="Recorded entries only, not verified payment or transfer"
            />
            {walletLedgerItems.length === 0 ? (
              <EmptyState
                icon="file-text"
                title={
                  proof && ledgerData
                    ? 'No recorded ledger entries'
                    : 'Ledger history unavailable'
                }
                description="Ledger entries do not establish available funds or transfer proof."
              />
            ) : (
              walletLedgerItems.slice(0, 10).map((entry, idx) => (
                <View
                  key={entry.id}
                  style={[
                    styles.ledgerRow,
                    idx < Math.min(walletLedgerItems.length, 10) - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={[
                        styles.ledgerTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {entry.entryType} · {entry.bucket}
                    </Text>
                    <Text
                      style={[
                        styles.ledgerSub,
                        { color: theme.colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {formatDate(entry.createdAt)} · Bal:{' '}
                      {formatRecordedMinor(
                        entry.balanceAfterMinor,
                        entry.currency,
                      )}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.ledgerAmount,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {formatRecordedMinor(entry.amountMinor, entry.currency)}
                  </Text>
                </View>
              ))
            )}
          </Card>

          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="GST & SAC Tax Statement"
              subtitle="Currency-grouped verified totals unavailable. Review recorded invoices separately."
            />
          </Card>

          {/* GST Settlement Invoices (Phase 5) */}
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="GST Settlement Invoices"
              subtitle="Tax breakdown & SAC 998559 statements"
            />
            {invoices.length === 0 ? (
              <EmptyState
                icon="file-text"
                title={
                  proof && invoicesRaw
                    ? 'No recorded invoices'
                    : 'Invoice history unavailable'
                }
                description="Invoices are recorded documents, not proof of a transfer."
              />
            ) : (
              invoices.map((inv: VendorInvoice) => (
                <Pressable
                  key={inv.id}
                  onPress={() => setSelectedInvoice(inv)}
                  style={styles.ledgerRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.ledgerTitle,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {inv.invoiceNumber}
                    </Text>
                    <Text
                      style={[
                        styles.ledgerSub,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      SAC {inv.sacCode} · {formatDate(inv.issuedAt)}
                    </Text>
                  </View>
                  <View style={styles.ledgerRight}>
                    <Text
                      style={[
                        styles.ledgerAmount,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      {formatRecordedMinor(inv.netPayoutMinor, inv.currency)}
                    </Text>
                    <StatusChip
                      label={inv.status.toUpperCase()}
                      variant="neutral"
                    />
                  </View>
                </Pressable>
              ))
            )}
          </Card>
        </ScrollView>
      )}

      <BottomSheet
        visible={Boolean(currentInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={currentInvoice?.invoiceNumber || 'Tax Invoice'}
        subtitle={
          currentInvoice
            ? `SAC ${currentInvoice.sacCode} · Issued ${formatDate(currentInvoice.issuedAt)}`
            : undefined
        }
        snapPoints={['65%', '85%']}
        scrollable
        testID="vendor-invoice-detail-sheet"
      >
        {currentInvoice ? (
          <View style={{ gap: 10, paddingBottom: 24 }}>
            <View style={styles.ledgerRow}>
              <Text
                style={[
                  styles.ledgerSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Legal Entity
              </Text>
              <Text
                style={[
                  styles.ledgerTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {currentInvoice.vendorLegalName || 'Partner Account'}
              </Text>
            </View>
            {currentInvoice.vendorGstin ? (
              <View style={styles.ledgerRow}>
                <Text
                  style={[
                    styles.ledgerSub,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  GSTIN
                </Text>
                <Text
                  style={[
                    styles.ledgerTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  {currentInvoice.vendorGstin}
                </Text>
              </View>
            ) : null}
            <View style={styles.ledgerRow}>
              <Text
                style={[
                  styles.ledgerSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Gross Booking Volume
              </Text>
              <Text
                style={[
                  styles.ledgerAmount,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatRecordedMinor(
                  currentInvoice.grossBookingMinor,
                  currentInvoice.currency,
                )}
              </Text>
            </View>
            <View style={styles.ledgerRow}>
              <Text
                style={[
                  styles.ledgerSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Platform Commission
              </Text>
              <Text
                style={[
                  styles.ledgerAmount,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatRecordedMinor(
                  currentInvoice.commissionFeeMinor,
                  currentInvoice.currency,
                )}
              </Text>
            </View>
            <View style={styles.ledgerRow}>
              <Text
                style={[
                  styles.ledgerSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                GST ({(currentInvoice.gstRateBps / 100).toFixed(2)}%)
              </Text>
              <Text
                style={[
                  styles.ledgerAmount,
                  { color: theme.colors.textPrimary },
                ]}
              >
                {formatRecordedMinor(
                  currentInvoice.gstAmountMinor,
                  currentInvoice.currency,
                )}
              </Text>
            </View>
            <View style={styles.ledgerRow}>
              <Text
                style={[
                  styles.ledgerTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Recorded net settlement
              </Text>
              <Text
                style={[styles.ledgerAmount, { color: theme.colors.success }]}
              >
                {formatRecordedMinor(
                  currentInvoice.netPayoutMinor,
                  currentInvoice.currency,
                )}
              </Text>
            </View>
          </View>
        ) : null}
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextCol: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  errorWrap: {
    flex: 1,
    padding: 16,
    justifyContent: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldGroup: {
    marginBottom: 12,
    gap: 6,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  errMsg: {
    fontSize: 12,
    fontWeight: '600',
  },
  scheduleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  schedulePill: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  schedulePillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  ledgerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  ledgerSub: {
    fontSize: 12,
  },
  ledgerRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  ledgerAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
});
