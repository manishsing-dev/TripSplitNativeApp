import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { previewExpense, type ExpenseDraft } from '../utils/expenseDraft';
import {
  validateExpenseAmount,
  parseShareWeight,
  validateAndBuildSplitPayload,
} from '../utils/expenseFormValidation';
import {
  ExactAmountInput,
  ShareWeightInput,
} from '../components/expenses/ExpenseDraftControls';

jest.mock('expo-location', () => ({}));
jest.mock('../components/common/AppIcon', () => () => null);
jest.mock('../components/ui/GlassCard', () => ({ GlassCard: () => null }));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));
jest.mock('react-native-reanimated', () => ({}));

const people = [
  { userId: 'one', displayName: 'One' },
  { userId: 'two', displayName: 'Two' },
];
const draft: ExpenseDraft = {
  stopId: 's',
  paidBy: 'one',
  title: 'Taxi',
  notes: 'Original notes',
  date: new Date(0),
  category: 'transport',
  amountLocal: '1.005',
  splitMethod: 'exact',
  splitData: {
    members: [
      { userId: 'one', amountLocal: 0.502 },
      { userId: 'two', amountLocal: 0.503 },
    ],
  },
};

it('uses the same three-decimal calculations for a new draft and a restored edit', () => {
  const before = JSON.stringify(draft);
  for (const data of [{ ...draft, tags: ['taxi'] }, draft]) {
    const result = validateExpenseAmount(data.amountLocal, 'KWD');
    expect(result).toEqual({ valid: true, value: 1.005 });
    expect(
      validateAndBuildSplitPayload({
        currency: 'KWD',
        amountLocal: result.value,
        splitMethod: data.splitMethod,
        ...data.splitData,
      }).valid,
    ).toBe(true);
    const splits = previewExpense(data, people, 1, 'KWD', 'KWD');
    expect(splits.map(s => s.amountLocal)).toEqual([0.502, 0.503]);
  }
  expect(JSON.stringify(draft)).toBe(before);
  expect(
    validateAndBuildSplitPayload({
      currency: 'KWD',
      amountLocal: 1.004,
      splitMethod: 'exact',
      ...draft.splitData,
    }).valid,
  ).toBe(false);
  expect(validateExpenseAmount('123.4', 'JPY').valid).toBe(false);
  expect(validateExpenseAmount('123', 'JPY').valid).toBe(true);
  expect(
    validateAndBuildSplitPayload({
      currency: 'JPY',
      amountLocal: 1,
      splitMethod: 'exact',
      members: [
        { userId: 'one', amountLocal: 0.5 },
        { userId: 'two', amountLocal: 0.5 },
      ],
    }).valid,
  ).toBe(false);
});
it('retains intermediate zeroes when entering an exact split', () => {
  const change = jest.fn();
  const screen = render(
    <ExactAmountInput
      accessibilityLabel="Amount"
      currency="KWD"
      amount={0}
      onAmount={change}
    />,
  );
  for (const text of ['0.', '0.0', '0.00', '0.005']) {
    fireEvent.changeText(screen.getByLabelText('Amount'), text);
    expect(screen.getByDisplayValue(text)).toBeTruthy();
  }
  expect(change).toHaveBeenLastCalledWith(0.005);
  fireEvent.changeText(screen.getByLabelText('Amount'), '0.0059');
  expect(change).toHaveBeenCalledTimes(4);
}, 30000);

it('WAK-EXP-SHARES-001 retains fractional weight and blocks invalid previews and submit', () => {
  const sharesDraft: ExpenseDraft = {
    ...draft,
    amountLocal: '100.01',
    splitMethod: 'shares',
    splitData: {
      members: [
        { userId: 'one', shares: 1.5 },
        { userId: 'two', shares: 1 },
      ],
    },
  };
  expect(
    previewExpense(sharesDraft, people, 1, 'INR', 'INR').map(
      split => split.amountLocal,
    ),
  ).toEqual([60.01, 40]);
  expect(
    validateAndBuildSplitPayload({
      splitMethod: 'shares',
      amountLocal: 100.01,
      ...sharesDraft.splitData,
    }).valid,
  ).toBe(true);
  for (const value of ['', '0', '1.5abc', '1.1234', '-1', '10000000'])
    expect(parseShareWeight(value)).toBeNull();
  const invalid = {
    ...sharesDraft,
    splitData: {
      members: [
        { userId: 'one', shares: Number.NaN },
        { userId: 'two', shares: 1 },
      ],
    },
  };
  expect(previewExpense(invalid, people, 1, 'INR', 'INR')).toEqual([]);
  expect(
    validateAndBuildSplitPayload({
      splitMethod: 'shares',
      amountLocal: 100.01,
      ...invalid.splitData,
    }).valid,
  ).toBe(false);
  const change = jest.fn();
  const view = render(
    <ShareWeightInput
      accessibilityLabel="Share weight"
      weight={1}
      onWeight={change}
    />,
  );
  fireEvent.changeText(view.getByLabelText('Share weight'), '1.5');
  expect(view.getByDisplayValue('1.5')).toBeTruthy();
  expect(change).toHaveBeenLastCalledWith(1.5);
  fireEvent.changeText(view.getByLabelText('Share weight'), '0');
  expect(view.getByDisplayValue('0')).toBeTruthy();
  expect(change).toHaveBeenLastCalledWith(Number.NaN);
  expect(view.getByRole('alert')).toBeTruthy();
});
