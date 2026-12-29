// components/friends/FilterBar.tsx
import React, { useMemo } from 'react';
import { View } from 'react-native';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../ui/CompactFilterToolbar';

export type FilterOption =
  | 'All'
  | 'Favorites'
  | 'Recent'
  | 'Most Active'
  | 'Frequent Travelers'
  | 'Pending Requests'
  | 'Blocked'
  | 'Admins'
  | 'Mutual Friends'
  | 'Online';

interface FilterBarProps {
  search?: React.ReactNode;
  filters: FilterOption[];
  activeFilter: FilterOption;
  onSelectFilter: (filter: FilterOption) => void;
}

const FILTER_ICONS: Record<FilterOption, string> = {
  All: 'layers',
  Favorites: 'star',
  Recent: 'clock',
  'Most Active': 'zap',
  'Frequent Travelers': 'compass',
  'Pending Requests': 'inbox',
  Blocked: 'slash',
  Admins: 'shield',
  'Mutual Friends': 'users',
  Online: 'activity',
};

export function FilterBar({
  search,
  filters,
  activeFilter,
  onSelectFilter,
}: FilterBarProps) {
  const tabs = useMemo(
    () =>
      filters.map(filter => ({
        id: filter,
        label: filter,
        icon: FILTER_ICONS[filter] || 'tag',
      })),
    [filters],
  );

  return (
    <View style={{ marginVertical: 4 }}>
      <CompactFilterToolbar
        search={search}
        title="Friend filters"
        activeCount={Number(activeFilter !== 'All')}
        onReset={() => onSelectFilter('All')}
      >
        <CompactFilterGroup
          label="Status"
          options={tabs}
          value={activeFilter}
          onChange={onSelectFilter}
        />
      </CompactFilterToolbar>
    </View>
  );
}
