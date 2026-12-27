import { useRef, useState } from 'react';
import {
  verifyKycSubmission,
  verifyPrivateKycUpload,
  type KycDocumentDraft,
  type KycSubmissionResult,
} from '../../../../../utils/vendorKycReceipt';
import { useRegionStore } from '../../../../../stores/region.store';
import { normalizeApiError } from '../../../../../utils/error';
import {
  validateOfferForm,
  offerDisplayState,
} from '../../../../../utils/vendorOffer';
import { explicitInventory } from '../../../../../utils/vendorServiceCatalog';
import * as ImagePicker from 'expo-image-picker';
import { appAlert, showConfirmDialog } from '../../../../../utils/dialog';
import { usersApi } from '../../../../../services/api/users.api';
import { localVendorApi } from '../../../../../services/api/local/vendor.api';
import {
  useVendorBusinessDetail,
  useVendorOverview,
  useVendorCompleteness,
  useVendorSetupChecklist,
  useVendorBookingRequests,
  useVendorReservations,
  useVendorLeads,
  useVendorServices,
  useVendorMedia,
  useVendorOffers,
  useCreateVendorOffer,
  useUpdateVendorOfferStatus,
  useDeleteVendorOffer,
  useVendorReviews,
  useReplyToReview,
  useUploadVendorMedia,
  useDeleteVendorMedia,
  useSetCoverMedia,
  useCreateVendorService,
  useUpdateVendorService,
  useDeleteVendorService,
  useDuplicateVendorService,
  useReorderVendorMedia,
  useUpdateBookingRequestStatus,
  useCompleteReservation,
  useRequestBusinessVerification,
  useUpdateVendorBusiness,
} from '../../../../../hooks/useLocal';
import type {
  Business,
  BusinessOffer,
  BusinessReview,
  BusinessService,
  ServiceStatus,
} from '../../../../../types/local.types';
import type { VendorManageTabKey } from '../components/BusinessManageTabs';
import { getBusinessCounts } from '../../../../../utils/businessSelectors';
import {
  businessServiceFormSchema,
  extractZodFieldErrors,
} from '../../../../../utils/businessValidation';

import {
  parseVendorServiceMinor,
  savedVendorServicePrice,
  vendorServicePriceInput,
  reviewVendorPriceUpdate,
} from '../../../../../utils/vendorServicePrice';
import {
  getSessionEpoch,
  getSyncAccountId,
} from '../../../../../db/sessionEpoch';

