import React, { useState, useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity, Text } from 'react-native';
import { useTheme } from '../../../../../providers/ThemeProvider';
import AppIcon from '../../../../../components/common/AppIcon';
import { ServiceCard } from '../../../../../components/vendor/ServiceCard';
import { EmptyState } from '../../../../../components/ui';
import {
  BusinessService,
  ServiceStatus,
} from '../../../../../types/local.types';
import { haptics } from '../../../../../utils/haptics';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../../../../../components/ui/CompactFilterToolbar';

interface ServicesTabProps {
  services: BusinessService[];
  businessRating?: number;
  onAddService: () => void;
  onEditService: (service: BusinessService) => void;
  onDuplicateService?: (serviceId: string) => void;
  onToggleServiceStatus?: (
    serviceId: string,
    nextStatus: 'published' | 'paused',
  ) => void;
  onArchiveService?: (serviceId: string) => void;
  onDeleteService: (serviceId: string) => void;
}

type ServiceStatusFilter =
  'all' | 'published' | 'pending_review' | 'draft' | 'paused' | 'rejected';
type ServiceCategoryFilter =
  'all' | 'rooms' | 'dining' | 'packages' | 'rentals';

export function ServicesTab({
  services,
  businessRating,
  onAddService,
  onEditService,
  onDuplicateService,
  onToggleServiceStatus,
  onArchiveService,
  onDeleteService,
}: ServicesTabProps) {
  const theme = useTheme();
  const [statusFilter, setStatusFilter] = useState<ServiceStatusFilter>('all');
  const [filter, setFilter] = useState<ServiceCategoryFilter>('all');

  const safeServices: BusinessService[] = useMemo(() => {
    const rawList = Array.isArray(services)
      ? services
      : Array.isArray((services as any)?.services)
        ? (services as any).services
        : Array.isArray((services as any)?.data)
          ? (services as any).data
          : [];
    return rawList.filter((s: BusinessService) => s?.status !== 'archived');
  }, [services]);

  const getServiceStatus = (svc: BusinessService): ServiceStatus => {
    if (svc.status) return svc.status;
    return svc.isAvailable === false ? 'paused' : 'published';
  };

  const matchesCategory = (
    svc: BusinessService,
    cat: ServiceCategoryFilter,
  ): boolean => {
    if (cat === 'all') return true;
    const st = (
      (svc.serviceType || (svc as any).category || '') as string
    ).toLowerCase();
    if (cat === 'rooms') {
      return (
        st.includes('room') ||
        st.includes('stay') ||
        st.includes('suite') ||
        st.includes('villa') ||
        st.includes('cottage') ||
        st.includes('tent')
      );
    }
    if (cat === 'dining') {
      return (
        st.includes('din') ||
        st.includes('food') ||
        st.includes('rest') ||
        st.includes('cafe') ||
        st.includes('meal') ||
        st.includes('beverage')
      );
    }
    if (cat === 'packages') {
      return (
        st.includes('pack') ||
        st.includes('tour') ||
        st.includes('act') ||
        st.includes('trip') ||
        st.includes('exp')
      );
    }
    if (cat === 'rentals') {
      return (
        st.includes('rent') ||
        st.includes('bike') ||
        st.includes('car') ||
        st.includes('vehicle') ||
        st.includes('cab')
      );
    }
    return true;
  };

  const statusCounts = useMemo(
    () => ({
      all: safeServices.length,
      published: safeServices.filter(s => getServiceStatus(s) === 'published')
        .length,
      pending_review: safeServices.filter(
        s => getServiceStatus(s) === 'pending_review',
      ).length,
      draft: safeServices.filter(s => getServiceStatus(s) === 'draft').length,
      paused: safeServices.filter(s => getServiceStatus(s) === 'paused').length,
      rejected: safeServices.filter(s => getServiceStatus(s) === 'rejected')
        .length,
    }),
    [safeServices],
  );

  const counts = useMemo(
    () => ({
      all: safeServices.length,
      rooms: safeServices.filter(s => matchesCategory(s, 'rooms')).length,
      dining: safeServices.filter(s => matchesCategory(s, 'dining')).length,
      packages: safeServices.filter(s => matchesCategory(s, 'packages')).length,
      rentals: safeServices.filter(s => matchesCategory(s, 'rentals')).length,
    }),
    [safeServices],
  );

  const filteredServices = useMemo(() => {
    return safeServices.filter(s => {
      if (!matchesCategory(s, filter)) return false;
      if (statusFilter === 'all') return true;
      return getServiceStatus(s) === statusFilter;
    });
  }, [safeServices, filter, statusFilter]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={[styles.title, { color: theme.colors.textPrimary }]}>
            Services ({safeServices.length})
          </Text>
          <Text
            style={[styles.subtitle, { color: theme.colors.textSecondary }]}
          >
            Publish, pause, duplicate, or edit offerings
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            haptics.light();
            onAddService();
          }}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
        >
          <AppIcon name="plus" size={13} color={theme.colors.textInverse} />
          <Text
            style={[styles.addBtnText, { color: theme.colors.textInverse }]}
          >
            Add Service
          </Text>
        </TouchableOpacity>
      </View>

      {safeServices.length > 0 && (
        <CompactFilterToolbar
          activeCount={
            Number(statusFilter !== 'all') + Number(filter !== 'all')
          }
          onReset={() => {
            setStatusFilter('all');
            setFilter('all');
          }}
        >
          <CompactFilterGroup<ServiceStatusFilter>
            label="Service status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: 'all', label: `All (${statusCounts.all})` },
              {
                id: 'published',
                label: `Published (${statusCounts.published})`,
              },
              {
                id: 'pending_review',
                label: `Pending Review (${statusCounts.pending_review})`,
              },
              { id: 'draft', label: `Drafts (${statusCounts.draft})` },
              { id: 'paused', label: `Paused (${statusCounts.paused})` },
              {
                id: 'rejected',
                label: `Changes Requested (${statusCounts.rejected})`,
              },
            ]}
          />
          <CompactFilterGroup<ServiceCategoryFilter>
            label="Service category"
            value={filter}
            onChange={value => {
              haptics.selection();
              setFilter(value);
            }}
            options={[
              { id: 'all', label: `All Types (${counts.all})` },
              { id: 'rooms', label: `Rooms & Stays (${counts.rooms})` },
              { id: 'dining', label: `Dining & Food (${counts.dining})` },
              { id: 'packages', label: `Packages (${counts.packages})` },
              { id: 'rentals', label: `Rentals (${counts.rentals})` },
            ]}
          />
        </CompactFilterToolbar>
      )}

      {filteredServices.length === 0 ? (
        <EmptyState
          icon="package"
          title={
            safeServices.length === 0
              ? 'No services added yet'
              : 'No matching services'
          }
          description={
            safeServices.length === 0
              ? 'Add rooms, dining items, rentals, or tours so travelers can book with you.'
              : 'Try clearing the status or category filter.'
          }
          actionLabel={
            safeServices.length === 0 ? 'Add Service' : 'Show All Services'
          }
          onAction={
            safeServices.length === 0
              ? onAddService
              : () => {
                  setFilter('all');
                  setStatusFilter('all');
                }
          }
        />
      ) : (
        filteredServices.map(svc => (
          <ServiceCard
            key={svc.id}
            service={svc}
            isVendor={true}
            businessRating={businessRating}
            onEdit={() => onEditService(svc)}
            onDuplicate={
              onDuplicateService ? () => onDuplicateService(svc.id) : undefined
            }
            onToggleStatus={
              onToggleServiceStatus
                ? next => onToggleServiceStatus(svc.id, next)
                : undefined
            }
            onArchive={
              onArchiveService
                ? () => onArchiveService(svc.id)
                : () => onDeleteService(svc.id)
            }
          />
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    marginBottom: 4,
  },
  filterTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterTabText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
