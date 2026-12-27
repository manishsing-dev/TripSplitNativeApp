import { reviewBusinessListingPrice } from '../../../../utils/listingPrice';
import { Business } from '../../../../types/local.types';

export interface CategoryGroup {
  id: string;
  label: string;
  emoji: string;
  aliases: string[];
}

export const CATEGORY_GROUPS: CategoryGroup[] = [
  {
    id: 'all',
    label: 'All Places',
    emoji: '✨',
    aliases: ['all'],
  },
  {
    id: 'stay',
    label: 'Stays & Hotels',
    emoji: '🏨',
    aliases: [
      'stay',
      'hotel',
      'resort',
      'homestay',
      'hostel',
      'villa',
      'lodge',
      'guest_house',
      'bnb',
      'camp',
    ],
  },
  {
    id: 'dining',
    label: 'Cafes & Dining',
    emoji: '🍽️',
    aliases: [
      'dining',
      'restaurant',
      'cafe',
      'bakery',
      'bar',
      'food',
      'bistro',
      'eatery',
      'pub',
      'kitchen',
    ],
  },
  {
    id: 'rental',
    label: 'Scooters & Bikes',
    emoji: '🛵',
    aliases: [
      'rental',
      'bike_rental',
      'car_rental',
      'transport',
      'cab',
      'taxi',
      'scooter',
      'bike',
      'car',
      'vehicle',
    ],
  },
  {
    id: 'activity',
    label: 'Activities & Tours',
    emoji: '🏄',
    aliases: [
      'activity',
      'tour',
      'tour_operator',
      'tour_guide',
      'activity_provider',
      'experience',
      'adventure',
      'trek',
      'water_sports',
    ],
  },
  {
    id: 'photographer',
    label: 'Photographers',
    emoji: '📸',
    aliases: ['photographer', 'photo', 'photography', 'videographer', 'shoot'],
  },
  {
    id: 'travel_agent',
    label: 'Travel Agents',
    emoji: '🧭',
    aliases: ['travel_agent', 'agent', 'agency', 'trip_planner', 'concierge'],
  },
  {
    id: 'shop',
    label: 'Local Shops',
    emoji: '🛍️',
    aliases: ['shop', 'store', 'retail', 'market', 'boutique', 'souvenir'],
  },
];

/**
 * Robust category matching that checks exact match and category family aliases.
 * Matches 'stay' in DB with 'hotel', 'resort', 'homestay', etc.
 */
export function matchesCategory(
  businessCategory?: string,
  targetCategoryId?: string,
): boolean {
  if (!targetCategoryId || targetCategoryId === 'all') return true;
  if (!businessCategory) return false;

  const biz = businessCategory.trim().toLowerCase();
  const target = targetCategoryId.trim().toLowerCase();

  if (biz === target) return true;

  const group = CATEGORY_GROUPS.find(
    g => g.id === target || g.aliases.includes(target),
  );

  if (group) {
    return group.aliases.some(
      alias => biz.includes(alias) || alias.includes(biz),
    );
  }

  return biz.includes(target);
}

/**
 * Standard Haversine distance formula in kilometers
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Resolves the effective distance in km for a business given user coordinates
 */
export function getBusinessDistanceKm(
  business: Business,
  userCoords: { lat: number; lng: number } | null,
): number | null {
  if (typeof business.distanceKm === 'number' && business.distanceKm >= 0) {
    return business.distanceKm;
  }
  const lat = business.latitude ?? (business.location as any)?.latitude;
  const lng = business.longitude ?? (business.location as any)?.longitude;
  if (userCoords && typeof lat === 'number' && typeof lng === 'number') {
    return calculateDistanceKm(userCoords.lat, userCoords.lng, lat, lng);
  }
  return null;
}

/**
 * Resolves the minimum price for a business
 */
export function getBusinessPriceMinor(business: Business): number | null {
  return reviewBusinessListingPrice(business)?.minor ?? null;
}
