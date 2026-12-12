// src/components/trips/Expenses/ExpenseMappers.ts

import { isSameDay, format } from 'date-fns';
import {
  IExpense,
  ISplit,
  ExpenseCategory,
} from '../../../types/expense.types';
import { ITrip } from '../../../types/trip.types';
import {
  safeFormatCurrency,
  formatTime,
  getRelativeTime,
} from '../../../utils/formatters';
import {
  ExpenseCategoryUI,
  ExpenseGroupUI,
  ExpenseUI,
  FinancialHeroUI,
  SettlementOverviewUI,
  SplitUI,
  CategoryAnalyticsItemUI,
  ExpensesDashboardUI,
} from './PresentationModels';

export type SortOption =
  'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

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

const CATEGORY_COLORS: Record<string, string> = {
  food: '#F59E0B',
  stay: '#8B5CF6',
  transport: '#06B6D4',
  activity: '#EC4899',
  shopping: '#F472B6',
  health: '#10B981',
  other: '#6B7280',
  archived: '#9CA3AF',
};

export type UserIdentifierInput =
  | string
  | (string | undefined | null)[]
  | { _id?: string; firebaseUid?: string; email?: string }
  | undefined
  | null;

export function resolveUserIdentifiers(input: UserIdentifierInput): string[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.filter(
      (id): id is string => typeof id === 'string' && id.trim().length > 0,
    );
  }
  if (typeof input === 'object') {
    const list: string[] = [];
    if (input._id) list.push(input._id);
    if (input.firebaseUid) list.push(input.firebaseUid);
    return list;
  }
  return [String(input)];
}

export function matchesUser(
  targetId: string | undefined | null,
  userIds: string[],
): boolean {
  if (!targetId || userIds.length === 0) return false;
  const target = String(targetId).toLowerCase().trim();
  return userIds.some(uid => String(uid).toLowerCase().trim() === target);
}

export function deduplicateExpenses(expenses: IExpense[]): IExpense[] {
  if (!expenses || expenses.length === 0) return [];
  const uniqueExpenses: IExpense[] = [];
  const seenKeys = new Set<string>();

  for (const exp of expenses) {
    if (!exp) continue;
    const idKey = String(
      exp._id || (exp as any).id || (exp as any).clientOperationId || '',
    );

    // Time window fingerprint (3-minute bucket) to suppress dual-dispatch rapid duplicates
    const timeBucket = exp.date
      ? Math.round(new Date(exp.date).getTime() / 180000)
      : 0;
    const contentFingerprint = `${(exp.title || '').trim().toLowerCase()}_${exp.amountLocal || 0}_${exp.paidBy || ''}_${timeBucket}`;

    if (idKey && seenKeys.has(idKey)) {
      continue;
    }
    if (contentFingerprint && seenKeys.has(contentFingerprint)) {
      continue;
    }

    if (idKey) seenKeys.add(idKey);
    if (contentFingerprint) seenKeys.add(contentFingerprint);
    uniqueExpenses.push(exp);
  }

  return uniqueExpenses;
}

function getExpenseStatus(
  expense: IExpense,
  currentUserIdInput: UserIdentifierInput,
): { label: string; variant: 'success' | 'warning' | 'danger' | undefined } {
  if (expense.isSettled) return { label: 'Settled', variant: 'success' };
  const userIds = resolveUserIdentifiers(currentUserIdInput);
  const isPayer = expense.youArePayer ?? matchesUser(expense.paidBy, userIds);
  const mySplit = expense.splits?.find((s: ISplit) =>
    matchesUser(s.userId, userIds),
  );
  if (isPayer) return { label: 'You Paid', variant: 'success' };
  if (mySplit && mySplit.amountLocal > 0 && !mySplit.isPaid)
    return { label: 'You Owe', variant: 'warning' };
  if (
    expense.yourShare &&
    expense.yourShare.amountLocal > 0 &&
    !expense.yourShare.isPaid
  )
    return { label: 'You Owe', variant: 'warning' };
  return { label: 'Pending', variant: 'warning' };
}

