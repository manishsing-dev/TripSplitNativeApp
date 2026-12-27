import { assertPlannerReadScope } from '../../../../services/plannerReadPrivacy';
import { generateUUID } from '../../../../utils/uuid';
import {
  captureItineraryDayReview,
  applyReviewedItineraryArray,
  itineraryHeaderPatch,
  plannerCurrency,
  type ItineraryDayReview,
  type ItineraryArrayAction,
} from '../../../../utils/plannerItineraryReview';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../../../../db/sessionEpoch';
import { reviewedTripBookings } from '../../../../utils/plannerBookingReview';
import { queryKeys } from '../../../../hooks/queryKeys';
import { readBudget } from '../budgetDisplay';
import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { View, Text } from 'react-native';
import { showToast } from '../../../../utils/toast';
import { getTransportMeta, type QrPassTarget } from '../BookingCards';
import { FieldConfig } from '../WizardForms';
import {
  useTripReminders,
  useCreateBudgetReminder,
} from '../../../../hooks/useReminders';
import { useTrip } from '../../../../hooks/useTrips';
import { useResponsive } from '../../../../hooks/useResponsive';
import {
  useTravelPlan,
  usePlannerAuxQuery,
  usePlannerReadScope,
  usePlanMutations,
  useUrgentChecklistItems,
  useUpcomingFlights,
  useExpiringDocuments,
  useValidateTripActivation,
} from '../../../../hooks/useTravelPlan';
import {
  useBusinessDetail,
  useBusinessServices,
  useTravelerBookings,
} from '../../../../hooks/useLocal';
import { useTheme } from '../../../../providers/ThemeProvider';
import { tripsApi } from '../../../../services/api';
import {
  IContact,
  IItineraryActivity,
} from '../../../../types/travelPlan.types';
import { haptics } from '../../../../utils/haptics';
import GlobalLoader from '../../../common/GlobalLoader';
import { EmptyState } from '../../../ui/EmptyState';
import { useAds } from '../../../../hooks/useAds';
import {
  TABS,
  type WizardConfig,
  BOOKING_CHOOSER_OPTIONS,
} from './PlannerControls';
import { layoutStyles } from './plannerStyles';

export interface PlannerTabProps {
  tripId: string;
  showHero?: boolean;
  initialTab?: string;
  scrollEnabled?: boolean;
  hideSideColumn?: boolean;
}

