// types/travelPlan.types.ts

export interface IChecklistItem {
  _id?: string;
  item: string;
  checked: boolean;
  priority?: 'low' | 'medium' | 'high';
  dueDate?: string;
  category?: string;
}
export interface IContact {
  _id?: string;
  type: 'emergency' | 'insurance' | 'hotel' | 'embassy' | 'localEmergency';
  name: string;
  phone: string;
  email?: string;
  address?: string;
  relation?: string;
  provider?: string;
  policyNo?: string;
  coverage?: string;
  country?: string;
  workingHours?: string;
  notes?: string;
  isPrimary?: boolean;
}
export type ItineraryActivityCategory =
  | 'sightseeing'
  | 'food'
  | 'stay'
  | 'transit'
  | 'activity'
  | 'shopping'
  | 'other';

export interface IItineraryVendorRef {
  isWakeruPartner?: boolean;
  businessId?: string;
  serviceId?: string;
  businessNameSnapshot?: string;
  serviceTitleSnapshot?: string;
  schedulingMode?: 'DATE_RANGE' | 'ROUTE_DISPATCH' | 'TIME_SLOT';
}

export interface IItineraryActivity {
  _id?: string;
  time: string;
  activity: string;
  category?: ItineraryActivityCategory;
  location?: string;
  cost?: number;
  currency?: string;
  notes?: string;
  vendorRef?: IItineraryVendorRef;
}

export interface IItineraryDay {
  _id?: string;
  date: string;
  day: string;
  destination: string;
  transport: string;
  accommodation: string;
  notes: string;
  stopId?: string;
  location?: string;
  activities?: IItineraryActivity[];
  meals?: Record<string, any>;
  morningActivity?: string;
  afternoonActivity?: string;
  sunsetActivity?: string;
  eveningActivity?: string;
  transitNotes?: string;
}

export interface IFlightDetail {
  _id?: string;
  type: 'departure' | 'return' | 'connecting';
  airline: string;
  flightNo: string;
  from: string;
  to: string;
  date: string;
  time: string;
  duration?: string;
  terminal?: string;
  gate?: string;
  bookingRef?: string;
  cost?: number;
  currency?: string;
  confirmationNo?: string;
  status?: 'confirmed' | 'pending' | 'cancelled';
}

export interface IAccommodationDetail {
  _id?: string;
  hotelName: string;
  address: string;
  checkIn: string;
  checkOut: string;
  confirmationNo: string;
  contact: string;
  notes: string;
  cost?: number;
  status?: 'confirmed' | 'pending' | 'cancelled';
}

export interface ITransportDetail {
  _id?: string;
  type:
    | 'train'
    | 'bus'
    | 'taxi'
    | 'ferry'
    | 'cab'
    | 'car rental'
    | 'car-rental'
    | 'flight'
    | 'other';
  operator: string;
  pnr: string;
  from: string;
  to: string;
  date: string;
  time: string;
  duration?: string;
  bookingRef?: string;
  notes: string;
  cost?: number;
  currency?: string;
  status?: 'confirmed' | 'pending' | 'cancelled';
}

export interface IPackingItem {
  _id?: string;
  id?: string;
  scope?: 'personal' | 'shared';
  ownerUserId?: string;
  isPrivate?: boolean;
  assignedTo?: string | null;
  name: string;
  checked: boolean;
  quantity?: number;
  priority?: 'essential' | 'recommended' | 'optional';
}

export interface IPackingCategory {
  _id?: string;
  id?: string;
  category: string;
  icon?: string;
  items: IPackingItem[];
}

export interface IDocumentDetail {
  _id?: string;
  type:
    | 'passport'
    | 'visa'
    | 'insurance'
    | 'ticket'
    | 'reservation'
    | 'vaccination'
    | 'other';
  name: string;
  number?: string;
  documentNumber?: string;
  ownerUserId?: string;
  isPrivate?: boolean;
  issueDate?: string;
  expiryDate?: string;
  verified: boolean;
  notes?: string;
}

export interface IBudgetOverview {
  total: number;
  spent: number;
  currency: string;
  flights: number;
  accommodation: number;
  transport: number;
  food: number;
  activities: number;
  shopping: number;
  miscellaneous: number;
}

export interface IPlanningProgress {
  overall: number;
  checklist: number;
  packing: number;
  bookings: number;
  documents: number;
}

export interface ITravelPlan {
  _id: string;
  tripId: string;
  version?: number;
  itineraryRevisionProtocol?: string;
  tripStatus?: 'planning' | 'active' | 'completed' | 'cancelled';
  tripDaysUntil?: number;
  groupSize?: number;
  purpose: string;
  travelStyle?: 'luxury' | 'comfort' | 'backpacking' | 'business';
  budgetOverview: IBudgetOverview;
  packingScopeVersion?: 1;
  planningProgress: IPlanningProgress;
  checklist: IChecklistItem[];
  itinerary: IItineraryDay[];
  flightDetails: IFlightDetail[];
  accommodationDetails: IAccommodationDetail[];
  transportDetails: ITransportDetail[];
  packingList: IPackingCategory[];
  documents: IDocumentDetail[];
  essentialDocumentsVerified?: boolean;
  importantContacts: IContact[];
  notes: string;
  travelGoals: string[];
  createdAt: string;
  updatedAt: string;
}
