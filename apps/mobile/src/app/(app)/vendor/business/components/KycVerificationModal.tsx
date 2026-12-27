import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../../../../../providers/ThemeProvider';
import { BottomSheet } from '../../../../../components/ui/BottomSheet';
import { Button } from '../../../../../components/ui/Button';
import AppIcon from '../../../../../components/common/AppIcon';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../../../../db/sessionEpoch';
import { useRegionStore } from '../../../../../stores/region.store';
import {
  verifyPrivateKycUpload,
  type KycDocumentDraft,
  type KycSubmissionResult,
} from '../../../../../utils/vendorKycReceipt';
import { localVendorApi } from '../../../../../services/api/local/vendor.api';
import { appAlert } from '../../../../../utils/dialog';
import { formatDate } from '../../../../../utils/formatters';
import { haptics } from '../../../../../utils/haptics';
import { showToast } from '../../../../../utils/toast';
import { useMasterBootstrap } from '../../../../../hooks/useLocal';

export type { KycDocumentDraft } from '../../../../../utils/vendorKycReceipt';

interface KycVerificationModalProps {
  visible: boolean;
  businessId?: string;
  businessName?: string;
  category?: string;
  onClose: () => void;
  onSubmit: (
    documents: KycDocumentDraft[],
  ) => Promise<KycSubmissionResult> | KycSubmissionResult | void;
  isSubmitting?: boolean;
}

export function KycVerificationModal(props: KycVerificationModalProps) {
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const owner = getSyncAccountId();
  const region = useRegionStore(s => s.regionCode);
  if (!props.visible) return null;
  return (
    <ScopedKycModal
      key={`${props.businessId || 'no-business'}:${epoch}:${region}`}
      {...props}
      epoch={epoch}
      owner={owner}
      region={region}
    />
  );
}