export function usePlannerWorkspace({
  tripId,
  showHero = false,
  initialTab = 'Itinerary',
  scrollEnabled = false,
  hideSideColumn = false,
}: PlannerTabProps) {
  const theme = useTheme();

  const { isDesktop, isTablet } = useResponsive();

  const { isAdFree } = useAds();

  // ─── Data Queries (progressive section fetching) ───────────────
  const [activeTab, setActiveTab] = useState(initialTab);

  const { data: trip } = useTrip(tripId);

  const overviewQuery = useTravelPlan(tripId, {
    sections: 'overview,budget',
  });
  const itineraryQuery = useTravelPlan(tripId, {
    sections: 'itinerary',
    enabled: activeTab === 'Itinerary',
  });
  const bookingsQuery = useTravelPlan(tripId, {
    sections: 'flights,accommodations,transport',
    enabled: activeTab === 'Bookings',
  });
  const packingQuery = useTravelPlan(tripId, {
    sections: 'packing',
    enabled: activeTab === 'Packing',
  });
  const checklistQuery = useTravelPlan(tripId, {
    sections: 'checklist',
    enabled: activeTab === 'Overview' || activeTab === 'Packing',
  });
  const documentsQuery = useTravelPlan(tripId, {
    sections: 'documents',
    enabled: activeTab === 'Documents',
  });
  const contactsQuery = useTravelPlan(tripId, {
    sections: 'contacts',
    enabled: activeTab === 'Contacts',
  });

  const plan = useMemo(() => {
    const base =
      overviewQuery.data ??
      itineraryQuery.data ??
      bookingsQuery.data ??
      packingQuery.data ??
      checklistQuery.data ??
      documentsQuery.data ??
      contactsQuery.data;
    if (
      !base &&
      !itineraryQuery.data &&
      !bookingsQuery.data &&
      !packingQuery.data &&
      !checklistQuery.data &&
      !documentsQuery.data &&
      !contactsQuery.data
    ) {
      return undefined;
    }
    return {
      ...base,
      ...(itineraryQuery.data?.itinerary !== undefined
        ? { itinerary: itineraryQuery.data.itinerary }
        : {}),
      ...(bookingsQuery.data?.flightDetails !== undefined
        ? { flightDetails: bookingsQuery.data.flightDetails }
        : {}),
      ...(bookingsQuery.data?.accommodationDetails !== undefined
        ? { accommodationDetails: bookingsQuery.data.accommodationDetails }
        : {}),
      ...(bookingsQuery.data?.transportDetails !== undefined
        ? { transportDetails: bookingsQuery.data.transportDetails }
        : {}),
      ...(packingQuery.data?.packingList !== undefined
        ? { packingList: packingQuery.data.packingList }
        : {}),
      ...(checklistQuery.data?.checklist !== undefined
        ? { checklist: checklistQuery.data.checklist }
        : {}),
      ...(documentsQuery.data?.documents !== undefined
        ? { documents: documentsQuery.data.documents }
        : {}),
      ...(contactsQuery.data?.importantContacts !== undefined
        ? { importantContacts: contactsQuery.data.importantContacts }
        : {}),
    } as typeof base;
  }, [
    overviewQuery.data,
    itineraryQuery.data,
    bookingsQuery.data,
    packingQuery.data,
    checklistQuery.data,
    documentsQuery.data,
    contactsQuery.data,
  ]);

  const isLoading =
    overviewQuery.isLoading ||
    (activeTab === 'Itinerary' && itineraryQuery.isLoading) ||
    (activeTab === 'Bookings' && bookingsQuery.isLoading) ||
    (activeTab === 'Packing' &&
      (packingQuery.isLoading || checklistQuery.isLoading)) ||
    (activeTab === 'Overview' && checklistQuery.isLoading) ||
    (activeTab === 'Documents' && documentsQuery.isLoading) ||
    (activeTab === 'Contacts' && contactsQuery.isLoading);

  const plannerScope = usePlannerReadScope(tripId);
  const overviewAvailable = Boolean(overviewQuery.data);
  const checklistAvailable = Boolean(checklistQuery.data);
  const packingAvailable = Boolean(packingQuery.data);
  const readinessAvailable =
    checklistAvailable &&
    packingAvailable &&
    Boolean(bookingsQuery.data) &&
    typeof overviewQuery.data?.planningProgress?.overall === 'number';
  const activeSectionUnavailable =
    activeTab === 'Overview'
      ? !overviewQuery.data
      : activeTab === 'Itinerary'
        ? !itineraryQuery.data
        : activeTab === 'Bookings'
          ? !bookingsQuery.data
          : activeTab === 'Packing'
            ? !packingQuery.data && !checklistQuery.data
            : activeTab === 'Documents'
              ? !documentsQuery.data
              : activeTab === 'Contacts'
                ? !contactsQuery.data
                : false;

  const refetchOverview = overviewQuery.refetch;
  const refetchItinerary = itineraryQuery.refetch;
  const refetchBookings = bookingsQuery.refetch;
  const refetchPacking = packingQuery.refetch;
  const refetchChecklist = checklistQuery.refetch;
  const refetchDocuments = documentsQuery.refetch;
  const refetchContacts = contactsQuery.refetch;

  const refetch = useCallback(async () => {
    const tasks: Promise<unknown>[] = [refetchOverview()];
    if (activeTab === 'Itinerary') tasks.push(refetchItinerary());
    else if (activeTab === 'Bookings') tasks.push(refetchBookings());
    else if (activeTab === 'Packing')
      tasks.push(refetchPacking(), refetchChecklist());
    else if (activeTab === 'Overview') tasks.push(refetchChecklist());
    else if (activeTab === 'Documents') tasks.push(refetchDocuments());
    else if (activeTab === 'Contacts') tasks.push(refetchContacts());
    await Promise.all(tasks);
  }, [
    activeTab,
    refetchOverview,
    refetchItinerary,
    refetchBookings,
    refetchPacking,
    refetchChecklist,
    refetchDocuments,
    refetchContacts,
  ]);

  const budgetCurrency = plannerCurrency({
    currency: overviewQuery.data?.budgetOverview?.currency,
  });
  const analysis = usePlannerAuxQuery(
    tripId,
    [
      ...queryKeys.trips.detail(tripId),
      'plan',
      'budget-analysis',
      budgetCurrency,
    ],
    () => tripsApi.getBudgetAnalysis(tripId),
    data => readBudget(data, budgetCurrency!),
    Boolean(budgetCurrency),
  );

  const liveBudget =
    analysis.isError || analysis.isPlaceholderData ? undefined : analysis.data;

  const { data: tripReminders, isLoading: isLoadingReminders } =
    useTripReminders(tripId);

  const {
    updatePlan,
    updateBudget,
    addChecklistItem,
    updateChecklistItem,
    toggleChecklistItem,
    deleteChecklistItem,
    addItineraryDay,
    updateItineraryDay,
    deleteItineraryDay,
    generateItinerary,
    addFlight,
    updateFlight,
    deleteFlight,
    addHotel,
    updateHotel,
    deleteHotel,
    addTransport,
    updateTransport,
    deleteTransport,
    addPackingItem,
    togglePackingItem,
    deletePackingItem,
    initializePackingList,
    addContact,
    updateContact,
    deleteContact,
    setPrimaryContact,
    addDocument,
    verifyDocument,
    activateTrip,
    completeTrip,
    isMutating,
  } = usePlanMutations(tripId);

  const { data: urgentChecklist = [] } = useUrgentChecklistItems(tripId, {
    enabled: activeTab === 'Overview',
  });

  const { data: upcomingFlights = [] } = useUpcomingFlights(tripId, {
    enabled: activeTab === 'Overview',
  });

  const { data: expiringDocs = [] } = useExpiringDocuments(tripId, {
    enabled: activeTab === 'Overview' || activeTab === 'Documents',
  });

  const { mutate: createBudgetReminder } = useCreateBudgetReminder();

  const [wizardConfig, setWizardConfig] = useState<WizardConfig | null>(null);

  const [bookingChooserVisible, setBookingChooserVisible] = useState(false);

  const [bookingFilter, setBookingFilter] = useState<
    'all' | 'passes' | 'flights' | 'hotels' | 'transport'
  >('all');

  const [qrPassTarget, setQrPassTarget] = useState<QrPassTarget | null>(null);

  const [notesText, setNotesText] = useState('');

  const [refreshing, setRefreshing] = useState(false);

  const [showActivationModal, setShowActivationModal] = useState(false);

  const [showCompleteModal, setShowCompleteModal] = useState(false);

  const { data: activationValidation } = useValidateTripActivation(tripId, {
    enabled: showActivationModal,
  });

  const [editingContact, setEditingContact] = useState<IContact | null>(null);

  const [selectedDayFilter, setSelectedDayFilter] = useState<string | null>(
    null,
  );

  const [taskFilter, setTaskFilter] = useState<'all' | 'todo' | 'done'>('all');

  const [eventModalState, setEventModalState] = useState<{
    visible: boolean;
    dayIndex: number;
    initialEvent?: IItineraryActivity | null;
    review?: ItineraryDayReview;
    baseCurrency?: string;
  }>({ visible: false, dayIndex: 0 });
  const currentTripRef = useRef(tripId);
  currentTripRef.current = tripId;
  const eventInFlight = useRef(false);
  const attemptedEventWrites = useRef(
    new Map<string, { payload: string; key: string }>(),
  );
  const [eventSaving, setEventSaving] = useState(false);

  const [partnerBookingTarget, setPartnerBookingTarget] = useState<{
    businessId: string;
    serviceId?: string;
    businessName?: string;
    category?: string;
    checkIn?: string;
    checkOut?: string;
  } | null>(null);

  const plannerEpoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  useEffect(() => {
    setEventModalState({ visible: false, dayIndex: 0, initialEvent: null });
    setWizardConfig(null);
    setPartnerBookingTarget(null);
    setNotesText('');
    setQrPassTarget(null);
    setEditingContact(null);
    setBookingChooserVisible(false);
    setShowActivationModal(false);
    setShowCompleteModal(false);
    attemptedEventWrites.current.clear();
  }, [plannerEpoch, tripId, plannerScope.scope?.revision, plannerScope.token]);

  const { data: partnerBusinessRaw } = useBusinessDetail(
    partnerBookingTarget?.businessId,
    Boolean(partnerBookingTarget?.businessId),
  );

  const { data: partnerServices = [] } = useBusinessServices(
    partnerBookingTarget?.businessId,
  );

  const resolvedPartnerBusiness = useMemo(() => {
    if (!partnerBookingTarget) return null;
    const raw =
      (partnerBusinessRaw as any)?.business ||
      (partnerBusinessRaw as any)?.data ||
      partnerBusinessRaw;
    if (raw && (raw as any).id) return raw;
    return {
      id: partnerBookingTarget.businessId,
      businessName: partnerBookingTarget.businessName || 'Wakeru Partner',
      category: partnerBookingTarget.category || 'stay',
      city: '',
      address: '',
      country: 'India',
    } as any;
  }, [partnerBookingTarget, partnerBusinessRaw]);

  useEffect(() => {
    setNotesText(
      typeof overviewQuery.data?.notes === 'string'
        ? overviewQuery.data.notes
        : '',
    );
  }, [overviewQuery.data?.notes, plannerEpoch, plannerScope.token]);
  const notesEditable = Boolean(
    overviewQuery.data &&
    !overviewQuery.isOfflineCached &&
    plannerScope.scope &&
    plannerScope.token,
  );
  const saveCurrentNotes = () => {
    const { scope, token } = plannerScope;
    if (
      !notesEditable ||
      !scope ||
      !token ||
      notesText === overviewQuery.data?.notes
    )
      return;
    try {
      assertPlannerReadScope(scope, token);
    } catch {
      return;
    }
    if (scope.tripId !== currentTripRef.current) return;
    updatePlan({ notes: notesText });
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    haptics.light();
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  // Data extraction
  const checkItems = plan?.checklist || [];

  const checkDone = checkItems.filter((i: any) => i.checked).length;

  const checkProgress =
    checkItems.length > 0
      ? Math.round((checkDone / checkItems.length) * 100)
      : 0;

  const packingCategories = plan?.packingList || [];

  let packTotal = 0,
    packDone = 0;

  packingCategories.forEach((cat: any) => {
    packTotal += cat.items?.length || 0;
    packDone += cat.items?.filter((i: any) => i.checked).length || 0;
  });

  const packProgress =
    packTotal > 0 ? Math.round((packDone / packTotal) * 100) : 0;

  const rawBudget = overviewQuery.data?.budgetOverview;
  const budget =
    rawBudget &&
    plannerCurrency({ currency: rawBudget.currency }) &&
    typeof rawBudget.total === 'number' &&
    Number.isFinite(rawBudget.total)
      ? rawBudget
      : null;

  const contacts = plan?.importantContacts || [];

  const documents = plan?.documents || [];

  const flights = plan?.flightDetails || [];

  const hotels = plan?.accommodationDetails || [];

  const transports = plan?.transportDetails || [];

  const itinerary = plan?.itinerary || [];
  const actualPlannerCurrency = plannerCurrency(trip);
  const currentReview = (review: ItineraryDayReview) =>
    review.owner === getSyncAccountId() &&
    review.epoch === getSessionEpoch() &&
    review.tripId === currentTripRef.current;
  const openReviewedEvent = (dayIndex: number, target?: IItineraryActivity) => {
    const review = captureItineraryDayReview(
      itinerary[dayIndex],
      tripId,
      getSyncAccountId(),
      getSessionEpoch(),
      target,
    );
    if (!review) {
      showToast.warning(
        'Review itinerary',
        'Refresh the itinerary; current activity identity and currency are required.',
      );
      return;
    }
    setEventModalState({
      visible: true,
      dayIndex,
      initialEvent: target ?? null,
      review,
      baseCurrency: actualPlannerCurrency,
    });
  };
  const runReviewedEvent = async (
    review: ItineraryDayReview,
    action: ItineraryArrayAction,
  ) => {
    if (eventInFlight.current) return false;
    eventInFlight.current = true;
    setEventSaving(true);
    const receiptScope = JSON.stringify([
      review.owner,
      review.epoch,
      review.tripId,
      review.dayId,
      review.fingerprint,
    ]);
    try {
      await applyReviewedItineraryArray(review, action, {
        isCurrent: () => currentReview(review),
        read: () =>
          tripsApi.getTravelPlan(review.tripId, { sections: 'itinerary' }),
        write: activities => {
          const payload = JSON.stringify({ activities });
          const attempted = attemptedEventWrites.current.get(receiptScope);
          if (attempted && attempted.payload !== payload)
            throw new Error(
              'Previous itinerary save needs review before changing the request. Refresh and review.',
            );
          const receipt = attempted ?? { payload, key: generateUUID() };
          attemptedEventWrites.current.set(receiptScope, receipt);
          return tripsApi.updateItineraryDay(
            review.tripId,
            review.dayId,
            { activities },
            receipt.key,
          );
        },
      });
      if (!currentReview(review)) return false;
      attemptedEventWrites.current.delete(receiptScope);
      await refetchItinerary();
      return currentReview(review);
    } catch (err) {
      if (currentReview(review)) {
        showToast.fromError(err, 'Itinerary change not verified');
        await refetchItinerary();
      }
      return false;
    } finally {
      eventInFlight.current = false;
      setEventSaving(false);
    }
  };
  const saveReviewedEvent = async (event: IItineraryActivity) => {
    const review = eventModalState.review;
    if (!review) return;
    if (eventModalState.baseCurrency !== actualPlannerCurrency) {
      showToast.warning(
        'Review itinerary',
        'Trip currency changed. Reopen the activity to review its denomination.',
      );
      return;
    }
    if (
      await runReviewedEvent(review, {
        kind: review.targetId ? 'edit' : 'add',
        event,
        baseCurrency: eventModalState.baseCurrency,
      })
    ) {
      setEventModalState(previous =>
        previous.review === review
          ? { visible: false, dayIndex: 0, initialEvent: null }
          : previous,
      );
    }
  };
  const deleteReviewedEvent = async (
    dayIndex: number,
    event: IItineraryActivity,
  ) => {
    const review = captureItineraryDayReview(
      itinerary[dayIndex],
      tripId,
      getSyncAccountId(),
      getSessionEpoch(),
      event,
    );
    if (!review) {
      showToast.warning(
        'Review itinerary',
        'Refresh the itinerary; saved activity identity is required.',
      );
      return;
    }
    await runReviewedEvent(review, { kind: 'delete' });
  };

  const { data: rawBookings = [] } = useTravelerBookings();

  const tripVendorBookings = useMemo(
    () => reviewedTripBookings(rawBookings, tripId),
    [rawBookings, tripId],
  );

  const bookingsCount =
    flights.length +
    hotels.length +
    transports.length +
    tripVendorBookings.length;

  const tabsWithBadges = useMemo(
    () =>
      TABS.map(tab => {
        let badge = 0;
        if (tab.id === 'Bookings') badge = bookingsCount;
        if (tab.id === 'Itinerary') badge = itinerary.length;
        if (tab.id === 'Packing') badge = checkItems.length + packTotal;
        if (tab.id === 'Documents') badge = documents.length;
        if (tab.id === 'Contacts') badge = contacts.length;
        return { ...tab, badge };
      }),
    [
      bookingsCount,
      itinerary.length,
      checkItems.length,
      packTotal,
      documents.length,
      contacts.length,
    ],
  );

  // Contact handlers
  const handleAddContact = useCallback(
    (values: Record<string, string>) => {
      addContact(
        {
          type: values.type as IContact['type'],
          name: values.name || 'Unnamed',
          phone: values.phone || 'Not provided',
          email: values.email || '',
          address: values.address || '',
          relation: values.relation || '',
          provider: values.provider || '',
          policyNo: values.policyNo || '',
          coverage: values.coverage || '',
          country: values.country || '',
          workingHours: values.workingHours || '',
          notes: values.notes || '',
          isPrimary: values.isPrimary === 'true',
        },
        { onSuccess: () => setWizardConfig(null) },
      );
    },
    [addContact],
  );

  const handleUpdateContact = useCallback(
    (values: Record<string, string>) => {
      if (!editingContact?._id) return;
      updateContact(
        {
          contactId: editingContact._id,
          data: {
            type: values.type as IContact['type'],
            name: values.name || '',
            phone: values.phone || '',
            email: values.email || '',
            address: values.address || '',
            relation: values.relation || '',
            provider: values.provider || '',
            policyNo: values.policyNo || '',
            coverage: values.coverage || '',
            country: values.country || '',
            workingHours: values.workingHours || '',
            notes: values.notes || '',
            isPrimary: values.isPrimary === 'true',
          },
        },
        {
          onSuccess: () => {
            setWizardConfig(null);
            setEditingContact(null);
          },
        },
      );
    },
    [editingContact, updateContact],
  );

  const getContactFields = useCallback((contact?: IContact): FieldConfig[] => {
    const base: FieldConfig[] = [
      {
        key: 'type',
        label: 'Contact Type',
        icon: 'list',
        placeholder: 'Select Type',
        type: 'select',
        options: [
          'emergency',
          'insurance',
          'hotel',
          'embassy',
          'localEmergency',
        ],
      },
      { key: 'name', label: 'Name', icon: 'user', placeholder: 'Full name' },
      {
        key: 'phone',
        label: 'Phone',
        icon: 'phone',
        placeholder: '+1 234 567 890',
      },
      {
        key: 'email',
        label: 'Email',
        icon: 'mail',
        placeholder: 'email@example.com',
        halfWidth: true,
      },
      {
        key: 'address',
        label: 'Address',
        icon: 'map-pin',
        placeholder: 'Full address',
        halfWidth: true,
      },
      {
        key: 'notes',
        label: 'Notes',
        icon: 'file-text',
        placeholder: 'Notes...',
        multiline: true,
      },
      {
        key: 'isPrimary',
        label: 'Set as Primary',
        icon: 'star',
        placeholder: 'Select',
        type: 'select',
        options: ['true', 'false'],
        halfWidth: true,
      },
    ];
    const extra: FieldConfig[] = [];
    if (!contact || contact.type === 'emergency')
      extra.push({
        key: 'relation',
        label: 'Relation',
        icon: 'users',
        placeholder: 'e.g. Spouse',
        halfWidth: true,
      });
    if (!contact || contact.type === 'insurance')
      extra.push(
        {
          key: 'provider',
          label: 'Provider',
          icon: 'building',
          placeholder: 'e.g. Allianz',
          halfWidth: true,
        },
        {
          key: 'policyNo',
          label: 'Policy No.',
          icon: 'file-text',
          placeholder: 'Policy #',
          halfWidth: true,
        },
        {
          key: 'coverage',
          label: 'Coverage',
          icon: 'shield',
          placeholder: 'Medical, Travel',
          halfWidth: true,
        },
      );
    if (!contact || contact.type === 'embassy')
      extra.push(
        {
          key: 'country',
          label: 'Country',
          icon: 'flag',
          placeholder: 'e.g. USA',
          halfWidth: true,
        },
        {
          key: 'workingHours',
          label: 'Hours',
          icon: 'clock',
          placeholder: '9AM-5PM',
          halfWidth: true,
        },
      );
    return [...base, ...extra];
  }, []);

  const getContactInitialValues = useCallback(
    (c: IContact): Record<string, string> => ({
      type: c.type || 'emergency',
      name: c.name || '',
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      relation: c.relation || '',
      provider: c.provider || '',
      policyNo: c.policyNo || '',
      coverage: c.coverage || '',
      country: c.country || '',
      workingHours: c.workingHours || '',
      notes: c.notes || '',
      isPrimary: String(c.isPrimary || false),
    }),
    [],
  );

  const openWizard = useCallback(
    (type: string, item?: any, presetTransportType?: string) => {
      haptics.light();

      // ─── Contact ──────────────────────────────────────────────
      if (type === 'contact') {
        if (item) {
          setEditingContact(item);
          setWizardConfig({
            title: 'Edit Contact',
            icon: 'user',
            iconColor: theme.colors.success,
            fields: getContactFields(item),
            onSave: handleUpdateContact,
            initialValues: getContactInitialValues(item),
          });
        } else {
          setEditingContact(null);
          setWizardConfig({
            title: 'Add Contact',
            icon: 'user-plus',
            iconColor: theme.colors.success,
            fields: getContactFields(),
            onSave: handleAddContact,
            initialValues: { type: 'emergency', isPrimary: 'false' },
          });
        }
        return;
      }

      // ─── Flight ───────────────────────────────────────────────
      if (type === 'flight') {
        const isEdit = !!item?._id;
        setWizardConfig({
          title: isEdit ? 'Edit Flight' : 'Add Flight',
          icon: 'plane',
          iconColor: theme.colors.info,
          fields: [
            {
              key: 'type',
              label: 'Flight Type',
              icon: 'arrow-left-right',
              placeholder: 'Select',
              type: 'select',
              options: ['departure', 'return', 'connecting'],
            },
            {
              key: 'airline',
              label: 'Airline',
              icon: 'plane',
              placeholder: 'e.g. Emirates',
            },
            {
              key: 'flightNo',
              label: 'Flight No.',
              icon: 'hash',
              placeholder: 'EK 202',
              halfWidth: true,
            },
            {
              key: 'date',
              label: 'Date',
              icon: 'calendar',
              placeholder: 'Select Date',
              halfWidth: true,
              type: 'date',
            },
            {
              key: 'from',
              label: 'From',
              icon: 'map-pin',
              placeholder: 'DXB',
              halfWidth: true,
            },
            {
              key: 'to',
              label: 'To',
              icon: 'map-pin',
              placeholder: 'LHR',
              halfWidth: true,
            },
            {
              key: 'time',
              label: 'Departure Time',
              icon: 'clock',
              placeholder: 'Select Time',
              type: 'time',
              halfWidth: true,
            },
            {
              key: 'duration',
              label: 'Duration',
              icon: 'clock',
              placeholder: 'e.g. 3h 25m',
              halfWidth: true,
            },
            {
              key: 'terminal',
              label: 'Terminal',
              icon: 'building',
              placeholder: 'e.g. 2E',
              halfWidth: true,
            },
            {
              key: 'gate',
              label: 'Gate',
              icon: 'map-pin',
              placeholder: 'e.g. C21',
              halfWidth: true,
            },
            {
              key: 'cost',
              label: 'Cost',
              icon: 'banknote',
              placeholder: '0.00',
              halfWidth: true,
            },
            {
              key: 'confirmationNo',
              label: 'Booking Ref',
              icon: 'file-text',
              placeholder: 'Optional',
              halfWidth: true,
            },
          ],
          onSave: v => {
            const payload = {
              type: (v.type as any) || 'departure',
              airline: v.airline || '',
              flightNo: v.flightNo || '',
              from: v.from || '',
              to: v.to || '',
              date: v.date || '',
              time: v.time || '',
              ...(v.duration?.trim() ? { duration: v.duration.trim() } : {}),
              ...(v.terminal?.trim() ? { terminal: v.terminal.trim() } : {}),
              ...(v.gate?.trim() ? { gate: v.gate.trim() } : {}),
              cost: parseFloat(v.cost) || 0,
              confirmationNo: v.confirmationNo || '',
              bookingRef: v.confirmationNo || '',
              status: item?.status || 'confirmed',
            };
            if (isEdit) {
              updateFlight(
                { flightId: item._id, data: payload },
                { onSuccess: () => setWizardConfig(null) },
              );
            } else {
              addFlight(payload, { onSuccess: () => setWizardConfig(null) });
            }
          },
          initialValues: item
            ? {
                type: item.type || 'departure',
                airline: item.airline || '',
                flightNo: item.flightNo || '',
                date: item.date
                  ? typeof item.date === 'string' && item.date.includes('T')
                    ? item.date.split('T')[0]
                    : String(item.date)
                  : '',
                from: item.from || '',
                to: item.to || '',
                time: item.time || '',
                duration: item.duration || '',
                terminal: item.terminal || '',
                gate: item.gate || '',
                cost:
                  item.cost !== undefined && item.cost !== null
                    ? String(item.cost)
                    : '',
                confirmationNo: item.bookingRef || item.confirmationNo || '',
              }
            : { type: 'departure' },
        });
        return;
      }

      // ─── Hotel / Accommodation ───────────────────────────────
      if (type === 'hotel') {
        const isEdit = !!item?._id;
        setWizardConfig({
          title: isEdit ? 'Edit Accommodation' : 'Add Accommodation',
          icon: 'hotel',
          iconColor: theme.colors.warning,
          fields: [
            {
              key: 'hotelName',
              label: 'Hotel Name',
              icon: 'hotel',
              placeholder: 'e.g. Taj Resort',
            },
            {
              key: 'checkIn',
              label: 'Check In',
              icon: 'calendar',
              placeholder: 'Select Date',
              halfWidth: true,
              type: 'date',
            },
            {
              key: 'checkOut',
              label: 'Check Out',
              icon: 'calendar',
              placeholder: 'Select Date',
              halfWidth: true,
              type: 'date',
            },
            {
              key: 'address',
              label: 'Location',
              icon: 'map-pin',
              placeholder: 'Address or Area',
            },
            {
              key: 'confirmationNo',
              label: 'Booking ID',
              icon: 'file-text',
              placeholder: 'Optional',
              halfWidth: true,
            },
            {
              key: 'cost',
              label: 'Cost',
              icon: 'banknote',
              placeholder: '0.00',
              halfWidth: true,
            },
            {
              key: 'contact',
              label: 'Contact',
              icon: 'phone',
              placeholder: 'Phone number',
              halfWidth: true,
            },
          ],
          onSave: v => {
            const payload = {
              hotelName: v.hotelName || '',
              address: v.address || '',
              checkIn: v.checkIn || '',
              checkOut: v.checkOut || '',
              confirmationNo: v.confirmationNo || '',
              contact: v.contact || '',
              notes: v.notes || item?.notes || '',
              cost: parseFloat(v.cost) || 0,
              status: item?.status || 'confirmed',
            };
            if (isEdit) {
              updateHotel(
                { accommodationId: item._id, data: payload },
                { onSuccess: () => setWizardConfig(null) },
              );
            } else {
              addHotel(payload, { onSuccess: () => setWizardConfig(null) });
            }
          },
          initialValues: item
            ? {
                hotelName: item.hotelName || '',
                checkIn: item.checkIn
                  ? typeof item.checkIn === 'string' &&
                    item.checkIn.includes('T')
                    ? item.checkIn.split('T')[0]
                    : String(item.checkIn)
                  : '',
                checkOut: item.checkOut
                  ? typeof item.checkOut === 'string' &&
                    item.checkOut.includes('T')
                    ? item.checkOut.split('T')[0]
                    : String(item.checkOut)
                  : '',
                address: item.address || '',
                confirmationNo: item.confirmationNo || '',
                cost:
                  item.cost !== undefined && item.cost !== null
                    ? String(item.cost)
                    : '',
                contact: item.contact || '',
              }
            : {},
        });
        return;
      }

      // ─── Transport ───────────────────────────────────────────
      if (type === 'transport') {
        const isEdit = !!item?._id;
        const resolvedMode = item?.type || presetTransportType || 'train';
        const modeMeta = getTransportMeta(resolvedMode);
        setWizardConfig({
          title: isEdit ? `Edit ${modeMeta.label}` : `Add ${modeMeta.label}`,
          icon: modeMeta.icon,
          iconColor: modeMeta.accent,
          fields: [
            {
              key: 'type',
              label: 'Travel Mode',
              icon: modeMeta.icon,
              placeholder: 'Select',
              type: 'select',
              options: [
                'train',
                'bus',
                'cab',
                'taxi',
                'ferry',
                'car-rental',
                'flight',
                'other',
              ],
            },
            {
              key: 'operator',
              label: 'Operator / Line',
              icon: 'building',
              placeholder: 'e.g. Special Express / Eurostar',
            },
            {
              key: 'from',
              label: 'From',
              icon: 'map-pin',
              placeholder: 'Origin station or city',
              halfWidth: true,
            },
            {
              key: 'to',
              label: 'To',
              icon: 'map-pin',
              placeholder: 'Destination station or city',
              halfWidth: true,
            },
            {
              key: 'date',
              label: 'Date',
              icon: 'calendar',
              placeholder: 'Select Date',
              halfWidth: true,
              type: 'date',
            },
            {
              key: 'time',
              label: 'Time',
              icon: 'clock',
              placeholder: 'Select Time',
              halfWidth: true,
              type: 'time',
            },
            {
              key: 'pnr',
              label: 'PNR / Ticket #',
              icon: 'hash',
              placeholder: 'Optional',
              halfWidth: true,
            },
            {
              key: 'cost',
              label: 'Cost',
              icon: 'banknote',
              placeholder: '0.00',
              halfWidth: true,
            },
            {
              key: 'notes',
              label: 'Seat / Coach / Notes',
              icon: 'file-text',
              placeholder: 'e.g. Coach B2 · Seat 12B',
            },
          ],
          onSave: v => {
            const payload = {
              type: (v.type as any) || resolvedMode,
              operator: v.operator || '',
              pnr: v.pnr || '',
              from: v.from || '',
              to: v.to || '',
              date: v.date || '',
              time: v.time || '',
              cost: parseFloat(v.cost) || 0,
              notes: v.notes || '',
              status: item?.status || 'confirmed',
            };
            if (isEdit) {
              updateTransport(
                { transportId: item._id, data: payload },
                { onSuccess: () => setWizardConfig(null) },
              );
            } else {
              addTransport(payload, { onSuccess: () => setWizardConfig(null) });
            }
          },
          initialValues: item
            ? {
                type: item.type || 'train',
                operator: item.operator || '',
                pnr: item.pnr || '',
                from: item.from || '',
                to: item.to || '',
                date: item.date
                  ? typeof item.date === 'string' && item.date.includes('T')
                    ? item.date.split('T')[0]
                    : String(item.date)
                  : '',
                time: item.time || '',
                cost:
                  item.cost !== undefined && item.cost !== null
                    ? String(item.cost)
                    : '',
                notes: item.notes || '',
              }
            : { type: resolvedMode },
        });
        return;
      }

      // ─── Itinerary Day ───────────────────────────────────────
      if (type === 'day') {
        const isEdit = !!item?._id;
        const reviewedOwner = getSyncAccountId(),
          reviewedEpoch = getSessionEpoch();
        const currentHeader = () =>
          Boolean(reviewedOwner) &&
          reviewedOwner === getSyncAccountId() &&
          reviewedEpoch === getSessionEpoch() &&
          tripId === currentTripRef.current;

        // Parse structured schedule if saved in notes or day object
        let parsedNotes = {
          morning: item?.morningActivity || '',
          afternoon: item?.afternoonActivity || '',
          sunset: item?.sunsetActivity || '',
          evening: item?.eveningActivity || (item?.meals as any)?.dinner || '',
          transitNotes: item?.transitNotes || '',
          general: item?.notes || '',
        };

        if (item?.notes) {
          try {
            const raw = item.notes.trim();
            if (raw.startsWith('{') && raw.endsWith('}')) {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object') {
                parsedNotes = {
                  morning: parsed.morning || item.morningActivity || '',
                  afternoon: parsed.afternoon || item.afternoonActivity || '',
                  sunset: parsed.sunset || item.sunsetActivity || '',
                  evening:
                    parsed.evening ||
                    item.eveningActivity ||
                    (item?.meals as any)?.dinner ||
                    '',
                  transitNotes: parsed.transitNotes || item.transitNotes || '',
                  general: parsed.general || '',
                };
              }
            } else {
              // Backward-compatibility: plain text activity string (e.g. "Manish")
              if (!parsedNotes.afternoon) parsedNotes.afternoon = raw;
              parsedNotes.general = raw;
            }
          } catch {
            if (!parsedNotes.afternoon) parsedNotes.afternoon = item.notes;
            parsedNotes.general = item.notes;
          }
        }

        setWizardConfig({
          title: isEdit ? 'Edit Itinerary Day' : 'Add Itinerary Day',
          icon: 'calendar',
          iconColor: theme.colors.accent,
          fields: [
            {
              key: 'date',
              label: 'Date',
              icon: 'calendar',
              placeholder: 'Select Date',
              type: 'date',
              halfWidth: true,
            },
            {
              key: 'destination',
              label: 'Destination',
              icon: 'map-pin',
              placeholder: 'e.g. Blossom park, Surat',
              halfWidth: true,
            },
            {
              key: 'accommodation',
              label: 'Stay / Accommodation',
              icon: 'hotel',
              placeholder: 'Hotel or resort name',
              halfWidth: true,
            },
            {
              key: 'transport',
              label: 'Transit / Commute',
              icon: 'car',
              placeholder: 'e.g. Flight, Cab, Rental scooter',
              halfWidth: true,
            },
            {
              key: 'notes',
              label: 'Day Notes & Tips (optional)',
              icon: 'file-text',
              placeholder: 'Overview, packing tips, reminders...',
              multiline: true,
            },
          ],
          onSave: v => {
            if (!currentHeader()) {
              showToast.warning(
                'Review itinerary',
                'Trip account changed. Reopen the day before saving.',
              );
              return;
            }
            const payload = itineraryHeaderPatch(
              item,
              v,
              parsedNotes.general,
              (plan?.itinerary?.length || 0) + 1,
            );
            if (isEdit && !Object.keys(payload).length) {
              setWizardConfig(null);
              return;
            }
            const handlers = {
              onSuccess: () => {
                if (currentHeader()) setWizardConfig(null);
              },
              onError: (err: unknown) => {
                if (currentHeader())
                  showToast.fromError(err, 'Could not update itinerary day');
              },
            };
            if (isEdit)
              updateItineraryDay({ dayId: item._id, data: payload }, handlers);
            else addItineraryDay(payload, handlers);
          },
          initialValues: item
            ? {
                date: item.date
                  ? typeof item.date === 'string' && item.date.includes('T')
                    ? item.date.split('T')[0]
                    : String(item.date)
                  : '',
                destination: item.destination || '',
                transport: item.transport || '',
                accommodation: item.accommodation || '',
                notes: parsedNotes.general || '',
              }
            : {},
        });
        return;
      }

      // ─── Checklist ───────────────────────────────────────────
      if (type === 'checklist') {
        const isEdit = !!item?._id;
        setWizardConfig({
          title: isEdit ? 'Edit Task' : 'Add Task',
          icon: 'check-square',
          iconColor: theme.colors.accent,
          fields: [
            {
              key: 'item',
              label: 'Task',
              icon: 'file-text',
              placeholder: 'e.g. Book travel insurance...',
            },
            {
              key: 'priority',
              label: 'Priority',
              icon: 'flag',
              placeholder: 'Select',
              type: 'select',
              options: ['low', 'medium', 'high'],
              halfWidth: true,
            },
            {
              key: 'dueDate',
              label: 'Due Date',
              icon: 'calendar',
              placeholder: 'Optional',
              type: 'date',
              halfWidth: true,
            },
          ],
          onSave: v => {
            const payload = {
              item: v.item,
              priority: (v.priority as any) || 'medium',
              dueDate: v.dueDate || undefined,
            };
            if (isEdit) {
              updateChecklistItem(
                { itemId: item._id, data: payload },
                { onSuccess: () => setWizardConfig(null) },
              );
            } else {
              addChecklistItem(payload, {
                onSuccess: () => setWizardConfig(null),
              });
            }
          },
          initialValues: item
            ? {
                item: item.item || '',
                priority: item.priority || 'medium',
                dueDate: item.dueDate
                  ? typeof item.dueDate === 'string' &&
                    item.dueDate.includes('T')
                    ? item.dueDate.split('T')[0]
                    : String(item.dueDate)
                  : '',
              }
            : { priority: 'medium' },
        });
        return;
      }

      // ─── Packing ─────────────────────────────────────────────
      if (type === 'packing') {
        setWizardConfig({
          title: 'Add Packing Item',
          icon: 'package',
          iconColor: theme.colors.danger,
          fields: [
            {
              key: 'category',
              label: 'Category',
              icon: 'tag',
              placeholder: 'Select Category',
              type: 'select',
              options: [
                'Clothing',
                'Toiletries',
                'Electronics',
                'Documents',
                'Health',
                'General',
              ],
            },
            {
              key: 'name',
              label: 'Item Name',
              icon: 'file-text',
              placeholder: 'e.g. Passport, Sunglasses...',
            },
            {
              key: 'quantity',
              label: 'Quantity',
              icon: 'hash',
              placeholder: '1',
              halfWidth: true,
            },
            {
              key: 'priority',
              label: 'Priority',
              icon: 'flag',
              placeholder: 'Select',
              type: 'select',
              options: ['essential', 'recommended', 'optional'],
              halfWidth: true,
            },
          ],
          onSave: v =>
            addPackingItem(
              {
                category: v.category || 'General',
                name: v.name,
                quantity: parseInt(v.quantity) || 1,
                priority: (v.priority as any) || 'recommended',
              },
              { onSuccess: () => setWizardConfig(null) },
            ),
        });
        return;
      }

      // ─── Document ────────────────────────────────────────────
      if (type === 'document') {
        setWizardConfig({
          title: 'Add Travel Document',
          icon: 'file-text',
          iconColor: theme.colors.warning,
          fields: [
            {
              key: 'type',
              label: 'Document Type',
              icon: 'list',
              placeholder: 'Select Type',
              type: 'select',
              options: [
                'passport',
                'visa',
                'insurance',
                'ticket',
                'reservation',
                'other',
              ],
            },
            {
              key: 'name',
              label: 'Document Name',
              icon: 'file-text',
              placeholder: 'e.g. India Passport',
            },
            {
              key: 'number',
              label: 'Document Number',
              icon: 'hash',
              placeholder: 'Optional ID / Policy #',
              halfWidth: true,
            },
            {
              key: 'expiryDate',
              label: 'Expiry Date',
              icon: 'calendar',
              placeholder: 'YYYY-MM-DD',
              type: 'date',
              halfWidth: true,
            },
            {
              key: 'notes',
              label: 'Notes',
              icon: 'edit-3',
              placeholder: 'Embassy / policy notes',
            },
          ],
          initialValues: { type: 'passport' },
          onSave: v => {
            if (!v.name?.trim()) {
              showToast.warning(
                'Missing Name',
                'Please enter a document name.',
              );
              return;
            }
            addDocument(
              {
                type: (v.type as any) || 'other',
                name: v.name.trim(),
                number: v.number?.trim() || undefined,
                expiryDate: v.expiryDate?.trim() || undefined,
                notes: v.notes?.trim() || undefined,
              },
              {
                onSuccess: () => {
                  setWizardConfig(null);
                  showToast.success('Document Saved', 'Added to travel vault.');
                },
                onError: (err: any) =>
                  showToast.fromError(err, 'Could not add document'),
              },
            );
          },
        });
        return;
      }

      // ─── Budget ──────────────────────────────────────────────
      if (type === 'budget') {
        if (
          !budget ||
          !plannerScope.scope ||
          !plannerScope.token ||
          overviewQuery.isOfflineCached
        ) {
          showToast.warning(
            'Budget unavailable',
            'Refresh the current verified trip budget before editing.',
          );
          return;
        }
        const reviewedScope = plannerScope.scope,
          reviewedToken = plannerScope.token;
        setWizardConfig({
          title: 'Set Budget & Allocations',
          icon: 'banknote',
          iconColor: theme.colors.warning,
          fields: [
            {
              key: 'total',
              label: 'Total Budget',
              icon: 'banknote',
              placeholder: 'Enter total budget',
            },
            {
              key: 'flights',
              label: 'Flights',
              icon: 'plane',
              placeholder: '0',
              halfWidth: true,
            },
            {
              key: 'accommodation',
              label: 'Accommodation',
              icon: 'hotel',
              placeholder: '0',
              halfWidth: true,
            },
            {
              key: 'transport',
              label: 'Transport',
              icon: 'car',
              placeholder: '0',
              halfWidth: true,
            },
            {
              key: 'food',
              label: 'Food',
              icon: 'utensils',
              placeholder: '0',
              halfWidth: true,
            },
            {
              key: 'activities',
              label: 'Activities',
              icon: 'zap',
              placeholder: '0',
              halfWidth: true,
            },
            {
              key: 'shopping',
              label: 'Shopping',
              icon: 'shopping-bag',
              placeholder: '0',
              halfWidth: true,
            },
            {
              key: 'miscellaneous',
              label: 'Misc.',
              icon: 'ellipsis',
              placeholder: '0',
              halfWidth: true,
            },
          ],
          onSave: v => {
            try {
              assertPlannerReadScope(reviewedScope, reviewedToken);
            } catch {
              return;
            }
            if (reviewedScope.tripId !== currentTripRef.current) return;
            updateBudget({
              total: parseFloat(v.total) || 0,
              ...(typeof budget.spent === 'number' &&
              Number.isFinite(budget.spent)
                ? { spent: budget.spent }
                : {}),
              currency: budget.currency,
              flights: parseFloat(v.flights) || 0,
              accommodation: parseFloat(v.accommodation) || 0,
              transport: parseFloat(v.transport) || 0,
              food: parseFloat(v.food) || 0,
              activities: parseFloat(v.activities) || 0,
              shopping: parseFloat(v.shopping) || 0,
              miscellaneous: parseFloat(v.miscellaneous) || 0,
            });
            setWizardConfig(null);
          },
          initialValues: {
            total: String(budget.total || ''),
            flights: String(budget.flights || ''),
            accommodation: String(budget.accommodation || ''),
            transport: String(budget.transport || ''),
            food: String(budget.food || ''),
            activities: String(budget.activities || ''),
            shopping: String(budget.shopping || ''),
            miscellaneous: String(budget.miscellaneous || ''),
          },
        });
        return;
      }
    },
    [
      theme,
      plan,
      budget,
      tripId,
      plannerScope.scope?.owner,
      plannerScope.scope?.epoch,
      plannerScope.scope?.revision,
      plannerScope.token,
      overviewQuery.isOfflineCached,
      handleAddContact,
      handleUpdateContact,
      getContactFields,
      getContactInitialValues,
      addFlight,
      updateFlight,
      addHotel,
      updateHotel,
      addTransport,
      updateTransport,
      addItineraryDay,
      updateItineraryDay,
      addChecklistItem,
      updateChecklistItem,
      addPackingItem,
      addDocument,
      updateBudget,
    ],
  );

  // Filtered itinerary for day-navigation
  const filteredItinerary = useMemo(() => {
    if (!selectedDayFilter) return itinerary;
    return itinerary.filter(
      (d: any) =>
        String(d.day) === selectedDayFilter ||
        String(d._id) === selectedDayFilter,
    );
  }, [itinerary, selectedDayFilter]);

  if (isLoading)
    return {
      fallback: (
        <View style={layoutStyles(theme).centerContainer}>
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.accent}
          />
          <Text
            style={[
              layoutStyles(theme).loadingText,
              { color: theme.colors.textSecondary },
            ]}
          >
            Loading workspace…
          </Text>
        </View>
      ),
    } as const;

  if (!plan)
    return {
      fallback: (
        <View style={layoutStyles(theme).centerContainer}>
          <EmptyState
            icon="alert-circle"
            title="Workspace Unavailable"
            description="Failed to load your travel plan."
            actionLabel="Try Again"
            onAction={() => refetch()}
          />
        </View>
      ),
    } as const;

  // 3. BOOKINGS VIEW
  const handleSelectBookingOption = (
    opt: (typeof BOOKING_CHOOSER_OPTIONS)[number],
  ) => {
    setBookingChooserVisible(false);
    if (opt.kind === 'flight') {
      openWizard('flight');
      return;
    }
    if (opt.kind === 'hotel') {
      openWizard('hotel');
      return;
    }
    openWizard('transport', undefined, opt.transportType || 'train');
  };
  return {
    plan,
    overviewAvailable,
    checklistAvailable,
    packingAvailable,
    readinessAvailable,
    activeSectionUnavailable,
    theme,
    setShowActivationModal,
    setShowCompleteModal,
    urgentChecklist,
    upcomingFlights,
    expiringDocs,
    setActiveTab,
    bookingsCount,
    packProgress,
    checkDone,
    checkItems,
    liveBudget,
    budget,
    openWizard,
    createBudgetReminder,
    notesText,
    setNotesText,
    notesEditable,
    saveCurrentNotes,
    isLoadingReminders,
    tripReminders: tripReminders ?? [],
    remindersUnavailable: tripReminders === undefined,
    itinerary,
    generateItinerary,
    tripVendorBookings,
    trip,
    deleteItineraryDay,
    setEventModalState,
    openReviewedEvent,
    deleteReviewedEvent,
    saveReviewedEvent,
    actualPlannerCurrency,
    updateItineraryDay,
    setPartnerBookingTarget,
    isAdFree,
    flights,
    hotels,
    transports,
    bookingFilter,
    setBookingChooserVisible,
    setBookingFilter,
    handleSelectBookingOption,
    deleteFlight,
    setQrPassTarget,
    deleteHotel,
    deleteTransport,
    taskFilter,
    checkProgress,
    packDone,
    packTotal,
    setTaskFilter,
    toggleChecklistItem,
    deleteChecklistItem,
    packingCategories,
    initializePackingList,
    togglePackingItem,
    deletePackingItem,
    documents,
    verifyDocument,
    contacts,
    isDesktop,
    deleteContact,
    setPrimaryContact,
    activeTab,
    hideSideColumn,
    showHero,
    tabsWithBadges,
    scrollEnabled,
    refreshing,
    onRefresh,
    bookingChooserVisible,
    qrPassTarget,
    wizardConfig,
    setWizardConfig,
    setEditingContact,
    isMutating: isMutating || eventSaving,
    eventModalState,
    partnerBookingTarget,
    resolvedPartnerBusiness,
    partnerServices,
    tripId,
    showActivationModal,
    activationValidation,
    activateTrip,
    showCompleteModal,
    completeTrip,
  };
}

export type PlannerWorkspace = Extract<
  ReturnType<typeof usePlannerWorkspace>,
  { theme: unknown }
>;
