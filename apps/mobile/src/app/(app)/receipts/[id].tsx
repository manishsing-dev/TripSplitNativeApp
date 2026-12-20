import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../providers/ThemeProvider';
import {
  useReceipt,
  useUpdateReceipt,
  useDeleteReceipt,
  useReprocessReceipt,
  useConvertReceiptToExpense,
  useValidateReceiptExpense,
} from '../../../hooks/useReceipts';
import { useMyTrips } from '../../../hooks';
import { PrivateReceiptImage } from '../../../components/PrivateReceiptImage';
import { formatCurrency } from '../../../utils/formatters';
import { sanitizeMoneyInput } from '../../../utils/expenseFormValidation';
import { haptics } from '../../../utils/haptics';
import { showConfirmDialog, appAlert } from '../../../utils/dialog';
import { showToast } from '../../../utils/toast';
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import AppIcon from '../../../components/common/AppIcon';
import GlobalLoader from '../../../components/common/GlobalLoader';

interface ExtractedLineItem {
  name?: string;
  description?: string;
  quantity?: number;
  amount?: number;
  price?: number;
}

interface ReceiptDetailRecord {
  receiptId: string;
  tripId?: string;
  status?: string;
  extractedTotal?: number;
  receiptHash?: string;
  image?: {
    originalUrl?: string;
    thumbnailUrl?: string;
  };
  ocrData?: {
    merchantName?: string;
    totalAmount?: number;
    currency?: string;
    confidence?: number;
    extractedItems?: ExtractedLineItem[];
  };
}

interface TripSummaryOption {
  _id: string;
  title: string;
  baseCurrency?: string;
}

