import {
  getSessionEpoch,
  onSyncAccountChange,
} from '../../../../db/sessionEpoch';
import {
  parseVendorServiceMinor,
  verifyDraftVendorPrice,
} from '../../../../utils/vendorServicePrice';
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  Platform,
  KeyboardAvoidingView,
  Modal,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { BusinessThemeScope } from '@tripsplit/design-system';
import { useTheme } from '../../../../providers/ThemeProvider';
import { appAlert, showConfirmDialog } from '../../../../utils/dialog';
import {
  useCreateVendorBusiness,
  useMasterBootstrap,
} from '../../../../hooks/useLocal';
import { LeafletMap } from '../../../../components/map/LeafletMap';
import { useVendorServiceCatalog } from '../../../../hooks/useVendorServiceCatalog';
import {
  vendorCatalogSelection,
  explicitInventory,
} from '../../../../utils/vendorServiceCatalog';
import { VendorServicePhotoField } from '../../../../components/vendor/VendorServicePhotoField';
import { VendorInventoryFields } from '../../../../components/vendor/VendorInventoryFields';
import { VendorCatalogPicker } from '../../../../components/vendor/VendorCatalogPicker';
import { DynamicSchemaForm } from '../../../../components/local/DynamicSchemaForm';
import { localVendorApi } from '../../../../services/api/local/vendor.api';
import { usersApi } from '../../../../services/api/users.api';
import { LiveListingPreviewBanner } from '../../../../components/vendor/LiveListingPreviewBanner';
import { LocationCascadingPicker } from '../../../../components/local/LocationCascadingPicker';
import { resolveMediaUri } from '../../../../utils/formatters';
import { getRegionMeta, useRegionStore } from '../../../../stores/region.store';
import {
  Card,
  ChecklistRow,
  RetryErrorState,
  SectionHeader,
  StatusChip,
} from '../../../../components/ui';
import AppIcon from '../../../../components/common/AppIcon';
import {
  businessServiceFormSchema,
  extractZodFieldErrors,
} from '../../../../utils/businessValidation';
import {
  clearOnboardingWizardDraft,
  readVendorDraftReceipt,
  persistVendorDraftReceipt,
  captureWizardDraftScope,
  currentWizardDraftScope,
  createEmptyOnboardingDraft,
  loadOnboardingWizardDraft,
  OnboardingWizardDraft,
  saveOnboardingWizardDraft,
  validateWizardStep,
  WIZARD_STEPS,
  WizardDraftService,
} from '../../../../utils/onboardingWizard';
import {
  savePrivateVendorDraft,
  isKeyedDraftAttempt,
  type VendorDraftReceipt,
} from '../../../../utils/vendorDraftSubmission';
import { safeVendorSession } from '../../../../utils/vendorHomeScope';
import { normalizeApiError } from '../../../../utils/error';
import { haptics } from '../../../../utils/haptics';
import { showToast } from '../../../../utils/toast';

interface CategoryOption {
  key: string;
  label: string;
  icon: string;
  tagline?: string;
}

function extractCoordsFromUrl(url?: string): { lat?: number; lng?: number } {
  if (!url || typeof url !== 'string') return {};
  const trimmed = url.trim();
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&]ll=(-?\d+\.\d+),(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (!isNaN(lat) && !isNaN(lng)) return { lat, lng };
    }
  }
  return {};
}

export default function CreateBusinessScreen() {
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const region = useRegionStore(s => s.regionCode);
  return (
    <BusinessThemeScope>
      <CreateBusinessWizardInner key={`${epoch}:${region}`} />
    </BusinessThemeScope>
  );
}

