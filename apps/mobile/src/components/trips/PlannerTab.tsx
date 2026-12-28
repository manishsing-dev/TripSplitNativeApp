import React from 'react';
import {
  View,
  Text,
  ScrollView,
  Platform,
  TextInput,
  RefreshControl,
  Pressable,
} from 'react-native';
import { CenterDialog } from '../ui/CenterDialog';
import { BottomSheet } from '../ui/BottomSheet';
import { showToast } from '../../utils/toast';
import { TripHero } from './planner/TripHero';
import { PremiumSegmentedTabs } from './planner/PremiumSegmentedTabs';
import { PlannerProgressCard } from './planner/PlannerProgressCard';
import { BudgetSummaryCard } from './planner/BudgetSummaryCard';
import { TicketQrSvg, TicketBarcodeSvg } from './planner/BookingCards';
import { ItineraryEventModal } from './planner/ItineraryEventModal';
import { PremiumWizardForm } from './planner/WizardForms';
import { BookingRequestModal } from '../local/BookingRequestModal';
import { haptics } from '../../utils/haptics';
import AppIcon from '../common/AppIcon';
import { Card } from '../ui';
import { EmptyState } from '../ui/EmptyState';
import { BOOKING_CHOOSER_OPTIONS } from './planner/sections/PlannerControls';
import { layoutStyles } from './planner/sections/plannerStyles';
import {
  usePlannerWorkspace,
  type PlannerTabProps,
} from './planner/sections/usePlannerWorkspace';
import { PlannerOverview } from './planner/sections/PlannerOverview';
import { PlannerItinerary } from './planner/sections/PlannerItinerary';
import { PlannerBookings } from './planner/sections/PlannerBookings';
import { PlannerPacking } from './planner/sections/PlannerPacking';
import { PlannerDocuments } from './planner/sections/PlannerDocuments';
import { PlannerContacts } from './planner/sections/PlannerContacts';

export default function PlannerTab(props: PlannerTabProps) {
  const model = usePlannerWorkspace(props);
  if (!model.theme) return model.fallback;
  const {
    activeTab,
    hideSideColumn,
    showHero,
    isDesktop,
    theme,
    plan,
    overviewAvailable,
    readinessAvailable,
    readinessProgress,
    activeSectionUnavailable,
    bookingsCount,
    packProgress,
    checkDone,
    checkItems,
    liveBudget,
    budget,
    openWizard,
    notesText,
    setNotesText,
    notesEditable,
    saveCurrentNotes,
    trip,
    tabsWithBadges,
    setActiveTab,
    scrollEnabled,
    refreshing,
    onRefresh,
    bookingChooserVisible,
    setBookingChooserVisible,
    handleSelectBookingOption,
    qrPassTarget,
    setQrPassTarget,
    wizardConfig,
    setWizardConfig,
    setEditingContact,
    isMutating,
    eventModalState,
    itinerary,
    setEventModalState,
    saveReviewedEvent,
    partnerBookingTarget,
    resolvedPartnerBusiness,
    setPartnerBookingTarget,
    partnerServices,
    tripId,
    showActivationModal,
    setShowActivationModal,
    activationValidation,
    activateTrip,
    showCompleteModal,
    setShowCompleteModal,
    completeTrip,
  } = model;
  // Active Tab Switcher
  const renderActiveTabContent = () => {
    if (activeSectionUnavailable)
      return (
        <EmptyState
          icon="alert-circle"
          title="Section unavailable"
          description="Refresh this trip to verify current information."
          actionLabel="Try Again"
          onAction={onRefresh}
        />
      );
    switch (activeTab) {
      case 'Overview':
        return <PlannerOverview {...model} />;
      case 'Itinerary':
        return <PlannerItinerary {...model} />;
      case 'Bookings':
        return <PlannerBookings {...model} />;
      case 'Packing':
        return <PlannerPacking {...model} />;
      case 'Documents':
        return <PlannerDocuments {...model} />;
      case 'Contacts':
        return <PlannerContacts {...model} />;
      default:
        return <PlannerItinerary {...model} />;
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
      {shouldShowDesktopSidebar &&
        activeTab !== 'Overview' &&
        overviewAvailable &&
        budget && (
          <View style={layoutStyles(theme).desktopSideCol}>
            {/* Readiness Mini Card */}
            {readinessAvailable && (
              <PlannerProgressCard
                planningProgress={readinessProgress}
                bookingsCount={bookingsCount}
                bookingsTotal={4}
                packingProgress={packProgress}
                tasksCompleted={checkDone}
                tasksTotal={checkItems.length}
              />
            )}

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
                <AppIcon
                  name="file-text"
                  size={12}
                  color={theme.colors.accent}
                />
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
                editable={notesEditable}
                onBlur={saveCurrentNotes}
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
      {showHero && trip && overviewAvailable && (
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
        currency={eventModalState.baseCurrency}
        isSaving={isMutating}
        onClose={() =>
          setEventModalState({
            visible: false,
            dayIndex: 0,
            initialEvent: null,
          })
        }
        onSave={saveReviewedEvent}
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
          ...(!activationValidation
            ? ['\nActivation review unavailable. Refresh before continuing.']
            : []),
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
          disabled: activationValidation?.ready !== true,
          onPress: () => {
            if (activationValidation?.ready !== true) return;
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