export function mapExpensesToGroups(
  expenses: IExpense[],
  currentUserId: UserIdentifierInput,
  sortBy: SortOption = 'date_desc',
): ExpenseGroupUI[] {
  if (!expenses || expenses.length === 0) return [];

  const uniqueExpenses = deduplicateExpenses(expenses);
  const groups: {
    date: Date;
    items: ExpenseUI[];
    monthYear: string;
    formattedDate: string;
  }[] = [];

  uniqueExpenses.forEach(exp => {
    const expDate = new Date(exp.date);
    const existingGroup = groups.find(g => isSameDay(g.date, expDate));

    const categoryUI = (
      exp.isArchived ? 'archived' : exp.category || 'other'
    ) as ExpenseCategoryUI;

    const status = getExpenseStatus(exp, currentUserId);
    const splitUrls =
      exp.splits?.map((s: ISplit) =>
        s.displayName
          ? `https://ui-avatars.com/api/?name=${encodeURIComponent(s.displayName)}&background=random&color=fff`
          : `https://ui-avatars.com/api/?name=U&background=random&color=fff`,
      ) || [];

    const expenseUI: ExpenseUI = {
      id: exp._id,
      tripId: exp.tripId,
      title: exp.title || 'Untitled Expense',
      category: categoryUI,
      categoryEmoji: CATEGORY_EMOJIS[categoryUI] || '📌',
      categoryColor: CATEGORY_COLORS[categoryUI] || '#6B7280',
      date: expDate,
      formattedDate: getRelativeTime(expDate),
      formattedTime: formatTime(expDate),
      amount: exp.amountLocal || 0,
      formattedAmount: safeFormatCurrency(
        exp.amountLocal || 0,
        exp.localCurrency || 'INR',
      ),
      currency: exp.localCurrency || 'INR',
      paidById: exp.paidBy,
      paidByName: exp.paidByName?.split(' ')[0] || 'Someone',
      isSettled: !!exp.isSettled,
      isArchived: !!exp.isArchived,
      status,
      splits: (exp.splits || []).map(s => ({
        userId: s.userId,
        displayName: s.displayName,
        avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(s.displayName || 'U')}&background=random&color=fff`,
        amount: s.amountLocal || 0,
        formattedAmount: safeFormatCurrency(
          s.amountLocal || 0,
          exp.localCurrency || 'INR',
        ),
        isPaid: !!s.isPaid,
        percentage: s.percentage,
        shares: s.shares,
      })),
      splitUrls,
      stopName: exp.stopId ? 'Stop' : undefined, // Assuming stop info might be limited without full populate
      notes: exp.notes,
      receiptImages: exp.receiptImages || [],
      commentsCount: exp.commentCount ?? exp.comments?.length ?? 0,
      rawExpense: exp,
    };

    if (existingGroup) {
      existingGroup.items.push(expenseUI);
    } else {
      groups.push({
        date: expDate,
        items: [expenseUI],
        monthYear: format(expDate, 'MMMM yyyy'),
        formattedDate: getRelativeTime(expDate),
      });
    }
  });

  if (sortBy === 'amount_desc' || sortBy === 'amount_asc') {
    const allItems = groups.flatMap(g => g.items);
    allItems.sort((a, b) =>
      sortBy === 'amount_desc' ? b.amount - a.amount : a.amount - b.amount,
    );
    return [
      {
        date: new Date(),
        items: allItems,
        monthYear: '',
        formattedDate: 'Sorted by Amount',
      },
    ];
  }

  groups.forEach(g => {
    g.items.sort((a, b) =>
      sortBy === 'date_asc'
        ? a.date.getTime() - b.date.getTime()
        : b.date.getTime() - a.date.getTime(),
    );
  });

  return groups.sort((a, b) =>
    sortBy === 'date_asc'
      ? a.date.getTime() - b.date.getTime()
      : b.date.getTime() - a.date.getTime(),
  );
}

export function generateDashboardUI(
  expenses: IExpense[],
  trip: ITrip | null | undefined,
  currentUserIdInput: UserIdentifierInput,
  sortBy: SortOption = 'date_desc',
): ExpensesDashboardUI {
  const uniqueExpenses = deduplicateExpenses(expenses);

  // Resolve all possible user ID aliases for the current user
  const userIds = resolveUserIdentifiers(currentUserIdInput);
  if (trip?.members && userIds.length > 0) {
    trip.members.forEach((m: any) => {
      if (
        m.userId &&
        (matchesUser(m.userId, userIds) || matchesUser(m.email, userIds))
      ) {
        if (
          !userIds.some(
            id => String(id).toLowerCase() === String(m.userId).toLowerCase(),
          )
        ) {
          userIds.push(m.userId);
        }
      }
    });
  }

  // Calculate Financial Hero & Settlement
  let totalTripSpend = 0;
  let youPaid = 0;
  let youOwe = 0;
  let totalOwedToYou = 0;

  const categoryTotals: Record<string, number> = {};

  uniqueExpenses.forEach(exp => {
    if (exp.isArchived) return;
    const amt = exp.amountBase ?? exp.amountLocal ?? 0;
    totalTripSpend += amt;

    // Category distribution
    const cat = exp.category || 'other';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;

    const isPayer = matchesUser(exp.paidBy, userIds);

    if (isPayer) {
      youPaid += amt;
      // Calculate how much others owe you for this expense
      exp.splits?.forEach((s: ISplit) => {
        const isMe = matchesUser(s.userId, userIds);
        if (!isMe && !s.isPaid) {
          totalOwedToYou += s.amountBase ?? s.amountLocal ?? 0;
        }
      });
    } else {
      const mySplit = exp.splits?.find((s: ISplit) =>
        matchesUser(s.userId, userIds),
      );
      if (mySplit && !mySplit.isPaid) {
        youOwe += mySplit.amountBase ?? mySplit.amountLocal ?? 0;
      }
    }
  });

  const netBalance = totalOwedToYou - youOwe;
  const balanceStatus =
    netBalance > 0 ? 'positive' : netBalance < 0 ? 'negative' : 'neutral';

  let budgetRemaining = undefined;
  let budgetStatus: 'healthy' | 'warning' | 'danger' | undefined = undefined;

  if (trip?.totalBudget && trip.totalBudget > 0) {
    budgetRemaining = trip.totalBudget - totalTripSpend;
    const percentageSpent = (totalTripSpend / trip.totalBudget) * 100;
    if (percentageSpent < 75) budgetStatus = 'healthy';
    else if (percentageSpent < 90) budgetStatus = 'warning';
    else budgetStatus = 'danger';
  }

  const currency = trip?.baseCurrency || 'INR';

  const hero: FinancialHeroUI = {
    netBalance,
    formattedNetBalance: `${netBalance >= 0 ? '+' : ''}${safeFormatCurrency(Math.abs(netBalance), currency)}`,
    balanceStatus,
    totalTripSpend,
    formattedTotalTripSpend: safeFormatCurrency(totalTripSpend, currency),
    yourSpend: youPaid,
    formattedYourSpend: safeFormatCurrency(youPaid, currency),
    budgetRemaining,
    formattedBudgetRemaining:
      budgetRemaining !== undefined
        ? safeFormatCurrency(budgetRemaining, currency)
        : undefined,
    budgetStatus,
    expenseCount: expenses.length,
  };

  const settlement: SettlementOverviewUI = {
    youOwe,
    formattedYouOwe: safeFormatCurrency(youOwe, currency),
    youAreOwed: totalOwedToYou,
    formattedYouAreOwed: safeFormatCurrency(totalOwedToYou, currency),
    settlementPercentage:
      youOwe === 0 && totalOwedToYou === 0
        ? 100
        : Math.round(
            (Math.max(youPaid - totalOwedToYou, 0) / (youPaid || 1)) * 100,
          ),
    formattedSettlementPercentage: '0%', // Will calculate proper completion later if needed
  };

  // Analytics
  const analytics: CategoryAnalyticsItemUI[] = Object.entries(categoryTotals)
    .map(([cat, amt]) => ({
      category: cat as ExpenseCategoryUI,
      categoryEmoji: CATEGORY_EMOJIS[cat] || '📌',
      categoryColor: CATEGORY_COLORS[cat] || '#6B7280',
      amount: amt,
      formattedAmount: safeFormatCurrency(amt, currency),
      percentage: totalTripSpend > 0 ? (amt / totalTripSpend) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const groups = mapExpensesToGroups(expenses, userIds, sortBy);

  return {
    hero,
    settlement,
    analytics,
    groups,
    isEmpty: expenses.length === 0,
    isFetching: false,
  };
}