function ScopedKycModal({
  visible,
  businessId,
  businessName,
  category,
  onClose,
  onSubmit,
  isSubmitting = false,
  epoch,
  owner,
  region,
}: KycVerificationModalProps & {
  epoch: number;
  owner: string | null;
  region: ReturnType<typeof useRegionStore.getState>['regionCode'];
}) {
  const theme = useTheme();
  const {
    kycDocTypesForRegion,
    blueprintsBySlug,
    getOptionById,
    resolveLabel,
    regionCode: catalogRegion,
    version: catalogVersion,
    isPlaceholderData: catalogPlaceholder,
    refetch: refetchCatalog,
  } = useMasterBootstrap();

  const docTypeOptions = React.useMemo(() => {
    const bp = category ? blueprintsBySlug[category.toLowerCase()] : undefined;
    const requiredSet = new Set(
      (bp?.requiredKycDocs || []).map(k => k.toLowerCase()),
    );
    const list = kycDocTypesForRegion.map(d => ({
      key: d.key,
      label: resolveLabel(d, undefined, d.label),
      hint: d.hint,
      isRequiredForCategory: requiredSet.has(d.key.toLowerCase()),
      sortOrder: d.sortOrder,
    }));
    // Surface blueprint-required docs first, preserving backend sortOrder otherwise
    return list.sort((a, b) => {
      if (a.isRequiredForCategory !== b.isRequiredForCategory) {
        return a.isRequiredForCategory ? -1 : 1;
      }
      return a.sortOrder - b.sortOrder;
    });
  }, [kycDocTypesForRegion, blueprintsBySlug, category, resolveLabel]);

  const [documentType, setDocumentType] = useState('');
  const [receipt, setReceipt] = useState<KycDocumentDraft | null>(null);
  const [hasExpiry, setHasExpiry] = useState(false);
  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [attachedDocs, setAttachedDocs] = useState<KycDocumentDraft[]>([]);
  const live = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const scopeValid = () =>
    live.current &&
    !!businessId &&
    !!owner &&
    owner === getSyncAccountId() &&
    epoch === getSessionEpoch() &&
    region === useRegionStore.getState().regionCode;
  const busy = isUploading || submitting || isSubmitting;
  const catalogVerified =
    !catalogPlaceholder &&
    catalogRegion === region &&
    !!catalogVersion &&
    !String(catalogVersion).startsWith('offline-fallback');
  const validType =
    catalogVerified &&
    docTypeOptions.some(option => option.key === documentType);
  const close = () => {
    if (!pending.current && !busy) onClose();
  };

  const handlePickDocument = async () => {
    if (
      !scopeValid() ||
      !businessId ||
      !validType ||
      receipt ||
      pending.current ||
      uncertain
    )
      return;
    pending.current = true;
    setIsUploading(true);
    try {
      if (hasExpiry && !expiryDate) {
        appAlert(
          'Select expiry',
          'Enter the actual expiry date from the document.',
        );
        return;
      }
      const expiryIso =
        hasExpiry && expiryDate ? expiryDate.toISOString() : undefined;
      if (expiryIso && Date.parse(expiryIso) <= Date.now()) {
        appAlert('Invalid expiry', 'Select the actual future document expiry.');
        return;
      }
      setShowExpiryPicker(false);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.85,
      });
      if (!scopeValid() || result.canceled || !result.assets?.[0]?.uri) return;
      const uploaded = await localVendorApi.uploadKycDocumentFile(
        businessId,
        result.assets[0].uri,
        { documentType, expiresAt: expiryIso },
      );
      if (!scopeValid()) return;
      const verified = verifyPrivateKycUpload(
        uploaded,
        businessId,
        documentType,
        expiryIso,
      );
      if (!verified) {
        appAlert(
          'Upload not verified',
          'The private document receipt could not be confirmed. No document is attached.',
        );
        return;
      }
      setReceipt(verified);
      haptics.success();
      showToast.success('Private document attached');
    } catch {
      if (scopeValid())
        appAlert(
          'Upload Failed',
          'The private upload could not be verified. Check the document and retry.',
        );
    } finally {
      pending.current = false;
      if (live.current) setIsUploading(false);
    }
  };

  const handleAddDoc = () => {
    if (!scopeValid() || !receipt || busy || uncertain) return;
    if (attachedDocs.some(doc => doc.documentUrl === receipt.documentUrl))
      return;
    haptics.selection();
    setAttachedDocs(prev => [...prev, receipt]);
    setReceipt(null);
    setDocumentType('');
    setHasExpiry(false);
    setExpiryDate(null);
  };

  const handleFinalSubmit = async () => {
    if (
      !scopeValid() ||
      !catalogVerified ||
      pending.current ||
      busy ||
      uncertain
    )
      return;
    const payload = receipt ? [...attachedDocs, receipt] : [...attachedDocs];
    if (
      !payload.length ||
      new Set(payload.map(doc => doc.documentUrl)).size !== payload.length
    )
      return;
    pending.current = true;
    setSubmitting(true);
    try {
      const result = await onSubmit(payload);
      if (!scopeValid()) return;
      if (result === 'confirmed') {
        setAttachedDocs([]);
        setReceipt(null);
      } else if (result !== 'rejected') setUncertain(true);
    } catch {
      if (scopeValid()) setUncertain(true);
    } finally {
      pending.current = false;
      if (live.current) setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      title="KYC & Verification Documents"
      subtitle={
        businessName
          ? `${businessName} · ${(category || 'business').replace(/_/g, ' ')}`
          : 'Upload license, ID proof & expiry date'
      }
      snapPoints={['82%', '95%']}
      scrollable={false}
      testID="kyc-verification-sheet"
      footer={
        <View style={styles.footerRow}>
          <Button
            title="Cancel"
            variant="outline"
            size="lg"
            onPress={close}
            disabled={busy}
            style={{ minWidth: 96 }}
          />
          <Button
            title="Submit for Review"
            variant="primary"
            size="lg"
            loading={submitting || isSubmitting}
            disabled={
              !scopeValid() ||
              !catalogVerified ||
              busy ||
              uncertain ||
              (!receipt && attachedDocs.length === 0)
            }
            onPress={handleFinalSubmit}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollBody}
      >
        <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
          DOCUMENT TYPE
        </Text>
        {!catalogVerified && (
          <View>
            <Text style={{ color: theme.colors.warning }}>
              Document catalog is not verified for this region.
            </Text>
            <Button
              title="Retry catalog"
              variant="secondary"
              size="sm"
              onPress={() => {
                refetchCatalog();
              }}
            />
          </View>
        )}
        <View style={styles.typeWrap}>
          {docTypeOptions.map(opt => {
            const active = documentType === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityState={{
                  selected: active,
                  disabled: busy || !!receipt || uncertain || !catalogVerified,
                }}
                disabled={busy || !!receipt || uncertain || !catalogVerified}
                onPress={() => {
                  haptics.selection();
                  setDocumentType(opt.key);
                }}
                style={[
                  styles.typeChip,
                  {
                    backgroundColor: active
                      ? theme.colors.businessAccent
                      : theme.colors.surface,
                    borderColor: active
                      ? theme.colors.businessAccent
                      : theme.colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.typeChipText,
                    {
                      color: active
                        ? theme.colors.businessAccentOn
                        : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.fieldGroup}>
          <View style={styles.urlHeader}>
            <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
              PRIVATE DOCUMENT FILE *
            </Text>
            <Pressable
              onPress={handlePickDocument}
              accessibilityRole="button"
              accessibilityLabel="Upload private document"
              disabled={
                !scopeValid() || !validType || busy || !!receipt || uncertain
              }
              style={styles.uploadBtn}
            >
              {isUploading ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.businessAccent}
                />
              ) : (
                <AppIcon
                  name="upload"
                  size={13}
                  color={theme.colors.businessAccent}
                />
              )}
              <Text
                style={[
                  styles.uploadBtnText,
                  { color: theme.colors.businessAccent },
                ]}
              >
                {isUploading ? 'Uploading...' : 'Upload Photo'}
              </Text>
            </Pressable>
          </View>
          <Text
            style={[styles.noExpiryNote, { color: theme.colors.textSecondary }]}
          >
            {receipt
              ? 'Private document attached. Its storage reference is hidden.'
              : 'Choose the document type, confirm any actual expiry date, then use private upload. External links are not accepted.'}
          </Text>
          {!!receipt && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove current attachment"
              disabled={busy}
              onPress={() => setReceipt(null)}
            >
              <Text style={{ color: theme.colors.negative }}>
                Remove current attachment
              </Text>
            </Pressable>
          )}
          {!scopeValid() && (
            <Text style={{ color: theme.colors.danger }}>
              A verified signed-in listing is required for upload.
            </Text>
          )}
          {uncertain && (
            <Text style={{ color: theme.colors.warning }}>
              Submission could not be verified. Close and refresh the listing
              before taking further action.
            </Text>
          )}
        </View>

        <View style={styles.fieldGroup}>
          <View style={styles.urlHeader}>
            <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
              DOCUMENT EXPIRY DATE (if applicable)
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={busy || !!receipt || uncertain}
              onPress={() => {
                setHasExpiry(prev => !prev);
                setExpiryDate(null);
              }}
            >
              <Text
                style={[
                  styles.uploadBtnText,
                  { color: theme.colors.businessAccent },
                ]}
              >
                {hasExpiry ? 'No Expiry' : 'Add Expiry Date'}
              </Text>
            </Pressable>
          </View>

          {hasExpiry ? (
            <>
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={busy || !!receipt || uncertain}
                onPress={() => setShowExpiryPicker(true)}
                style={[
                  styles.dateTrigger,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <AppIcon
                  name="calendar"
                  size={16}
                  color={theme.colors.businessAccent}
                />
                <Text
                  style={[styles.dateText, { color: theme.colors.textPrimary }]}
                >
                  {expiryDate
                    ? `Expires on ${formatDate(expiryDate)}`
                    : 'Choose actual expiry date'}
                </Text>
                <AppIcon
                  name="chevron-down"
                  size={15}
                  color={theme.colors.textSecondary}
                />
              </TouchableOpacity>

              {showExpiryPicker && (
                <DateTimePicker
                  value={
                    expiryDate ?? new Date(Date.now() + 24 * 60 * 60 * 1000)
                  }
                  mode="date"
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  minimumDate={new Date(Date.now() + 24 * 60 * 60 * 1000)}
                  onChange={(_evt, picked) => {
                    if (Platform.OS !== 'ios') setShowExpiryPicker(false);
                    if (picked) setExpiryDate(picked);
                  }}
                />
              )}
            </>
          ) : (
            <Text
              style={[
                styles.noExpiryNote,
                { color: theme.colors.textSecondary },
              ]}
            >
              No expiry entered. Use the actual date if the document expires.
            </Text>
          )}
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          accessibilityRole="button"
          disabled={!receipt || busy || uncertain}
          onPress={handleAddDoc}
          style={[
            styles.addDocBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.businessAccent,
            },
          ]}
        >
          <AppIcon name="plus" size={15} color={theme.colors.businessAccent} />
          <Text
            style={[
              styles.addDocBtnText,
              { color: theme.colors.businessAccent },
            ]}
          >
            Add Document & Attach Another
          </Text>
        </TouchableOpacity>

        {attachedDocs.length > 0 && (
          <View style={styles.attachedList}>
            <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
              ATTACHED ({attachedDocs.length})
            </Text>
            {attachedDocs.map((doc, idx) => (
              <View
                key={`${doc.documentType}-${idx}`}
                style={[
                  styles.attachedRow,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.attachedTitle,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {resolveLabel(
                      getOptionById(doc.documentType, 'kyc'),
                      undefined,
                      doc.documentType.replace(/_/g, ' ').toUpperCase(),
                    )}
                  </Text>
                  <Text
                    style={[
                      styles.attachedSub,
                      { color: theme.colors.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {doc.expiresAt
                      ? `Expires ${formatDate(doc.expiresAt)}`
                      : 'No expiry entered'}{' '}
                    · Private attachment
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove attached document"
                  disabled={busy || uncertain}
                  onPress={() =>
                    setAttachedDocs(prev => prev.filter((_, i) => i !== idx))
                  }
                  hitSlop={8}
                >
                  <AppIcon
                    name="trash-2"
                    size={15}
                    color={theme.colors.negative}
                  />
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scrollBody: {
    paddingBottom: 24,
    gap: 12,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  typeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  typeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 6,
  },
  urlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  uploadBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  dateTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  dateText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  noExpiryNote: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  addDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 12,
    paddingVertical: 11,
  },
  addDocBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  attachedList: {
    gap: 8,
  },
  attachedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  attachedTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  attachedSub: {
    fontSize: 11,
    marginTop: 2,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
