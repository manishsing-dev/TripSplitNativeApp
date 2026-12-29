import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import {
  CompactFilterToolbar,
  CompactFilterGroup,
} from '../ui/CompactFilterToolbar';
import { BusinessCategory } from '../../types/local.types';
import { useMasterBootstrap } from '../../hooks/useLocal';
import { haptics } from '../../utils/haptics';

interface CategoryFilterBarProps {
  selectedCategory?: string;
  onSelectCategory: (category?: string) => void;
}

interface FilterCategory {
  label: string;
  value?: BusinessCategory;
  emoji?: string;
}

const CATEGORY_EMOJIS: Record<string, string> = {
  all: '✨',
  hotel: '🏨',
  resort: '🌴',
  homestay: '🏡',
  hostel: '🛏️',
  restaurant: '🍽️',
  cafe: '☕',
  bakery: '🥐',
  bike_rental: '🛵',
  car_rental: '🚙',
  cab: '🚕',
  taxi: '🚕',
  tour_operator: '🧭',
  tour_guide: '🗺️',
  activity_provider: '🏄',
  shop: '🛍️',
  photographer: '📸',
  stay: '🏨',
  dining: '🍽️',
  transport: '🚕',
  rental: '🛵',
  activity: '🏄',
};

function CategoryFilterBarComponent({
  selectedCategory,
  onSelectCategory,
}: CategoryFilterBarProps) {
  const { activeBusinessCategories, resolveLabel } = useMasterBootstrap();

  const categories = useMemo<FilterCategory[]>(() => {
    const mapped = activeBusinessCategories.map(item => {
      const val = (
        item.slug ||
        item.id ||
        ''
      ).toLowerCase() as BusinessCategory;
      const emoji =
        typeof item.metadata?.emoji === 'string'
          ? item.metadata.emoji
          : CATEGORY_EMOJIS[val] || '📍';
      return {
        label: resolveLabel(item, undefined, item.name || item.slug),
        value: val,
        emoji,
      };
    });
    return [{ label: 'All Places', value: undefined, emoji: '✨' }, ...mapped];
  }, [activeBusinessCategories, resolveLabel]);

  const handleSelect = (val?: BusinessCategory) => {
    haptics.selection();
    onSelectCategory(val);
  };

  return (
    <View style={styles.container}>
      <CompactFilterToolbar
        activeCount={Number(Boolean(selectedCategory))}
        onReset={() => handleSelect(undefined)}
      >
        <CompactFilterGroup
          label="Place category"
          options={categories.map(cat => ({
            id: cat.value || '',
            label: `${cat.emoji || '📍'} ${cat.label}`,
          }))}
          value={selectedCategory?.toLowerCase() || ''}
          onChange={value =>
            handleSelect(value ? (value as BusinessCategory) : undefined)
          }
        />
      </CompactFilterToolbar>
    </View>
  );
}

export const CategoryFilterBar = React.memo(CategoryFilterBarComponent);

const styles = StyleSheet.create({
  container: { marginVertical: 10, paddingHorizontal: 16 },
});
