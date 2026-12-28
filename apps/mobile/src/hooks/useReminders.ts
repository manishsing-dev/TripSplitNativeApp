import { usePlannerAuxQuery } from './useTravelPlan';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { remindersApi } from '../services/api/reminders.api';
import { queryKeys } from './queryKeys';
import { showToast } from '../utils/toast';
import {
  currentCollaborationScope,
  useCollaborationScope,
} from './useCollaborationScope';
import {
  readReminderPage,
  readReminderReceipt,
  reminderScopeMatches,
  type ReminderReadScope,
  type ReminderReceiptExpectation,
} from '../utils/reminderReview';

type Filters = Parameters<typeof remindersApi.getMyReminders>[0];
function useReminderQuery(mode: 'mine' | 'incoming', filters?: Filters) {
  const scope = useCollaborationScope(),
    enabled = scope.userId !== 'anon';
  const params = {
    ...filters,
    page: filters?.page ?? 1,
    limit: filters?.limit ?? 50,
  };
  const key =
    mode === 'mine'
      ? queryKeys.reminders.list(params)
      : queryKeys.reminders.incoming;
  const query = useQuery({
    queryKey: [...key, scope],
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async () => {
      const response = await (mode === 'mine'
        ? remindersApi.getMyReminders(params)
        : remindersApi.getIncomingReminders());
      if (!reminderScopeMatches(scope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      return readReminderPage<any>(response, scope, mode);
    },
  });
  const page =
    enabled &&
    reminderScopeMatches(scope, currentCollaborationScope()) &&
    query.isSuccess &&
    !query.isFetching
      ? query.data
      : undefined;
  return {
    ...query,
    data: page?.rows,
    pageInfo: page
      ? {
          total: page.total,
          activeCount: page.activeCount,
          bounded: page.bounded,
          page: params.page,
          limit: params.limit,
        }
      : undefined,
    isLoading: enabled && (query.isLoading || query.isFetching),
  };
}
export const useReminders = (filters?: Filters) =>
  useReminderQuery('mine', filters);
export const useIncomingReminders = () => useReminderQuery('incoming');
export function useTripReminders(tripId: string) {
  const scope = useCollaborationScope();
  return usePlannerAuxQuery(
    tripId,
    [...queryKeys.reminders.byTrip(tripId), scope],
    () => remindersApi.getTripReminders(tripId),
    value => {
      if (!reminderScopeMatches(scope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      return readReminderPage<any>(
        { success: true, data: value },
        scope,
        'trip',
        tripId,
      ).rows;
    },
  );
}
type Expected = ReminderReceiptExpectation;
function useReviewedReminderMutation<T, R>(
  call: (input: T) => Promise<R>,
  expected: (input: T) => Expected,
  reviewedScope?: (input: T) => ReminderReadScope | undefined,
) {
  const client = useQueryClient(),
    scope = useCollaborationScope();
  return useMutation({
    mutationFn: async (input: T) => {
      const reviewed = reviewedScope?.(input) ?? scope;
      if (!reminderScopeMatches(reviewed, currentCollaborationScope()))
        throw new Error('Account or region changed. Reopen the reminder.');
      const result = await call(input);
      if (!reminderScopeMatches(reviewed, currentCollaborationScope()))
        throw new Error(
          'Account or region changed. Check the original reminder before retrying.',
        );
      readReminderReceipt(result, reviewed, expected(input));
      return result;
    },
    onSuccess: () => {
      for (const key of ['reminders', 'notifications', 'dashboard'])
        client.invalidateQueries({ queryKey: [key] });
    },
    onError: error => {
      showToast.fromError(error, 'Reminder not confirmed');
      client.invalidateQueries({ queryKey: ['reminders'] });
    },
  });
}
export const useCreateReminder = () =>
  useReviewedReminderMutation(remindersApi.create, input => ({
    status: 'active',
    nextTriggerAt: input.nextTriggerAt,
    ownerOnly: true,
  }));
export const useCreateSettlementReminder = () =>
  useReviewedReminderMutation(remindersApi.createSettlementReminder, () => ({
    status: 'active',
    ownerOnly: true,
  }));
export const useCreateBudgetReminder = () =>
  useReviewedReminderMutation(remindersApi.createBudgetReminder, () => ({
    status: 'active',
    ownerOnly: true,
  }));
export const useCompleteReminder = () =>
  useReviewedReminderMutation(remindersApi.complete, id => ({
    id,
    status: 'completed',
  }));
export const usePauseReminder = () =>
  useReviewedReminderMutation(remindersApi.pause, id => ({
    id,
    status: 'paused',
    ownerOnly: true,
  }));
export const useResumeReminder = () =>
  useReviewedReminderMutation(remindersApi.resume, id => ({
    id,
    status: 'active',
    ownerOnly: true,
  }));
export const useCancelReminder = () =>
  useReviewedReminderMutation(
    (input: { reminderId: string; reason?: string }) =>
      remindersApi.cancel(input.reminderId, input.reason),
    input => ({ id: input.reminderId, status: 'cancelled', ownerOnly: true }),
  );
export const useRescheduleReminder = () =>
  useReviewedReminderMutation(
    (input: {
      id: string;
      nextTriggerAt: string;
      timeZone: string;
      expectedUpdatedAt?: string;
      status: string;
      scope: ReminderReadScope;
    }) =>
      remindersApi.reschedule(input.id, {
        nextTriggerAt: input.nextTriggerAt,
        timeZone: input.timeZone,
        expectedUpdatedAt: input.expectedUpdatedAt,
      }),
    input => ({
      id: input.id,
      status: input.status,
      nextTriggerAt: input.nextTriggerAt,
      ownerOnly: true,
    }),
    input => input.scope,
  );
export const usePingUser = () =>
  useReviewedReminderMutation(
    async (
      input: Parameters<typeof remindersApi.pingUser>[0] & {
        scope?: ReminderReadScope;
      },
    ) => {
      const { scope, ...data } = input;
      if (!data.tripId || !data.transactionId || !data.currency || !data.amount)
        throw new Error(
          'Review the exact outstanding transfer before requesting a reminder.',
        );
      return remindersApi.pingUser(data);
    },
    input => ({ status: 'completed', ownerOnly: true, payment: input }),
    input => input.scope,
  );
