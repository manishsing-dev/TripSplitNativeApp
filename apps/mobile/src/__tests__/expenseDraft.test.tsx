import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { previewExpense, type ExpenseDraft } from '../utils/expenseDraft';
import {
  validateExpenseAmount,
  validateAndBuildSplitPayload,
} from '../utils/expenseFormValidation';
import { ExactAmountInput } from '../components/expenses/ExpenseDraftControls';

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