function CreateBusinessWizardInner() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const createBusiness = useCreateVendorBusiness();
  const activeRegionCode = useRegionStore(s => s.regionCode);
  const regionMeta = getRegionMeta(activeRegionCode);
  const [draftScope] = useState(() =>
    captureWizardDraftScope(activeRegionCode),
  );
  const isCurrentDraft = () =>
    currentWizardDraftScope(draftScope, useRegionStore.getState().regionCode);

  const [draft, setDraft] = useState<OnboardingWizardDraft>(
    () =>
      loadOnboardingWizardDraft(draftScope, activeRegionCode) ||
      createEmptyOnboardingDraft(),
  );
  const [hadRestoredDraft] = useState(() =>
    Boolean(
      loadOnboardingWizardDraft(draftScope, activeRegionCode)?.businessName ||
      loadOnboardingWizardDraft(draftScope, activeRegionCode)?.category,
    ),
  );
  const { activeBusinessCategories, resolveLabel } = useMasterBootstrap();
  const categories = useMemo<CategoryOption[]>(
    () =>
      activeBusinessCategories.map(item => ({
        key: String(item.slug || item.id || '').toLowerCase(),
        label: resolveLabel(item, undefined, item.name || item.slug),
        icon: String(item.icon || item.metadata?.icon || 'briefcase'),
        tagline:
          typeof item.metadata?.categoryTagline === 'string'
            ? item.metadata.categoryTagline
            : item.description || undefined,
      })),
    [activeBusinessCategories, resolveLabel],
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Location pickers & map state
  const [isMapModalVisible, setIsMapModalVisible] = useState(false);
  const [countryIso2, setCountryIso2] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [tempCoord, setTempCoord] = useState({
    latitude: 20.5937,
    longitude: 78.9629,
  });
  const [isLocating, setIsLocating] = useState(false);

  // Photo picker & upload states
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');

  // First Service draft form state
  const [showServiceForm, setShowServiceForm] = useState(false);
  const [svcName, setSvcName] = useState('');
  const [svcType, setSvcType] = useState('');
  const [svcPrice, setSvcPrice] = useState('');
  const [svcCurrency, setSvcCurrency] = useState('');
  const [svcUnit, setSvcUnit] = useState('');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcAttrs, setSvcAttrs] = useState<Record<string, any>>({});
  const [svcError, setSvcError] = useState<string | null>(null);
  const catalog = useVendorServiceCatalog(
    draft.category,
    svcType,
    showServiceForm,
  );
  const catalogue = catalog.isError || catalog.isFetching ? null : catalog.data;
  const serviceSelection = vendorCatalogSelection(catalogue, svcType, svcUnit);

  // Guard the entire multi-step write, not merely the listing mutation.
  const [receipt, setReceipt] = useState<VendorDraftReceipt | null>(() =>
    readVendorDraftReceipt(draftScope, activeRegionCode),
  );
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const saveInFlight = useRef(false);
  const saveReceipt = (value: VendorDraftReceipt | null) => {
    const saved = persistVendorDraftReceipt(
      draftScope,
      activeRegionCode,
      value,
    );
    if (saved && isCurrentDraft()) setReceipt(value);
    return saved;
  };

  // Auto-save wizard draft cleanly to MMKV
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (receipt || isSavingDraft) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveOnboardingWizardDraft(
        draft,
        draftScope,
        useRegionStore.getState().regionCode,
      );
    }, 400);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [draft, receipt, isSavingDraft, draftScope]);

  const updateField = <K extends keyof OnboardingWizardDraft>(
    key: K,
    value: OnboardingWizardDraft[K],
  ) => {
    setFieldErrors(prev => {
      if (!prev[key as string]) return prev;
      const copy = { ...prev };
      delete copy[key as string];
      return copy;
    });
    if (key === 'category' && draft.category !== value) {
      setSvcType('');
      setSvcUnit('');
      setSvcAttrs({});
    }
    setDraft(prev => ({ ...prev, [key]: value }));
  };

  const stepIndex = Math.max(
    0,
    Math.min(WIZARD_STEPS.length - 1, draft.stepIndex),
  );
  const currentStep = WIZARD_STEPS[stepIndex];
  const progressPct = Math.round(((stepIndex + 1) / WIZARD_STEPS.length) * 100);

  const estimatedCompleteness = useMemo(() => {
    let score = 0;
    if (draft.coverPhotoUrl || draft.galleryUrls.length > 0) score += 15;
    if (draft.businessName && draft.city && draft.latitude && draft.longitude)
      score += 15;
    if (draft.description.trim().length >= 20) score += 10;
    if (draft.phone.trim() || draft.whatsapp.trim()) score += 15;
    if (draft.initialServices.length > 0) score += 15;
    return score;
  }, [draft]);

  const handleNextStep = () => {
    haptics.light();
    const res = validateWizardStep(stepIndex, draft);
    if (!res.valid) {
      setFieldErrors(res.errors);
      return;
    }
    setFieldErrors({});
    if (stepIndex < WIZARD_STEPS.length - 1) {
      updateField('stepIndex', stepIndex + 1);
    }
  };

  const handleBack = () => {
    if (saveInFlight.current) return;
    haptics.light();
    setFieldErrors({});
    if (stepIndex > 0) {
      updateField('stepIndex', stepIndex - 1);
    } else {
      router.back();
    }
  };

  const handleResetDraft = () => {
    if (saveInFlight.current || receipt) return;
    showConfirmDialog({
      title: 'Reset Draft',
      message: 'Clear saved form progress and start from Step 1?',
      cancelLabel: 'Cancel',
      confirmLabel: 'Clear',
      destructive: true,
      onConfirm: () => {
        if (!isCurrentDraft()) return;
        clearOnboardingWizardDraft(
          draftScope,
          useRegionStore.getState().regionCode,
        );
        setFieldErrors({});
        setDraft(createEmptyOnboardingDraft());
      },
    });
  };

  const handleUploadPickedImage = async (isCover: boolean) => {
    setPhotoError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: isCover,
        quality: 0.78,
        maxWidth: 1600,
        maxHeight: 1600,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        setIsUploadingPhoto(true);
        const res = await usersApi.uploadProfilePicture(result.assets[0].uri);
        const rawUrl = res.data?.photoURL || res.data?.url;
        const uploadedUrl = resolveMediaUri(rawUrl);
        if (!uploadedUrl) {
          throw new Error('Server did not return an uploaded image URL');
        }
        if (isCover) {
          updateField('coverPhotoUrl', uploadedUrl);
        } else {
          updateField('galleryUrls', [...draft.galleryUrls, uploadedUrl]);
        }
        showToast.success(
          isCover ? 'Cover photo uploaded' : 'Gallery photo added',
        );
      }
    } catch (err: any) {
      setPhotoError(
        normalizeApiError(err).message || 'Could not upload photo.',
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleAddGalleryUrl = () => {
    const clean = galleryUrlInput.trim();
    if (!clean) return;
    updateField('galleryUrls', [...draft.galleryUrls, clean]);
    setGalleryUrlInput('');
  };

  const handleGoogleMapsUrlChange = (text: string) => {
    updateField('googleMapsUrl', text);
    const coords = extractCoordsFromUrl(text);
    if (coords.lat != null && coords.lng != null) {
      updateField('latitude', coords.lat.toFixed(6));
      updateField('longitude', coords.lng.toFixed(6));
    }
  };

  const handleDetectGps = () => {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        pos => {
          setIsLocating(false);
          updateField('latitude', pos.coords.latitude.toFixed(6));
          updateField('longitude', pos.coords.longitude.toFixed(6));
          showToast.success('GPS coordinates pinned');
        },
        err => {
          setIsLocating(false);
          appAlert(
            'GPS Unavailable',
            err.message || 'Use "Pin on Map" instead.',
          );
        },
        { enableHighAccuracy: true, timeout: 10000 },
      );
    } else {
      appAlert('GPS Unavailable', 'Tap "Pin on Map" to choose location.');
    }
  };

  const handleOpenMapModal = () => {
    const lat = parseFloat(draft.latitude);
    const lng = parseFloat(draft.longitude);
    setTempCoord(
      !isNaN(lat) && !isNaN(lng) && (lat !== 0 || lng !== 0)
        ? { latitude: lat, longitude: lng }
        : { latitude: 20.5937, longitude: 78.9629 },
    );
    setIsMapModalVisible(true);
  };

  const handleAddService = () => {
    setSvcError(null);
    if (!serviceSelection.validType || !serviceSelection.validUnit) {
      setSvcError(
        'Choose a current service type and pricing unit from the catalog.',
      );
      return;
    }
    const priceMinor = parseVendorServiceMinor(svcPrice, svcCurrency);
    if (priceMinor === null) {
      setSvcError(
        'Enter a supported currency and exact price (0 for on request).',
      );
      return;
    }
    if (explicitInventory(svcAttrs) === null) {
      setSvcError('Enter positive whole numbers for inventory and capacity.');
      return;
    }
    const parsed = businessServiceFormSchema.safeParse({
      serviceName: svcName,
      serviceType: svcType,
      description: svcDesc || undefined,
      priceMinor,
      currency: svcCurrency,
      priceUnit: svcUnit,
      totalInventory: 1,
      status: 'draft',
    });

    if (!parsed.success || !svcPrice.trim()) {
      const errs = !svcPrice.trim()
        ? { priceMinor: `Enter a base price in ${regionMeta.currency}` }
        : extractZodFieldErrors(parsed as any);
      setSvcError(Object.values(errs)[0] || 'Check service details');
      return;
    }

    const nextSvc: WizardDraftService = {
      id: `${Date.now()}`,
      serviceName: parsed.data.serviceName,
      serviceType: parsed.data.serviceType,
      category: draft.category || undefined,
      price: svcPrice.trim(),
      currency: svcCurrency,
      priceMinor,
      priceUnit: svcUnit.trim(),
      description: svcDesc.trim(),
      attributes: Object.keys(svcAttrs).length > 0 ? svcAttrs : undefined,
    };

    updateField('initialServices', [...draft.initialServices, nextSvc]);
    setSvcName('');
    setSvcType('');
    setSvcUnit('');
    setSvcPrice('');
    setSvcCurrency('');
    setSvcDesc('');
    setSvcAttrs({});
    setShowServiceForm(false);
    haptics.success();
  };

  const handleSaveAndExit = () => {
    if (saveInFlight.current || !isCurrentDraft()) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveOnboardingWizardDraft(draft, draftScope, activeRegionCode);
    const stored = loadOnboardingWizardDraft(draftScope, activeRegionCode);
    if (
      !stored ||
      JSON.stringify({ ...stored, updatedAt: '' }) !==
        JSON.stringify({ ...draft, updatedAt: '' })
    ) {
      appAlert(
        'Draft not saved',
        'Your device could not confirm that this form was saved. Keep this screen open and try again.',
      );
      return;
    }
    router.back();
  };

  const handleSubmit = async () => {
    if (saveInFlight.current || (receipt && !isKeyedDraftAttempt(receipt)))
      return;
    if (!isCurrentDraft()) {
      appAlert(
        'Review Draft',
        'Account or marketplace region changed. Reopen the business wizard before submitting.',
      );
      return;
    }
    const check = validateWizardStep(5, draft);
    if (!check.valid) {
      setFieldErrors(check.errors);
      appAlert(
        'Review Incomplete',
        Object.values(check.errors)[0] || 'Check required details.',
      );
      return;
    }

    if (draft.initialServices.some(s => s.category !== draft.category)) {
      appAlert(
        'Review Service Types',
        'Remove and re-enter saved service drafts for the current business category.',
      );
      return;
    }
    if (draft.initialServices.some(s => !verifyDraftVendorPrice(s))) {
      appAlert(
        'Review Service Prices',
        'Remove and re-enter services with an unverified saved currency or price before submitting.',
      );
      return;
    }
    saveInFlight.current = true;
    setIsSavingDraft(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveOnboardingWizardDraft(draft, draftScope, activeRegionCode);
    haptics.medium();
    try {
      let websiteFormatted: string | undefined;
      if (draft.websiteUrl.trim()) {
        const w = draft.websiteUrl.trim();
        websiteFormatted = /^https?:\/\//i.test(w) ? w : `https://${w}`;
      }
      const payload: Record<string, unknown> = {
        businessName: draft.businessName.trim(),
        category: String(draft.category).toLowerCase(),
        city: draft.city.trim(),
        country: draft.country.trim(),
        address: draft.address.trim() || draft.city.trim(),
        phone: draft.phone.trim(),
        email: draft.email.trim(),
      };
      if (draft.subcategory.trim())
        payload.subcategory = draft.subcategory.trim();
      if (draft.state.trim()) payload.state = draft.state.trim();
      if (draft.postalCode.trim()) payload.postalCode = draft.postalCode.trim();
      if (draft.whatsapp.trim()) payload.whatsappNumber = draft.whatsapp.trim();
      if (websiteFormatted) payload.websiteUrl = websiteFormatted;
      if (draft.description.trim())
        payload.description = draft.description.trim();
      if (draft.googleMapsUrl.trim())
        payload.googleMapsUrl = draft.googleMapsUrl.trim();
      if (draft.latitude.trim()) payload.latitude = parseFloat(draft.latitude);
      if (draft.longitude.trim())
        payload.longitude = parseFloat(draft.longitude);
      if (!draftScope || !isCurrentDraft()) return;
      const currentSession = safeVendorSession(
        await localVendorApi.getSession(),
        draftScope,
      );
      if (!isCurrentDraft() || !currentSession.vendor) {
        appAlert(
          'Business account unavailable',
          'Verify your current partner account before saving.',
        );
        return;
      }
      const result = await savePrivateVendorDraft({
        existing: readVendorDraftReceipt(draftScope, activeRegionCode),
        region: activeRegionCode,
        listing: payload,
        coverUrl: draft.coverPhotoUrl,
        galleryUrls: draft.galleryUrls,
        services: draft.initialServices,
        isCurrent: isCurrentDraft,
        persist: saveReceipt,
        authority: {
          vendorId: currentSession.vendor.id,
          draftReceiptsVersion: currentSession.draftReceiptsVersion,
        },
        create: (data, requestKey) =>
          createBusiness.mutateAsync({
            data,
            requestKey,
            region: activeRegionCode,
          }),
        addMedia: (id, data) => localVendorApi.uploadMedia(id, data),
        addService: (id, data) => localVendorApi.createService(id, data),
      });
      if (!isCurrentDraft()) return;
      if (result.kind === 'saved') {
        setReceipt(result.receipt);
        haptics.success();
      } else if (result.kind === 'rejected') {
        appAlert('Draft not saved', normalizeApiError(result.error).message);
      } else if (result.kind === 'not_sent') {
        appAlert(
          'Draft not sent',
          'Could not store the draft attempt on this device. Try again when storage is available.',
        );
      } else if (result.kind === 'review_required') {
        setReceipt(
          readVendorDraftReceipt(draftScope, activeRegionCode) || {
            phase: 'creating',
          },
        );
        appAlert(
          'Save outcome not confirmed',
          'Review your private listings. A safe recovery can only reuse the exact saved attempt on a supported server.',
        );
      }
    } catch (error) {
      if (isCurrentDraft())
        appAlert(
          'Business account unavailable',
          normalizeApiError(error).message,
        );
    } finally {
      saveInFlight.current = false;
      if (isCurrentDraft()) setIsSavingDraft(false);
    }
  };

  const inputStyle = [
    styles.input,
    {
      backgroundColor: theme.colors.surfaceMuted,
      borderColor: theme.colors.border,
      color: theme.colors.textPrimary,
    },
  ];

  if (receipt && !isSavingDraft) {
    const saved = receipt.phase === 'saved' ? receipt : null;
    const returnToHub = () =>
      router.replace('/(app)/(business-tabs)/home' as any);
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        <ScrollView
          contentContainerStyle={[
            styles.slaContainer,
            {
              paddingTop: Math.max(insets.top, 24) + 20,
              paddingBottom: Math.max(insets.bottom, 24) + 24,
            },
          ]}
        >
          <View
            style={[
              styles.slaIconCircle,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.businessAccent,
              },
            ]}
          >
            <AppIcon
              name={saved ? 'check-circle' : 'alert-circle'}
              size={34}
              color={theme.colors.businessAccent}
            />
          </View>
          <StatusChip
            variant={saved ? 'draft' : 'under_review'}
            label={saved ? 'Private draft' : 'Check saved listings'}
          />
          <Text
            accessibilityRole="header"
            style={[styles.slaTitle, { color: theme.colors.textPrimary }]}
          >
            {saved ? 'Listing draft saved' : 'Save outcome not confirmed'}
          </Text>
          <Text
            style={[styles.slaSubtitle, { color: theme.colors.textSecondary }]}
          >
            {saved
              ? 'This listing is not published. Booking and review approval are not part of saving a draft.'
              : isKeyedDraftAttempt(receipt)
                ? 'Check your listings first, or retry the exact saved request. Recovery requires the current partner account and a supporting server.'
                : 'Check your listings in Partner Hub first. The last request may have reached the server. This device will not send a duplicate create request.'}
          </Text>
          <Card variant="outlined" padding={16} style={{ width: '100%' }}>
            <SectionHeader
              title={saved ? 'Your next launch steps' : 'Recover safely'}
            />
            {saved ? (
              <>
                <ChecklistRow
                  completed
                  label="Private listing saved"
                  subtitle={`${saved.servicesSaved} service draft(s) confirmed · ${saved.mediaSaved} photo(s) confirmed`}
                  showDivider
                />
                {!saved.complete ? (
                  <ChecklistRow
                    completed={false}
                    label="Review remaining photos and services"
                    subtitle="Some optional additions could not be confirmed. Inspect the listing before adding anything again. Your form stays on this device."
                    showDivider
                  />
                ) : null}
                <ChecklistRow
                  completed={false}
                  label="Add or finish a service"
                  subtitle="Choose its relevant price unit, capacity or quote details."
                  showDivider
                />
                <ChecklistRow
                  completed={false}
                  label="Review availability and contact verification"
                  subtitle="Use the saved listing's launch checklist. Submit for review separately."
                />
              </>
            ) : (
              <ChecklistRow
                completed={false}
                label="Review existing listings"
                subtitle="If you cannot identify the result, ask support before attempting a fresh creation."
              />
            )}
          </Card>
          <View style={styles.slaActions}>
            {saved ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open private listing"
                onPress={() =>
                  router.replace(
                    `/(app)/vendor/business/${saved.businessId}` as any,
                  )
                }
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.colors.businessAccent },
                ]}
              >
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: theme.colors.businessAccentOn },
                  ]}
                >
                  Continue listing setup
                </Text>
              </Pressable>
            ) : isKeyedDraftAttempt(receipt) ? (
              <Pressable
                accessibilityRole="button"
                onPress={handleSubmit}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: theme.colors.businessAccent },
                ]}
              >
                <Text
                  style={[
                    styles.primaryBtnText,
                    { color: theme.colors.businessAccentOn },
                  ]}
                >
                  Retry exact saved draft
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={returnToHub}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.secondaryBtnText,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Back to listings
              </Text>
            </Pressable>
            {saved?.complete ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  showConfirmDialog({
                    title: 'Start another listing?',
                    message:
                      'Your saved listing remains in Partner Hub. Start with a fresh form on this device?',
                    confirmLabel: 'New listing',
                    cancelLabel: 'Cancel',
                    onConfirm: () => {
                      if (
                        !isCurrentDraft() ||
                        !persistVendorDraftReceipt(
                          draftScope,
                          activeRegionCode,
                          null,
                        )
                      )
                        return;
                      clearOnboardingWizardDraft(draftScope, activeRegionCode);
                      setDraft(
                        createEmptyOnboardingDraft({ country: draft.country }),
                      );
                      setReceipt(null);
                      setFieldErrors({});
                    },
                  })
                }
              >
                <Text
                  style={[
                    styles.resetText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  Start another listing
                </Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Top Wizard Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 12) + 4,
            borderBottomColor: theme.colors.border,
            backgroundColor: theme.colors.background,
          },
        ]}
      >
        <Pressable
          onPress={handleBack}
          disabled={isSavingDraft}
          accessibilityRole="button"
          accessibilityLabel="Previous step"
          hitSlop={10}
          style={[
            styles.headerBtn,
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

        <View style={styles.headerCenter}>
          <Text
            style={[styles.headerTitle, { color: theme.colors.textPrimary }]}
          >
            Create listing draft
          </Text>
          <Text
            style={[styles.headerSub, { color: theme.colors.textSecondary }]}
          >
            Step {stepIndex + 1} of {WIZARD_STEPS.length} · {currentStep.title}
          </Text>
        </View>

        <Pressable
          onPress={handleSaveAndExit}
          disabled={isSavingDraft}
          accessibilityRole="button"
          accessibilityLabel="Save local draft and exit"
          hitSlop={8}
        >
          <Text
            style={[styles.resetText, { color: theme.colors.textSecondary }]}
          >
            Save & exit
          </Text>
        </Pressable>
      </View>

      {/* Progress Bar & Step Pills */}
      <View
        style={[
          styles.progressWrap,
          {
            backgroundColor: theme.colors.background,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.progressTrack,
            { backgroundColor: theme.colors.surfaceElevated },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${progressPct}%`,
                backgroundColor: theme.colors.businessAccent,
              },
            ]}
          />
        </View>
        <View style={styles.stepDotsRow}>
          {WIZARD_STEPS.map((st, i) => (
            <Pressable
              key={st.key}
              onPress={() => {
                if (!saveInFlight.current && i <= stepIndex) {
                  setFieldErrors({});
                  updateField('stepIndex', i);
                }
              }}
              style={[
                styles.stepDotPill,
                {
                  backgroundColor:
                    i === stepIndex
                      ? theme.colors.businessAccent
                      : i < stepIndex
                        ? theme.colors.surfaceElevated
                        : 'transparent',
                  borderColor:
                    i <= stepIndex
                      ? theme.colors.businessAccent
                      : theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.stepDotText,
                  {
                    color:
                      i === stepIndex
                        ? theme.colors.businessAccentOn
                        : i < stepIndex
                          ? theme.colors.textPrimary
                          : theme.colors.textTertiary,
                  },
                ]}
              >
                {i + 1}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        pointerEvents={isSavingDraft ? 'none' : 'auto'}
        style={styles.flexOne}
        contentContainerStyle={[
          styles.body,
          { paddingBottom: Math.max(insets.bottom, 20) + 100 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {hadRestoredDraft ? (
          <Card variant="outlined" padding={12}>
            <Text
              style={[
                styles.draftBanner,
                { color: theme.colors.textSecondary },
              ]}
            >
              Saved draft restored on this device. Nothing is public yet.
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={isSavingDraft}
              onPress={handleResetDraft}
            >
              <Text
                style={[
                  styles.resetText,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Reset local form
              </Text>
            </Pressable>
          </Card>
        ) : null}

        {/* STEP 1: TYPE */}
        {stepIndex === 0 && (
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="1. Business Type"
              subtitle="What type of business is this?"
            />
            {fieldErrors.category ? (
              <Text style={[styles.errText, { color: theme.colors.negative }]}>
                {fieldErrors.category}
              </Text>
            ) : null}

            <View style={styles.catGrid}>
              {categories.map(cat => {
                const selected = draft.category === cat.key;
                const tagline = cat.tagline || 'Verified local listing';
                return (
                  <Pressable
                    key={cat.key}
                    onPress={() => {
                      haptics.selection();
                      updateField('category', cat.key);
                    }}
                    style={[
                      styles.catHeroCard,
                      {
                        backgroundColor: selected
                          ? theme.colors.primaryBg
                          : theme.colors.surfaceMuted,
                        borderColor: selected
                          ? theme.colors.primaryBorder
                          : theme.colors.borderLight,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.catHeroIconWrap,
                        {
                          backgroundColor: selected
                            ? theme.colors.primary
                            : theme.colors.surface,
                        },
                      ]}
                    >
                      <AppIcon
                        name={cat.icon as any}
                        size={17}
                        color={
                          selected
                            ? theme.colors.accentOn
                            : theme.colors.textSecondary
                        }
                      />
                    </View>
                    <Text
                      style={[
                        styles.catHeroTitle,
                        {
                          color: selected
                            ? theme.colors.primary
                            : theme.colors.textPrimary,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {cat.label}
                    </Text>
                    <Text
                      style={[
                        styles.catHeroTagline,
                        { color: theme.colors.textSecondary },
                      ]}
                      numberOfLines={2}
                    >
                      {tagline}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.fieldGroup, { marginTop: 14 }]}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                SUBCATEGORY / SPECIALTY (OPTIONAL)
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.subcategory}
                onChangeText={t => updateField('subcategory', t)}
                placeholder="e.g. Boutique Heritage Stay, Specialty Coffee"
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>
          </Card>
        )}

        {/* STEP 2: BASIC INFO */}
        {stepIndex === 1 && (
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="2. Basic Information"
              subtitle="Verified contact details for travelers"
            />

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                BUSINESS NAME *
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.businessName}
                onChangeText={t => updateField('businessName', t)}
                placeholder="e.g. The Mountain Nest"
                placeholderTextColor={theme.colors.textTertiary}
              />
              {fieldErrors.businessName ? (
                <Text
                  style={[styles.errText, { color: theme.colors.negative }]}
                >
                  {fieldErrors.businessName}
                </Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                PHONE NUMBER *
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.phone}
                onChangeText={t => updateField('phone', t)}
                keyboardType="phone-pad"
                placeholder="+91 98765 43210"
                placeholderTextColor={theme.colors.textTertiary}
              />
              {fieldErrors.phone ? (
                <Text
                  style={[styles.errText, { color: theme.colors.negative }]}
                >
                  {fieldErrors.phone}
                </Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                WHATSAPP NUMBER (OPTIONAL)
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.whatsapp}
                onChangeText={t => updateField('whatsapp', t)}
                keyboardType="phone-pad"
                placeholder="Same as phone if used"
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                BUSINESS EMAIL *
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.email}
                onChangeText={t => updateField('email', t)}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="bookings@yourbusiness.com"
                placeholderTextColor={theme.colors.textTertiary}
              />
              {fieldErrors.email ? (
                <Text
                  style={[styles.errText, { color: theme.colors.negative }]}
                >
                  {fieldErrors.email}
                </Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                WEBSITE (OPTIONAL)
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.websiteUrl}
                onChangeText={t => updateField('websiteUrl', t)}
                autoCapitalize="none"
                placeholder="https://yourbusiness.com"
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                DESCRIPTION
              </Text>
              <TextInput
                style={[inputStyle, styles.textarea]}
                value={draft.description}
                onChangeText={t => updateField('description', t)}
                multiline
                placeholder="Highlight rooms, cuisine, atmosphere, or local experiences (20+ chars recommended)..."
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>
          </Card>
        )}

        {/* STEP 3: LOCATION */}
        {stepIndex === 2 && (
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="3. Location & Map Pin"
              subtitle="Select Country → State → City to auto-align map coordinates"
            />

            <LocationCascadingPicker
              country={draft.country}
              countryIso2={countryIso2}
              state={draft.state}
              stateCode={stateCode}
              city={draft.city}
              cityError={fieldErrors.city}
              testIDPrefix="vendor-create-geo"
              onChange={sel => {
                setCountryIso2(sel.countryIso2);
                setStateCode(sel.stateCode);
                setFieldErrors(prev => {
                  const copy = { ...prev };
                  delete copy.city;
                  return copy;
                });
                setDraft(prev => ({
                  ...prev,
                  country: sel.country,
                  state: sel.state,
                  city: sel.city,
                  ...(typeof sel.lat === 'number' && typeof sel.lng === 'number'
                    ? {
                        latitude: String(sel.lat),
                        longitude: String(sel.lng),
                      }
                    : {}),
                }));
              }}
            />

            <View style={[styles.fieldGroup, { marginTop: 10 }]}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                STREET ADDRESS
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.address}
                onChangeText={t => updateField('address', t)}
                placeholder="Street, area, landmark"
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                POSTAL CODE
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.postalCode}
                onChangeText={t => updateField('postalCode', t)}
                placeholder="175131"
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                GOOGLE MAPS SHARE LINK (AUTO-FILLS PIN)
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.googleMapsUrl}
                onChangeText={handleGoogleMapsUrlChange}
                autoCapitalize="none"
                placeholder="Paste Maps URL..."
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.twoCol}>
              <Pressable
                onPress={handleOpenMapModal}
                style={[
                  styles.secondaryActionBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.businessAccent,
                  },
                ]}
              >
                <AppIcon
                  name="map-pin"
                  size={15}
                  color={theme.colors.businessAccent}
                />
                <Text
                  style={[
                    styles.secondaryActionText,
                    { color: theme.colors.businessAccent },
                  ]}
                >
                  Pin on Map
                </Text>
              </Pressable>

              <Pressable
                onPress={handleDetectGps}
                disabled={isLocating}
                style={[
                  styles.secondaryActionBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                {isLocating ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.textPrimary}
                  />
                ) : (
                  <AppIcon
                    name="navigation"
                    size={15}
                    color={theme.colors.textPrimary}
                  />
                )}
                <Text
                  style={[
                    styles.secondaryActionText,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Use GPS
                </Text>
              </Pressable>
            </View>

            <View style={[styles.twoCol, { marginTop: 10 }]}>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text
                  style={[styles.label, { color: theme.colors.textSecondary }]}
                >
                  LATITUDE
                </Text>
                <TextInput
                  style={inputStyle}
                  value={draft.latitude}
                  onChangeText={t => updateField('latitude', t)}
                  keyboardType="numeric"
                  placeholder="32.2396"
                  placeholderTextColor={theme.colors.textTertiary}
                />
                {fieldErrors.latitude ? (
                  <Text
                    style={[styles.errText, { color: theme.colors.negative }]}
                  >
                    {fieldErrors.latitude}
                  </Text>
                ) : null}
              </View>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text
                  style={[styles.label, { color: theme.colors.textSecondary }]}
                >
                  LONGITUDE
                </Text>
                <TextInput
                  style={inputStyle}
                  value={draft.longitude}
                  onChangeText={t => updateField('longitude', t)}
                  keyboardType="numeric"
                  placeholder="77.1887"
                  placeholderTextColor={theme.colors.textTertiary}
                />
                {fieldErrors.longitude ? (
                  <Text
                    style={[styles.errText, { color: theme.colors.negative }]}
                  >
                    {fieldErrors.longitude}
                  </Text>
                ) : null}
              </View>
            </View>
          </Card>
        )}

        {/* STEP 4: PHOTOS */}
        {stepIndex === 3 && (
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="4. Cover & Gallery Photos"
              subtitle="Businesses with photos get higher traveler engagement"
            />

            {photoError ? (
              <View style={{ marginBottom: 12 }}>
                <RetryErrorState
                  title="Photo upload failed"
                  message={photoError}
                  onRetry={() => handleUploadPickedImage(true)}
                />
              </View>
            ) : null}

            {/* Cover Photo Studio Frame */}
            <View
              style={[
                styles.coverStudioFrame,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              {draft.coverPhotoUrl ? (
                <View style={styles.coverPreviewWrap}>
                  <Image
                    source={{ uri: resolveMediaUri(draft.coverPhotoUrl) }}
                    style={styles.coverPreviewImg}
                    resizeMode="cover"
                  />
                </View>
              ) : (
                <View style={styles.coverStudioEmpty}>
                  <View
                    style={[
                      styles.coverStudioHalo,
                      { backgroundColor: theme.colors.surface },
                    ]}
                  >
                    <AppIcon
                      name="camera"
                      size={24}
                      color={theme.colors.textTertiary}
                    />
                  </View>
                  <Text
                    style={[
                      styles.coverStudioTitle,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Cover Photo Studio
                  </Text>
                  <Text
                    style={[
                      styles.coverStudioSub,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    Upload a crisp hero photo or paste a cover link below
                  </Text>
                </View>
              )}

              <View style={styles.coverStudioActions}>
                <Pressable
                  onPress={() => handleUploadPickedImage(true)}
                  disabled={isUploadingPhoto}
                  style={[
                    styles.studioPillBtn,
                    {
                      backgroundColor: theme.colors.businessAccent,
                      borderColor: theme.colors.businessAccent,
                    },
                  ]}
                >
                  {isUploadingPhoto ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.businessAccentOn}
                    />
                  ) : (
                    <AppIcon
                      name="camera"
                      size={14}
                      color={theme.colors.businessAccentOn}
                    />
                  )}
                  <Text
                    style={[
                      styles.studioPillText,
                      { color: theme.colors.businessAccentOn },
                    ]}
                  >
                    {draft.coverPhotoUrl ? 'Replace Photo' : 'Upload Photo'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleUploadPickedImage(false)}
                  disabled={isUploadingPhoto}
                  style={[
                    styles.studioPillBtn,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <AppIcon
                    name="plus"
                    size={14}
                    color={theme.colors.textPrimary}
                  />
                  <Text
                    style={[
                      styles.studioPillText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Gallery Photo
                  </Text>
                </Pressable>

                {draft.coverPhotoUrl ? (
                  <Pressable
                    onPress={() => updateField('coverPhotoUrl', '')}
                    style={[
                      styles.studioPillBtn,
                      {
                        backgroundColor: theme.colors.dangerBg,
                        borderColor: theme.colors.dangerLight,
                      },
                    ]}
                  >
                    <AppIcon
                      name="trash-2"
                      size={14}
                      color={theme.colors.danger}
                    />
                    <Text
                      style={[
                        styles.studioPillText,
                        { color: theme.colors.danger },
                      ]}
                    >
                      Remove
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={[styles.fieldGroup, { marginTop: 14 }]}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                OR PASTE COVER PHOTO URL
              </Text>
              <TextInput
                style={inputStyle}
                value={draft.coverPhotoUrl}
                onChangeText={t => updateField('coverPhotoUrl', t)}
                autoCapitalize="none"
                placeholder="https://..."
                placeholderTextColor={theme.colors.textTertiary}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[styles.label, { color: theme.colors.textSecondary }]}
              >
                ADDITIONAL GALLERY PHOTOS ({draft.galleryUrls.length})
              </Text>
              <View style={styles.twoCol}>
                <TextInput
                  style={[inputStyle, { flex: 1 }]}
                  value={galleryUrlInput}
                  onChangeText={setGalleryUrlInput}
                  autoCapitalize="none"
                  placeholder="Add extra image URL"
                  placeholderTextColor={theme.colors.textTertiary}
                />
                <Pressable
                  onPress={handleAddGalleryUrl}
                  style={[
                    styles.inlineAddBtn,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.inlineAddText,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    Add
                  </Text>
                </Pressable>
              </View>
              <Pressable
                onPress={() => handleUploadPickedImage(false)}
                disabled={isUploadingPhoto}
                style={[
                  styles.secondarySmallBtn,
                  { borderColor: theme.colors.border },
                ]}
              >
                <AppIcon
                  name="plus"
                  size={14}
                  color={theme.colors.textPrimary}
                />
                <Text
                  style={[
                    styles.secondarySmallText,
                    { color: theme.colors.textPrimary },
                  ]}
                >
                  Pick Extra Photo from Gallery
                </Text>
              </Pressable>
            </View>

            {draft.galleryUrls.map((url, idx) => (
              <View
                key={`${url}-${idx}`}
                style={[
                  styles.galleryRow,
                  { borderColor: theme.colors.border },
                ]}
              >
                <Image source={{ uri: url }} style={styles.thumbSmall} />
                <Text
                  style={[
                    styles.galleryUrlText,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {url}
                </Text>
                <Pressable
                  onPress={() =>
                    updateField(
                      'galleryUrls',
                      draft.galleryUrls.filter((_, i) => i !== idx),
                    )
                  }
                >
                  <AppIcon
                    name="trash-2"
                    size={15}
                    color={theme.colors.negative}
                  />
                </Pressable>
              </View>
            ))}
          </Card>
        )}

        {/* STEP 5: FIRST SERVICE */}
        {stepIndex === 4 && (
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="5. First Service & Pricing"
              subtitle="Add rooms, dishes, rentals, or tours (optional — can add later)"
            />

            <LiveListingPreviewBanner
              businessName={draft.businessName}
              category={draft.category || undefined}
              city={draft.city}
              coverPhotoUrl={draft.coverPhotoUrl || draft.galleryUrls[0]}
              reviewCount={0}
              serviceName={svcName || draft.initialServices[0]?.serviceName}
              serviceType={svcType || draft.initialServices[0]?.serviceType}
              basePriceMajor={
                showServiceForm
                  ? svcPrice
                  : draft.initialServices[0]?.price || ''
              }
              currency={
                showServiceForm
                  ? svcCurrency
                  : draft.initialServices[0] &&
                      verifyDraftVendorPrice(draft.initialServices[0])
                    ? draft.initialServices[0].currency
                    : undefined
              }
              priceUnit={svcUnit || draft.initialServices[0]?.priceUnit}
              attributes={
                showServiceForm
                  ? svcAttrs
                  : draft.initialServices[0]?.attributes
              }
            />

            {draft.initialServices.map(s => (
              <View
                key={s.id}
                style={[
                  styles.savedServiceRow,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.savedSvcName,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {s.serviceName}
                  </Text>
                  <Text
                    style={[
                      styles.savedSvcSub,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {verifyDraftVendorPrice(s)
                      ? `${s.currency} ${s.price}`
                      : 'Price requires review'}{' '}
                    {s.priceUnit} · {s.serviceType}
                  </Text>
                </View>
                <Pressable
                  onPress={() =>
                    updateField(
                      'initialServices',
                      draft.initialServices.filter(item => item.id !== s.id),
                    )
                  }
                >
                  <AppIcon
                    name="trash-2"
                    size={16}
                    color={theme.colors.negative}
                  />
                </Pressable>
              </View>
            ))}

            {!showServiceForm ? (
              <Pressable
                onPress={() => setShowServiceForm(true)}
                style={[
                  styles.uploadBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.businessAccent,
                    marginTop: 6,
                  },
                ]}
              >
                <AppIcon
                  name="plus"
                  size={16}
                  color={theme.colors.businessAccent}
                />
                <Text
                  style={[
                    styles.uploadBtnText,
                    { color: theme.colors.businessAccent },
                  ]}
                >
                  Add a Service / Room / Package
                </Text>
              </Pressable>
            ) : (
              <View style={styles.svcFormCard}>
                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.label,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    SERVICE TYPE
                  </Text>
                  {catalog.isFetching ? <ActivityIndicator /> : null}
                  {catalog.isError ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void catalog.refetch()}
                    >
                      <Text style={{ color: theme.colors.textPrimary }}>
                        Catalog unavailable. Tap to retry.
                      </Text>
                    </Pressable>
                  ) : null}
                  <VendorCatalogPicker
                    label="Service type"
                    options={catalogue?.serviceTypes ?? []}
                    value={svcType}
                    onChange={next => {
                      if (next === svcType) return;
                      setSvcType(next);
                      setSvcUnit('');
                      setSvcAttrs({});
                    }}
                  />
                </View>
                {catalogue?.selectedService?.capabilities?.isQuoteOnly ? (
                  <Text style={{ color: theme.colors.textSecondary }}>
                    Quote-first service. Travelers request a quote, not an
                    online payment.
                  </Text>
                ) : null}
                <VendorServicePhotoField
                  key={svcType}
                  value={svcAttrs.imageUrl}
                  onChange={url =>
                    setSvcAttrs(prev => ({ ...prev, imageUrl: url }))
                  }
                  disabled={isSavingDraft}
                />
                <VendorInventoryFields
                  capabilities={
                    serviceSelection.validType
                      ? catalogue?.selectedService?.capabilities
                      : null
                  }
                  values={svcAttrs}
                  onChange={setSvcAttrs}
                />
                {serviceSelection.validType &&
                catalogue?.selectedService?.blueprint?.vendorFormSchema?.fields
                  ?.length ? (
                  <DynamicSchemaForm
                    title="Service details"
                    schema={
                      catalogue.selectedService.blueprint.vendorFormSchema
                    }
                    values={svcAttrs}
                    onChange={setSvcAttrs}
                  />
                ) : null}

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.label,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    SERVICE NAME *
                  </Text>
                  <TextInput
                    style={inputStyle}
                    value={svcName}
                    onChangeText={setSvcName}
                    placeholder="e.g. Deluxe Mountain View Room"
                    placeholderTextColor={theme.colors.textTertiary}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.label,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    CURRENCY (ISO CODE) *
                  </Text>
                  <TextInput
                    style={inputStyle}
                    value={svcCurrency}
                    onChangeText={v => setSvcCurrency(v.toUpperCase())}
                    autoCapitalize="characters"
                    maxLength={3}
                    placeholder={`e.g. ${regionMeta.currency}, JPY, KWD`}
                    placeholderTextColor={theme.colors.textTertiary}
                  />
                </View>
                <View style={styles.twoCol}>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text
                      style={[
                        styles.label,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      PRICE ({svcCurrency || 'currency required'}) *
                    </Text>
                    <TextInput
                      style={inputStyle}
                      value={svcPrice}
                      onChangeText={setSvcPrice}
                      keyboardType="decimal-pad"
                      placeholder="3500"
                      placeholderTextColor={theme.colors.textTertiary}
                    />
                  </View>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <Text
                      style={[
                        styles.label,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      UNIT *
                    </Text>
                    <VendorCatalogPicker
                      label="Pricing unit"
                      options={catalogue?.priceUnits ?? []}
                      value={svcUnit}
                      onChange={setSvcUnit}
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text
                    style={[
                      styles.label,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    DESCRIPTION
                  </Text>
                  <TextInput
                    style={[inputStyle, styles.textarea]}
                    value={svcDesc}
                    onChangeText={setSvcDesc}
                    multiline
                    placeholder="What guests get with this option"
                    placeholderTextColor={theme.colors.textTertiary}
                  />
                </View>

                {svcError ? (
                  <Text
                    style={[styles.errText, { color: theme.colors.negative }]}
                  >
                    {svcError}
                  </Text>
                ) : null}

                <View style={styles.twoCol}>
                  <Pressable
                    onPress={() => setShowServiceForm(false)}
                    style={[
                      styles.secondaryActionBtn,
                      {
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.secondaryActionText,
                        { color: theme.colors.textPrimary },
                      ]}
                    >
                      Cancel
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={handleAddService}
                    style={[
                      styles.secondaryActionBtn,
                      {
                        backgroundColor: theme.colors.businessAccent,
                        borderColor: theme.colors.businessAccent,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.secondaryActionText,
                        { color: theme.colors.businessAccentOn },
                      ]}
                    >
                      Save Service
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </Card>
        )}

        {/* STEP 6: REVIEW & SUBMIT */}
        {stepIndex === 5 && (
          <Card variant="outlined" padding={16}>
            <SectionHeader
              title="6. Review & Save Private Draft"
              subtitle={`Estimated initial completeness: ${estimatedCompleteness}%`}
            />

            <ChecklistRow
              completed={Boolean(draft.category)}
              label={`Type: ${draft.category || 'Not selected'}`}
              subtitle={draft.subcategory || 'Category'}
              actionLabel="Edit"
              onPress={() => updateField('stepIndex', 0)}
              showDivider
            />
            <ChecklistRow
              completed={Boolean(
                draft.businessName && draft.phone && draft.email,
              )}
              label={draft.businessName || 'Unnamed business'}
              subtitle={`${draft.phone} · ${draft.email}`}
              actionLabel="Edit"
              onPress={() => updateField('stepIndex', 1)}
              showDivider
            />
            <ChecklistRow
              completed={Boolean(draft.city)}
              label={`Location: ${draft.city || 'Missing'}`}
              subtitle={
                draft.latitude && draft.longitude
                  ? `Map pinned (${draft.latitude}, ${draft.longitude})`
                  : draft.address || 'No map pin set yet'
              }
              actionLabel="Edit"
              onPress={() => updateField('stepIndex', 2)}
              showDivider
            />
            <ChecklistRow
              completed={Boolean(
                draft.coverPhotoUrl || draft.galleryUrls.length > 0,
              )}
              label={`Photos: ${
                (draft.coverPhotoUrl ? 1 : 0) + draft.galleryUrls.length
              } uploaded`}
              subtitle={
                draft.coverPhotoUrl
                  ? 'Cover photo set'
                  : 'Optional — can add later'
              }
              actionLabel="Edit"
              onPress={() => updateField('stepIndex', 3)}
              showDivider
            />
            <ChecklistRow
              completed={draft.initialServices.length > 0}
              label={`Initial Services: ${draft.initialServices.length}`}
              subtitle={
                draft.initialServices[0]?.serviceName ||
                'Add rooms/packages later inside Business Detail'
              }
              actionLabel="Edit"
              onPress={() => updateField('stepIndex', 4)}
              showDivider
            />
            <ChecklistRow
              completed={false}
              label="Verification and launch"
              subtitle="Not required to save a private draft. Continue from the listing's launch checklist when you're ready."
            />
          </Card>
        )}
      </ScrollView>

      {/* Bottom Sticky Wizard Footer */}
      <View
        style={[
          styles.footer,
          {
            paddingBottom: Math.max(insets.bottom, 12),
            backgroundColor: theme.colors.background,
            borderTopColor: theme.colors.border,
          },
        ]}
      >
        {stepIndex > 0 ? (
          <Pressable
            onPress={handleBack}
            style={[
              styles.footerBackBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.footerBackText,
                { color: theme.colors.textPrimary },
              ]}
            >
              Back
            </Text>
          </Pressable>
        ) : null}

        {stepIndex === 2 &&
        !draft.coverPhotoUrl &&
        !draft.galleryUrls.length &&
        !draft.initialServices.length ? (
          <Pressable
            accessibilityRole="button"
            disabled={isSavingDraft}
            onPress={handleSubmit}
            style={[
              styles.footerBackBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.footerBackText,
                { color: theme.colors.textPrimary },
              ]}
            >
              Save draft now
            </Text>
          </Pressable>
        ) : null}
        {stepIndex < WIZARD_STEPS.length - 1 ? (
          <Pressable
            onPress={handleNextStep}
            disabled={isSavingDraft}
            style={[
              styles.footerNextBtn,
              { backgroundColor: theme.colors.businessAccent },
            ]}
          >
            <Text
              style={[
                styles.footerNextText,
                { color: theme.colors.businessAccentOn },
              ]}
            >
              {stepIndex === 3 || stepIndex === 4
                ? 'Save & Continue'
                : 'Continue'}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={handleSubmit}
            disabled={isSavingDraft}
            style={[
              styles.footerNextBtn,
              { backgroundColor: theme.colors.businessAccent },
            ]}
          >
            {isSavingDraft ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.businessAccentOn}
              />
            ) : (
              <Text
                style={[
                  styles.footerNextText,
                  { color: theme.colors.businessAccentOn },
                ]}
              >
                Save private draft
              </Text>
            )}
          </Pressable>
        )}
      </View>

      {/* Interactive Leaflet Map Picker Modal */}
      <Modal
        visible={isMapModalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setIsMapModalVisible(false)}
      >
        <View
          style={[styles.screen, { backgroundColor: theme.colors.background }]}
        >
          <View
            style={[
              styles.header,
              {
                paddingTop: Math.max(insets.top, 12) + 4,
                borderBottomColor: theme.colors.border,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.headerTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Pin Business Location
              </Text>
              <Text
                style={[
                  styles.headerSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Tap on the map to set exact coordinates
              </Text>
            </View>
            <Pressable
              onPress={() => setIsMapModalVisible(false)}
              style={[
                styles.headerBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <AppIcon name="x" size={18} color={theme.colors.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.flexOne}>
            <LeafletMap
              interactive={true}
              initialRegion={{
                latitude: tempCoord.latitude,
                longitude: tempCoord.longitude,
              }}
              markers={[
                {
                  id: 'wizard-pin',
                  latitude: tempCoord.latitude,
                  longitude: tempCoord.longitude,
                  name: draft.businessName || 'Your Business',
                  emoji: '📍',
                  subtitle: 'Selected Location',
                },
              ]}
              onMapPress={coord =>
                setTempCoord({
                  latitude: coord.latitude,
                  longitude: coord.longitude,
                })
              }
              showControls={true}
            />
          </View>

          <View
            style={[
              styles.mapFooter,
              {
                paddingBottom: Math.max(insets.bottom, 16),
                backgroundColor: theme.colors.background,
                borderTopColor: theme.colors.border,
              },
            ]}
          >
            <Text
              style={[styles.coordSummary, { color: theme.colors.textPrimary }]}
            >
              {tempCoord.latitude.toFixed(6)}, {tempCoord.longitude.toFixed(6)}
            </Text>
            <Pressable
              onPress={() => {
                updateField('latitude', tempCoord.latitude.toFixed(6));
                updateField('longitude', tempCoord.longitude.toFixed(6));
                setIsMapModalVisible(false);
              }}
              style={[
                styles.footerNextBtn,
                { backgroundColor: theme.colors.businessAccent },
              ]}
            >
              <Text
                style={[
                  styles.footerNextText,
                  { color: theme.colors.businessAccentOn },
                ]}
              >
                Confirm Location
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flexOne: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  headerSub: { fontSize: 12, marginTop: 1 },
  resetText: { fontSize: 13, fontWeight: '600' },
  progressWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  stepDotsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  stepDotPill: {
    flex: 1,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotText: { fontSize: 12, fontWeight: '700' },
  body: {
    padding: 16,
    gap: 12,
  },
  draftBanner: { fontSize: 12, fontWeight: '600' },
  fieldGroup: {
    marginBottom: 12,
    gap: 6,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  textarea: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  errText: { fontSize: 12, fontWeight: '600' },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  catHeroCard: {
    width: '48%',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 6,
  },
  catHeroIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catHeroTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  catHeroTagline: {
    fontSize: 11,
    lineHeight: 15,
  },
  coverStudioFrame: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 12,
    marginBottom: 4,
  },
  coverStudioEmpty: {
    height: 132,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  coverStudioHalo: {
    width: 48,
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverStudioTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  coverStudioSub: {
    fontSize: 12,
    textAlign: 'center',
  },
  coverStudioActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  studioPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9999,
    borderWidth: 1,
  },
  studioPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  catText: { fontSize: 13, fontWeight: '600' },
  secondaryActionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryActionText: { fontSize: 13, fontWeight: '700' },
  coverPreviewWrap: {
    position: 'relative',
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 12,
  },
  coverPreviewImg: {
    width: '100%',
    height: 170,
  },
  removeCoverBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadBtn: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  uploadBtnText: { fontSize: 14, fontWeight: '700' },
  inlineAddBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineAddText: { fontSize: 13, fontWeight: '700' },
  secondarySmallBtn: {
    marginTop: 8,
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondarySmallText: { fontSize: 12, fontWeight: '600' },
  galleryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  thumbSmall: {
    width: 42,
    height: 42,
    borderRadius: 8,
  },
  galleryUrlText: { flex: 1, fontSize: 12 },
  savedServiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  savedSvcName: { fontSize: 14, fontWeight: '700' },
  savedSvcSub: { fontSize: 12, marginTop: 2 },
  svcFormCard: { marginTop: 10, gap: 6 },
  smallTypeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  smallTypeText: { fontSize: 12, fontWeight: '600' },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerBackBtn: {
    minWidth: 92,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  footerBackText: { fontSize: 15, fontWeight: '700' },
  footerNextBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  footerNextText: { fontSize: 15, fontWeight: '700' },
  mapFooter: {
    padding: 16,
    gap: 10,
    borderTopWidth: 1,
  },
  coordSummary: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  slaContainer: {
    padding: 20,
    alignItems: 'center',
    gap: 14,
  },
  slaIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  slaTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  slaSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  slaActions: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '700' },
});
