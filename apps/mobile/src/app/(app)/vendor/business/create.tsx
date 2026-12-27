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
import { localServicesApi } from '../../../../services/api/local/master.api';
import { localVendorApi } from '../../../../services/api/local/vendor.api';
import { usersApi } from '../../../../services/api/users.api';
import { ServiceFacilityForm } from '../../../../components/vendor/ServiceFacilityForm';
import { MasterUnitDropdown } from '../../../../components/vendor/MasterUnitDropdown';
import { LiveListingPreviewBanner } from '../../../../components/vendor/LiveListingPreviewBanner';
import { LocationCascadingPicker } from '../../../../components/local/LocationCascadingPicker';
import { getServiceTypeOptionsForCategory } from '../../../../constants/serviceCatalog';
import { resolveMediaUri } from '../../../../utils/formatters';
import {
  KycDocumentDraft,
  KycVerificationModal,
} from './components/KycVerificationModal';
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
  const [kycDocuments, setKycDocuments] = useState<KycDocumentDraft[]>([]);
  const [isKycModalOpen, setIsKycModalOpen] = useState(false);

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
  const [svcType, setSvcType] = useState('room');
  const [svcPrice, setSvcPrice] = useState('');
  const [svcCurrency, setSvcCurrency] = useState('');
  const [svcUnit, setSvcUnit] = useState('per night');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcAttrs, setSvcAttrs] = useState<Record<string, any>>({});
  const [svcError, setSvcError] = useState<string | null>(null);
  const [remoteServiceTypes, setRemoteServiceTypes] = useState<
    string[] | undefined
  >(undefined);

  const mappedServiceTypes = useMemo(
    () =>
      getServiceTypeOptionsForCategory(
        draft.category ?? undefined,
        remoteServiceTypes,
      ),
    [draft.category, remoteServiceTypes],
  );

  // Sync allowed service types with backend & selected category
  useEffect(() => {
    const cat = String(draft.category || '')
      .trim()
      .toLowerCase();
    if (!cat) return;
    let mounted = true;
    localServicesApi
      .getServiceTypes(cat)
      .then(res => {
        if (!mounted) return;
        const arr = (res as any)?.data?.data || (res as any)?.data;
        if (Array.isArray(arr) && arr.length > 0 && arr.length < 8) {
          setRemoteServiceTypes(arr);
        } else {
          // If backend returned unfiltered default 8 types, rely on mapped category defaults
          setRemoteServiceTypes(undefined);
        }
      })
      .catch(() => {
        if (mounted) setRemoteServiceTypes(undefined);
      });
    return () => {
      mounted = false;
    };
  }, [draft.category]);

  useEffect(() => {
    if (mappedServiceTypes.length === 0) return;
    const isStillValid = mappedServiceTypes.some(o => o.value === svcType);
    if (!isStillValid) {
      setSvcType(mappedServiceTypes[0].value);
      setSvcUnit(mappedServiceTypes[0].defaultUnit);
      setSvcAttrs({});
    }
  }, [mappedServiceTypes, svcType]);

  // Submitted Under Review SLA state
  const [submittedResult, setSubmittedResult] = useState<{
    id: string;
    businessName: string;
    city: string;
    servicesCreated: number;
  } | null>(null);

  // Auto-save wizard draft cleanly to MMKV
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (submittedResult) return;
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
  }, [draft, submittedResult, draftScope]);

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
    haptics.light();
    setFieldErrors({});
    if (stepIndex > 0) {
      updateField('stepIndex', stepIndex - 1);
    } else {
      router.back();
    }
  };

  const handleResetDraft = () => {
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
    const priceMinor = parseVendorServiceMinor(svcPrice, svcCurrency);
    if (priceMinor === null) {
      setSvcError(
        'Enter a supported currency and exact price (0 for on request).',
      );
      return;
    }
    const parsed = businessServiceFormSchema.safeParse({
      serviceName: svcName,
      serviceType: svcType,
      description: svcDesc || undefined,
      priceMinor,
      currency: svcCurrency,
      priceUnit: svcUnit || 'per person',
      totalInventory: 1,
      status: 'published',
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
      price: svcPrice.trim(),
      currency: svcCurrency,
      priceMinor,
      priceUnit: svcUnit.trim() || 'per item',
      description: svcDesc.trim(),
      attributes: Object.keys(svcAttrs).length > 0 ? svcAttrs : undefined,
    };

    updateField('initialServices', [...draft.initialServices, nextSvc]);
    setSvcName('');
    setSvcPrice('');
    setSvcCurrency('');
    setSvcDesc('');
    setSvcAttrs({});
    setShowServiceForm(false);
    haptics.success();
  };

  const handleSubmit = async () => {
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

    if (draft.initialServices.some(s => !verifyDraftVendorPrice(s))) {
      appAlert(
        'Review Service Prices',
        'Remove and re-enter services with an unverified saved currency or price before submitting.',
      );
      return;
    }
    haptics.medium();
    try {
      let websiteFormatted: string | undefined;
      if (draft.websiteUrl.trim()) {
        const w = draft.websiteUrl.trim();
        websiteFormatted = /^https?:\/\//i.test(w) ? w : `https://${w}`;
      }

      const payload: Record<string, any> = {
        businessName: draft.businessName.trim(),
        category: String(draft.category || 'other').toLowerCase(),
        city: draft.city.trim(),
        country: draft.country.trim() || 'India',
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

      const createdRes: any = await createBusiness.mutateAsync(payload);
      if (!isCurrentDraft()) return;
      const newBizId =
        createdRes?.data?.id ||
        createdRes?.data?.business?.id ||
        createdRes?.id;

      if (newBizId && draft.coverPhotoUrl.trim()) {
        await localVendorApi
          .uploadMedia(newBizId, {
            url: draft.coverPhotoUrl.trim(),
            mediaType: 'cover',
            isCover: true,
            provider: 'url',
          })
          .catch(() => {});
      }

      for (const extraUrl of draft.galleryUrls) {
        if (!isCurrentDraft()) return;
        if (!newBizId || !extraUrl.trim()) continue;
        await localVendorApi
          .uploadMedia(newBizId, {
            url: extraUrl.trim(),
            mediaType: 'image',
            provider: 'url',
          })
          .catch(() => {});
      }

      let createdServices = 0;
      for (const s of draft.initialServices) {
        if (!isCurrentDraft()) return;
        if (!newBizId) continue;
        try {
          await localVendorApi.createService(newBizId, {
            serviceName: s.serviceName,
            serviceType: s.serviceType,
            basePriceMinor: s.priceMinor!,
            priceUnit: s.priceUnit,
            description: s.description || undefined,
            currency: s.currency!,
            status: 'published',
            attributes: s.attributes,
          });
          createdServices += 1;
        } catch {
          // Continue remaining initial services
        }
      }

      if (!isCurrentDraft()) return;
      if (newBizId) {
        await localVendorApi
          .requestVerification(newBizId, kycDocuments)
          .catch(() => {});
      }

      if (!isCurrentDraft()) return;
      clearOnboardingWizardDraft(
        draftScope,
        useRegionStore.getState().regionCode,
      );
      haptics.success();
      setSubmittedResult({
        id: newBizId || '',
        businessName: draft.businessName.trim(),
        city: draft.city.trim(),
        servicesCreated: createdServices,
      });
    } catch (err: any) {
      if (!isCurrentDraft()) return;
      appAlert(
        'Submission Error',
        normalizeApiError(err).message || 'Could not submit business.',
      );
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

  // Dedicated "Under review" SLA confirmation view
  if (submittedResult) {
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
              name="clock"
              size={34}
              color={theme.colors.businessAccent}
            />
          </View>

          <StatusChip variant="under_review" label="Under review" />

          <Text style={[styles.slaTitle, { color: theme.colors.textPrimary }]}>
            {submittedResult.businessName} submitted
          </Text>
          <Text
            style={[styles.slaSubtitle, { color: theme.colors.textSecondary }]}
          >
            Estimated review SLA: 24–48 hours. We’ll notify you via push and
            Inbox as soon as your business goes live.
          </Text>

          <Card variant="outlined" padding={16} style={{ width: '100%' }}>
            <SectionHeader title="What Happens Next" />
            <ChecklistRow
              completed
              label="Business profile received"
              subtitle={`${submittedResult.city} · ${submittedResult.servicesCreated} initial service(s) added`}
              showDivider
            />
            <ChecklistRow
              label="Trust & accuracy verification (24–48 hrs)"
              subtitle="Our team confirms contact details, location pin & photos"
              showDivider
            />
            <ChecklistRow
              label="Go live to travelers on Explore"
              subtitle="Meanwhile, add more photos, calendar rules & offers anytime"
            />
          </Card>

          <View style={styles.slaActions}>
            {submittedResult.id ? (
              <Pressable
                onPress={() =>
                  router.replace(
                    `/(app)/vendor/business/${submittedResult.id}` as any,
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
                  Open Business Control Center
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => router.back()}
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
                Back to Businesses
              </Text>
            </Pressable>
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
            Add Business
          </Text>
          <Text
            style={[styles.headerSub, { color: theme.colors.textSecondary }]}
          >
            Step {stepIndex + 1} of {WIZARD_STEPS.length} · {currentStep.title}
          </Text>
        </View>

        <Pressable onPress={handleResetDraft} hitSlop={8}>
          <Text
            style={[styles.resetText, { color: theme.colors.textSecondary }]}
          >
            Reset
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
                if (i <= stepIndex) {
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
        style={styles.flexOne}
        contentContainerStyle={[
          styles.body,
          { paddingBottom: Math.max(insets.bottom, 20) + 100 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {hadRestoredDraft && stepIndex === 0 ? (
          <Card variant="outlined" padding={12}>
            <Text
              style={[
                styles.draftBanner,
                { color: theme.colors.textSecondary },
              ]}
            >
              Saved draft restored automatically on this device.
            </Text>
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
                  <View style={styles.catGrid}>
                    {mappedServiceTypes.map(opt => {
                      const active = svcType === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => {
                            setSvcType(opt.value);
                            setSvcUnit(opt.defaultUnit);
                          }}
                          style={[
                            styles.smallTypeChip,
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
                              styles.smallTypeText,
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
                </View>

                <ServiceFacilityForm
                  serviceType={svcType}
                  businessCategory={draft.category ?? undefined}
                  attributes={svcAttrs}
                  onChangeAttributes={setSvcAttrs}
                  onSelectPresetName={suggested => {
                    if (!svcName.trim()) setSvcName(suggested);
                  }}
                />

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
                    <MasterUnitDropdown
                      value={svcUnit}
                      onChange={setSvcUnit}
                      serviceType={svcType}
                      businessCategory={draft.category ?? undefined}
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
              title="6. Review & Submit"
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
              label={`Photos: ${(draft.coverPhotoUrl ? 1 : 0) + draft.galleryUrls.length} uploaded`}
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
              completed={kycDocuments.length > 0}
              label={`KYC & Verification Docs: ${kycDocuments.length}`}
              subtitle={
                kycDocuments.length > 0
                  ? kycDocuments
                      .map(d => d.documentType.replace(/_/g, ' '))
                      .join(', ')
                  : 'Optional now — attach ID/license with expiry date (expiresAt)'
              }
              actionLabel={kycDocuments.length > 0 ? 'Update' : 'Attach'}
              onPress={() => setIsKycModalOpen(true)}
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

        {stepIndex < WIZARD_STEPS.length - 1 ? (
          <Pressable
            onPress={handleNextStep}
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
            disabled={createBusiness.isPending}
            style={[
              styles.footerNextBtn,
              { backgroundColor: theme.colors.businessAccent },
            ]}
          >
            {createBusiness.isPending ? (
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
                Submit Business for Review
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

      <KycVerificationModal
        visible={isKycModalOpen}
        businessName={draft.businessName || 'New Business'}
        category={draft.category || 'business'}
        onClose={() => setIsKycModalOpen(false)}
        onSubmit={docs => {
          setKycDocuments(docs);
          setIsKycModalOpen(false);
          showToast.success(
            `${docs.length} KYC doc(s) attached for submission`,
          );
        }}
      />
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
