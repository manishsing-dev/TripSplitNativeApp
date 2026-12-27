import { calculateSplits } from '@tripsplit/domain';
import { getCurrencyConfig as getMoneyCurrencyConfig } from './money/money';
import { validatedExpenseFx } from './expenseFxReview';
import type { IExpenseLocation } from '../types/expense.types';
import {
  isValidShareWeight,
  validateAndBuildSplitPayload,
  type SplitMemberDraft,
  type SplitMethod,
} from './expenseFormValidation';

export interface ExpenseDraft {
  stopId: string;
  title: string;
  category: string;
  amountLocal: string;
  paidBy: string;
  date: Date;
  notes: string;
  location?: IExpenseLocation;
  splitMethod: SplitMethod;
  splitData: { memberIds?: string[]; members?: SplitMemberDraft[] };
}

export const CATEGORIES = [
  { key: 'food', emoji: '🍽️', label: 'Food' },
  { key: 'stay', emoji: '🏨', label: 'Stay' },
  { key: 'transport', emoji: '🚗', label: 'Transport' },
  { key: 'activity', emoji: '🎯', label: 'Activity' },
  { key: 'shopping', emoji: '🛍️', label: 'Shopping' },
  { key: 'health', emoji: '💊', label: 'Health' },
  { key: 'other', emoji: '📌', label: 'Other' },
];

export const SPLIT_METHODS: {
  key: SplitMethod;
  label: string;
  desc: string;
}[] = [
  {
    key: 'equal',
    label: 'Equal',
    desc: 'Split equally among selected members',
  },
  { key: 'percentage', label: 'Percentage', desc: 'Assign custom percentages' },
  {
    key: 'exact',
    label: 'Exact amounts',
    desc: 'Set exact amounts per person',
  },
  { key: 'shares', label: 'Shares', desc: 'Split by shares/ratio' },
  {
    key: 'personal',
    label: 'Personal',
    desc: 'No split — you paid for yourself',
  },
];

export function previewExpense(
  formData: ExpenseDraft,
  activeMembers: { userId: string; displayName?: string }[],
  exchangeRate: number,
  currency: string,
  baseCurrency: string,
) {
  if (
    !validatedExpenseFx({ localCurrency: currency, baseCurrency, exchangeRate })
  )
    return [];
  const amount = Number(formData.amountLocal);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) return [];
  if (
    formData.splitMethod === 'shares' &&
    (!formData.splitData.members?.length ||
      formData.splitData.members.some(
        member => !isValidShareWeight(member.shares),
      ))
  )
    return [];
  if (
    formData.splitMethod === 'percentage' &&
    !validateAndBuildSplitPayload({
      currency,
      splitMethod: 'percentage',
      amountLocal: amount,
      members: formData.splitData.members,
    }).valid
  )
    return [];
  return calculateSplits({
    amountLocal: amount,
    exchangeRate,
    localDecimals: getMoneyCurrencyConfig(currency).decimals,
    baseDecimals: getMoneyCurrencyConfig(baseCurrency).decimals,
    splitMethod: formData.splitMethod,
    payerId: formData.paidBy,
    memberIds: formData.splitData.memberIds || [],
    members: (formData.splitData.members || []).map(member => ({
      ...member,
      displayName:
        member.displayName ||
        activeMembers.find(m => m.userId === member.userId)?.displayName ||
        'Member',
    })),
    allTripMembers: activeMembers.map(member => ({
      userId: member.userId,
      displayName: member.displayName || 'Member',
    })),
  });
}
