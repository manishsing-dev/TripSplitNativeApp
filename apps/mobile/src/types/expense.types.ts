import { SplitMethod } from './trip.types';
export type ExpenseCategory =
  'food' | 'stay' | 'transport' | 'activity' | 'shopping' | 'health' | 'other';

export interface ISplit {
  userId: string;
  displayName: string;
  amountLocal: number;
  amountBase: number;
  percentage?: number;
  shares?: number;
  isPaid: boolean;
  paidAt?: string;
  paymentId?: string;
}

export interface IExpenseLocation {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
  placeName?: string;
  city?: string;
  country?: string;
  source?: 'gps' | 'manual' | 'unavailable';
}

export interface IExpense {
  comments?: any;
  _id: string;
  tripId: string;
  stopId: string;
  title: string;
  category: ExpenseCategory;
  notes?: string;
  tags?: string[];
  location?: IExpenseLocation;
  receiptImages?: string[];
  date: string;
  amountLocal: number;
  amountBase: number;
  localCurrency: string;
  baseCurrency: string;
  exchangeRateUsed: number;
  paidBy: string;
  paidByName: string;
  splitMethod: SplitMethod;
  splits?: ISplit[];
  splitCount?: number;
  commentCount?: number;
  attachmentCount?: number;
  youArePayer?: boolean;
  yourShare?: {
    amountLocal: number;
    amountBase: number;
    isPaid: boolean;
  } | null;
  isSettled: boolean;
  isArchived: boolean;
  clientOperationId?: string;
  syncStatus?: 'SYNCED' | 'PENDING' | 'SYNCING' | 'FAILED' | 'CONFLICT';
  addedBy: string;
  editedBy?: string;
  editedAt?: string;
  receiptHash?: string;
  receiptNumber?: string;
  receiptMerchant?: string;
  receiptDate?: string;
  ocrParserVersion?: string;
  createdAt: string;
  updatedAt: string;
}
