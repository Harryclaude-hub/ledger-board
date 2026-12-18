import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCents, formatCents, isValidDate, effectOn, accountBalances, validateEntry, filterEntries,
  sortEntries, summarize, spendByCategory, monthlySeries, budgetStatus, toCsv, centsToDecimal,
} from '../ledger.js';
import { makeSeed } from '../seed.js';

const E = (o) => ({ id: 'x', date: '2026-03-10', type: 'expense', desc: 'Item', category: 'food', account: 'a', amountCents: 1000, ...o });

test('parseCents handles common formats', () => {
  assert.equal(parseCents('12'), 1200);
  assert.equal(parseCents('12.5'), 1250);
  assert.equal(parseCents('12,50'), 1250);
  assert.equal(parseCents('1.234,56'), 123456);
  assert.equal(parseCents('1,234.56'), 123456);
  assert.equal(parseCents('1.234'), 123400);
  assert.equal(parseCents('€ 0,05'), 5);
  assert.equal(parseCents('19.99'), 1999);
});

test('parseCents rejects bad input and avoids float drift', () => {
  for (const bad of ['', 'abc', '-5', '1.234,567', '1,2,3x', null, undefined]) assert.equal(parseCents(bad), null, String(bad));
  assert.equal(parseCents('0.29'), 29);
  assert.equal(parseCents('1.15'), 115);
  assert.equal(parseCents(1.15), 115);
});

test('formatCents and centsToDecimal', () => {
  assert.equal(formatCents(123456), '€1,234.56');
  assert.equal(formatCents(-5), '-€0.05');
  assert.equal(centsToDecimal(-1205), '-12.05');
  assert.equal(centsToDecimal(7), '0.07');
});

test('isValidDate rejects impossible dates', () => {
  assert.ok(isValidDate('2026-02-28'));
  assert.ok(!isValidDate('2026-02-30'));
  assert.ok(!isValidDate('26-02-01'));
});

test('balances include opening amount, income, expense and transfers', () => {
  const accounts = [{ id: 'a', name: 'A', openingCents: 10000 }, { id: 'b', name: 'B', openingCents: 0 }];
  const entries = [
    E({ type: 'income', amountCents: 5000 }),
    E({ amountCents: 1500 }),
    E({ type: 'transfer', account: 'a', to: 'b', amountCents: 2000, category: '' }),
  ];
  const [a, b] = accountBalances(accounts, entries);
  assert.equal(a.balanceCents, 10000 + 5000 - 1500 - 2000);
  assert.equal(b.balanceCents, 2000);
  assert.equal(effectOn(entries[2], 'zzz'), 0);
});

test('transfers never change income or expense totals', () => {
  const s = summarize([E({ type: 'income', amountCents: 9000 }), E({ amountCents: 2500 }), E({ type: 'transfer', to: 'b', amountCents: 7000 })]);
  assert.deepEqual(s, { incomeCents: 9000, expenseCents: 2500, netCents: 6500 });
});

test('validateEntry', () => {
  const accounts = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual(validateEntry(E(), accounts), []);
  assert.ok(validateEntry(E({ amountCents: 0 }), accounts).length);
  assert.ok(validateEntry(E({ desc: '  ' }), accounts).length);
  assert.ok(validateEntry(E({ date: '2026-13-01' }), accounts).length);
  assert.ok(validateEntry(E({ category: '' }), accounts).length);
  assert.ok(validateEntry(E({ type: 'transfer', to: 'a', category: '' }), accounts).length);
  assert.deepEqual(validateEntry(E({ type: 'transfer', to: 'b', category: '' }), accounts), []);
});

test('filterEntries combines criteria', () => {
  const list = [
    E({ id: '1', desc: 'Bakery', category: 'food', date: '2026-03-02', amountCents: 450 }),
    E({ id: '2', desc: 'Train', category: 'travel', date: '2026-03-15', amountCents: 5000 }),
    E({ id: '3', desc: 'Salary', type: 'income', category: 'pay', date: '2026-04-01', amountCents: 200000, account: 'b' }),
  ];
  const ids = (f) => filterEntries(list, f).map((e) => e.id);
  assert.deepEqual(ids({ text: 'BAK' }), ['1']);
  assert.deepEqual(ids({ month: '2026-03' }), ['1', '2']);
  assert.deepEqual(ids({ from: '2026-03-10', to: '2026-03-31' }), ['2']);
  assert.deepEqual(ids({ type: 'income' }), ['3']);
  assert.deepEqual(ids({ account: 'b' }), ['3']);
  assert.deepEqual(ids({ minCents: 500, maxCents: 10000 }), ['2']);
  assert.deepEqual(ids({ category: 'food', month: '2026-04' }), []);
  assert.deepEqual(ids({}), ['1', '2', '3']);
});

