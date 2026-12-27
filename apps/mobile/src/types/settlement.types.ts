export type PaymentStatus =
  'pending' | 'initiated' | 'confirmed' | 'disputed' | 'rejected';

export interface ISettlementTransaction {
  _id: string;
  from: string;
  fromName: string;
  to: string;
  toName: string;
  amountBase: number;
  claimedAmountBase?: number;
  baseCurrency: string;
  status: PaymentStatus;
  upiDeepLink?: string;
  paymentId?: string;
  claimId?: string | null;
  version?: number; // absent old clients cannot authorize a reviewed reversal
  initiatedAt?: string;
  confirmedAt?: string;
}

export interface ISettlement {
  _id: string;
  tripId: string;
  baseCurrency: string;
  transactions: ISettlementTransaction[];
  totalTransactions: number;
  calculatedAt: string;
  isStale: boolean;
  createdAt: string;
  updatedAt: string;
}
