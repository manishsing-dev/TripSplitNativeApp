import { queryKeys } from '../../hooks/queryKeys';
import { readBudget } from './planner/budgetDisplay';
// src/components/trips/PlannerTab.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  TextInput,
  RefreshControl,
  Pressable,
  Linking,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  LinearTransition,
  ZoomIn,
} from 'react-native-reanimated';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';

import { CenterDialog } from '../ui/CenterDialog';
import { BottomSheet } from '../ui/BottomSheet';
import { appAlert, showConfirmDialog } from '../../utils/dialog';
import { showToast } from '../../utils/toast';
import { TripHero } from './planner/TripHero';
import { PremiumSegmentedTabs, TabItem } from './planner/PremiumSegmentedTabs';
import { PlannerProgressCard } from './planner/PlannerProgressCard';
import { BudgetSummaryCard } from './planner/BudgetSummaryCard';
import {
  FlightCard,
  HotelCard,
  TransportCard,
  TicketQrSvg,
  TicketBarcodeSvg,
  getTransportMeta,
  type QrPassTarget,
} from './planner/BookingCards';
import {
  ItineraryTimeline,
  parseTimeToMinutes,
} from './planner/ItineraryTimeline';
import { ItineraryEventModal } from './planner/ItineraryEventModal';
import { PremiumWizardForm, FieldConfig } from './planner/WizardForms';
import {
  useTripReminders,
  useCreateBudgetReminder,
} from '../../hooks/useReminders';
import { useResponsive } from '../../hooks/useResponsive';
import {
  useTravelPlan,
  usePlanMutations,
  useUrgentChecklistItems,
  useUpcomingFlights,
  useExpiringDocuments,
  useValidateTripActivation,
} from '../../hooks/useTravelPlan';
import {
  useBusinessDetail,
  useBusinessServices,
  useTravelerBookings,
} from '../../hooks/useLocal';
import { BookingRequestModal } from '../local/BookingRequestModal';
import { useTheme } from '../../providers/ThemeProvider';
import { tripsApi } from '../../services/api';
import { Theme } from '../../theme';
import {
  IContact,
  IItineraryActivity,
  ITravelPlan,
} from '../../types/travelPlan.types';
import { haptics } from '../../utils/haptics';
import AppIcon from '../common/AppIcon';
import GlobalLoader from '../common/GlobalLoader';
import { Typography, Badge, Card, IconButton, Button } from '../ui';
import { EmptyState } from '../ui/EmptyState';
import { InteractiveWrapper } from '../ui/InteractiveWrapper';
import { useAds } from '../../hooks/useAds';
import { TravelAffiliateCard } from '../ads/TravelAffiliateCard';

// ─── Tabs Definition ─────────────────────────────────────────────
const TABS: TabItem[] = [
  { id: 'Overview', label: 'Summary', icon: 'layout-dashboard' },
  { id: 'Itinerary', label: 'Itinerary', icon: 'calendar-days' },
  { id: 'Bookings', label: 'Bookings', icon: 'ticket' },
  { id: 'Packing', label: 'Packing & Tasks', icon: 'check-square' },
  { id: 'Documents', label: 'Docs', icon: 'file-text' },
  { id: 'Contacts', label: 'Contacts', icon: 'phone' },
];

interface WizardConfig {
  title: string;
  icon: string;
  iconColor: string;
  fields: FieldConfig[];
  onSave: (values: Record<string, string>) => void;
  initialValues?: Record<string, string>;
}

const BOOKING_CHOOSER_OPTIONS: Array<{
  id: string;
  label: string;
  subtitle: string;
  icon: string;
  accent: string;
  kind: 'flight' | 'hotel' | 'transport';
  transportType?: string;
}> = [
  {
    id: 'flight',
    label: 'Flight',
    subtitle: 'Boarding pass & gate',
    icon: 'plane-takeoff',
    accent: '#0284C7',
    kind: 'flight',
  },
  {
    id: 'hotel',
    label: 'Hotel / Stay',
    subtitle: 'Hotel, hostel or villa',
    icon: 'bed-double',
    accent: '#D97706',
    kind: 'hotel',
  },
  {
    id: 'train',
    label: 'Train',
    subtitle: 'Rail ticket & PNR',
    icon: 'train-front',
    accent: '#0F766E',
    kind: 'transport',
    transportType: 'train',
  },
  {
    id: 'bus',
    label: 'Bus',
    subtitle: 'Coach or shuttle pass',
    icon: 'bus',
    accent: '#4F46E5',
    kind: 'transport',
    transportType: 'bus',
  },
  {
    id: 'cab',
    label: 'Cab / Taxi',
    subtitle: 'Pickup & ride transfer',
    icon: 'car-taxi-front',
    accent: '#D97706',
    kind: 'transport',
    transportType: 'cab',
  },
  {
    id: 'ferry',
    label: 'Ferry',
    subtitle: 'Boat or sea crossing',
    icon: 'ship',
    accent: '#0284C7',
    kind: 'transport',
    transportType: 'ferry',
  },
  {
    id: 'car-rental',
    label: 'Car Rental',
    subtitle: 'Rental vehicle pass',
    icon: 'key-round',
    accent: '#059669',
    kind: 'transport',
    transportType: 'car-rental',
  },
  {
    id: 'other',
    label: 'Other Travel',
    subtitle: 'Metro or custom pass',
    icon: 'compass',
    accent: '#475569',
    kind: 'transport',
    transportType: 'other',
  },
];

// ─── Contact Helpers ──────────────────────────────────────────────
function getContactColor(type: string, theme: Theme): string {
  const map: Record<string, string> = {
    emergency: '#EF4444',
    insurance: '#06B6D4',
    hotel: '#F59E0B',
    embassy: '#8B5CF6',
    localEmergency: '#10B981',
  };
  return map[type] || theme.colors.textSecondary;
}

function getContactIcon(type: string): string {
  const map: Record<string, string> = {
    emergency: 'circle-alert',
    insurance: 'shield',
    hotel: 'home',
    embassy: 'flag',
    localEmergency: 'phone',
  };
  return map[type] || 'user';
}

function getContactTypeLabel(type: string): string {
  const map: Record<string, string> = {
    emergency: 'Emergency',
    insurance: 'Insurance',
    hotel: 'Hotel',
    embassy: 'Embassy',
    localEmergency: 'Local Emergency',
  };
  return map[type] || type;
}

function getCategoryConfig(category: string): { color: string; icon: string } {
  const map: Record<string, { color: string; icon: string }> = {
    Clothing: { color: '#06B6D4', icon: 'shirt' },
    Toiletries: { color: '#06B6D4', icon: 'sparkles' },
    Electronics: { color: '#8B5CF6', icon: 'smartphone' },
    Documents: { color: '#F59E0B', icon: 'file-text' },
    Health: { color: '#10B981', icon: 'heart-pulse' },
    'Health & Safety': { color: '#10B981', icon: 'heart-pulse' },
    General: { color: '#64748B', icon: 'package' },
    'Luxury Extras': { color: '#EC4899', icon: 'gem' },
    'Backpacking Gear': { color: '#F97316', icon: 'compass' },
    'Business Essentials': { color: '#6366F1', icon: 'briefcase' },
  };
  return map[category] || { color: '#64748B', icon: 'package' };
}

