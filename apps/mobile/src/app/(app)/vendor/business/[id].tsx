import React from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { useTheme } from '../../../../providers/ThemeProvider';
import { Typography } from '../../../../components/ui/Typography';
import { Button } from '../../../../components/ui/Button';
import { BusinessThemeScope } from '@tripsplit/design-system';
import GlobalLoader from '../../../../components/common/GlobalLoader';
import AppIcon from '../../../../components/common/AppIcon';
import { useVendorBusinessController } from './hooks/useVendorBusinessController';
import {
  BusinessManageHeader,
  BusinessManageTabs,
  OverviewTab,
  ProfileTab,
  ServicesTab,
  OffersTab,
  PhotosTab,
  AvailabilityTab,
  ReviewsTab,
  BookingsTab,
  LeadsTab,
  TeamTab,
  SupportTab,
  SettingsTab,
  EditBusinessProfileModal,
  ServiceFormModal,
  AddPhotoModal,
  CreateOfferModal,
  ReplyReviewModal,
  KycVerificationModal,
} from './components';

export default function VendorBusinessManageScreen() {
  return (
    <BusinessThemeScope>
      <VendorBusinessManageInner />
    </BusinessThemeScope>
  );
}

function VendorBusinessManageInner() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const c = useVendorBusinessController(id);

  if (c.isLoadingBusiness) {
    return <GlobalLoader message="Loading business portal..." />;
  }

  if (!c.business) {
    return (
      <View
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <View
          style={[
            styles.notFoundContainer,
            {
              paddingTop: insets.top + (Platform.OS === 'web' ? 16 : 8),
              backgroundColor: 'transparent',
            },
          ]}
        >
          <View style={styles.notFoundHeader}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[
                styles.backBtn,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.borderLight,
                },
              ]}
            >
              <AppIcon
                name="arrow-left"
                size={20}
                color={theme.colors.textPrimary}
              />
            </TouchableOpacity>
          </View>
          <View style={styles.notFoundContent}>
            <Typography
              variant="body"
              weight="bold"
              style={{ color: theme.colors.textPrimary, marginBottom: 8 }}
            >
              {c.businessError
                ? 'Could Not Load Business'
                : 'Business Not Found'}
            </Typography>
            <Typography
              variant="caption"
              style={{
                color: theme.colors.textSecondary,
                marginBottom: 16,
                textAlign: 'center',
              }}
            >
              {c.businessError
                ? (c.businessError as any)?.message ||
                  'Please check your connection and try again.'
                : 'This business may have been removed or is currently unavailable.'}
            </Typography>
            {c.businessError ? (
              <Button
                title="Retry"
                variant="primary"
                onPress={c.handleRefresh}
              />
            ) : (
              <Button
                title="Go Back"
                variant="outline"
                onPress={() => router.back()}
              />
            )}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <View
        style={[
          styles.container,
          {
            paddingTop:
              Math.max(insets.top + 8, Platform.OS === 'android' ? 46 : 24) +
              (Platform.OS === 'web' ? 16 : 4),
            backgroundColor: 'transparent',
          },
        ]}
      >
        {/* Control Center Header */}
        <BusinessManageHeader
          business={c.business}
          isOpen={c.isOpen}
          isTogglingOpen={c.isTogglingOpen}
          onToggleOpen={() => c.handleToggleOpen()}
          onPreview={() => {
            if (c.business?.id) {
              router.push(`/explore/business/${c.business.id}` as any);
            }
          }}
        />

        {/* Scrollable Tab Selection Strip + More Sheet */}
        <BusinessManageTabs
          activeTab={c.activeTab}
          onSelectTab={c.setActiveTab}
          counts={c.counts}
          onPreviewAsTraveler={() => {
            if (c.business?.id) {
              router.push(`/explore/business/${c.business.id}` as any);
            }
          }}
        />

        {/* Photos Tab uses DraggableFlatList natively & Bookings Tab uses FlatList (avoids ScrollView nesting) */}
        {c.activeTab === 'PHOTOS' ? (
          <View style={{ flex: 1 }}>
            <PhotosTab
              media={c.media}
              onAddPhoto={() => c.setIsAddMediaModalOpen(true)}
              onSetCover={c.handleSetCover}
              onDeletePhoto={c.handleDeleteMedia}
              onReorderPhotos={c.handleReorderPhotos}
              uploadError={c.photoUploadError}
              onRetryUpload={() => c.setIsAddMediaModalOpen(true)}
              refreshing={c.refreshing}
              onRefresh={c.handleRefresh}
              bottomInset={insets.bottom}
            />
          </View>
        ) : c.activeTab === 'BOOKINGS' ? (
          <View style={{ flex: 1 }}>
            <BookingsTab
              businessId={c.business?.id || id}
              bookingRequests={c.bookingRequests}
              onAccept={reqId => c.handleBookingAction(reqId, 'ACCEPTED')}
              onDecline={(reqId, reason) =>
                c.handleBookingAction(reqId, 'DECLINED', reason)
              }
              onAction={c.handleBookingAction}
              isUpdatingStatus={c.isUpdatingBooking}
            />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: insets.bottom + 40 },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={c.refreshing}
                onRefresh={c.handleRefresh}
                tintColor={theme.colors.primary}
                colors={[theme.colors.primary]}
              />
            }
          >
            {c.activeTab === 'OVERVIEW' && (
              <OverviewTab
                business={c.business}
                media={c.media}
                services={c.services}
                offers={c.offers}
                reviews={c.reviews}
                completeness={c.completeness}
                setupChecklist={c.setupChecklist}
                onRefreshChecklist={() => c.refetchChecklist()}
                isUploadingCover={c.isUploadingQuickCover}
                coverUploadError={c.coverUploadError}
                onQuickChangeCover={() => c.handleQuickChangeCover(false)}
                onOpenEditProfile={() => c.setActiveTab('PROFILE')}
                onRequestVerification={() => c.setIsKycModalOpen(true)}
                isRequestingVerification={c.isRequestingVerification}
                onNavigateTab={c.setActiveTab}
                onAddService={() => c.setIsAddServiceModalOpen(true)}
                onAddOffer={() => c.setIsAddOfferModalOpen(true)}
                onAddPhoto={() => c.setIsAddMediaModalOpen(true)}
              />
            )}

            {c.activeTab === 'PROFILE' && (
              <ProfileTab
                business={c.business}
                onAutoSave={c.handleAutoSaveProfile}
              />
            )}

            {c.activeTab === 'SERVICES' && (
              <ServicesTab
                services={c.services}
                businessRating={c.business.rating}
                onAddService={() => c.setIsAddServiceModalOpen(true)}
                onEditService={c.handleOpenEditServiceModal}
                onDuplicateService={c.handleDuplicateService}
                onToggleServiceStatus={c.handleToggleServiceStatus}
                onArchiveService={serviceId => {
                  const s = c.services.find((x: any) => x.id === serviceId);
                  c.handleArchiveService(
                    serviceId,
                    s?.serviceName || (s as any)?.name || 'Service',
                  );
                }}
                onDeleteService={serviceId => {
                  const s = c.services.find((x: any) => x.id === serviceId);
                  c.handleArchiveService(
                    serviceId,
                    s?.serviceName || (s as any)?.name || 'Service',
                  );
                }}
              />
            )}

            {c.activeTab === 'OFFERS' && (
              <OffersTab
                offers={c.offers}
                isLoading={c.offersLoading || c.offersFetching}
                unavailable={c.offersError}
                onRetry={() => {
                  c.refetchOffers();
                }}
                onAddOffer={() => c.setIsAddOfferModalOpen(true)}
                onToggleStatus={c.handleToggleOfferStatus}
                onDeleteOffer={c.handleDeleteOffer}
              />
            )}

            {c.activeTab === 'AVAILABILITY' && (
              <AvailabilityTab
                businessId={c.business.id}
                services={c.services}
              />
            )}

            {c.activeTab === 'REVIEWS' && (
              <ReviewsTab
                reviews={c.reviews}
                onReply={c.handleOpenReplyModal}
              />
            )}

            {c.activeTab === 'LEADS' && (
              <LeadsTab
                page={c.leadPage}
                data={c.leadPageData}
                loading={c.leadsFetching}
                unavailable={c.leadsError}
                onPageChange={c.setLeadPage}
                onRetry={() => {
                  c.refetchLeads();
                }}
              />
            )}

            {c.activeTab === 'TEAM' && <TeamTab businessId={c.business.id} />}

            {c.activeTab === 'SUPPORT' && (
              <SupportTab businessId={c.business.id} />
            )}

            {c.activeTab === 'SETTINGS' && (
              <SettingsTab
                business={c.business}
                isOpen={c.isOpen}
                onToggleOpen={val => c.handleToggleOpen(val)}
                onToggleBusinessActive={c.handleToggleBusinessActive}
                onRequestVerification={() => c.setIsKycModalOpen(true)}
                isUpdating={c.isUpdatingBusiness || c.isTogglingOpen}
                isRequestingVerification={c.isRequestingVerification}
              />
            )}
          </ScrollView>
        )}

        {/* Modal Dialogs */}
        <EditBusinessProfileModal
          visible={c.isEditProfileModalOpen}
          business={c.business}
          onClose={() => c.setIsEditProfileModalOpen(false)}
          onSave={c.handleSaveProfile}
          isSaving={c.isSavingProfile}
        />

        <ServiceFormModal
          visible={c.isAddServiceModalOpen}
          onClose={() => c.setIsAddServiceModalOpen(false)}
          isEdit={false}
          businessCategory={c.business?.category}
          businessName={c.business?.businessName || (c.business as any)?.name}
          businessCity={c.business?.city}
          serviceName={c.serviceName}
          setServiceName={c.setServiceName}
          serviceType={c.serviceType}
          setServiceType={c.setServiceType}
          servicePrice={c.servicePrice}
          serviceCurrency={c.serviceCurrency}
          setServiceCurrency={c.setServiceCurrency}
          setServicePrice={c.setServicePrice}
          serviceUnit={c.serviceUnit}
          setServiceUnit={c.setServiceUnit}
          serviceDescription={c.serviceDescription}
          setServiceDescription={c.setServiceDescription}
          serviceAttributes={c.serviceAttributes}
          setServiceAttributes={c.setServiceAttributes}
          serviceStatus={c.serviceStatus}
          setServiceStatus={c.setServiceStatus}
          businessMedia={c.media}
          onSubmit={c.handleAddService}
          loading={c.isSubmittingService}
        />

        <ServiceFormModal
          visible={c.isEditServiceModalOpen}
          onClose={() => {
            c.setIsEditServiceModalOpen(false);
          }}
          isEdit={true}
          businessCategory={c.business?.category}
          businessName={c.business?.businessName || (c.business as any)?.name}
          businessCity={c.business?.city}
          serviceName={c.editServiceName}
          setServiceName={c.setEditServiceName}
          serviceType={c.editServiceType}
          setServiceType={c.setEditServiceType}
          servicePrice={c.editServicePrice}
          serviceCurrency={c.editOriginalPrice?.currency}
          setServicePrice={c.setEditServicePrice}
          serviceUnit={c.editServiceUnit}
          setServiceUnit={c.setEditServiceUnit}
          serviceDescription={c.editServiceDescription}
          setServiceDescription={c.setEditServiceDescription}
          serviceAttributes={c.editServiceAttributes}
          setServiceAttributes={c.setEditServiceAttributes}
          serviceStatus={c.editServiceStatus}
          setServiceStatus={c.setEditServiceStatus}
          businessMedia={c.media}
          onSubmit={c.handleUpdateService}
          loading={c.isSubmittingEditService}
        />

        <AddPhotoModal
          visible={c.isAddMediaModalOpen}
          onClose={() => c.setIsAddMediaModalOpen(false)}
          mediaUrl={c.mediaUrl}
          setMediaUrl={c.setMediaUrl}
          mediaType={c.mediaType}
          setMediaType={c.setMediaType}
          onPickImage={c.handlePickMediaFile}
          isUploadingFile={c.isUploadingMediaFile}
          onSubmit={c.handleAddMedia}
          loading={c.isSubmittingMedia}
        />

        <CreateOfferModal
          visible={c.isAddOfferModalOpen}
          onClose={() => c.setIsAddOfferModalOpen(false)}
          title={c.offerTitle}
          setTitle={c.setOfferTitle}
          discountType={c.offerDiscountType}
          setDiscountType={c.setOfferDiscountType}
          discountValue={c.offerDiscountValue}
          setDiscountValue={c.setOfferDiscountValue}
          validityDays={c.offerValidityDays}
          setValidityDays={c.setOfferValidityDays}
          terms={c.offerTerms}
          setTerms={c.setOfferTerms}
          onSubmit={c.handleCreateOffer}
          loading={c.isSubmittingOffer}
        />

        <ReplyReviewModal
          visible={c.isReplyModalOpen}
          onClose={() => {
            c.setIsReplyModalOpen(false);
          }}
          selectedReview={c.selectedReview}
          replyText={c.replyText}
          setReplyText={c.setReplyText}
          onSubmit={c.handleSubmitReply}
          loading={c.isSubmittingReply}
        />

        <KycVerificationModal
          visible={c.isKycModalOpen}
          businessId={c.business.id}
          businessName={c.business.businessName}
          category={c.business.category}
          onClose={() => c.setIsKycModalOpen(false)}
          onSubmit={docs => c.handleRequestVerification(docs)}
          isSubmitting={c.isRequestingVerification}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  notFoundContainer: {
    flex: 1,
    paddingHorizontal: 16,
  },
  notFoundHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFoundContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
