import React from 'react';
import { View } from 'react-native';
import {
  CompactFilterGroup,
  CompactFilterToolbar,
} from '../../ui/CompactFilterToolbar';
import type { SortOption } from './ExpenseMappers';

const CATEGORIES = [
  'all',
  'food',
  'stay',
  'transport',
  'activity',
  'shopping',
  'health',
  'other',
  'archived',
];
const CATEGORY_EMOJIS: Record<string, string> = {
  all: '📋',
  food: '🍽️',
  stay: '🏨',
  transport: '🚗',
  activity: '🎯',
  shopping: '🛍️',
  health: '💊',
  other: '📌',
  archived: '📦',
};
const SORT_OPTIONS = [
  { id: 'date_desc', label: 'Newest First' },
  { id: 'date_asc', label: 'Oldest First' },
  { id: 'amount_desc', label: 'Highest Amount' },
  { id: 'amount_asc', label: 'Lowest Amount' },
] as const;

interface CategoryFiltersProps {
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  sortBy: SortOption;
  onSelectSort: (sort: SortOption) => void;
}
export function CategoryFilters({
  selectedCategory,
  onSelectCategory,
  sortBy,
  onSelectSort,
}: CategoryFiltersProps) {
  return (
    <View style={{ marginBottom: 12 }}>
      <CompactFilterToolbar
        activeCount={Number(selectedCategory !== 'all')}
        onReset={() => onSelectCategory('all')}
      >
        <CompactFilterGroup
          label="Expense category"
          options={CATEGORIES.map(id => ({
            id,
            label: `${CATEGORY_EMOJIS[id]} ${id.charAt(0).toUpperCase() + id.slice(1)}`,
          }))}
          value={selectedCategory}
          onChange={onSelectCategory}
        />
        <CompactFilterGroup<SortOption>
          label="Sort by"
          options={SORT_OPTIONS}
          value={sortBy}
          onChange={onSelectSort}
        />
      </CompactFilterToolbar>
    </View>
  );
}