// ─── Premium Compact Section Header ──────────────────────────────
function SectionHeader({
  title,
  icon,
  iconColor,
  count,
  action,
}: {
  title: string;
  icon: string;
  iconColor: string;
  count?: number;
  action?: { label: string; onPress: () => void; icon?: string };
}) {
  const theme = useTheme();

  return (
    <View style={headerStyles(theme).container}>
      <View style={headerStyles(theme).left}>
        <View
          style={[
            headerStyles(theme).iconBox,
            {
              backgroundColor: `${iconColor}14`,
              borderColor: `${iconColor}24`,
            },
          ]}
        >
          <AppIcon name={icon as any} size={14} color={iconColor} />
        </View>
        <Text
          style={[
            headerStyles(theme).title,
            { color: theme.colors.textPrimary },
          ]}
        >
          {title}
        </Text>
        {count !== undefined && (
          <View
            style={[
              headerStyles(theme).countPill,
              { backgroundColor: `${iconColor}12` },
            ]}
          >
            <Text style={[headerStyles(theme).countText, { color: iconColor }]}>
              {count}
            </Text>
          </View>
        )}
      </View>
      {action && (
        <Pressable
          onPress={() => {
            haptics.light();
            action.onPress();
          }}
          style={({ pressed }) => [
            headerStyles(theme).actionBtn,
            {
              borderColor: `${iconColor}30`,
              backgroundColor: `${iconColor}10`,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppIcon
            name={(action.icon || 'plus') as any}
            size={12}
            color={iconColor}
          />
          <Text style={[headerStyles(theme).actionLabel, { color: iconColor }]}>
            {action.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

// ─── Booking Section Wrapper ─────────────────────────────────────
function BookingSection({
  title,
  icon,
  color,
  count,
  onAdd,
  children,
}: {
  title: string;
  icon: string;
  color: string;
  count: number;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 10 }}>
      <SectionHeader
        title={title}
        icon={icon}
        iconColor={color}
        count={count}
        action={{ label: 'Add', onPress: onAdd }}
      />
      {children}
    </View>
  );
}

// ─── Compact Notion-Style Contact Card ───────────────────────────
function ContactCard({
  contact,
  onEdit,
  onDelete,
  onSetPrimary,
  showSetPrimary,
}: {
  contact: IContact;
  onEdit: () => void;
  onDelete: () => void;
  onSetPrimary: () => void;
  showSetPrimary: boolean;
}) {
  const theme = useTheme();
  const color = getContactColor(contact.type, theme);

  const handleCall = () => {
    if (contact.phone && contact.phone !== 'Not provided') {
      Linking.openURL(`tel:${contact.phone}`).catch(() => {});
    }
  };

  const handleEmail = () => {
    if (contact.email) {
      Linking.openURL(`mailto:${contact.email}`).catch(() => {});
    }
  };

  return (
    <Animated.View
      entering={FadeInDown.springify().damping(20)}
      layout={LinearTransition.springify()}
    >
      <View
        style={[
          contactStyles(theme).card,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            borderLeftWidth: 3,
            borderLeftColor: color,
          },
        ]}
      >
        <View style={contactStyles(theme).mainRow}>
          {/* Avatar Icon */}
          <View
            style={[
              contactStyles(theme).avatar,
              { backgroundColor: `${color}14`, borderColor: `${color}28` },
            ]}
          >
            <AppIcon
              name={getContactIcon(contact.type) as any}
              size={15}
              color={color}
            />
          </View>

          {/* Contact Details */}
          <View style={contactStyles(theme).infoCol}>
            <View style={contactStyles(theme).nameRow}>
              <Text
                style={[
                  contactStyles(theme).nameText,
                  { color: theme.colors.textPrimary },
                ]}
                numberOfLines={1}
              >
                {contact.name}
              </Text>
              {contact.isPrimary && (
                <View style={contactStyles(theme).primaryPill}>
                  <Text style={contactStyles(theme).primaryText}>PRIMARY</Text>
                </View>
              )}
            </View>

            <View style={contactStyles(theme).typeRow}>
              <Text style={[contactStyles(theme).typeText, { color }]}>
                {getContactTypeLabel(contact.type).toUpperCase()}
              </Text>
              {contact.relation ? (
                <Text
                  style={[
                    contactStyles(theme).relationText,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  · {contact.relation}
                </Text>
              ) : null}
              {contact.provider ? (
                <Text
                  style={[
                    contactStyles(theme).relationText,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  · {contact.provider}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Micro Actions */}
          <View style={contactStyles(theme).actionGroup}>
            {showSetPrimary && (
              <Pressable
                onPress={() => {
                  haptics.light();
                  onSetPrimary();
                }}
                style={contactStyles(theme).iconBtn}
                hitSlop={6}
              >
                <AppIcon
                  name="star"
                  size={13}
                  color={theme.colors.textTertiary}
                />
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                haptics.light();
                onEdit();
              }}
              style={contactStyles(theme).iconBtn}
              hitSlop={6}
            >
              <AppIcon
                name="edit-2"
                size={13}
                color={theme.colors.textSecondary}
              />
            </Pressable>
            <Pressable
              onPress={() => {
                haptics.light();
                onDelete();
              }}
              style={contactStyles(theme).iconBtn}
              hitSlop={6}
            >
              <AppIcon name="trash-2" size={13} color={theme.colors.danger} />
            </Pressable>
          </View>
        </View>

        {/* Contact Links Strip */}
        {(contact.phone ||
          contact.email ||
          contact.address ||
          contact.policyNo) && (
          <View
            style={[
              contactStyles(theme).detailsStrip,
              {
                borderTopColor: theme.isDark
                  ? 'rgba(255, 255, 255, 0.05)'
                  : 'rgba(0, 0, 0, 0.04)',
              },
            ]}
          >
            {!!contact.phone && contact.phone !== 'Not provided' && (
              <Pressable
                onPress={handleCall}
                style={contactStyles(theme).linkPill}
              >
                <AppIcon
                  name="phone"
                  size={11}
                  color={theme.colors.textSecondary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {contact.phone}
                </Text>
              </Pressable>
            )}

            {!!contact.email && (
              <Pressable
                onPress={handleEmail}
                style={contactStyles(theme).linkPill}
              >
                <AppIcon
                  name="mail"
                  size={11}
                  color={theme.colors.textSecondary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textSecondary },
                  ]}
                >
                  {contact.email}
                </Text>
              </Pressable>
            )}

            {!!contact.policyNo && (
              <View style={contactStyles(theme).linkPill}>
                <AppIcon
                  name="file-text"
                  size={11}
                  color={theme.colors.textTertiary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textTertiary },
                  ]}
                >
                  Policy: {contact.policyNo}
                </Text>
              </View>
            )}

            {!!contact.address && (
              <View style={contactStyles(theme).linkPill}>
                <AppIcon
                  name="map-pin"
                  size={11}
                  color={theme.colors.textTertiary}
                />
                <Text
                  style={[
                    contactStyles(theme).linkText,
                    { color: theme.colors.textTertiary },
                  ]}
                  numberOfLines={1}
                >
                  {contact.address}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

// ─── Main Component Props ────────────────────────────────────────
interface PlannerTabProps {
  tripId: string;
  showHero?: boolean;
  initialTab?: string;
  scrollEnabled?: boolean;
  hideSideColumn?: boolean;
}

export default function PlannerTab({
  tripId,
  showHero = false,
  initialTab = 'Itinerary',
  scrollEnabled = false,
  hideSideColumn = false,
}: PlannerTabProps) {
  const theme = useTheme();
  const { isDesktop, isTablet } = useResponsive();
  const { isAdFree } = useAds();

  // ─── Data Queries ──────────────────────────────────────────────
  const { data: tripRes } = useQuery({
    queryKey: ['trip', tripId],
    queryFn: () => tripsApi.getTrip(tripId),
  });
  const trip = (tripRes?.data as any)?.trip || (tripRes?.data as any);

  const { data: plan, isLoading, refetch } = useTravelPlan(tripId);
  const budgetCurrency = plan?.budgetOverview?.currency;
  const analysis = useQuery({
    queryKey: [
      ...queryKeys.trips.detail(tripId),
      'plan',
      'budget-analysis',
      budgetCurrency,
    ],
    enabled: Boolean(tripId && budgetCurrency),
    queryFn: async () =>
      readBudget(
        (await tripsApi.getBudgetAnalysis(tripId)).data,
        budgetCurrency!,
      ),
    retry: false,
  });
  const liveBudget =
    analysis.isError || analysis.isPlaceholderData ? undefined : analysis.data;
  const { data: tripReminders = [], isLoading: isLoadingReminders } =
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

  const { data: urgentChecklist = [] } = useUrgentChecklistItems(tripId);
  const { data: upcomingFlights = [] } = useUpcomingFlights(tripId);
  const { data: expiringDocs = [] } = useExpiringDocuments(tripId);

  const { mutate: createBudgetReminder } = useCreateBudgetReminder();

  const [activeTab, setActiveTab] = useState(initialTab);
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
    eventIndex?: number;
    initialEvent?: IItineraryActivity | null;
  }>({ visible: false, dayIndex: 0 });
  const [partnerBookingTarget, setPartnerBookingTarget] = useState<{
    businessId: string;
    serviceId?: string;
    businessName?: string;
    category?: string;
    checkIn?: string;
    checkOut?: string;
  } | null>(null);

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
    if (plan?.notes !== undefined) setNotesText(plan.notes);
  }, [plan?.notes]);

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

  const budget = plan?.budgetOverview || {
    total: 0,
    spent: 0,
    currency: 'INR',
    flights: 0,
    accommodation: 0,
    transport: 0,
    food: 0,
    activities: 0,
    shopping: 0,
    miscellaneous: 0,
  };

  const contacts = plan?.importantContacts || [];
  const documents = plan?.documents || [];
  const flights = plan?.flightDetails || [];
  const hotels = plan?.accommodationDetails || [];
  const transports = plan?.transportDetails || [];
  const itinerary = plan?.itinerary || [];

  const { data: rawBookings = [] } = useTravelerBookings();
  const tripVendorBookings = useMemo(() => {
    const arr = Array.isArray(rawBookings) ? rawBookings : [];
    return arr.filter(
      (b: any) =>
        b?.tripId === tripId ||
        b?.reservation?.tripId === tripId ||
        (trip?.title && b?.notes?.includes(trip.title)),
    );
  }, [rawBookings, tripId, trip?.title]);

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
            const payload = {
              day: item?.day || `Day ${(plan?.itinerary?.length || 0) + 1}`,
              date: v.date || '',
              destination: v.destination || '',
              transport: v.transport || '',
              accommodation: v.accommodation || '',
              notes: v.notes?.trim() || '',
              ...(Array.isArray(item?.activities)
                ? { activities: item.activities }
                : {}),
            };

            if (isEdit) {
              updateItineraryDay(
                { dayId: item._id, data: payload },
                { onSuccess: () => setWizardConfig(null) },
              );
            } else {
              addItineraryDay(payload, {
                onSuccess: () => setWizardConfig(null),
              });
            }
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
            updateBudget({
              total: parseFloat(v.total) || 0,
              spent: budget.spent || 0,
              currency: budget.currency || 'INR',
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

  // ─── Loading & Error States ────────────────────────────────────
  if (isLoading) {
    return (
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
    );
  }

  if (!plan) {
    return (
      <View style={layoutStyles(theme).centerContainer}>
        <EmptyState
          icon="alert-circle"
          title="Workspace Unavailable"
          description="Failed to load your travel plan."
          actionLabel="Try Again"
          onAction={() => refetch()}
        />
      </View>
    );
  }

  // ─── SUBVIEWS ──────────────────────────────────────────────────

  // 1. OVERVIEW VIEW
  const renderOverview = () => (
    <Animated.View entering={FadeIn} style={{ gap: 16 }}>
      {/* Launch Banner if pending */}
      {plan?.tripStatus !== 'active' && plan?.tripStatus !== 'completed' && (
        <View
          style={[
            layoutStyles(theme).launchBanner,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              flex: 1,
            }}
          >
            <View
              style={[
                layoutStyles(theme).launchIcon,
                { backgroundColor: theme.colors.accent },
              ]}
            >
              <AppIcon name="zap" size={16} color={theme.colors.accentOn} />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  layoutStyles(theme).launchTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Ready to take off?
              </Text>
              <Text
                style={[
                  layoutStyles(theme).launchSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Activate your travel plan to unlock live tracking
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => setShowActivationModal(true)}
            style={[
              layoutStyles(theme).launchBtn,
              { backgroundColor: theme.colors.accent },
            ]}
          >
            <Text
              style={[
                layoutStyles(theme).launchBtnText,
                { color: theme.colors.accentOn },
              ]}
            >
              Activate Trip
            </Text>
          </Pressable>
        </View>
      )}

      {plan?.tripStatus === 'active' && (
        <View
          style={[
            layoutStyles(theme).launchBanner,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              flex: 1,
            }}
          >
            <View
              style={[
                layoutStyles(theme).launchIcon,
                { backgroundColor: theme.colors.success },
              ]}
            >
              <AppIcon name="check-circle" size={16} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  layoutStyles(theme).launchTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Trip in Progress
              </Text>
              <Text
                style={[
                  layoutStyles(theme).launchSub,
                  { color: theme.colors.textSecondary },
                ]}
              >
                Wrap up itinerary, final settlements, and mark trip completed.
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => setShowCompleteModal(true)}
            style={[
              layoutStyles(theme).launchBtn,
              { backgroundColor: theme.colors.success },
            ]}
          >
            <Text
              style={[layoutStyles(theme).launchBtnText, { color: '#FFFFFF' }]}
            >
              Complete Trip
            </Text>
          </Pressable>
        </View>
      )}

      {(urgentChecklist.length > 0 ||
        upcomingFlights.length > 0 ||
        expiringDocs.length > 0) && (
        <Card variant="outlined" padding={14} style={{ gap: 8 }}>
          <SectionHeader
            title="Pre-Departure Signals"
            icon="alert-triangle"
            iconColor={theme.colors.warning}
          />
          {urgentChecklist.length > 0 && (
            <Pressable
              onPress={() => setActiveTab('Packing')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Badge
                label={`${urgentChecklist.length} urgent`}
                variant="danger"
              />
              <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                High-priority tasks due within 3 days
              </Text>
            </Pressable>
          )}
          {upcomingFlights.length > 0 && (
            <Pressable
              onPress={() => setActiveTab('Bookings')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Badge
                label={`${upcomingFlights.length} upcoming`}
                variant="info"
              />
              <Text
                style={{ fontSize: 13, color: theme.colors.textSecondary }}
                numberOfLines={1}
              >
                Next: {upcomingFlights[0]?.airline || 'Flight'}{' '}
                {upcomingFlights[0]?.flightNo || ''}
              </Text>
            </Pressable>
          )}
          {expiringDocs.length > 0 && (
            <Pressable
              onPress={() => setActiveTab('Documents')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Badge
                label={`${expiringDocs.length} expiring`}
                variant="warning"
              />
              <Text style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                Documents expiring within 30 days
              </Text>
            </Pressable>
          )}
        </Card>
      )}

      {/* KPI Progress Strip */}
      <PlannerProgressCard
        planningProgress={plan.planningProgress?.overall || 0}
        bookingsCount={bookingsCount}
        bookingsTotal={4}
        packingProgress={packProgress}
        tasksCompleted={checkDone}
        tasksTotal={checkItems.length}
      />

      {/* Budget Card */}
      <BudgetSummaryCard
        total={liveBudget?.totalBudget ?? budget.total}
        spent={liveBudget?.totalSpent ?? null}
        currency={budget.currency}
        onEdit={() => openWizard('budget')}
        onSetReminder={() => {
          createBudgetReminder(
            { category: 'Overall', spentPercent: 80, month: new Date() },
            {
              onSuccess: () => appAlert('Success', 'Budget reminder active'),
              onError: (err: any) =>
                appAlert('Error', err.message || 'Failed to set reminder'),
            },
          );
        }}
        breakdown={[
          {
            label: 'Flights',
            value: budget.flights,
            icon: 'send',
            color: theme.colors.info,
          },
          {
            label: 'Hotels',
            value: budget.accommodation,
            icon: 'hotel',
            color: theme.colors.warning,
          },
          {
            label: 'Transport',
            value: budget.transport,
            icon: 'truck',
            color: theme.colors.success,
          },
          {
            label: 'Food',
            value: budget.food,
            icon: 'utensils',
            color: theme.colors.warning,
          },
          {
            label: 'Activities',
            value: budget.activities,
            icon: 'zap',
            color: theme.colors.accent,
          },
          {
            label: 'Shopping',
            value: budget.shopping,
            icon: 'shopping-bag',
            color: theme.colors.danger,
          },
        ]}
      />

      {/* Quick Scratchpad Notes */}
      <View style={{ gap: 10 }}>
        <SectionHeader
          title="Trip Notepad"
          icon="file-text"
          iconColor={theme.colors.accent}
        />
        <View
          style={[
            layoutStyles(theme).notepadCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.08)'
                : 'rgba(0, 0, 0, 0.06)',
            },
          ]}
        >
          <TextInput
            style={[
              layoutStyles(theme).notesInput,
              {
                color: theme.colors.textPrimary,
                fontFamily: theme.typography.fontFamily.sans,
              },
            ]}
            multiline
            placeholder="Jot down quick thoughts, flight gate info, places to visit, or group notes..."
            placeholderTextColor={theme.colors.textTertiary}
            value={notesText}
            onChangeText={setNotesText}
            onBlur={() => updatePlan({ notes: notesText })}
          />
          <View style={layoutStyles(theme).notesFooter}>
            <Text
              style={[
                layoutStyles(theme).notesAutoSave,
                { color: theme.colors.textTertiary },
              ]}
            >
              Changes auto-save on blur
            </Text>
          </View>
        </View>
      </View>

      {/* Reminders Stream */}
      <View style={{ gap: 10 }}>
        <SectionHeader
          title="Trip Reminders"
          icon="bell"
          iconColor={theme.colors.warning}
        />
        {isLoadingReminders ? (
          <GlobalLoader
            variant="inline"
            size="small"
            color={theme.colors.warning}
          />
        ) : tripReminders.length === 0 ? (
          <View
            style={[
              layoutStyles(theme).emptyReminders,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.isDark
                  ? 'rgba(255, 255, 255, 0.06)'
                  : 'rgba(0, 0, 0, 0.05)',
              },
            ]}
          >
            <AppIcon name="bell" size={16} color={theme.colors.textTertiary} />
            <Text
              style={[
                layoutStyles(theme).emptyRemindersText,
                { color: theme.colors.textTertiary },
              ]}
            >
              No active alerts. Add tasks with due dates or set budget warnings.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {tripReminders.map((reminder: any) => (
              <View
                key={reminder._id}
                style={[
                  layoutStyles(theme).reminderRow,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.06)'
                      : 'rgba(0, 0, 0, 0.05)',
                  },
                ]}
              >
                <AppIcon name="bell" size={14} color={theme.colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      layoutStyles(theme).reminderTitle,
                      { color: theme.colors.textPrimary },
                    ]}
                  >
                    {reminder.title}
                  </Text>
                  {reminder.message ? (
                    <Text
                      style={[
                        layoutStyles(theme).reminderMsg,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      {reminder.message}
                    </Text>
                  ) : null}
                </View>
                {reminder.status === 'active' && (
                  <View style={layoutStyles(theme).activeBadge}>
                    <Text style={layoutStyles(theme).activeBadgeText}>
                      ACTIVE
                    </Text>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
      </View>
    </Animated.View>
  );

  // 2. ITINERARY VIEW
  const renderItinerary = () => (
    <Animated.View entering={FadeIn} style={{ gap: 14 }}>
      {/* Top Header Bar */}
      <View style={layoutStyles(theme).itineraryHeaderBar}>
        <View style={layoutStyles(theme).itineraryTitleRow}>
          <AppIcon name="calendar" size={16} color={theme.colors.accent} />
          <Text
            style={[
              layoutStyles(theme).itineraryTitle,
              { color: theme.colors.textPrimary },
            ]}
          >
            Trip Timeline
          </Text>
          {itinerary.length > 0 && (
            <View
              style={[
                layoutStyles(theme).dayCountPill,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  layoutStyles(theme).dayCountText,
                  { color: theme.colors.accent },
                ]}
              >
                {itinerary.length} {itinerary.length === 1 ? 'DAY' : 'DAYS'}
              </Text>
            </View>
          )}
        </View>

        {/* Action Buttons */}
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              haptics.light();
              generateItinerary();
            }}
            style={({ pressed }) => [
              layoutStyles(theme).aiPlanBtn,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceElevated,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <AppIcon name="sparkles" size={11} color={theme.colors.accent} />
            <Text
              style={[
                layoutStyles(theme).aiPlanText,
                { color: theme.colors.accent },
              ]}
            >
              AI Plan
            </Text>
          </Pressable>

          <Pressable
            onPress={() => openWizard('day')}
            style={({ pressed }) => [
              layoutStyles(theme).addDayBtn,
              {
                backgroundColor: theme.colors.accent,
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <AppIcon name="plus" size={12} color={theme.colors.accentOn} />
            <Text
              style={[
                layoutStyles(theme).addDayBtnText,
                { color: theme.colors.accentOn },
              ]}
            >
              Add Day
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Feed Timeline */}
      <ItineraryTimeline
        days={itinerary}
        vendorBookings={tripVendorBookings}
        currency={trip?.currency || plan?.budgetOverview?.currency || 'INR'}
        onEdit={(index: number) => {
          const day = itinerary[index];
          if (day) openWizard('day', day);
        }}
        onDelete={(index: number) => {
          const day = itinerary[index];
          if (day?._id) deleteItineraryDay(day._id);
        }}
        onAddDay={() => openWizard('day')}
        onAddEvent={(dayIndex: number) => {
          setEventModalState({
            visible: true,
            dayIndex,
            initialEvent: null,
          });
        }}
        onEditEvent={(
          dayIndex: number,
          eventIndex: number,
          event: IItineraryActivity,
        ) => {
          setEventModalState({
            visible: true,
            dayIndex,
            eventIndex,
            initialEvent: event,
          });
        }}
        onDeleteEvent={(dayIndex: number, eventIndex: number) => {
          const day = itinerary[dayIndex];
          if (!day?._id) return;
          const current = Array.isArray(day.activities) ? day.activities : [];
          const next = current.filter((_, i) => i !== eventIndex);
          updateItineraryDay({
            dayId: day._id,
            data: { activities: next },
          });
        }}
        onBookPartnerStop={(event, day) => {
          const bId = event.vendorRef?.businessId;
          if (!bId) return;
          const dayDate = day?.date ? new Date(day.date) : new Date();
          const checkInIso = Number.isNaN(dayDate.getTime())
            ? new Date().toISOString()
            : dayDate.toISOString();
          const nextDayDate = new Date(
            new Date(checkInIso).getTime() + 24 * 60 * 60 * 1000,
          );
          setPartnerBookingTarget({
            businessId: bId,
            serviceId: event.vendorRef?.serviceId,
            businessName:
              event.vendorRef?.businessNameSnapshot || event.activity,
            category:
              event.category === 'stay'
                ? 'stay'
                : event.category === 'transit'
                  ? 'transport'
                  : 'activity',
            checkIn: checkInIso,
            checkOut: nextDayDate.toISOString(),
          });
        }}
      />

      {/* Contextual Tours & Activities Card for Free Users */}
      {!isAdFree && (
        <View style={{ marginTop: 16, width: '100%' }}>
          <TravelAffiliateCard
            destination={trip?.title || trip?.destination}
            type="activity"
            customTitle={`Top Experiences & Day Tours in ${trip?.title || 'Destination'}`}
            customSubtitle="Skip ticket queues with top-rated guided tours and activities"
          />
        </View>
      )}
    </Animated.View>
  );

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

  const renderBookings = () => {
    const totalBookingsCount =
      tripVendorBookings.length +
      flights.length +
      hotels.length +
      transports.length;

    const availableFilters: Array<{
      id: 'all' | 'passes' | 'flights' | 'hotels' | 'transport';
      label: string;
      count: number;
      icon: string;
    }> = [
      { id: 'all', label: 'All', count: totalBookingsCount, icon: 'layers' },
    ];
    if (tripVendorBookings.length > 0) {
      availableFilters.push({
        id: 'passes',
        label: 'Passes',
        count: tripVendorBookings.length,
        icon: 'ticket',
      });
    }
    if (flights.length > 0) {
      availableFilters.push({
        id: 'flights',
        label: 'Flights',
        count: flights.length,
        icon: 'plane-takeoff',
      });
    }
    if (hotels.length > 0) {
      availableFilters.push({
        id: 'hotels',
        label: 'Stays',
        count: hotels.length,
        icon: 'bed-double',
      });
    }
    if (transports.length > 0) {
      availableFilters.push({
        id: 'transport',
        label: 'Travel',
        count: transports.length,
        icon: 'train-front',
      });
    }

    const activeFilter = availableFilters.some(f => f.id === bookingFilter)
      ? bookingFilter
      : 'all';

    const showVendorPasses =
      tripVendorBookings.length > 0 &&
      (activeFilter === 'all' || activeFilter === 'passes');
    const showFlights =
      flights.length > 0 &&
      (activeFilter === 'all' || activeFilter === 'flights');
    const showHotels =
      hotels.length > 0 &&
      (activeFilter === 'all' || activeFilter === 'hotels');
    const showTransports =
      transports.length > 0 &&
      (activeFilter === 'all' || activeFilter === 'transport');

    return (
      <Animated.View entering={FadeIn} style={{ gap: 18 }}>
        {/* Bookings Quick Summary & Unified Add Strip */}
        <View
          style={{
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            borderWidth: 1,
            borderRadius: 18,
            padding: 14,
            gap: 12,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: '800',
                  color: theme.colors.textPrimary,
                }}
              >
                Bookings & Tickets
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: theme.colors.textSecondary,
                  marginTop: 2,
                }}
              >
                {totalBookingsCount === 0
                  ? 'Keep boarding passes, stays & travel tickets here'
                  : `${totalBookingsCount} ${totalBookingsCount === 1 ? 'ticket' : 'tickets'} saved`}
              </Text>
            </View>

            <Pressable
              onPress={() => {
                haptics.light();
                setBookingChooserVisible(true);
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 13,
                paddingVertical: 8,
                borderRadius: 10,
                backgroundColor: theme.colors.accent,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <AppIcon name="plus" size={14} color={theme.colors.accentOn} />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: theme.colors.accentOn,
                }}
              >
                Add Booking
              </Text>
            </Pressable>
          </View>

          {availableFilters.length > 2 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {availableFilters.map(f => {
                const selected = activeFilter === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => {
                      haptics.light();
                      setBookingFilter(f.id);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 999,
                      backgroundColor: selected
                        ? theme.colors.accent
                        : theme.colors.surface,
                      borderWidth: 1,
                      borderColor: selected
                        ? theme.colors.accent
                        : theme.colors.border,
                    }}
                  >
                    <AppIcon
                      name={f.icon as any}
                      size={12}
                      color={
                        selected
                          ? theme.colors.accentOn
                          : theme.colors.textSecondary
                      }
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: selected
                          ? theme.colors.accentOn
                          : theme.colors.textPrimary,
                      }}
                    >
                      {f.label} ({f.count})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
        </View>

        {/* Unified Empty State when NO bookings exist */}
        {totalBookingsCount === 0 ? (
          <View
            style={{
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderRadius: 18,
              padding: 20,
              alignItems: 'center',
              gap: 14,
            }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppIcon name="ticket" size={22} color={theme.colors.accent} />
            </View>
            <View style={{ alignItems: 'center', gap: 4 }}>
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: '800',
                  color: theme.colors.textPrimary,
                }}
              >
                No Bookings or Tickets Yet
              </Text>
              <Text
                style={{
                  fontSize: 12.5,
                  color: theme.colors.textSecondary,
                  textAlign: 'center',
                  lineHeight: 18,
                }}
              >
                Add only what you need — flights, hotel stays, trains, buses,
                cabs, or ferries.
              </Text>
            </View>

            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {BOOKING_CHOOSER_OPTIONS.slice(0, 6).map(opt => (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    haptics.light();
                    handleSelectBookingOption(opt);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 11,
                    paddingVertical: 7,
                    borderRadius: 999,
                    backgroundColor: theme.colors.surfaceElevated,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    opacity: pressed ? 0.78 : 1,
                  })}
                >
                  <AppIcon
                    name={opt.icon as any}
                    size={13}
                    color={opt.accent}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* ── Trip Bookings & Passes ── */}
        {showVendorPasses && (
          <BookingSection
            title="Digital Keycards & Stays"
            icon="ticket"
            color="#8B5CF6"
            count={tripVendorBookings.length}
            onAdd={() => router.push('/(app)/bookings')}
          >
            <View style={{ gap: 10 }}>
              {tripVendorBookings.map((b: any, i: number) => {
                const statusStr = (b.status || 'CONFIRMED').toUpperCase();
                const isAccepted =
                  statusStr === 'ACCEPTED' || statusStr === 'CONFIRMED';
                const isCompleted = statusStr === 'COMPLETED';
                const isPending =
                  statusStr === 'PENDING' || statusStr === 'REQUESTED';
                const isDeclined =
                  statusStr === 'DECLINED' || statusStr === 'REJECTED';
                const isCancelled = statusStr === 'CANCELLED';

                const statusColor =
                  isAccepted || isCompleted
                    ? '#10B981'
                    : isPending
                      ? '#F59E0B'
                      : '#EF4444';
                const statusBg =
                  isAccepted || isCompleted
                    ? 'rgba(16, 185, 129, 0.12)'
                    : isPending
                      ? 'rgba(245, 158, 11, 0.12)'
                      : 'rgba(239, 68, 68, 0.12)';

                const actionLabel = isCompleted
                  ? 'View Receipt →'
                  : isAccepted
                    ? 'View Pass →'
                    : isPending
                      ? 'Review Request →'
                      : 'View Details →';

                const actionColor = isAccepted
                  ? '#8B5CF6'
                  : isCompleted
                    ? '#10B981'
                    : isPending
                      ? '#F59E0B'
                      : '#EF4444';

                const reason = b.rejectionReason || b.reason;

                return (
                  <Animated.View
                    entering={FadeInDown.delay(i * 30)}
                    key={b.id || i}
                  >
                    <Card
                      variant="outlined"
                      padding={14}
                      style={{
                        borderRadius: 16,
                        borderColor: theme.colors.border,
                      }}
                      onPress={() => {
                        haptics.light();
                        router.push(`/(app)/bookings/${b.id}`);
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 8,
                        }}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 10,
                            flex: 1,
                          }}
                        >
                          <View
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              backgroundColor:
                                isDeclined || isCancelled
                                  ? 'rgba(239, 68, 68, 0.12)'
                                  : 'rgba(139, 92, 246, 0.12)',
                              justifyContent: 'center',
                              alignItems: 'center',
                            }}
                          >
                            <AppIcon
                              name={
                                isDeclined || isCancelled
                                  ? 'slash'
                                  : isCompleted
                                    ? 'award'
                                    : 'key'
                              }
                              size={16}
                              color={
                                isDeclined || isCancelled
                                  ? '#EF4444'
                                  : isCompleted
                                    ? '#10B981'
                                    : '#8B5CF6'
                              }
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={{
                                fontSize: 15,
                                fontWeight: '700',
                                color: theme.colors.textPrimary,
                              }}
                              numberOfLines={1}
                            >
                              {b.businessName ||
                                b.serviceName ||
                                'Stay & Experience'}
                            </Text>
                            <Text
                              style={{
                                fontSize: 12,
                                color: theme.colors.textTertiary,
                                marginTop: 1,
                              }}
                            >
                              {b.bookingDate
                                ? `Date: ${b.bookingDate}`
                                : 'Confirmed Pass'}{' '}
                              · {b.guestCount || 2} Guests
                            </Text>
                          </View>
                        </View>

                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 8,
                            backgroundColor: statusBg,
                          }}
                        >
                          <View
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 3,
                              backgroundColor: statusColor,
                            }}
                          />
                          <Text
                            style={{
                              color: statusColor,
                              fontSize: 11,
                              fontWeight: '700',
                            }}
                          >
                            {statusStr}
                          </Text>
                        </View>
                      </View>

                      {(isDeclined || isCancelled) && (
                        <View
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 6,
                            borderRadius: 8,
                            backgroundColor: 'rgba(239, 68, 68, 0.08)',
                            marginBottom: 8,
                          }}
                        >
                          <Text
                            style={{
                              color: '#EF4444',
                              fontSize: 11,
                              fontWeight: '600',
                            }}
                            numberOfLines={2}
                          >
                            {isDeclined ? 'Declined: ' : 'Cancelled: '}
                            {reason || 'Accommodating dates unavailable'}
                          </Text>
                        </View>
                      )}

                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingTop: 8,
                          borderTopWidth: 1,
                          borderTopColor: theme.isDark
                            ? 'rgba(255,255,255,0.06)'
                            : 'rgba(0,0,0,0.05)',
                        }}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <AppIcon
                            name="lock"
                            size={12}
                            color={theme.colors.textSecondary}
                          />
                          <Text
                            style={{
                              color: theme.colors.textSecondary,
                              fontSize: 12,
                              fontWeight: '600',
                            }}
                          >
                            Ref:{' '}
                            {b.bookingReference ||
                              `#BK-${b.id?.slice(-4) || '8492'}`}
                          </Text>
                        </View>

                        <Text
                          style={{
                            color: actionColor,
                            fontSize: 12,
                            fontWeight: '700',
                          }}
                        >
                          {actionLabel}
                        </Text>
                      </View>
                    </Card>
                  </Animated.View>
                );
              })}
            </View>
          </BookingSection>
        )}

        {/* Flights Section (only shown when flights exist) */}
        {showFlights && (
          <BookingSection
            title="Flights & Air Travel"
            icon="plane-takeoff"
            color="#0284C7"
            count={flights.length}
            onAdd={() => openWizard('flight')}
          >
            <View style={{ gap: 12 }}>
              {flights.map((f: any, i: number) => (
                <Animated.View
                  entering={FadeInDown.delay(i * 30)}
                  key={f._id || i}
                >
                  <FlightCard
                    flight={f}
                    onEdit={() => openWizard('flight', f)}
                    onDelete={() => deleteFlight(f._id)}
                    onShowQr={setQrPassTarget}
                  />
                </Animated.View>
              ))}
            </View>
          </BookingSection>
        )}

        {/* Accommodations Section (only shown when stays exist) */}
        {showHotels && (
          <BookingSection
            title="Hotels & Stays"
            icon="bed-double"
            color="#D97706"
            count={hotels.length}
            onAdd={() => openWizard('hotel')}
          >
            <View style={{ gap: 12 }}>
              {hotels.map((h: any, i: number) => (
                <Animated.View
                  entering={FadeInDown.delay(i * 30)}
                  key={h._id || i}
                >
                  <HotelCard
                    hotel={h}
                    onEdit={() => openWizard('hotel', h)}
                    onDelete={() => deleteHotel(h._id)}
                    onShowQr={setQrPassTarget}
                  />
                </Animated.View>
              ))}
            </View>
          </BookingSection>
        )}

        {/* Transport Section (only shown when transit tickets exist) */}
        {showTransports && (
          <BookingSection
            title="Trains & Travel Passes"
            icon="train-front"
            color="#0F766E"
            count={transports.length}
            onAdd={() => setBookingChooserVisible(true)}
          >
            <View style={{ gap: 12 }}>
              {transports.map((t: any, i: number) => (
                <Animated.View
                  entering={FadeInDown.delay(i * 30)}
                  key={t._id || i}
                >
                  <TransportCard
                    transport={t}
                    onEdit={() => openWizard('transport', t)}
                    onDelete={() => deleteTransport(t._id)}
                    onShowQr={setQrPassTarget}
                  />
                </Animated.View>
              ))}
            </View>
          </BookingSection>
        )}
      </Animated.View>
    );
  };

  // 4. PACKING & TASKS VIEW
  const renderPacking = () => {
    const filteredCheckItems = checkItems.filter((entry: any) => {
      if (taskFilter === 'todo') return !entry.checked;
      if (taskFilter === 'done') return !!entry.checked;
      return true;
    });

    return (
      <Animated.View entering={FadeIn} style={{ gap: 18 }}>
        {/* Readiness 2-Column Summary */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View
            style={{
              flex: 1,
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderWidth: 1,
              borderRadius: 14,
              padding: 12,
              gap: 6,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: theme.colors.textSecondary,
              }}
            >
              TASKS
            </Text>
            <Text
              style={{
                fontSize: 18,
                fontWeight: '800',
                color: theme.colors.textPrimary,
              }}
            >
              {checkDone}/{checkItems.length}
            </Text>
            <View
              style={{
                height: 4,
                borderRadius: 2,
                backgroundColor: theme.colors.surface,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: '100%',
                  width: `${checkProgress}%` as any,
                  backgroundColor: theme.colors.accent,
                }}
              />
            </View>
          </View>

          <View
            style={{
              flex: 1,
              backgroundColor: theme.colors.card,
              borderColor: theme.colors.border,
              borderWidth: 1,
              borderRadius: 14,
              padding: 12,
              gap: 6,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: theme.colors.textSecondary,
              }}
            >
              PACKING
            </Text>
            <Text
              style={{
                fontSize: 18,
                fontWeight: '800',
                color: theme.colors.textPrimary,
              }}
            >
              {packDone}/{packTotal}
            </Text>
            <View
              style={{
                height: 4,
                borderRadius: 2,
                backgroundColor: theme.colors.surface,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  height: '100%',
                  width: `${packProgress}%` as any,
                  backgroundColor: theme.colors.positive,
                }}
              />
            </View>
          </View>
        </View>

        {/* To-Do Checklist */}
        <View style={{ gap: 10 }}>
          <SectionHeader
            title="Trip Checklist"
            icon="check-square"
            iconColor={theme.colors.accent}
            count={checkItems.length}
            action={{
              label: 'Add Task',
              onPress: () => openWizard('checklist'),
            }}
          />

          {checkItems.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { key: 'all', label: `All (${checkItems.length})` },
                  {
                    key: 'todo',
                    label: `To Do (${checkItems.length - checkDone})`,
                  },
                  { key: 'done', label: `Done (${checkDone})` },
                ] as const
              ).map(f => {
                const active = taskFilter === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => {
                      haptics.selection();
                      setTaskFilter(f.key);
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      borderWidth: 1,
                      backgroundColor: active
                        ? theme.colors.accent
                        : theme.colors.card,
                      borderColor: active
                        ? theme.colors.accent
                        : theme.colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active
                          ? theme.colors.accentOn
                          : theme.colors.textSecondary,
                      }}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {checkItems.length === 0 ? (
            <EmptyState
              icon="check-circle"
              title="Checklist Clear"
              description="Create tasks to stay prepared before your departure."
              actionLabel="Add First Task"
              onAction={() => openWizard('checklist')}
            />
          ) : (
            <View
              style={[
                taskStyles(theme).wrapper,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              {/* Header with Progress Bar */}
              <View
                style={[
                  taskStyles(theme).progressStrip,
                  {
                    borderBottomColor: theme.colors.border,
                  },
                ]}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={[
                      taskStyles(theme).progressLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {checkDone} of {checkItems.length} completed
                  </Text>
                  <View style={taskStyles(theme).progressPill}>
                    <Text style={taskStyles(theme).progressPillText}>
                      {checkProgress}%
                    </Text>
                  </View>
                </View>
                <View
                  style={[
                    taskStyles(theme).progressTrack,
                    {
                      backgroundColor: theme.colors.surface,
                    },
                  ]}
                >
                  <View
                    style={[
                      taskStyles(theme).progressFill,
                      {
                        backgroundColor: theme.colors.warning,
                        width: `${Math.max(checkProgress, 4)}%` as any,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Task Rows */}
              <View style={taskStyles(theme).list}>
                {filteredCheckItems.map((entry: any, index: number) => (
                  <Animated.View
                    entering={FadeInDown.delay(index * 20)}
                    key={entry._id || index}
                    layout={LinearTransition.springify()}
                  >
                    <View
                      style={[
                        taskStyles(theme).row,
                        {
                          borderBottomColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.04)'
                            : 'rgba(0, 0, 0, 0.04)',
                          borderBottomWidth:
                            index === checkItems.length - 1 ? 0 : 1,
                        },
                      ]}
                    >
                      {/* Checkbox — Direct, highly responsive press target */}
                      <Pressable
                        hitSlop={10}
                        onPress={() => {
                          haptics.selection();
                          toggleChecklistItem(entry._id || entry.item);
                        }}
                        style={[
                          taskStyles(theme).checkbox,
                          entry.checked
                            ? {
                                backgroundColor: '#10B981',
                                borderColor: '#10B981',
                              }
                            : {
                                backgroundColor: theme.isDark
                                  ? 'rgba(255, 255, 255, 0.06)'
                                  : 'rgba(0, 0, 0, 0.04)',
                                borderColor: theme.isDark
                                  ? 'rgba(255, 255, 255, 0.22)'
                                  : 'rgba(0, 0, 0, 0.18)',
                              },
                        ]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: !!entry.checked }}
                        accessibilityLabel={`Mark ${entry.item} as ${entry.checked ? 'incomplete' : 'complete'}`}
                      >
                        {entry.checked && (
                          <AppIcon name="check" size={12} color="#FFFFFF" />
                        )}
                      </Pressable>

                      {/* Title & Date — Clickable to toggle task */}
                      <Pressable
                        style={{ flex: 1, gap: 3, paddingVertical: 3 }}
                        onPress={() => {
                          haptics.selection();
                          toggleChecklistItem(entry._id || entry.item);
                        }}
                      >
                        <Text
                          style={[
                            taskStyles(theme).taskText,
                            { color: theme.colors.textPrimary },
                            entry.checked && {
                              color: theme.colors.textTertiary,
                              textDecorationLine: 'line-through',
                            },
                          ]}
                          numberOfLines={2}
                        >
                          {entry.item}
                        </Text>

                        {entry.dueDate ? (
                          <View style={taskStyles(theme).dueRow}>
                            <AppIcon
                              name="calendar"
                              size={10}
                              color={theme.colors.textTertiary}
                            />
                            <Text
                              style={[
                                taskStyles(theme).dueText,
                                { color: theme.colors.textTertiary },
                              ]}
                            >
                              Due {format(new Date(entry.dueDate), 'MMM d')}
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>

                      {/* Priority Badge */}
                      {entry.priority === 'high' && (
                        <View
                          style={[
                            taskStyles(theme).priorityPill,
                            {
                              backgroundColor: 'rgba(239, 68, 68, 0.12)',
                              borderColor: 'rgba(239, 68, 68, 0.25)',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              taskStyles(theme).priorityText,
                              { color: '#EF4444' },
                            ]}
                          >
                            HIGH
                          </Text>
                        </View>
                      )}
                      {entry.priority === 'medium' && (
                        <View
                          style={[
                            taskStyles(theme).priorityPill,
                            {
                              backgroundColor: 'rgba(245, 158, 11, 0.12)',
                              borderColor: 'rgba(245, 158, 11, 0.25)',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              taskStyles(theme).priorityText,
                              { color: '#F59E0B' },
                            ]}
                          >
                            MED
                          </Text>
                        </View>
                      )}

                      {/* Actions */}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Pressable
                          onPress={() => openWizard('checklist', entry)}
                          style={taskStyles(theme).actionBtn}
                          hitSlop={8}
                          accessibilityLabel="Edit task"
                        >
                          <AppIcon
                            name="edit-2"
                            size={13}
                            color={theme.colors.textSecondary}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            deleteChecklistItem(entry._id || entry.item)
                          }
                          style={taskStyles(theme).actionBtn}
                          hitSlop={8}
                          accessibilityLabel="Delete task"
                        >
                          <AppIcon
                            name="trash-2"
                            size={13}
                            color={theme.colors.textTertiary}
                          />
                        </Pressable>
                      </View>
                    </View>
                  </Animated.View>
                ))}
              </View>
            </View>
          )}
        </View>

        {/* Luggage Packing List */}
        <View style={{ gap: 10 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <SectionHeader
              title="Luggage & Packing"
              icon="package"
              iconColor={theme.colors.danger}
              count={packTotal}
            />
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {packingCategories.length === 0 && (
                <Pressable
                  onPress={() => {
                    haptics.light();
                    initializePackingList();
                  }}
                  style={[
                    taskStyles(theme).topActionBtn,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceElevated,
                    },
                  ]}
                >
                  <AppIcon name="zap" size={11} color={theme.colors.accent} />
                  <Text
                    style={[
                      taskStyles(theme).topActionText,
                      { color: theme.colors.accent },
                    ]}
                  >
                    Load Defaults
                  </Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => openWizard('packing')}
                style={[
                  taskStyles(theme).topActionBtn,
                  {
                    borderColor: `${theme.colors.danger}30`,
                    backgroundColor: `${theme.colors.danger}12`,
                  },
                ]}
              >
                <AppIcon name="plus" size={11} color={theme.colors.danger} />
                <Text
                  style={[
                    taskStyles(theme).topActionText,
                    { color: theme.colors.danger },
                  ]}
                >
                  Add Item
                </Text>
              </Pressable>
            </View>
          </View>

          {packingCategories.length === 0 ? (
            <EmptyState
              icon="package"
              title="Luggage Empty"
              description="Create your luggage packing checklist or load standard travel items."
              actionLabel="Load Default List"
              onAction={() => initializePackingList()}
            />
          ) : (
            <View style={{ gap: 10 }}>
              {/* Overall Packing Progress */}
              <View
                style={[
                  taskStyles(theme).progressStrip,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(0, 0, 0, 0.06)',
                    borderRadius: 12,
                    borderWidth: 1,
                  },
                ]}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={[
                      taskStyles(theme).progressLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {packDone} of {packTotal} packed
                  </Text>
                  <View
                    style={[
                      taskStyles(theme).progressPill,
                      { backgroundColor: 'rgba(239, 68, 68, 0.12)' },
                    ]}
                  >
                    <Text
                      style={[
                        taskStyles(theme).progressPillText,
                        { color: '#EF4444' },
                      ]}
                    >
                      {packProgress}%
                    </Text>
                  </View>
                </View>
                <View
                  style={[
                    taskStyles(theme).progressTrack,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(0, 0, 0, 0.06)',
                    },
                  ]}
                >
                  <View
                    style={[
                      taskStyles(theme).progressFill,
                      {
                        backgroundColor: theme.colors.accent,
                        width: `${Math.max(packProgress, 4)}%` as any,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Categorized Luggage Sections */}
              {packingCategories.map((category: any, catIndex: number) => {
                const catConfig = getCategoryConfig(category.category);
                const catItems = category.items || [];
                const catDone = catItems.filter((i: any) => i.checked).length;

                return (
                  <Animated.View
                    key={`cat-${category._id || catIndex}`}
                    entering={FadeInDown.delay(catIndex * 30)}
                  >
                    <View
                      style={[
                        taskStyles(theme).wrapper,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(0, 0, 0, 0.06)',
                        },
                      ]}
                    >
                      {/* Category Header */}
                      <View
                        style={[
                          taskStyles(theme).catHeader,
                          {
                            borderBottomColor: theme.isDark
                              ? 'rgba(255, 255, 255, 0.06)'
                              : 'rgba(0, 0, 0, 0.05)',
                          },
                        ]}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <View
                            style={[
                              taskStyles(theme).catIconBox,
                              {
                                backgroundColor: `${catConfig.color}14`,
                                borderColor: `${catConfig.color}24`,
                              },
                            ]}
                          >
                            <AppIcon
                              name={catConfig.icon as any}
                              size={13}
                              color={catConfig.color}
                            />
                          </View>
                          <Text
                            style={[
                              taskStyles(theme).catTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {category.category}
                          </Text>
                        </View>
                        <View
                          style={[
                            taskStyles(theme).catCountPill,
                            { backgroundColor: `${catConfig.color}12` },
                          ]}
                        >
                          <Text
                            style={[
                              taskStyles(theme).catCountText,
                              { color: catConfig.color },
                            ]}
                          >
                            {catDone}/{catItems.length}
                          </Text>
                        </View>
                      </View>

                      {/* Items List */}
                      <View style={taskStyles(theme).list}>
                        {catItems.map((entry: any, itemIndex: number) => (
                          <Animated.View
                            key={`pack-${category._id}-${entry._id || itemIndex}`}
                            entering={FadeInDown.delay(itemIndex * 15)}
                            layout={LinearTransition.springify()}
                          >
                            <View
                              style={[
                                taskStyles(theme).row,
                                {
                                  borderBottomColor: theme.isDark
                                    ? 'rgba(255, 255, 255, 0.04)'
                                    : 'rgba(0, 0, 0, 0.04)',
                                  borderBottomWidth:
                                    itemIndex === catItems.length - 1 ? 0 : 1,
                                },
                              ]}
                            >
                              {/* Checkbox — Direct, highly responsive press target */}
                              <Pressable
                                hitSlop={10}
                                onPress={() => {
                                  haptics.selection();
                                  togglePackingItem({
                                    categoryId:
                                      category._id || category.category,
                                    itemId: entry._id || entry.name,
                                  });
                                }}
                                style={[
                                  taskStyles(theme).checkbox,
                                  entry.checked
                                    ? {
                                        backgroundColor: '#10B981',
                                        borderColor: '#10B981',
                                      }
                                    : {
                                        backgroundColor: theme.isDark
                                          ? 'rgba(255, 255, 255, 0.06)'
                                          : 'rgba(0, 0, 0, 0.04)',
                                        borderColor: theme.isDark
                                          ? 'rgba(255, 255, 255, 0.22)'
                                          : 'rgba(0, 0, 0, 0.18)',
                                      },
                                ]}
                                accessibilityRole="checkbox"
                                accessibilityState={{
                                  checked: !!entry.checked,
                                }}
                                accessibilityLabel={`Mark ${entry.name} as ${entry.checked ? 'unpacked' : 'packed'}`}
                              >
                                {entry.checked && (
                                  <AppIcon
                                    name="check"
                                    size={12}
                                    color="#FFFFFF"
                                  />
                                )}
                              </Pressable>

                              {/* Item Name — Clickable to toggle */}
                              <Pressable
                                style={{ flex: 1, paddingVertical: 3 }}
                                onPress={() => {
                                  haptics.selection();
                                  togglePackingItem({
                                    categoryId:
                                      category._id || category.category,
                                    itemId: entry._id || entry.name,
                                  });
                                }}
                              >
                                <Text
                                  style={[
                                    taskStyles(theme).taskText,
                                    { color: theme.colors.textPrimary },
                                    entry.checked && {
                                      color: theme.colors.textTertiary,
                                      textDecorationLine: 'line-through',
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {entry.name}
                                </Text>
                              </Pressable>

                              {entry.quantity > 1 && (
                                <View
                                  style={[
                                    taskStyles(theme).qtyPill,
                                    {
                                      backgroundColor: theme.isDark
                                        ? 'rgba(255, 255, 255, 0.08)'
                                        : 'rgba(0, 0, 0, 0.05)',
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      taskStyles(theme).qtyText,
                                      { color: theme.colors.textSecondary },
                                    ]}
                                  >
                                    × {entry.quantity}
                                  </Text>
                                </View>
                              )}

                              {entry.priority === 'essential' && (
                                <View
                                  style={[
                                    taskStyles(theme).priorityPill,
                                    {
                                      backgroundColor:
                                        'rgba(239, 68, 68, 0.12)',
                                      borderColor: 'rgba(239, 68, 68, 0.25)',
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      taskStyles(theme).priorityText,
                                      { color: '#EF4444' },
                                    ]}
                                  >
                                    MUST
                                  </Text>
                                </View>
                              )}

                              <Pressable
                                onPress={() =>
                                  deletePackingItem({
                                    categoryId:
                                      category._id || category.category,
                                    itemId: entry._id || entry.name,
                                  })
                                }
                                style={taskStyles(theme).actionBtn}
                                hitSlop={8}
                                accessibilityLabel={`Delete ${entry.name}`}
                              >
                                <AppIcon
                                  name="trash-2"
                                  size={13}
                                  color={theme.colors.textTertiary}
                                />
                              </Pressable>
                            </View>
                          </Animated.View>
                        ))}
                      </View>
                    </View>
                  </Animated.View>
                );
              })}
            </View>
          )}
        </View>
      </Animated.View>
    );
  };

  // 5. DOCUMENTS VAULT VIEW
  const renderDocuments = () => (
    <Animated.View entering={FadeIn} style={{ gap: 14 }}>
      <SectionHeader
        title="Travel Documents Vault"
        icon="file-text"
        iconColor={theme.colors.warning}
        count={documents.length}
        action={{
          label: 'Add Document',
          onPress: () => openWizard('document'),
        }}
      />
      {expiringDocs.length > 0 && (
        <Card
          variant="outlined"
          padding={12}
          style={{
            borderColor: theme.colors.warning,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: '700',
              color: theme.colors.warning,
            }}
          >
            {expiringDocs.length} document(s) expiring within 30 days
          </Text>
        </Card>
      )}
      {documents.length === 0 ? (
        <EmptyState
          icon="file-text"
          title="No Travel Documents"
          description="Store passports, visas, travel insurance, and reservation confirmations here."
          actionLabel="Add Document"
          onAction={() => openWizard('document')}
        />
      ) : (
        <View style={{ gap: 10 }}>
          {documents.map((doc: any, idx: number) => (
            <Card key={doc._id || idx} variant="outlined" padding={14}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: '700',
                        color: theme.colors.textPrimary,
                      }}
                    >
                      {doc.name}
                    </Text>
                    <Badge
                      label={String(doc.type || 'other').toUpperCase()}
                      variant="info"
                    />
                  </View>
                  {doc.number ? (
                    <Text
                      style={{
                        fontSize: 12,
                        color: theme.colors.textSecondary,
                      }}
                    >
                      Ref: {doc.number}
                    </Text>
                  ) : null}
                  {doc.expiryDate ? (
                    <Text
                      style={{
                        fontSize: 12,
                        color: theme.colors.textTertiary,
                      }}
                    >
                      Expires: {new Date(doc.expiryDate).toLocaleDateString()}
                    </Text>
                  ) : null}
                </View>

                {doc.verified ? (
                  <Badge label="Verified" variant="success" />
                ) : (
                  <Pressable
                    onPress={() => {
                      if (!doc._id) return;
                      haptics.selection();
                      verifyDocument(doc._id, {
                        onSuccess: () =>
                          showToast.success(
                            'Verified',
                            `${doc.name} marked verified.`,
                          ),
                      });
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                      backgroundColor: theme.colors.accent,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: theme.colors.accentOn,
                      }}
                    >
                      Verify
                    </Text>
                  </Pressable>
                )}
              </View>
            </Card>
          ))}
        </View>
      )}
    </Animated.View>
  );

  // 6. CONTACTS VIEW
  const renderContacts = () => (
    <Animated.View entering={FadeIn} style={{ gap: 14 }}>
      <SectionHeader
        title="Directory & Emergency"
        icon="users"
        iconColor={theme.colors.success}
        count={contacts.length}
        action={{ label: 'Add Contact', onPress: () => openWizard('contact') }}
      />
      {contacts.length === 0 ? (
        <EmptyState
          icon="phone"
          title="Directory Empty"
          description="Keep emergency contacts, hotels, embassies, and insurance info at hand."
          actionLabel="Add Contact"
          onAction={() => openWizard('contact')}
        />
      ) : (
        <View style={contactListStyles(isDesktop)}>
          {contacts.map((contact: IContact) => (
            <View
              key={contact._id}
              style={{
                flex: isDesktop ? 1 : undefined,
                minWidth: isDesktop ? 320 : undefined,
              }}
            >
              <ContactCard
                contact={contact}
                onEdit={() => openWizard('contact', contact)}
                onDelete={() => {
                  showConfirmDialog({
                    title: 'Delete Contact',
                    message: 'Are you sure?',
                    cancelLabel: 'Cancel',
                    confirmLabel: 'Delete',
                    destructive: true,
                    onConfirm: () => deleteContact(contact._id!),
                  });
                }}
                onSetPrimary={() =>
                  setPrimaryContact({
                    contactId: contact._id!,
                    type: contact.type,
                  })
                }
                showSetPrimary={
                  !contact.isPrimary &&
                  contacts.filter((c: IContact) => c.type === contact.type)
                    .length > 1
                }
              />
            </View>
          ))}
        </View>
      )}
    </Animated.View>
  );

  // Active Tab Switcher
  const renderActiveTabContent = () => {
    switch (activeTab) {
      case 'Overview':
        return renderOverview();
      case 'Itinerary':
        return renderItinerary();
      case 'Bookings':
        return renderBookings();
      case 'Packing':
        return renderPacking();
      case 'Documents':
        return renderDocuments();
      case 'Contacts':
        return renderContacts();
      default:
        return renderItinerary();
    }
  };

  // ─── DESKTOP WORKSPACE LAYOUT ──────────────────────────────────
  const shouldShowDesktopSidebar = !hideSideColumn && showHero && isDesktop;

  const renderDesktopLayout = () => (
    <View style={layoutStyles(theme).desktopContainer}>
      {/* Center Feed / Active Tab Content */}
      <View style={layoutStyles(theme).desktopMainCol}>
        {renderActiveTabContent()}
      </View>

      {/* Right Context Sidebar (Overview / Quick Glance) */}
      {shouldShowDesktopSidebar && activeTab !== 'Overview' && (
        <View style={layoutStyles(theme).desktopSideCol}>
          {/* Readiness Mini Card */}
          <PlannerProgressCard
            planningProgress={plan.planningProgress?.overall || 0}
            bookingsCount={bookingsCount}
            bookingsTotal={4}
            packingProgress={packProgress}
            tasksCompleted={checkDone}
            tasksTotal={checkItems.length}
          />

          {/* Quick Budget Tile */}
          <BudgetSummaryCard
            total={liveBudget?.totalBudget ?? budget.total}
            spent={liveBudget?.totalSpent ?? null}
            currency={budget.currency}
            onEdit={() => openWizard('budget')}
            onSetReminder={() => {}}
            breakdown={[
              {
                label: 'Flights',
                value: budget.flights,
                icon: 'send',
                color: theme.colors.info,
              },
              {
                label: 'Hotels',
                value: budget.accommodation,
                icon: 'hotel',
                color: theme.colors.warning,
              },
              {
                label: 'Transport',
                value: budget.transport,
                icon: 'truck',
                color: theme.colors.success,
              },
            ]}
          />

          {/* Quick Notepad Widget */}
          <View
            style={[
              layoutStyles(theme).notepadCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.isDark
                  ? 'rgba(255, 255, 255, 0.08)'
                  : 'rgba(0, 0, 0, 0.06)',
              },
            ]}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                marginBottom: 6,
              }}
            >
              <AppIcon name="file-text" size={12} color={theme.colors.accent} />
              <Text
                style={[
                  layoutStyles(theme).sideNotepadTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Quick Notes
              </Text>
            </View>
            <TextInput
              style={[
                layoutStyles(theme).sideNotesInput,
                {
                  color: theme.colors.textPrimary,
                  fontFamily: theme.typography.fontFamily.sans,
                },
              ]}
              multiline
              placeholder="Jot down notes..."
              placeholderTextColor={theme.colors.textTertiary}
              value={notesText}
              onChangeText={setNotesText}
              onBlur={() => updatePlan({ notes: notesText })}
            />
          </View>
        </View>
      )}
    </View>
  );

  // ─── RENDER MAIN ───────────────────────────────────────────────
  const contentBody = shouldShowDesktopSidebar
    ? renderDesktopLayout()
    : renderActiveTabContent();

  return (
    <View style={layoutStyles(theme).root}>
      {showHero && trip && (
        <TripHero
          plan={plan}
          coverImage={trip.coverImage}
          tripName={trip.title}
          startDate={trip.startDate}
          endDate={trip.endDate}
        />
      )}

      {/* Top Segmented Navigation */}
      <View style={layoutStyles(theme).tabBarWrapper}>
        <PremiumSegmentedTabs
          tabs={tabsWithBadges}
          activeTab={activeTab}
          onChange={tab => {
            haptics.light();
            setActiveTab(tab);
          }}
          variant="secondary"
        />
      </View>

      {/* Main Content Area */}
      {scrollEnabled ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            layoutStyles(theme).scrollContent,
            { paddingHorizontal: isDesktop ? 24 : 16 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
              colors={[theme.colors.accent]}
              progressBackgroundColor={theme.colors.surface}
            />
          }
        >
          {contentBody}
        </ScrollView>
      ) : (
        <View
          style={{
            paddingHorizontal: isDesktop ? 24 : 16,
            paddingBottom: 40,
            width: '100%',
            minWidth: 0,
          }}
        >
          {contentBody}
        </View>
      )}

      {/* Booking Type Chooser BottomSheet */}
      <BottomSheet
        visible={bookingChooserVisible}
        onClose={() => setBookingChooserVisible(false)}
        title="Add Booking or Ticket"
        subtitle="Choose which type of entry you want to add"
        snapPoints={['64%', '82%']}
        scrollable
      >
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 10,
            paddingBottom: 16,
          }}
        >
          {BOOKING_CHOOSER_OPTIONS.map(opt => (
            <Pressable
              key={opt.id}
              onPress={() => {
                haptics.light();
                handleSelectBookingOption(opt);
              }}
              style={({ pressed }) => ({
                width: '48%',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 12,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceElevated,
                opacity: pressed ? 0.78 : 1,
              })}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: `${opt.accent}1A`,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppIcon name={opt.icon as any} size={17} color={opt.accent} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: theme.colors.textPrimary,
                  }}
                  numberOfLines={1}
                >
                  {opt.label}
                </Text>
                <Text
                  style={{
                    fontSize: 10.5,
                    color: theme.colors.textSecondary,
                    marginTop: 1,
                  }}
                  numberOfLines={1}
                >
                  {opt.subtitle}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </BottomSheet>

      {/* Digital Ticket QR Pass BottomSheet */}
      <BottomSheet
        visible={Boolean(qrPassTarget)}
        onClose={() => setQrPassTarget(null)}
        title={qrPassTarget?.title || 'Digital Pass'}
        subtitle={qrPassTarget?.subtitle}
        snapPoints={['58%']}
      >
        {qrPassTarget ? (
          <View
            style={{
              alignItems: 'center',
              gap: 14,
              paddingVertical: 12,
            }}
          >
            <View
              style={{
                backgroundColor: '#FFFFFF',
                padding: 16,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <TicketQrSvg code={qrPassTarget.code} size={168} />
            </View>
            <TicketBarcodeSvg
              code={qrPassTarget.code}
              color={theme.colors.textPrimary}
              width={210}
              height={32}
            />
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: theme.colors.surfaceElevated,
                borderWidth: 1,
                borderColor: theme.colors.border,
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '700',
                  color: theme.colors.textPrimary,
                  fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                }}
              >
                REF: {qrPassTarget.code}
              </Text>
            </View>
          </View>
        ) : null}
      </BottomSheet>

      {/* Modal Wizard Form */}
      {wizardConfig && (
        <PremiumWizardForm
          visible={!!wizardConfig}
          title={wizardConfig.title}
          icon={wizardConfig.icon}
          iconColor={wizardConfig.iconColor}
          fields={wizardConfig.fields}
          onClose={() => {
            setWizardConfig(null);
            setEditingContact(null);
          }}
          onSave={wizardConfig.onSave}
          initialValues={wizardConfig.initialValues}
          isLoading={isMutating}
        />
      )}

      {/* Dynamic Itinerary Event Modal */}
      <ItineraryEventModal
        visible={eventModalState.visible}
        dayLabel={`Day ${eventModalState.dayIndex + 1}${
          itinerary[eventModalState.dayIndex]?.destination
            ? ` · ${itinerary[eventModalState.dayIndex].destination}`
            : ''
        }`}
        initialEvent={eventModalState.initialEvent}
        currency={trip?.currency || plan?.budgetOverview?.currency || 'INR'}
        isSaving={isMutating}
        onClose={() =>
          setEventModalState({
            visible: false,
            dayIndex: 0,
            initialEvent: null,
          })
        }
        onSave={event => {
          const day = itinerary[eventModalState.dayIndex];
          if (!day?._id) return;
          const current = Array.isArray(day.activities)
            ? [...day.activities]
            : [];
          if (
            typeof eventModalState.eventIndex === 'number' &&
            eventModalState.eventIndex >= 0 &&
            eventModalState.eventIndex < current.length
          ) {
            current[eventModalState.eventIndex] = event;
          } else {
            current.push(event);
          }
          current.sort(
            (a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time),
          );
          updateItineraryDay(
            { dayId: day._id, data: { activities: current } },
            {
              onSuccess: () =>
                setEventModalState({
                  visible: false,
                  dayIndex: 0,
                  initialEvent: null,
                }),
            },
          );
        }}
      />

      {partnerBookingTarget && resolvedPartnerBusiness ? (
        <BookingRequestModal
          visible={Boolean(partnerBookingTarget)}
          onClose={() => setPartnerBookingTarget(null)}
          business={resolvedPartnerBusiness}
          services={partnerServices}
          initialTripId={tripId}
          initialCheckIn={partnerBookingTarget.checkIn}
          initialCheckOut={partnerBookingTarget.checkOut}
          initialGuestCount={String(
            plan?.groupSize || trip?.plannedGroupSize || 2,
          )}
          initialServiceId={partnerBookingTarget.serviceId}
        />
      ) : null}

      {/* Activation Dialog */}
      <CenterDialog
        visible={showActivationModal}
        onClose={() => setShowActivationModal(false)}
        title="Activate Your Trip"
        description={[
          'This will transition your itinerary into active mode and unlock real-time trip alerts.',
          ...(activationValidation?.issues?.length
            ? [`\nBlockers:\n• ${activationValidation.issues.join('\n• ')}`]
            : []),
          ...(activationValidation?.warnings?.length
            ? [
                `\nRecommendations:\n• ${activationValidation.warnings.join('\n• ')}`,
              ]
            : []),
        ].join('\n')}
        tone={activationValidation?.issues?.length ? 'warning' : 'default'}
        primaryAction={{
          label: 'Activate Now',
          variant: 'primary',
          onPress: () => {
            haptics.medium();
            activateTrip();
            setShowActivationModal(false);
          },
        }}
        secondaryAction={{
          label: 'Cancel',
          onPress: () => setShowActivationModal(false),
        }}
        testID="planner-activation-dialog"
      />

      {/* Complete Trip Dialog */}
      <CenterDialog
        visible={showCompleteModal}
        onClose={() => setShowCompleteModal(false)}
        title="Complete Trip?"
        description="Mark this trip as completed and archive its active travel plan summary."
        tone="success"
        primaryAction={{
          label: 'Complete Trip',
          variant: 'primary',
          onPress: () => {
            haptics.medium();
            completeTrip(undefined, {
              onSuccess: () => {
                showToast.success('Trip Completed', 'Marked as completed.');
              },
              onError: (err: any) =>
                showToast.fromError(err, 'Could not complete trip'),
            });
            setShowCompleteModal(false);
          },
        }}
        secondaryAction={{
          label: 'Cancel',
          onPress: () => setShowCompleteModal(false),
        }}
        testID="planner-complete-dialog"
      />
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────────
const contactListStyles = (isDesktop: boolean) => ({
  flexDirection: isDesktop ? ('row' as const) : ('column' as const),
  flexWrap: isDesktop ? ('wrap' as const) : ('nowrap' as const),
  gap: 8,
});

function headerStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    left: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flex: 1,
    },
    iconBox: {
      width: 26,
      height: 26,
      borderRadius: 7,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    countPill: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 999,
    },
    countText: {
      fontSize: 10,
      fontWeight: '700',
    },
    actionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 7,
      borderWidth: 1,
    },
    actionLabel: {
      fontSize: 11,
      fontWeight: '600',
    },
  });
}

function contactStyles(theme: Theme) {
  return StyleSheet.create({
    card: {
      borderRadius: 12,
      borderWidth: 1,
      padding: 12,
      gap: 10,
    },
    mainRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
    },
    avatar: {
      width: 34,
      height: 34,
      borderRadius: 10,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    infoCol: {
      flex: 1,
      gap: 2,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    nameText: {
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    primaryPill: {
      backgroundColor: 'rgba(37, 99, 235, 0.12)',
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    primaryText: {
      fontSize: 9,
      fontWeight: '800',
      color: theme.colors.accent,
      letterSpacing: 0.3,
    },
    typeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    typeText: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.4,
    },
    relationText: {
      fontSize: 11,
      fontWeight: '500',
    },
    actionGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
    iconBtn: {
      padding: 5,
      borderRadius: 6,
    },
    detailsStrip: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      paddingTop: 8,
      borderTopWidth: 1,
    },
    linkPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: theme.isDark
        ? 'rgba(255, 255, 255, 0.04)'
        : 'rgba(0, 0, 0, 0.03)',
    },
    linkText: {
      fontSize: 11,
      fontWeight: '500',
    },
  });
}

function taskStyles(theme: Theme) {
  return StyleSheet.create({
    wrapper: {
      borderRadius: 12,
      borderWidth: 1,
      overflow: 'hidden',
    },
    progressStrip: {
      padding: 12,
      gap: 6,
      borderBottomWidth: 1,
    },
    progressLabel: {
      fontSize: 11,
      fontWeight: '600',
    },
    progressPill: {
      paddingHorizontal: 7,
      paddingVertical: 1.5,
      borderRadius: 999,
      backgroundColor: 'rgba(234, 88, 12, 0.12)',
    },
    progressPillText: {
      fontSize: 10,
      fontWeight: '800',
      color: '#EA580C',
    },
    progressTrack: {
      height: 4,
      borderRadius: 2,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 2,
    },
    list: {
      paddingHorizontal: 12,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 9,
      gap: 10,
    },
    checkbox: {
      width: 20,
      height: 20,
      borderRadius: 6,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
    },
    taskText: {
      fontSize: 13,
      fontWeight: '500',
      lineHeight: 18,
    },
    dueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    dueText: {
      fontSize: 10,
      fontWeight: '500',
    },
    priorityPill: {
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: 4,
      borderWidth: 1,
    },
    priorityText: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.3,
    },
    actionBtn: {
      padding: 6,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
      ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
    },
    topActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3.5,
      borderRadius: 6,
      borderWidth: 1,
    },
    topActionText: {
      fontSize: 10,
      fontWeight: '700',
    },
    catHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderBottomWidth: 1,
    },
    catIconBox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    catTitle: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    catCountPill: {
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: 999,
    },
    catCountText: {
      fontSize: 10,
      fontWeight: '700',
    },
    qtyPill: {
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },
    qtyText: {
      fontSize: 10,
      fontWeight: '700',
    },
  });
}

function layoutStyles(theme: Theme) {
  return StyleSheet.create({
    root: { flex: 1 },
    centerContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 40,
    },
    loadingText: { fontSize: 13, fontWeight: '500', marginTop: 12 },
    tabBarWrapper: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 10,
    },
    scrollContent: {
      paddingBottom: 100,
    },

    // Desktop Split Pane
    desktopContainer: {
      flexDirection: 'row',
      gap: 20,
      alignItems: 'flex-start',
      width: '100%',
      minWidth: 0,
    },
    desktopMainCol: {
      flex: 1,
      width: '100%',
      minWidth: 0,
    },
    desktopSideCol: {
      width: 300,
      flexShrink: 0,
      gap: 14,
      position: Platform.OS === 'web' ? ('sticky' as any) : 'relative',
      top: Platform.OS === 'web' ? 16 : 0,
    },

    // Launch Banner
    launchBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      gap: 12,
    },
    launchIcon: {
      width: 32,
      height: 32,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    launchTitle: {
      fontSize: 13,
      fontWeight: '700',
    },
    launchSub: {
      fontSize: 11,
      fontWeight: '400',
    },
    launchBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 7,
    },
    launchBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#FFFFFF',
    },

    // Notepad
    notepadCard: {
      borderRadius: 12,
      borderWidth: 1,
      padding: 12,
      gap: 6,
    },
    notesInput: {
      minHeight: 90,
      fontSize: 13,
      lineHeight: 20,
      textAlignVertical: 'top',
    },
    notesFooter: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    notesAutoSave: {
      fontSize: 10,
      fontWeight: '500',
    },
    sideNotepadTitle: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.3,
      textTransform: 'uppercase',
    },
    sideNotesInput: {
      minHeight: 70,
      fontSize: 12,
      lineHeight: 18,
      textAlignVertical: 'top',
    },

    // Reminders
    emptyReminders: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
    },
    emptyRemindersText: {
      fontSize: 11,
      fontWeight: '500',
      flex: 1,
    },
    reminderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 10,
      borderRadius: 10,
      borderWidth: 1,
    },
    reminderTitle: {
      fontSize: 12,
      fontWeight: '600',
    },
    reminderMsg: {
      fontSize: 10,
      fontWeight: '400',
    },
    activeBadge: {
      backgroundColor: 'rgba(16, 185, 129, 0.12)',
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    activeBadgeText: {
      fontSize: 9,
      fontWeight: '800',
      color: '#10B981',
    },

    // Itinerary Header
    itineraryHeaderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 10,
    },
    itineraryTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flex: 1,
    },
    tabIconBox: {
      width: 26,
      height: 26,
      borderRadius: 7,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itineraryTitle: {
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: -0.2,
    },
    dayCountPill: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 999,
    },
    dayCountText: {
      fontSize: 10,
      fontWeight: '800',
    },
    aiPlanBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 7,
      borderWidth: 1,
    },
    aiPlanText: {
      fontSize: 11,
      fontWeight: '700',
    },
    addDayBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 7,
    },
    addDayBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#FFFFFF',
    },

    // Day Chips
    dayChip: {
      paddingHorizontal: 10,
      paddingVertical: 4.5,
      borderRadius: 7,
      borderWidth: 1,
    },
    dayChipText: {
      fontSize: 11,
      fontWeight: '600',
    },
  });
}

function modalStyles(theme: Theme) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    container: {
      width: '100%',
      maxWidth: 380,
      borderRadius: 16,
      padding: 24,
      alignItems: 'center',
      gap: 12,
      borderWidth: 1,
      borderColor: theme.isDark
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(0, 0, 0, 0.08)',
    },
    iconCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    title: {
      fontSize: 17,
      fontWeight: '700',
      textAlign: 'center',
      letterSpacing: -0.3,
    },
    subtitle: {
      fontSize: 13,
      fontWeight: '400',
      textAlign: 'center',
      lineHeight: 19,
    },
    btnRow: {
      flexDirection: 'row',
      gap: 8,
      width: '100%',
      marginTop: 8,
    },
    cancelBtn: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 8,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelBtnText: {
      fontSize: 13,
      fontWeight: '600',
    },
    confirmBtn: {
      flex: 1,
      flexDirection: 'row',
      paddingVertical: 9,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    confirmBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: '#FFFFFF',
    },
  });
}