export default function ReceiptDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const receiptId = id || '';
  const isDesktop = Platform.OS === 'web' && width > 768;

  const { data, isLoading, refetch } = useReceipt(receiptId);
  const receipt: ReceiptDetailRecord | undefined = (
    data as { receipt?: ReceiptDetailRecord } | undefined
  )?.receipt;

  const { data: tripsData } = useMyTrips();
  const trips: TripSummaryOption[] = useMemo(() => {
    const pages = (tripsData as { pages?: { trips?: TripSummaryOption[] }[] })
      ?.pages;
    return pages ? pages.flatMap(p => p?.trips || []) : [];
  }, [tripsData]);

  const { mutateAsync: updateReceipt, isPending: isUpdating } =
    useUpdateReceipt();
  const { mutateAsync: deleteReceipt, isPending: isDeleting } =
    useDeleteReceipt();
  const { mutateAsync: reprocessReceipt, isPending: isReprocessing } =
    useReprocessReceipt();
  const { mutateAsync: validateReceiptExpense, isPending: isValidating } =
    useValidateReceiptExpense();
  const { mutateAsync: convertToExpense, isPending: isConverting } =
    useConvertReceiptToExpense();

  const [merchantName, setMerchantName] = useState('');
  const [totalAmountText, setTotalAmountText] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [selectedTripId, setSelectedTripId] = useState('');

  useEffect(() => {
    if (!receipt) return;
    setMerchantName(receipt.ocrData?.merchantName || '');
    const numericTotal =
      receipt.ocrData?.totalAmount ?? receipt.extractedTotal ?? 0;
    setTotalAmountText(numericTotal > 0 ? String(numericTotal) : '');
    setCurrency(receipt.ocrData?.currency || 'INR');
    if (receipt.tripId) {
      setSelectedTripId(String(receipt.tripId));
    } else if (!selectedTripId && trips[0]?._id) {
      setSelectedTripId(trips[0]._id);
    }
  }, [receipt, trips, selectedTripId]);

  const isBusy =
    isUpdating || isDeleting || isReprocessing || isValidating || isConverting;

  const handleSaveCorrections = async () => {
    if (isBusy || !receiptId) return;
    const parsedTotal = parseFloat(totalAmountText);
    if (
      totalAmountText.trim() &&
      (!Number.isFinite(parsedTotal) || parsedTotal <= 0)
    ) {
      showToast.warning(
        'Invalid Amount',
        'Please enter a positive receipt total.',
      );
      return;
    }

    try {
      haptics.selection();
      await updateReceipt({
        receiptId,
        data: {
          status: 'REVIEWED',
          message: 'Manual OCR corrections saved',
          ocrData: {
            merchantName: merchantName.trim() || undefined,
            ...(Number.isFinite(parsedTotal) && parsedTotal > 0
              ? { totalAmount: parsedTotal }
              : {}),
            currency: currency.trim().toUpperCase() || 'INR',
          },
        },
      });
      showToast.success('Saved', 'Receipt OCR details updated.');
      await refetch();
    } catch (err) {
      showToast.fromError(err, 'Could not update receipt');
    }
  };

  const handleReprocess = async () => {
    if (isBusy || !receiptId) return;
    try {
      haptics.selection();
      await reprocessReceipt(receiptId);
      showToast.info('Reprocessing', 'OCR reprocessing started.');
      await refetch();
    } catch (err) {
      showToast.fromError(err, 'Could not reprocess receipt');
    }
  };

  const handleDelete = () => {
    if (isBusy || !receiptId) return;
    showConfirmDialog({
      title: 'Delete Receipt?',
      message: 'This removes the receipt image and OCR record.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteReceipt(receiptId);
          showToast.success('Deleted', 'Receipt removed.');
          router.back();
        } catch (err) {
          showToast.fromError(err, 'Could not delete receipt');
        }
      },
    });
  };

  const executeConversion = async () => {
    const converted = (await convertToExpense({
      receiptId,
      tripId: selectedTripId,
    })) as { expenseData?: { title?: string; amountLocal?: number } };
    const title =
      converted?.expenseData?.title || merchantName.trim() || 'Scanned Receipt';
    showToast.success('Ready for Expense', `${title} prepared for trip.`);
    router.push({
      pathname: '/(app)/trips/[id]/add-expense',
      params: { id: selectedTripId },
    } as never);
  };

  const handleConvert = async () => {
    if (isBusy || !receiptId) return;
    if (!selectedTripId) {
      appAlert('Select Trip', 'Choose a trip before converting to an expense.');
      return;
    }
    const numericTotal = parseFloat(totalAmountText);
    const amountMinor =
      Number.isFinite(numericTotal) && numericTotal > 0
        ? Math.round(numericTotal * 100)
        : undefined;

    try {
      haptics.selection();
      const validation = (await validateReceiptExpense({
        tripId: selectedTripId,
        amountMinor,
        currency: currency.trim().toUpperCase() || 'INR',
        receiptHash: receipt?.receiptHash,
      })) as {
        duplicateDetected?: boolean;
        existingExpense?: { title?: string };
      };

      if (validation?.duplicateDetected) {
        showConfirmDialog({
          title: 'Possible Duplicate Receipt',
          message: `Matches "${validation.existingExpense?.title || 'existing expense'}". Convert anyway?`,
          confirmLabel: 'Continue',
          onConfirm: () => {
            executeConversion().catch(err =>
              showToast.fromError(err, 'Could not convert receipt'),
            );
          },
        });
        return;
      }

      await executeConversion();
    } catch (err) {
      showToast.fromError(err, 'Could not validate or convert receipt');
    }
  };

  const imageUrl = receipt?.receiptId;
  const items = receipt?.ocrData?.extractedItems || [];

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
          <Text
            style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
          >
            Receipt Details
          </Text>
          <Pressable
            onPress={handleDelete}
            disabled={isBusy}
            style={[
              styles.iconBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.borderLight,
              },
            ]}
          >
            <AppIcon name="trash-2" size={18} color={theme.colors.danger} />
          </Pressable>
        </View>

        {isLoading ? (
          <View style={styles.centerBox}>
            <GlobalLoader
              variant="inline"
              size="large"
              color={theme.colors.accent}
            />
            <Text style={{ color: theme.colors.textSecondary }}>
              Loading receipt...
            </Text>
          </View>
        ) : !receipt ? (
          <View style={styles.centerBox}>
            <Text style={{ color: theme.colors.textSecondary }}>
              Receipt not found.
            </Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              isDesktop && styles.desktopContent,
              { paddingBottom: insets.bottom + 40 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {imageUrl ? (
              <Card
                variant="outlined"
                padding={12}
                style={{ marginBottom: 14 }}
              >
                <PrivateReceiptImage
                  receiptId={imageUrl}
                  style={styles.fullImage}
                  resizeMode="contain"
                />
              </Card>
            ) : null}

            <Card variant="outlined" padding={16} style={{ marginBottom: 14 }}>
              <View style={styles.rowBetween}>
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  OCR Details
                </Text>
                <Badge
                  label={receipt.status || 'UPLOADED'}
                  variant={
                    receipt.status === 'FAILED'
                      ? 'danger'
                      : receipt.status === 'PROCESSING'
                        ? 'info'
                        : 'success'
                  }
                />
              </View>

              <Text
                style={[
                  styles.fieldLabel,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Merchant
              </Text>
              <TextInput
                value={merchantName}
                onChangeText={setMerchantName}
                placeholder="Merchant name"
                placeholderTextColor={theme.colors.textTertiary}
                style={[
                  styles.input,
                  {
                    color: theme.colors.textPrimary,
                    borderColor: theme.colors.borderLight,
                    backgroundColor: theme.colors.surfaceElevated,
                  },
                ]}
              />

              <View style={styles.splitRow}>
                <View style={{ flex: 2 }}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Total Amount
                  </Text>
                  <TextInput
                    value={totalAmountText}
                    onChangeText={v =>
                      setTotalAmountText(sanitizeMoneyInput(v))
                    }
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={theme.colors.textTertiary}
                    style={[
                      styles.input,
                      {
                        color: theme.colors.textPrimary,
                        borderColor: theme.colors.borderLight,
                        backgroundColor: theme.colors.surfaceElevated,
                      },
                    ]}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Currency
                  </Text>
                  <TextInput
                    value={currency}
                    onChangeText={setCurrency}
                    maxLength={4}
                    autoCapitalize="characters"
                    style={[
                      styles.input,
                      {
                        color: theme.colors.textPrimary,
                        borderColor: theme.colors.borderLight,
                        backgroundColor: theme.colors.surfaceElevated,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.btnRow}>
                <Pressable
                  onPress={handleSaveCorrections}
                  disabled={isBusy}
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: theme.colors.accent, flex: 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.primaryBtnText,
                      { color: theme.colors.accentOn },
                    ]}
                  >
                    {isUpdating ? 'Saving...' : 'Save Corrections'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleReprocess}
                  disabled={isBusy}
                  style={[
                    styles.secondaryBtn,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceElevated,
                    },
                  ]}
                >
                  <AppIcon
                    name="refresh-cw"
                    size={16}
                    color={theme.colors.textPrimary}
                  />
                  <Text
                    style={[
                      styles.secondaryBtnText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {isReprocessing ? 'Queued...' : 'Re-OCR'}
                  </Text>
                </Pressable>
              </View>
            </Card>

            {items.length > 0 ? (
              <Card
                variant="outlined"
                padding={16}
                style={{ marginBottom: 14 }}
              >
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: theme.colors.textPrimary, marginBottom: 10 },
                  ]}
                >
                  Extracted Items ({items.length})
                </Text>
                {items.map((item, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.itemRow,
                      { borderBottomColor: theme.colors.borderLight },
                    ]}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 13,
                        color: theme.colors.textPrimary,
                      }}
                    >
                      {item.name || item.description || `Item ${idx + 1}`}
                    </Text>
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: theme.colors.textSecondary,
                      }}
                    >
                      {formatCurrency(
                        Number(item.amount ?? item.price ?? 0),
                        currency || 'INR',
                      )}
                    </Text>
                  </View>
                ))}
              </Card>
            ) : null}

            <Card variant="outlined" padding={16}>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: theme.colors.textPrimary, marginBottom: 8 },
                ]}
              >
                Convert to Trip Expense
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingVertical: 8 }}
              >
                {trips.map(t => {
                  const selected = selectedTripId === t._id;
                  return (
                    <Pressable
                      key={t._id}
                      onPress={() => setSelectedTripId(t._id)}
                      style={[
                        styles.tripChip,
                        {
                          backgroundColor: selected
                            ? theme.colors.accent
                            : theme.colors.surfaceElevated,
                          borderColor: selected
                            ? theme.colors.accent
                            : theme.colors.borderLight,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '700',
                          color: selected
                            ? theme.colors.accentOn
                            : theme.colors.textPrimary,
                        }}
                      >
                        {t.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Pressable
                onPress={handleConvert}
                disabled={isBusy}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.colors.primary, marginTop: 12 },
                ]}
              >
                <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>
                  {isValidating || isConverting
                    ? 'Validating & Converting...'
                    : 'Validate & Convert to Expense'}
                </Text>
              </Pressable>
            </Card>
          </ScrollView>
        )}
      </View>
    </GlobalBackground>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  headerTitle: { fontSize: 17, fontWeight: '800' },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  scrollContent: { padding: 16 },
  desktopContent: { width: '100%', maxWidth: 820, alignSelf: 'center' },
  fullImage: { width: '100%', height: 240, borderRadius: 10 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  splitRow: { flexDirection: 'row', gap: 10 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '800' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700' },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  tripChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
});
