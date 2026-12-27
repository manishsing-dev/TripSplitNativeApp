import React from 'react';
import {
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../../../../../providers/ThemeProvider';
import { BottomSheet } from '../../../../../components/ui/BottomSheet';
import { Typography } from '../../../../../components/ui/Typography';
import { Button } from '../../../../../components/ui/Button';
import { ServiceFacilityForm } from '../../../../../components/vendor/ServiceFacilityForm';
import { MasterUnitDropdown } from '../../../../../components/vendor/MasterUnitDropdown';
import { LiveListingPreviewBanner } from '../../../../../components/vendor/LiveListingPreviewBanner';
import { DynamicSchemaForm } from '../../../../../components/local';
import { useServiceBlueprint } from '../../../../../hooks/useLocal';
import { getServiceTypeOptionsForCategory } from '../../../../../constants/serviceCatalog';
import type { ServiceStatus } from '../../../../../types/local.types';

export interface ServiceFormModalProps {
  visible: boolean;
  onClose: () => void;
  isEdit?: boolean;
  businessCategory?: string;
  businessName?: string;
  businessCity?: string;
  serviceName: string;
  setServiceName: (v: string) => void;
  serviceType: string;
  setServiceType: (v: string) => void;
  servicePrice: string;
  serviceCurrency?: string;
  setServiceCurrency?: (v: string) => void;
  setServicePrice: (v: string) => void;
  serviceUnit: string;
  setServiceUnit: (v: string) => void;
  serviceDescription: string;
  setServiceDescription: (v: string) => void;
  serviceAttributes: Record<string, any>;
  setServiceAttributes: (v: Record<string, any>) => void;
  serviceStatus?: ServiceStatus;
  setServiceStatus?: (s: ServiceStatus) => void;
  businessMedia?: any[];
  onSubmit: () => void;
  loading: boolean;
}

export const ServiceFormModal: React.FC<ServiceFormModalProps> = ({
  visible,
  onClose,
  isEdit = false,
  businessCategory,
  businessName,
  businessCity,
  serviceName,
  setServiceName,
  serviceType,
  setServiceType,
  servicePrice,
  serviceCurrency,
  setServiceCurrency,
  setServicePrice,
  serviceUnit,
  setServiceUnit,
  serviceDescription,
  setServiceDescription,
  serviceAttributes,
  setServiceAttributes,
  serviceStatus = 'published',
  setServiceStatus,
  businessMedia = [],
  onSubmit,
  loading,
}) => {
  const theme = useTheme();
  const mappedServiceTypes = getServiceTypeOptionsForCategory(businessCategory);
  const blueprintSlug =
    serviceType === 'room' ? 'hotel' : serviceType || 'hotel';
  const { data: blueprint } = useServiceBlueprint(
    visible ? blueprintSlug : undefined,
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={isEdit ? 'Edit Service' : 'Add New Service'}
      snapPoints={['82%', '94%']}
      scrollable={false}
      testID="service-form-sheet"
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Service Name */}
        <Typography
          variant="caption"
          weight="bold"
          style={[styles.modalLabel, { color: theme.colors.textSecondary }]}
        >
          SERVICE NAME *
        </Typography>
        <TextInput
          style={[
            styles.modalInput,
            {
              color: theme.colors.textPrimary,
              borderColor: theme.colors.borderDefault,
              backgroundColor: theme.colors.surfaceMuted,
            },
          ]}
          placeholder="e.g. Deluxe Room, Sunset Tour, Bike Rental"
          placeholderTextColor={theme.colors.textTertiary}
          value={serviceName}
          onChangeText={setServiceName}
        />

        {/* Service Type Chips */}
        <Typography
          variant="caption"
          weight="bold"
          style={[
            styles.modalLabel,
            { color: theme.colors.textSecondary, marginTop: 12 },
          ]}
        >
          SERVICE CATEGORY
        </Typography>
        <View style={styles.chipGrid}>
          {mappedServiceTypes.map(type => {
            const isSelected = serviceType === type.value;
            return (
              <TouchableOpacity
                key={type.value}
                onPress={() => {
                  setServiceType(type.value);
                  if (
                    !serviceUnit ||
                    serviceUnit === 'per night' ||
                    serviceUnit === 'per person'
                  ) {
                    setServiceUnit(type.defaultUnit);
                  }
                }}
                style={[
                  styles.modalChip,
                  {
                    backgroundColor: isSelected
                      ? theme.colors.primary
                      : theme.colors.surface,
                    borderColor: isSelected
                      ? theme.colors.primary
                      : theme.colors.borderLight,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  weight={isSelected ? 'bold' : 'normal'}
                  style={{
                    color: isSelected
                      ? theme.colors.textInverse
                      : theme.colors.textSecondary,
                  }}
                >
                  {type.label}
                </Typography>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Category-Specific Facilities & Configuration (Rooms, Dining, Rentals, Tours) */}
        <ServiceFacilityForm
          serviceType={serviceType}
          businessCategory={businessCategory}
          attributes={serviceAttributes}
          onChangeAttributes={setServiceAttributes}
          onSelectPresetName={(suggested: string) => {
            if (!serviceName.trim()) setServiceName(suggested);
          }}
          businessMedia={businessMedia}
        />

        {blueprint?.vendorFormSchema?.fields?.length ? (
          <View style={{ marginTop: 14 }}>
            <DynamicSchemaForm
              title="Universal Category Fields"
              schema={blueprint.vendorFormSchema}
              values={serviceAttributes}
              onChange={setServiceAttributes}
            />
          </View>
        ) : null}

        {!isEdit ? (
          <View style={{ marginTop: 12 }}>
            <Typography
              variant="caption"
              weight="bold"
              style={styles.modalLabel}
            >
              CURRENCY (ISO CODE) *
            </Typography>
            <TextInput
              style={[
                styles.modalInput,
                {
                  color: theme.colors.textPrimary,
                  borderColor: theme.colors.borderDefault,
                },
              ]}
              value={serviceCurrency || ''}
              onChangeText={v => setServiceCurrency?.(v.toUpperCase())}
              autoCapitalize="characters"
              maxLength={3}
              placeholder="e.g. INR, JPY, KWD"
              placeholderTextColor={theme.colors.textTertiary}
            />
          </View>
        ) : !serviceCurrency ? (
          <Typography variant="caption">
            Saved price currency is unavailable. Only non-price details can be
            edited.
          </Typography>
        ) : null}
        {/* Price and Unit Row */}
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.modalLabel, { color: theme.colors.textSecondary }]}
            >
              PRICE ({serviceCurrency || 'currency required'}) *
            </Typography>
            <TextInput
              style={[
                styles.modalInput,
                {
                  color: theme.colors.textPrimary,
                  borderColor: theme.colors.borderDefault,
                  backgroundColor: theme.colors.surface,
                },
              ]}
              placeholder="e.g. 1500"
              placeholderTextColor={theme.colors.textTertiary}
              value={servicePrice}
              onChangeText={setServicePrice}
              editable={!isEdit || Boolean(serviceCurrency)}
              keyboardType="decimal-pad"
            />
          </View>

          <View style={{ flex: 1 }}>
            <Typography
              variant="caption"
              weight="bold"
              style={[styles.modalLabel, { color: theme.colors.textSecondary }]}
            >
              UNIT *
            </Typography>
            <MasterUnitDropdown
              value={serviceUnit}
              onChange={setServiceUnit}
              serviceType={serviceType}
              businessCategory={businessCategory}
              inline
            />
          </View>
        </View>

        {/* Description */}
        <Typography
          variant="caption"
          weight="bold"
          style={[
            styles.modalLabel,
            { color: theme.colors.textSecondary, marginTop: 12 },
          ]}
        >
          DESCRIPTION
        </Typography>
        <TextInput
          style={[
            styles.modalInput,
            {
              height: 80,
              textAlignVertical: 'top',
              color: theme.colors.textPrimary,
              borderColor: theme.colors.borderDefault,
              backgroundColor: theme.colors.surface,
            },
          ]}
          placeholder="What is included in this service?"
          placeholderTextColor={theme.colors.textTertiary}
          value={serviceDescription}
          onChangeText={setServiceDescription}
          multiline
        />

        {/* Visibility Status Selector (Published | Draft | Paused) */}
        {setServiceStatus && (
          <>
            <Typography
              variant="caption"
              weight="bold"
              style={[
                styles.modalLabel,
                { color: theme.colors.textSecondary, marginTop: 12 },
              ]}
            >
              VISIBILITY STATUS
            </Typography>
            <View style={styles.chipGrid}>
              {(
                [
                  { key: 'published', label: 'Published (Live)' },
                  { key: 'draft', label: 'Draft (Hidden)' },
                  { key: 'paused', label: 'Paused' },
                ] as const
              ).map(opt => {
                const isSelected = serviceStatus === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setServiceStatus(opt.key)}
                    style={[
                      styles.modalChip,
                      {
                        backgroundColor: isSelected
                          ? theme.colors.primary
                          : theme.colors.surface,
                        borderColor: isSelected
                          ? theme.colors.primary
                          : theme.colors.borderLight,
                      },
                    ]}
                  >
                    <Typography
                      variant="caption"
                      weight={isSelected ? 'bold' : 'normal'}
                      style={{
                        color: isSelected
                          ? theme.colors.textInverse
                          : theme.colors.textSecondary,
                      }}
                    >
                      {opt.label}
                    </Typography>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        {/* Live Traveler Card Preview */}
        <View style={{ marginTop: 18 }}>
          <LiveListingPreviewBanner
            businessName={businessName}
            category={businessCategory}
            city={businessCity}
            coverPhotoUrl={
              serviceAttributes?.imageUrl ||
              (Array.isArray(businessMedia) ? businessMedia[0]?.url : undefined)
            }
            reviewCount={0}
            serviceName={serviceName}
            serviceType={serviceType}
            basePriceMajor={servicePrice}
            currency={serviceCurrency}
            priceUnit={serviceUnit}
            attributes={serviceAttributes}
          />
        </View>

        {/* Modal Buttons */}
        <View
          style={{
            flexDirection: 'row',
            gap: 12,
            marginTop: 20,
            marginBottom: 16,
          }}
        >
          <Button
            title="Cancel"
            variant="secondary"
            size="md"
            onPress={onClose}
            style={{ flex: 1 }}
          />
          <Button
            title={
              loading
                ? isEdit
                  ? 'Saving...'
                  : 'Adding...'
                : isEdit
                  ? 'Save Changes'
                  : 'Create Service'
            }
            variant="primary"
            size="md"
            onPress={onSubmit}
            loading={loading}
            style={{ flex: 1 }}
          />
        </View>
      </ScrollView>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    padding: 20,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalLabel: {
    fontSize: 11,
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  modalChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
});
