// Invented example data, shown on first open. Dates are relative to today so budgets stay meaningful.

export const SEED_ACCOUNTS = [
  { id: 'a-checking', name: 'Checking', openingCents: 120000 },
  { id: 'a-savings', name: 'Savings', openingCents: 450000 },
  { id: 'a-cash', name: 'Cash', openingCents: 6000 },
];

export const SEED_CATEGORIES = [
  { id: 'salary', name: 'Salary', kind: 'income' },
  { id: 'freelance', name: 'Freelance', kind: 'income' },
  { id: 'rent', name: 'Rent', kind: 'expense' },
  { id: 'groceries', name: 'Groceries', kind: 'expense' },
  { id: 'transport', name: 'Transport', kind: 'expense' },
  { id: 'utilities', name: 'Utilities', kind: 'expense' },
  { id: 'dining', name: 'Dining', kind: 'expense' },
  { id: 'software', name: 'Software', kind: 'expense' },
  { id: 'health', name: 'Health', kind: 'expense' },
  { id: 'leisure', name: 'Leisure', kind: 'expense' },
];

export const SEED_BUDGETS = {
  rent: 85000, groceries: 40000, transport: 8000, utilities: 14000,
  dining: 12000, software: 6000, health: 5000, leisure: 10000,
};

// [monthsAgo, day, type, description, category, account, cents, to?]
const ROWS = [
  [2, 1, 'income', 'Monthly salary', 'salary', 'a-checking', 285000],
  [2, 2, 'expense', 'Rent', 'rent', 'a-checking', 85000],
  [2, 6, 'expense', 'Weekly groceries', 'groceries', 'a-checking', 8640],
  [2, 12, 'expense', 'Electricity and water', 'utilities', 'a-checking', 11890],
  [2, 20, 'income', 'Logo design for a bakery', 'freelance', 'a-checking', 60000],
  [1, 1, 'income', 'Monthly salary', 'salary', 'a-checking', 285000],
  [1, 2, 'expense', 'Rent', 'rent', 'a-checking', 85000],
  [1, 5, 'expense', 'Groceries', 'groceries', 'a-checking', 12275],
  [1, 9, 'expense', 'Train pass', 'transport', 'a-checking', 4900],
  [1, 14, 'expense', 'Design software subscription', 'software', 'a-checking', 2399],
  [1, 18, 'transfer', 'Move to savings', '', 'a-checking', 30000, 'a-savings'],
  [1, 23, 'expense', 'Dinner with friends', 'dining', 'a-cash', 5420],
  [0, 1, 'income', 'Monthly salary', 'salary', 'a-checking', 285000],
  [0, 2, 'expense', 'Rent', 'rent', 'a-checking', 85000],
  [0, 3, 'expense', 'Groceries', 'groceries', 'a-checking', 9830],
  [0, 4, 'expense', 'Pharmacy', 'health', 'a-cash', 2250],
  [0, 6, 'expense', 'Cinema tickets', 'leisure', 'a-cash', 2600],
  [0, 8, 'expense', 'Groceries', 'groceries', 'a-checking', 14310],
  [0, 10, 'expense', 'Lunch with a client', 'dining', 'a-checking', 7480],
  [0, 11, 'income', 'Website maintenance', 'freelance', 'a-checking', 35000],
  [0, 12, 'expense', 'Train pass', 'transport', 'a-checking', 4900],
  [0, 13, 'expense', 'Internet and phone', 'utilities', 'a-checking', 6990],
];

const pad = (n) => String(n).padStart(2, '0');

export function makeSeed(today = new Date()) {
  const y = today.getFullYear(), m = today.getMonth(), d = today.getDate();
  const entries = ROWS.map(([ago, day, type, desc, category, account, amountCents, to], i) => {
    const dt = new Date(y, m - ago, 1);
    const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    let dd = Math.min(day, maxDay);
    if (ago === 0) dd = Math.min(dd, d); // nothing in the future
    return {
      id: 'e' + (i + 1), date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dd)}`,
      type, desc, category, account, amountCents, ...(to ? { to } : {}), note: '',
    };
  });
  return {
    accounts: structuredClone(SEED_ACCOUNTS), categories: structuredClone(SEED_CATEGORIES),
    budgets: { ...SEED_BUDGETS }, entries,
  };
}
