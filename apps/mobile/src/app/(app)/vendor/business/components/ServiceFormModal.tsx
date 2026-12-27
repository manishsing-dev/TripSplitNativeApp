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
import { VendorServicePhotoField } from '../../../../../components/vendor/VendorServicePhotoField';
import { VendorInventoryFields } from '../../../../../components/vendor/VendorInventoryFields';
import { VendorCatalogPicker } from '../../../../../components/vendor/VendorCatalogPicker';
import { LiveListingPreviewBanner } from '../../../../../components/vendor/LiveListingPreviewBanner';
import { DynamicSchemaForm } from '../../../../../components/local';
import { useVendorServiceCatalog } from '../../../../../hooks/useVendorServiceCatalog';
import {
  vendorCatalogSelection,
  explicitInventory,
} from '../../../../../utils/vendorServiceCatalog';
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
  serviceStatus = 'draft',
  setServiceStatus,
  businessMedia = [],
  onSubmit,
  loading,
}) => {
  const theme = useTheme();
  const catalog = useVendorServiceCatalog(
    businessCategory,
    serviceType,
    visible,
  );
  const catalogue = catalog.isError || catalog.isFetching ? null : catalog.data;
  const selection = vendorCatalogSelection(catalogue, serviceType, serviceUnit);
  const blueprint = selection.validType
    ? catalogue?.selectedService?.blueprint
    : null;
  const canSave =
    selection.validType &&
    selection.validUnit &&
    explicitInventory(serviceAttributes) !== null &&
    (serviceStatus !== 'published' || selection.mayRequestPublication);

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
        {catalog.isFetching ? (
          <Typography variant="caption">
            Checking regional master data…
          </Typography>
        ) : null}
        {catalog.isError ? (
          <Button
            title="Retry service catalog"
            variant="secondary"
            onPress={() => void catalog.refetch()}
          />
        ) : null}
        {isEdit ? (
          <Typography variant="body">
            {catalogue?.serviceTypes.find(row => row.slug === serviceType)
              ?.label ||
              serviceType ||
              'Unassigned'}{' '}
            · existing type
          </Typography>
        ) : (
          <VendorCatalogPicker
            label="Service category"
            options={catalogue?.serviceTypes ?? []}
            value={serviceType}
            onChange={next => {
              if (next === serviceType) return;
              setServiceType(next);
              setServiceUnit('');
              setServiceAttributes({});
            }}
          />
        )}
        {catalogue?.selectedService?.capabilities?.isQuoteOnly ? (
          <Typography variant="caption">
            Quote-first · travelers request a quote. No online payment.
          </Typography>
        ) : null}

        <VendorServicePhotoField
          key={serviceType}
          value={serviceAttributes.imageUrl}
          onChange={url =>
            setServiceAttributes({ ...serviceAttributes, imageUrl: url })
          }
          disabled={loading}
        />
        <VendorInventoryFields
          capabilities={
            selection.validType
              ? catalogue?.selectedService?.capabilities
              : null
          }
          values={serviceAttributes}
          onChange={setServiceAttributes}
        />
        {blueprint?.vendorFormSchema?.fields?.length ? (
          <View style={{ marginTop: 14 }}>
            <DynamicSchemaForm
              title="Service details"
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
            <VendorCatalogPicker
              label="Pricing unit"
              options={catalogue?.priceUnits ?? []}
              value={serviceUnit}
              onChange={setServiceUnit}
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
        {isEdit && setServiceStatus && (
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
                  { key: 'published', label: 'Request publication' },
                  { key: 'draft', label: 'Draft (Hidden)' },
                  { key: 'paused', label: 'Paused' },
                ] as const
              ).map(opt => {
                const isSelected = serviceStatus === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setServiceStatus(opt.key)}
                    disabled={
                      opt.key === 'published' &&
                      !selection.mayRequestPublication
                    }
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
                  : 'Save Private Service'
            }
            variant="primary"
            size="md"
            onPress={onSubmit}
            loading={loading}
            disabled={!canSave || loading}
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