test('sortEntries is stable and does not mutate', () => {
  const list = [E({ id: 'b', date: '2026-01-02' }), E({ id: 'a', date: '2026-01-02' }), E({ id: 'c', date: '2026-01-05' })];
  assert.deepEqual(sortEntries(list).map((e) => e.id), ['c', 'b', 'a']);
  assert.deepEqual(sortEntries(list, 'amountCents', 'asc').length, 3);
  assert.equal(list[0].id, 'b');
});

test('spendByCategory ignores income and sorts descending', () => {
  const r = spendByCategory([E({ category: 'x', amountCents: 100 }), E({ category: 'y', amountCents: 300 }), E({ category: 'x', amountCents: 100 }), E({ type: 'income', category: 'z', amountCents: 9999 })]);
  assert.deepEqual(r, [{ category: 'y', cents: 300 }, { category: 'x', cents: 200 }]);
});

test('monthlySeries spans year boundaries', () => {
  const s = monthlySeries([E({ date: '2025-12-20', amountCents: 700 }), E({ date: '2026-01-03', type: 'income', amountCents: 900 })], '2026-02', 3);
  assert.deepEqual(s.map((x) => x.month), ['2025-12', '2026-01', '2026-02']);
  assert.equal(s[0].expenseCents, 700);
  assert.equal(s[1].incomeCents, 900);
  assert.equal(s[2].incomeCents, 0);
});

test('budgetStatus: ok, warn at 80 percent, over above the limit', () => {
  const entries = [
    E({ category: 'a', amountCents: 7900 }),
    E({ category: 'b', amountCents: 8000 }),
    E({ category: 'c', amountCents: 10000 }),
    E({ category: 'd', amountCents: 10001 }),
    E({ category: 'a', amountCents: 99999, date: '2026-02-01' }),
  ];
  const r = Object.fromEntries(budgetStatus(entries, { a: 10000, b: 10000, c: 10000, d: 10000, e: 5000, f: 0 }, '2026-03').map((x) => [x.category, x]));
  assert.equal(r.a.status, 'ok');
  assert.equal(r.b.status, 'warn');
  assert.equal(r.c.status, 'warn');
  assert.equal(r.d.status, 'over');
  assert.equal(r.d.remainingCents, -1);
  assert.equal(r.e.spentCents, 0);
  assert.equal(r.f, undefined);
});

test('toCsv escapes cells, signs amounts and guards formulas', () => {
  const csv = toCsv(
    [E({ desc: 'Pens, "blue"', category: 'food', note: '=1+1', amountCents: 1205 }), E({ type: 'income', desc: 'Pay', category: 'pay', date: '2026-03-01', amountCents: 50 })],
    [{ id: 'a', name: 'Checking' }], [{ id: 'food', name: 'Food' }],
  );
  const lines = csv.trim().split('\r\n');
  assert.equal(lines[0], 'Date,Type,Description,Category,Account,To account,Amount,Note');
  assert.equal(lines[1], '2026-03-01,income,Pay,pay,Checking,,0.50,');
  assert.equal(lines[2], `2026-03-10,expense,"Pens, ""blue""",Food,Checking,,-12.05,'=1+1`);
});

test('seed data is valid and has budget rows', () => {
  const today = new Date(2026, 4, 20);
  const seed = makeSeed(today);
  assert.ok(seed.entries.length >= 15 && seed.entries.length <= 25);
  for (const e of seed.entries) assert.deepEqual(validateEntry(e, seed.accounts), [], e.id);
  assert.ok(seed.entries.every((e) => e.date <= '2026-05-20'));
  const st = budgetStatus(seed.entries, seed.budgets, '2026-05');
  assert.ok(st.length > 0);
});

test('seed adapts to short months', () => {
  const seed = makeSeed(new Date(2026, 2, 31));
  assert.ok(seed.entries.every((e) => isValidDate(e.date)));
});