export function useVendorBusinessController(id?: string) {
  const [activeTab, setActiveTab] = useState<VendorManageTabKey>('OVERVIEW');
  const [refreshing, setRefreshing] = useState(false);

  // ── Queries (summary metadata upfront + tab-scoped lazy section queries) ──
  const isOverviewTab = activeTab === 'OVERVIEW';
  const needServices =
    isOverviewTab || activeTab === 'SERVICES' || activeTab === 'AVAILABILITY';
  const needMedia = isOverviewTab || activeTab === 'PHOTOS';
  const needOffers = activeTab === 'OFFERS';
  const needReviews = activeTab === 'REVIEWS';
  const needBookings = activeTab === 'BOOKINGS';
  const needLeads = activeTab === 'LEADS';

  const {
    data: business,
    isLoading: isLoadingBusiness,
    error: businessError,
    refetch: refetchBusiness,
  } = useVendorBusinessDetail(id, { view: 'summary', enabled: Boolean(id) });
  const { data: overview, refetch: refetchOverview } = useVendorOverview(
    id,
    Boolean(id),
  );
  const { data: completeness, refetch: refetchCompleteness } =
    useVendorCompleteness(id, isOverviewTab || activeTab === 'PROFILE');
  const { data: setupChecklist, refetch: refetchChecklist } =
    useVendorSetupChecklist(id, isOverviewTab);
  const { data: rawBookingRequests = [], refetch: refetchBookings } =
    useVendorBookingRequests(id, needBookings);
  const { data: rawReservations = [], refetch: refetchReservations } =
    useVendorReservations(id, needBookings);
  const [leadCursor, setLeadCursor] = useState<{
    id?: string;
    epoch: number;
    page: number;
  }>({ id, epoch: getSessionEpoch(), page: 1 });
  const leadEpoch = getSessionEpoch();
  const leadPage =
    leadCursor.id === id && leadCursor.epoch === leadEpoch
      ? leadCursor.page
      : 1;
  const {
    data: leadPageData,
    refetch: refetchLeads,
    isFetching: leadsFetching,
    isError: leadsError,
  } = useVendorLeads(id, needLeads, leadPage);
  const setLeadPage = (next: number) => {
    if (id && Number.isSafeInteger(next) && next > 0)
      setLeadCursor({ id, epoch: leadEpoch, page: next });
  };
  const { data: rawServices = [], refetch: refetchServices } =
    useVendorServices(id, needServices);
  const { data: rawMedia = [], refetch: refetchMedia } = useVendorMedia(
    id,
    needMedia,
  );
  const {
    data: rawOffers = [],
    refetch: refetchOffers,
    isLoading: offersLoading,
    isFetching: offersFetching,
    isError: offersError,
  } = useVendorOffers(id, needOffers);
  const { data: rawReviews = [], refetch: refetchReviews } = useVendorReviews(
    id,
    needReviews,
  );

  // ── Defensive Normalization ──
  const services: BusinessService[] = Array.isArray(rawServices)
    ? (rawServices as BusinessService[])
    : Array.isArray((rawServices as any)?.services)
      ? (rawServices as any).services
      : Array.isArray((rawServices as any)?.data)
        ? (rawServices as any).data
        : [];

  const offers: BusinessOffer[] = Array.isArray(rawOffers)
    ? (rawOffers as BusinessOffer[])
    : Array.isArray((rawOffers as any)?.offers)
      ? (rawOffers as any).offers
      : Array.isArray((rawOffers as any)?.data)
        ? (rawOffers as any).data
        : [];

  const media = Array.isArray(rawMedia)
    ? rawMedia
    : Array.isArray((rawMedia as any)?.media)
      ? (rawMedia as any).media
      : Array.isArray((rawMedia as any)?.data)
        ? (rawMedia as any).data
        : [];

  const reviews: BusinessReview[] = Array.isArray(rawReviews)
    ? (rawReviews as BusinessReview[])
    : Array.isArray((rawReviews as any)?.reviews)
      ? (rawReviews as any).reviews
      : Array.isArray((rawReviews as any)?.data)
        ? (rawReviews as any).data
        : [];

  const bookingRequests: any[] = Array.isArray(rawBookingRequests)
    ? rawBookingRequests
    : Array.isArray((rawBookingRequests as any)?.requests)
      ? (rawBookingRequests as any).requests
      : Array.isArray((rawBookingRequests as any)?.bookings)
        ? (rawBookingRequests as any).bookings
        : Array.isArray((rawBookingRequests as any)?.data)
          ? (rawBookingRequests as any).data
          : [];

  const reservations: any[] = Array.isArray(rawReservations)
    ? rawReservations
    : Array.isArray((rawReservations as any)?.reservations)
      ? (rawReservations as any).reservations
      : Array.isArray((rawReservations as any)?.data)
        ? (rawReservations as any).data
        : [];

  // ── Mutations ──
  const updateBookingMutation = useUpdateBookingRequestStatus();
  const completeReservationMutation = useCompleteReservation();
  const requestVerificationMutation = useRequestBusinessVerification();
  const createServiceMutation = useCreateVendorService();
  const updateServiceMutation = useUpdateVendorService();
  const deleteServiceMutation = useDeleteVendorService();
  const duplicateServiceMutation = useDuplicateVendorService();
  const uploadMediaMutation = useUploadVendorMedia();
  const deleteMediaMutation = useDeleteVendorMedia();
  const setCoverMediaMutation = useSetCoverMedia();
  const reorderMediaMutation = useReorderVendorMedia();
  const createOfferMutation = useCreateVendorOffer();
  const updateOfferStatusMutation = useUpdateVendorOfferStatus();
  const deleteOfferMutation = useDeleteVendorOffer();
  const replyToReviewMutation = useReplyToReview();
  const updateBusinessMutation = useUpdateVendorBusiness();

  // ── Telemetry Counts (single source of truth shared with list cards) ──
  const pendingReqCount = bookingRequests.filter(b => {
    const s = String(b?.status || '').toUpperCase();
    return s === 'REQUESTED' || s === 'PENDING';
  }).length;
  const activeReservationsCount = reservations.filter(r => {
    const s = String(r?.status || '').toUpperCase();
    return s === 'CONFIRMED' || s === 'ACTIVE';
  }).length;
  const mergedBusinessForCounts = business
    ? ({
        ...business,
        _count: {
          ...((business as any)._count || {}),
          ...(overview?.counts || {}),
        },
      } as Business)
    : business;
  const unifiedCounts = getBusinessCounts(mergedBusinessForCounts, {
    ...(needServices ? { services } : {}),
    ...(needMedia ? { media } : {}),
    ...(needOffers ? { offers } : {}),
    ...(needReviews ? { reviews } : {}),
    ...(needBookings
      ? {
          pendingRequests: pendingReqCount,
          reservations: activeReservationsCount,
        }
      : {}),
    ...(needLeads && leadPageData && !leadsError && !leadsFetching
      ? { leads: leadPageData.pagination.total }
      : {}),
  });
  const counts = {
    ...unifiedCounts,
    bookings: unifiedCounts.pendingRequests,
  };

  // ── Pull-to-Refresh ──
  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const tasks: Array<Promise<unknown>> = [
        refetchBusiness(),
        refetchOverview(),
      ];
      if (isOverviewTab || activeTab === 'PROFILE') {
        tasks.push(refetchCompleteness());
      }
      if (isOverviewTab) {
        tasks.push(refetchChecklist());
      }
      if (needBookings) {
        tasks.push(refetchBookings(), refetchReservations());
      }
      if (needLeads) tasks.push(refetchLeads());
      if (needServices) tasks.push(refetchServices());
      if (needMedia) tasks.push(refetchMedia());
      if (needOffers) tasks.push(refetchOffers());
      if (needReviews) tasks.push(refetchReviews());
      await Promise.all(tasks);
    } finally {
      setRefreshing(false);
    }
  };

  // ── Edit Profile State & Handlers ──
  const [isEditProfileModalOpen, setIsEditProfileModalOpen] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const handleSaveProfile = async (data: Partial<Business>) => {
    if (!id) return;
    try {
      setIsSavingProfile(true);
      await updateBusinessMutation.mutateAsync({ id, data });
      setIsEditProfileModalOpen(false);
      refetchBusiness();
      appAlert('Profile Updated', 'Your business profile has been saved.');
    } catch (err: any) {
      appAlert('Error', err.message || 'Failed to update business profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleAutoSaveProfile = async (data: Partial<Business>) => {
    if (!id) return;
    await updateBusinessMutation.mutateAsync({ id, data });
    refetchBusiness();
    refetchCompleteness();
  };

  const [optimisticIsOpen, setOptimisticIsOpen] = useState<boolean | null>(
    null,
  );
  const [isTogglingOpen, setIsTogglingOpen] = useState(false);
  const isOpen =
    optimisticIsOpen !== null
      ? optimisticIsOpen
      : (business as any)?.isOpen !== false;

  const handleToggleOpen = async (nextVal?: boolean) => {
    if (!id || isTogglingOpen) return;
    const targetOpen = nextVal !== undefined ? nextVal : !isOpen;
    setOptimisticIsOpen(targetOpen);
    setIsTogglingOpen(true);
    try {
      await updateBusinessMutation.mutateAsync({
        id,
        data: { isOpen: targetOpen } as any,
      });
      refetchBusiness();
    } catch (err: any) {
      setOptimisticIsOpen(null);
      appAlert('Error', err?.message || 'Could not update open status.');
    } finally {
      setIsTogglingOpen(false);
    }
  };

  const handleToggleBusinessActive = async (
    nextStatus: 'active' | 'inactive',
  ) => {
    if (!id) return;
    try {
      await updateBusinessMutation.mutateAsync({
        id,
        data: { status: nextStatus } as any,
      });
      refetchBusiness();
      appAlert(
        nextStatus === 'inactive' ? 'Business Paused' : 'Business Reactivated',
        nextStatus === 'inactive'
          ? 'Your business is paused and hidden from traveler search.'
          : 'Your business is active again.',
      );
    } catch (err: any) {
      appAlert(
        'Error',
        err?.message || 'Failed to update business visibility.',
      );
    }
  };

  // ── Quick Cover Upload ──
  const [isUploadingQuickCover, setIsUploadingQuickCover] = useState(false);
  const [coverUploadError, setCoverUploadError] = useState<string | null>(null);

  const handleQuickChangeCover = async (useCamera = false) => {
    if (!id) return;
    setCoverUploadError(null);
    try {
      const options: any = {
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.78,
        maxWidth: 1600,
        maxHeight: 1600,
      };

      const result = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

      if (!result.canceled && result.assets?.[0]?.uri) {
        setIsUploadingQuickCover(true);
        await localVendorApi.uploadMediaFile(id, result.assets[0].uri, {
          mediaType: 'cover',
        });
        refetchMedia();
        refetchBusiness();
        appAlert('Cover Photo Updated', 'Your new cover photo is now live.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to update cover photo.';
      setCoverUploadError(msg);
    } finally {
      setIsUploadingQuickCover(false);
    }
  };

  // ── Services State & Handlers ──
  const [isAddServiceModalOpen, setAddServiceModalOpen] = useState(false);
  const [addOpenedEpoch, setAddOpenedEpoch] = useState<number | null>(null);
  const setIsAddServiceModalOpen = (open: boolean) => {
    if (open) {
      const epoch = getSessionEpoch();
      if (addOpenedEpoch !== null && addOpenedEpoch !== epoch) {
        setServiceName('');
        setServicePrice('');
        setServiceCurrency('');
        setServiceDescription('');
        setServiceAttributes({});
        setServiceType('');
        setServiceUnit('');
        setServiceStatus('draft');
      }
      setAddOpenedEpoch(epoch);
    }
    setAddServiceModalOpen(open);
  };
  const [serviceName, setServiceName] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [serviceAttributes, setServiceAttributes] = useState<
    Record<string, any>
  >({});
  const [servicePrice, setServicePrice] = useState('');
  const [serviceCurrency, setServiceCurrency] = useState('');
  const [serviceUnit, setServiceUnit] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [serviceStatus, setServiceStatus] = useState<ServiceStatus>('draft');
  const [isSubmittingService, setIsSubmittingService] = useState(false);

  const [isEditServiceModalOpen, setIsEditServiceModalOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editServiceName, setEditServiceName] = useState('');
  const [editServiceType, setEditServiceType] = useState('');
  const [editServiceAttributes, setEditServiceAttributes] = useState<
    Record<string, any>
  >({});
  const [editServicePrice, setEditServicePrice] = useState('');
  const [editOriginalPrice, setEditOriginalPrice] =
    useState<ReturnType<typeof savedVendorServicePrice>>(null);
  const [editOpenedEpoch, setEditOpenedEpoch] = useState<number | null>(null);
  const [editServiceUnit, setEditServiceUnit] = useState('');
  const [editServiceDescription, setEditServiceDescription] = useState('');
  const [editServiceStatus, setEditServiceStatus] =
    useState<ServiceStatus>('draft');
  const [isSubmittingEditService, setIsSubmittingEditService] = useState(false);

  const handleOpenEditServiceModal = (svc: BusinessService) => {
    setEditingServiceId(svc.id);
    setEditServiceName(svc.serviceName || (svc as any).name || '');
    setEditServiceType(svc.serviceType || '');
    setEditOriginalPrice(savedVendorServicePrice(svc));
    setEditServicePrice(vendorServicePriceInput(svc));
    setEditOpenedEpoch(getSessionEpoch());
    setEditServiceUnit(svc.priceUnit || '');
    setEditServiceDescription(svc.description || '');
    setEditServiceStatus(svc.status || 'draft');
    const attrs: Record<string, any> = {
      ...(svc.attributes || {}),
      ...(svc.totalInventory !== undefined
        ? { totalInventory: svc.totalInventory }
        : {}),
      ...(svc.maxCapacity !== undefined && svc.maxCapacity !== null
        ? { maxCapacity: svc.maxCapacity }
        : {}),
    };
    if (!attrs.imageUrl && svc.images?.[0]?.url) {
      attrs.imageUrl = svc.images[0].url;
    }
    setEditServiceAttributes(attrs);
    setIsEditServiceModalOpen(true);
  };

  const handleAddService = async () => {
    const priceMinor = parseVendorServiceMinor(servicePrice, serviceCurrency);
    if (priceMinor === null) {
      appAlert(
        'Check Service Price',
        'Enter a supported currency and exact price including 0 for on request.',
      );
      return;
    }
    const epoch = getSessionEpoch();
    if (!getSyncAccountId() || epoch !== addOpenedEpoch) return;
    const parsed = businessServiceFormSchema.safeParse({
      serviceName,
      serviceType,
      description: serviceDescription.trim() || undefined,
      priceMinor,
      currency: serviceCurrency,
      priceUnit: serviceUnit.trim(),
      status: 'draft',
    });
    if (!parsed.success) {
      const firstErr = Object.values(extractZodFieldErrors(parsed))[0];
      appAlert(
        'Check Service Details',
        firstErr || 'Please check service name and price.',
      );
      return;
    }
    if (!id) return;
    const inventory = explicitInventory(serviceAttributes);
    if (inventory === null) {
      appAlert('Check inventory', 'Enter positive whole numbers.');
      return;
    }

    try {
      setIsSubmittingService(true);
      const photoUrl = serviceAttributes.imageUrl || serviceAttributes.image;
      await createServiceMutation.mutateAsync({
        businessId: id,
        data: {
          ...inventory,
          serviceName: parsed.data.serviceName,
          serviceType: parsed.data.serviceType,
          basePriceMinor: parsed.data.priceMinor,
          currency: serviceCurrency,
          priceUnit: parsed.data.priceUnit,
          description: parsed.data.description,
          status: parsed.data.status,
          isAvailable: parsed.data.status === 'published',
          images: photoUrl
            ? [{ url: photoUrl, altText: parsed.data.serviceName }]
            : undefined,
          attributes:
            Object.keys(serviceAttributes).length > 0
              ? serviceAttributes
              : undefined,
        },
      });
      if (epoch !== getSessionEpoch()) return;
      setIsAddServiceModalOpen(false);
      setServiceName('');
      setServicePrice('');
      setServiceCurrency('');
      setServiceDescription('');
      setServiceType('');
      setServiceAttributes({});
      setServiceUnit('');
      setServiceStatus('draft');
      refetchServices();
      appAlert('Success', 'Service created successfully!');
    } catch (err: any) {
      if (epoch === getSessionEpoch())
        appAlert('Error', err.message || 'Failed to create service.');
    } finally {
      setIsSubmittingService(false);
    }
  };

  const handleUpdateService = async () => {
    const epoch = getSessionEpoch();
    if (!getSyncAccountId() || epoch !== editOpenedEpoch) return;
    const price = reviewVendorPriceUpdate(editOriginalPrice, editServicePrice);
    if (!price.valid) {
      appAlert(
        'Check Service Price',
        'Enter the exact price in the existing currency.',
      );
      return;
    }
    const parsed = businessServiceFormSchema
      .omit({ priceMinor: true, currency: true })
      .safeParse({
        serviceName: editServiceName,
        serviceType: editServiceType,
        description: editServiceDescription.trim() || undefined,
        priceUnit: editServiceUnit.trim(),
        status: editServiceStatus,
      });
    if (!parsed.success) {
      const firstErr = Object.values(extractZodFieldErrors(parsed))[0];
      appAlert(
        'Check Service Details',
        firstErr || 'Please check service name and price.',
      );
      return;
    }
    if (!id || !editingServiceId) return;
    const inventory = explicitInventory(editServiceAttributes);
    if (inventory === null) {
      appAlert('Check inventory', 'Enter positive whole numbers.');
      return;
    }

    try {
      setIsSubmittingEditService(true);
      if (price.basePriceMinor !== undefined) {
        const response = await refetchServices();
        if (epoch !== getSessionEpoch()) return;
        const raw: any = response.data;
        const current = (
          Array.isArray(raw) ? raw : (raw?.services ?? raw?.data ?? [])
        ).find((s: BusinessService) => s.id === editingServiceId);
        const saved = savedVendorServicePrice(current);
        if (
          response.isError ||
          !saved ||
          !editOriginalPrice ||
          saved.currency !== editOriginalPrice.currency ||
          saved.minor !== editOriginalPrice.minor
        ) {
          appAlert(
            'Review Service Price',
            'The saved price is unavailable or has changed. Reopen the service to review it.',
          );
          return;
        }
      }
      const photoUrl =
        editServiceAttributes.imageUrl || editServiceAttributes.image;
      await updateServiceMutation.mutateAsync({
        businessId: id,
        serviceId: editingServiceId,
        data: {
          ...inventory,
          serviceName: parsed.data.serviceName,
          serviceType: parsed.data.serviceType,
          ...(price.basePriceMinor === undefined
            ? {}
            : { basePriceMinor: price.basePriceMinor }),
          priceUnit: parsed.data.priceUnit,
          description: parsed.data.description,
          status: parsed.data.status,
          isAvailable: parsed.data.status === 'published',
          images: photoUrl
            ? [{ url: photoUrl, altText: parsed.data.serviceName }]
            : undefined,
          attributes:
            Object.keys(editServiceAttributes).length > 0
              ? editServiceAttributes
              : undefined,
        },
      });
      if (epoch !== getSessionEpoch()) return;
      setIsEditServiceModalOpen(false);
      setEditingServiceId(null);
      refetchServices();
      appAlert('Success', 'Service updated successfully!');
    } catch (err: any) {
      if (epoch === getSessionEpoch())
        appAlert('Error', err.message || 'Failed to update service.');
    } finally {
      setIsSubmittingEditService(false);
    }
  };

  const handleToggleServiceStatus = async (
    serviceId: string,
    nextStatus: 'published' | 'paused',
  ) => {
    if (!id) return;
    try {
      await updateServiceMutation.mutateAsync({
        businessId: id,
        serviceId,
        data: { status: nextStatus, isAvailable: nextStatus === 'published' },
      });
      refetchServices();
    } catch (err: any) {
      appAlert('Error', err?.message || 'Failed to change service status.');
    }
  };

  const handleDuplicateService = async (serviceId: string) => {
    if (!id) return;
    try {
      await duplicateServiceMutation.mutateAsync({ businessId: id, serviceId });
      refetchServices();
      appAlert(
        'Service Duplicated',
        'A draft copy was created. Publish it when ready.',
      );
    } catch (err: any) {
      appAlert('Error', err?.message || 'Failed to duplicate service.');
    }
  };

  const handleArchiveService = (serviceId: string, sName: string) => {
    showConfirmDialog({
      title: 'Archive Service',
      message: `Archive "${sName}"? Travelers will no longer see or book it.`,
      cancelLabel: 'Cancel',
      confirmLabel: 'Archive',
      destructive: true,
      onConfirm: async () => {
        if (!id) return;
        try {
          await updateServiceMutation.mutateAsync({
            businessId: id,
            serviceId,
            data: { status: 'archived', isAvailable: false },
          });
          refetchServices();
        } catch (err: any) {
          appAlert('Error', err?.message || 'Failed to archive service.');
        }
      },
    });
  };

  const handleDeleteService = (serviceId: string, sName: string) => {
    showConfirmDialog({
      title: 'Delete Service',
      message: `Are you sure you want to delete "${sName}"?`,
      cancelLabel: 'Cancel',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        if (!id) return;
        try {
          await deleteServiceMutation.mutateAsync({
            serviceId,
            businessId: id,
          });
          refetchServices();
        } catch (err: any) {
          appAlert('Error', err.message || 'Failed to delete service.');
        }
      },
    });
  };

  // ── Offers State & Handlers ──
  const [isAddOfferModalOpen, setOfferModalOpen] = useState(false);
  const offerOpened = useRef<{ id?: string; epoch: number } | null>(null);
  const offerSubmitting = useRef(false);
  const offerActionPending = useRef(new Set<string>());
  const setIsAddOfferModalOpen = (open: boolean) => {
    if (offerSubmitting.current) return;
    if (open) {
      const epoch = getSessionEpoch();
      if (
        offerOpened.current &&
        (offerOpened.current.id !== id || offerOpened.current.epoch !== epoch)
      ) {
        setOfferTitle('');
        setOfferDiscountType('PERCENTAGE');
        setOfferDiscountValue('');
        setOfferTerms('');
        setOfferValidityDays(30);
      }
      offerOpened.current = { id, epoch };
    }
    setOfferModalOpen(open);
  };
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDiscountType, setOfferDiscountType] = useState<
    'PERCENTAGE' | 'FIXED' | 'SPECIAL'
  >('PERCENTAGE');
  const [offerDiscountValue, setOfferDiscountValue] = useState('');
  const [offerTerms, setOfferTerms] = useState('');
  const [offerValidityDays, setOfferValidityDays] = useState<number | null>(30);
  const [isSubmittingOffer, setIsSubmittingOffer] = useState(false);

  const handleCreateOffer = async () => {
    const check = validateOfferForm(
      offerTitle,
      offerDiscountType,
      offerDiscountValue,
    );
    if (
      !check.valid ||
      !id ||
      !getSyncAccountId() ||
      offerSubmitting.current ||
      offerOpened.current?.id !== id ||
      offerOpened.current.epoch !== getSessionEpoch()
    )
      return;
    const epoch = getSessionEpoch();
    offerSubmitting.current = true;
    try {
      setIsSubmittingOffer(true);
      const validUntil = offerValidityDays
        ? new Date(
            Date.now() + offerValidityDays * 24 * 60 * 60 * 1000,
          ).toISOString()
        : undefined;

      const saved = await createOfferMutation.mutateAsync({
        businessId: id,
        data: {
          title: offerTitle.trim(),
          discountType: offerDiscountType,
          discountValue: check.amount,
          description: offerTerms.trim() || undefined,
          terms: offerTerms.trim() || undefined,
          redemptionInstructions: offerTerms.trim() || undefined,
          endAt: validUntil,
        },
      });

      if (epoch !== getSessionEpoch()) return;
      if (!saved?.success || !saved.data?.id || saved.data.businessId !== id) {
        refetchOffers();
        appAlert(
          'Save not verified',
          'Refresh your offers before submitting again.',
        );
        return;
      }
      setOfferModalOpen(false);
      setOfferTitle('');
      setOfferDiscountType('PERCENTAGE');
      setOfferDiscountValue('');
      setOfferTerms('');
      setOfferValidityDays(30);
      refetchOffers();
      appAlert(
        'Offer Saved',
        'The offer was saved. Check its listing status before sharing it with travelers.',
      );
    } catch (err: any) {
      if (epoch === getSessionEpoch())
        appAlert('Error', err.message || 'Failed to create offer.');
    } finally {
      offerSubmitting.current = false;
      setIsSubmittingOffer(false);
    }
  };

  const handleToggleOfferStatus = async (
    offerId: string,
    currentStatus: string,
  ) => {
    if (
      !id ||
      !getSyncAccountId() ||
      offerActionPending.current.has(offerId) ||
      offersError ||
      offersFetching
    )
      return;
    const currentOffer = offers.find(
      o => o.id === offerId && o.businessId === id,
    );
    if (
      !currentOffer ||
      currentOffer.status !== currentStatus ||
      ['EXPIRED', 'UNKNOWN'].includes(
        offerDisplayState(currentOffer, Date.now()),
      )
    )
      return;
    const nextStatus = currentStatus === 'active' ? 'inactive' : 'active';
    const epoch = getSessionEpoch();
    offerActionPending.current.add(offerId);
    try {
      const saved = await updateOfferStatusMutation.mutateAsync({
        offerId,
        status: nextStatus,
        businessId: id,
      });
      if (epoch !== getSessionEpoch()) return;
      refetchOffers();
      if (
        !saved?.success ||
        saved.data?.id !== offerId ||
        saved.data.businessId !== id ||
        saved.data.status !== nextStatus
      )
        appAlert(
          'Change not verified',
          'Refresh your offers before trying again.',
        );
    } catch (err: any) {
      if (epoch === getSessionEpoch())
        appAlert('Error', err.message || 'Failed to update offer status.');
    } finally {
      offerActionPending.current.delete(offerId);
    }
  };

  const handleDeleteOffer = (offerId: string) => {
    if (
      !id ||
      !getSyncAccountId() ||
      offersError ||
      offersFetching ||
      offerActionPending.current.has(offerId) ||
      !offers.some(o => o.id === offerId && o.businessId === id)
    )
      return;
    const epoch = getSessionEpoch();
    showConfirmDialog({
      title: 'Delete Offer',
      message: 'Are you sure you want to remove this offer deal?',
      cancelLabel: 'Cancel',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        if (
          !getSyncAccountId() ||
          getSessionEpoch() !== epoch ||
          offerActionPending.current.has(offerId)
        )
          return;
        offerActionPending.current.add(offerId);
        try {
          const deleted = await deleteOfferMutation.mutateAsync({
            offerId,
            businessId: id,
          });
          if (epoch !== getSessionEpoch()) return;
          refetchOffers();
          if (!deleted?.success)
            appAlert(
              'Removal not verified',
              'Refresh your offers before trying again.',
            );
        } catch (err: any) {
          if (epoch === getSessionEpoch())
            appAlert('Error', err.message || 'Failed to delete offer.');
        } finally {
          offerActionPending.current.delete(offerId);
        }
      },
    });
  };

  // ── Media & Photos State & Handlers ──
  const [isAddMediaModalOpen, setIsAddMediaModalOpen] = useState(false);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'cover' | 'logo'>(
    'image',
  );
  const [isUploadingMediaFile, setIsUploadingMediaFile] = useState(false);
  const [isSubmittingMedia, setIsSubmittingMedia] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState<string | null>(null);

  const handlePickMediaFile = async () => {
    setPhotoUploadError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.78,
        maxWidth: 1600,
        maxHeight: 1600,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        setIsUploadingMediaFile(true);
        const res = await usersApi.uploadProfilePicture(result.assets[0].uri);
        const uploadedUrl = res.data?.photoURL || res.data?.url;
        if (uploadedUrl) {
          setMediaUrl(uploadedUrl);
        }
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not process selected image.';
      setPhotoUploadError(msg);
      appAlert('Upload Error', msg);
    } finally {
      setIsUploadingMediaFile(false);
    }
  };

  const handleAddMedia = async () => {
    if (!mediaUrl.trim()) {
      appAlert(
        'Validation Error',
        'Please enter an image URL or choose a photo from your gallery.',
      );
      return;
    }
    if (!id) return;
    setPhotoUploadError(null);
    try {
      setIsSubmittingMedia(true);
      await uploadMediaMutation.mutateAsync({
        businessId: id,
        data: {
          url: mediaUrl.trim(),
          mediaType,
          isCover: mediaType === 'cover',
          provider: 'url',
        },
      });
      setIsAddMediaModalOpen(false);
      setMediaUrl('');
      setMediaType('image');
      refetchMedia();
      appAlert(
        'Photo Added',
        'Your photo has been uploaded and queued for verified display.',
      );
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload photo.';
      setPhotoUploadError(msg);
      appAlert('Error', msg);
    } finally {
      setIsSubmittingMedia(false);
    }
  };

  const handleReorderPhotos = async (orderedMedia: any[]) => {
    if (!id || !Array.isArray(orderedMedia) || orderedMedia.length === 0)
      return;
    const updates = orderedMedia
      .filter(m => m?.id)
      .map((m, idx) => ({ id: m.id, sortOrder: idx }));
    try {
      await reorderMediaMutation.mutateAsync({ businessId: id, updates });
      refetchMedia();
    } catch (err: any) {
      appAlert('Reorder Error', err?.message || 'Could not save photo order.');
    }
  };

  const handleDeleteMedia = (mediaId: string) => {
    showConfirmDialog({
      title: 'Delete Photo',
      message: 'Remove this photo from your business?',
      cancelLabel: 'Cancel',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        if (!id) return;
        try {
          await deleteMediaMutation.mutateAsync({
            mediaId,
            businessId: id,
          });
          refetchMedia();
        } catch (err: any) {
          appAlert('Error', err.message || 'Failed to delete photo.');
        }
      },
    });
  };

  const handleSetCover = async (mediaId: string) => {
    if (!id) return;
    try {
      await setCoverMediaMutation.mutateAsync({ businessId: id, mediaId });
      refetchMedia();
      appAlert('Success', 'Cover photo updated!');
    } catch (err: any) {
      appAlert('Error', err.message || 'Failed to set cover photo.');
    }
  };

  // ── Reviews State & Handlers ──
  const [isReplyModalOpen, setIsReplyModalOpen] = useState(false);
  const [selectedReview, setSelectedReview] = useState<BusinessReview | null>(
    null,
  );
  const [replyText, setReplyText] = useState('');
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);

  const handleOpenReplyModal = (review: BusinessReview) => {
    setSelectedReview(review);
    const existing =
      typeof review.vendorReply === 'string'
        ? review.vendorReply
        : review.vendorReply?.replyText || '';
    setReplyText(existing);
    setIsReplyModalOpen(true);
  };

  const handleSubmitReply = async () => {
    if (!selectedReview) return;
    if (replyText.trim().length < 5) {
      appAlert(
        'Validation Error',
        'Please write a response of at least 5 characters.',
      );
      return;
    }
    try {
      setIsSubmittingReply(true);
      await replyToReviewMutation.mutateAsync({
        reviewId: selectedReview.id,
        reply: replyText.trim(),
      });
      setIsReplyModalOpen(false);
      setSelectedReview(null);
      setReplyText('');
      refetchReviews();
      appAlert('Reply Published', 'Your official response has been posted.');
    } catch (err: any) {
      appAlert('Error', err.message || 'Failed to post reply.');
    } finally {
      setIsSubmittingReply(false);
    }
  };

  // ── Bookings & Reservations Actions ──
  const handleBookingAction = async (
    requestId: string,
    status:
      | 'ACCEPTED'
      | 'CONFIRMED'
      | 'DECLINED'
      | 'REJECTED'
      | 'COMPLETED'
      | 'CANCELLED',
    rejectionReason?: string,
  ) => {
    try {
      await updateBookingMutation.mutateAsync({
        requestId,
        status,
        rejectionReason,
      });
      refetchBookings();
      refetchReservations();
    } catch (err: any) {
      appAlert('Error', err.message || 'Action failed.');
    }
  };

  const handleCompleteReservation = async (reservationId: string) => {
    try {
      await completeReservationMutation.mutateAsync(reservationId);
      refetchReservations();
    } catch (err: any) {
      appAlert('Error', err.message || 'Failed to complete.');
    }
  };

  // ── Verification Request ──
  const [isKycModalOpen, setKycModalOpen] = useState(false);
  const kycPending = useRef(false);
  const kycScope = useRef<{
    id?: string;
    epoch: number;
    owner: string | null;
    region: ReturnType<typeof useRegionStore.getState>['regionCode'];
  } | null>(null);
  const uncertainKycScope = useRef<string | null>(null);
  const kycScopeKey = () =>
    `${id}:${getSyncAccountId()}:${getSessionEpoch()}:${useRegionStore.getState().regionCode}`;
  const setIsKycModalOpen = (open: boolean) => {
    if (kycPending.current) return;
    if (open) {
      if (!id || !getSyncAccountId()) return;
      if (uncertainKycScope.current === kycScopeKey()) {
        appAlert(
          'Review status not verified',
          'Refresh your listing or contact support before sending another verification request.',
        );
        return;
      }
      kycScope.current = {
        id,
        epoch: getSessionEpoch(),
        owner: getSyncAccountId(),
        region: useRegionStore.getState().regionCode,
      };
    }
    setKycModalOpen(open);
  };
  const handleRequestVerification = async (
    documents: KycDocumentDraft[],
  ): Promise<KycSubmissionResult> => {
    const scope = kycScope.current;
    const valid = () =>
      !!scope &&
      !!id &&
      scope.id === id &&
      !!scope.owner &&
      scope.owner === getSyncAccountId() &&
      scope.epoch === getSessionEpoch() &&
      scope.region === useRegionStore.getState().regionCode;
    if (
      !id ||
      !valid() ||
      kycPending.current ||
      uncertainKycScope.current === kycScopeKey() ||
      !documents.length
    )
      return 'rejected';
    const verified = documents.map(doc =>
      verifyPrivateKycUpload(
        { success: true, data: doc },
        id,
        doc.documentType,
        doc.expiresAt,
      ),
    );
    if (
      verified.some(doc => doc === null) ||
      new Set(documents.map(doc => doc.documentUrl)).size !== documents.length
    ) {
      appAlert(
        'Attachment not verified',
        'Attach private documents from this listing only.',
      );
      return 'rejected';
    }
    const key = kycScopeKey();
    kycPending.current = true;
    try {
      const result = await requestVerificationMutation.mutateAsync({
        businessId: id,
        documents: verified.filter(
          (doc): doc is KycDocumentDraft => doc !== null,
        ),
      });
      if (!valid()) return 'uncertain';
      if (!verifyKycSubmission(result, id, documents.length)) {
        uncertainKycScope.current = key;
        refetchBusiness();
        refetchChecklist();
        appAlert(
          'Review not verified',
          'The request may have been received. Refresh the listing before sending another request.',
        );
        return 'uncertain';
      }
      setKycModalOpen(false);
      refetchBusiness();
      refetchChecklist();
      appAlert(
        'Verification submitted',
        'The server confirmed your request is under review.',
      );
      return 'confirmed';
    } catch (err) {
      if (!valid()) return 'uncertain';
      const e = normalizeApiError(err);
      if ([400, 401, 403, 404, 422].includes(e.status) && !e.isNetworkError) {
        appAlert('Verification refused', e.message);
        return 'rejected';
      }
      uncertainKycScope.current = key;
      refetchBusiness();
      refetchChecklist();
      appAlert(
        'Review not verified',
        'Refresh the listing before sending another request.',
      );
      return 'uncertain';
    } finally {
      kycPending.current = false;
    }
  };

  return {
    business,
    isLoadingBusiness,
    businessError,
    activeTab,
    setActiveTab,
    refreshing,
    handleRefresh,
    overview,
    completeness,
    setupChecklist,
    refetchChecklist,
    services,
    offers,
    offersLoading,
    offersFetching,
    offersError,
    refetchOffers,
    media,
    reviews,
    bookingRequests,
    reservations,
    leadPageData,
    leadPage,
    setLeadPage,
    leadsFetching,
    leadsError,
    refetchLeads,
    counts,
    // Mutations pending states
    isRequestingVerification: requestVerificationMutation.isPending,
    isUpdatingBooking: updateBookingMutation.isPending,
    isCompletingReservation: completeReservationMutation.isPending,
    // Edit Profile & Operations
    isEditProfileModalOpen,
    setIsEditProfileModalOpen,
    isSavingProfile,
    handleSaveProfile,
    handleAutoSaveProfile,
    isOpen,
    isTogglingOpen,
    handleToggleOpen,
    handleToggleBusinessActive,
    isUpdatingBusiness: updateBusinessMutation.isPending,
    isKycModalOpen,
    setIsKycModalOpen,
    // Quick Cover
    isUploadingQuickCover,
    coverUploadError,
    handleQuickChangeCover,
    // Services
    isAddServiceModalOpen,
    setIsAddServiceModalOpen,
    serviceName,
    setServiceName,
    serviceType,
    setServiceType,
    serviceAttributes,
    setServiceAttributes,
    servicePrice,
    setServicePrice,
    serviceCurrency,
    setServiceCurrency,
    serviceUnit,
    setServiceUnit,
    serviceDescription,
    setServiceDescription,
    serviceStatus,
    setServiceStatus,
    isSubmittingService,
    handleAddService,
    isEditServiceModalOpen,
    setIsEditServiceModalOpen,
    editingServiceId,
    editServiceName,
    setEditServiceName,
    editServiceType,
    setEditServiceType,
    editServiceAttributes,
    setEditServiceAttributes,
    editServicePrice,
    setEditServicePrice,
    editOriginalPrice,
    editServiceUnit,
    setEditServiceUnit,
    editServiceDescription,
    setEditServiceDescription,
    editServiceStatus,
    setEditServiceStatus,
    isSubmittingEditService,
    handleOpenEditServiceModal,
    handleUpdateService,
    handleDeleteService,
    handleToggleServiceStatus,
    handleDuplicateService,
    handleArchiveService,
    // Offers
    isAddOfferModalOpen,
    setIsAddOfferModalOpen,
    offerTitle,
    setOfferTitle,
    offerDiscountType,
    setOfferDiscountType,
    offerDiscountValue,
    setOfferDiscountValue,
    offerTerms,
    setOfferTerms,
    offerValidityDays,
    setOfferValidityDays,
    isSubmittingOffer,
    handleCreateOffer,
    handleToggleOfferStatus,
    handleDeleteOffer,
    // Media
    isAddMediaModalOpen,
    setIsAddMediaModalOpen,
    mediaUrl,
    setMediaUrl,
    mediaType,
    setMediaType,
    isUploadingMediaFile,
    isSubmittingMedia,
    photoUploadError,
    handlePickMediaFile,
    handleAddMedia,
    handleDeleteMedia,
    handleSetCover,
    handleReorderPhotos,
    // Reviews
    isReplyModalOpen,
    setIsReplyModalOpen,
    selectedReview,
    replyText,
    setReplyText,
    isSubmittingReply,
    handleOpenReplyModal,
    handleSubmitReply,
    // Direct Actions
    handleBookingAction,
    handleCompleteReservation,
    handleRequestVerification,
  };
}
