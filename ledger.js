// Pure bookkeeping logic. All amounts are integer cents. No DOM, no storage.

export const TYPES = ['income', 'expense', 'transfer'];

/** Parse "12", "12.5", "12,50", "1.234,56", "1,234.56" into integer cents. Returns null if invalid. */
export function parseCents(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : null;
  let s = String(input ?? '').trim().replace(/[\s€$£]/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let sep = -1;
  if (lastDot >= 0 && lastComma >= 0) sep = Math.max(lastDot, lastComma); // both present: the last one is decimal
  else if (Math.max(lastDot, lastComma) >= 0) {
    const i = Math.max(lastDot, lastComma);
    const once = s.indexOf(s[i]) === i;
    if (once && s.length - i - 1 !== 3) sep = i; // one separator with 3 digits after it reads as thousands
  }
  let whole = s, frac = '';
  if (sep >= 0) { whole = s.slice(0, sep); frac = s.slice(sep + 1); }
  whole = whole.replace(/[.,]/g, '');
  if (!/^\d+$/.test(whole) || (frac && !/^\d{1,2}$/.test(frac))) return null;
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatCents(cents, { currency = 'EUR', locale = 'en-GB' } = {}) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
}

export function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const monthKey = (date) => date.slice(0, 7);

/** Signed effect of an entry on a given account (cents). */
export function effectOn(entry, accountId) {
  if (entry.type === 'income') return entry.account === accountId ? entry.amountCents : 0;
  if (entry.type === 'expense') return entry.account === accountId ? -entry.amountCents : 0;
  if (entry.type === 'transfer') {
    let v = 0;
    if (entry.account === accountId) v -= entry.amountCents;
    if (entry.to === accountId) v += entry.amountCents;
    return v;
  }
  return 0;
}

export function accountBalances(accounts, entries) {
  return accounts.map((a) => ({
    ...a,
    balanceCents: entries.reduce((sum, e) => sum + effectOn(e, a.id), a.openingCents || 0),
  }));
}

/** Validate an entry draft. Returns array of error strings (empty if fine). */
export function validateEntry(e, accounts = []) {
  const errors = [];
  if (!isValidDate(e.date)) errors.push('Date must be YYYY-MM-DD.');
  if (!TYPES.includes(e.type)) errors.push('Unknown type.');
  if (!Number.isInteger(e.amountCents) || e.amountCents <= 0) errors.push('Amount must be greater than zero.');
  if (!String(e.desc ?? '').trim()) errors.push('Description is required.');
  if (accounts.length && !accounts.some((a) => a.id === e.account)) errors.push('Choose an account.');
  if (e.type === 'transfer') {
    if (!e.to || e.to === e.account) errors.push('A transfer needs a different target account.');
  } else if (!e.category) errors.push('Choose a category.');
  return errors;
}

/** Filter entries. All criteria optional; text matches description, note and category case-insensitively. */
export function filterEntries(entries, f = {}) {
  const text = (f.text || '').trim().toLowerCase();
  return entries.filter((e) => {
    if (f.type && e.type !== f.type) return false;
    if (f.account && e.account !== f.account && e.to !== f.account) return false;
    if (f.category && e.category !== f.category) return false;
    if (f.from && e.date < f.from) return false;
    if (f.to && e.date > f.to) return false;
    if (f.month && monthKey(e.date) !== f.month) return false;
    if (Number.isInteger(f.minCents) && e.amountCents < f.minCents) return false;
    if (Number.isInteger(f.maxCents) && e.amountCents > f.maxCents) return false;
    if (text && !`${e.desc} ${e.note || ''} ${e.category || ''}`.toLowerCase().includes(text)) return false;
    return true;
  });
}

export function sortEntries(entries, key = 'date', dir = 'desc') {
  const m = dir === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    const av = a[key], bv = b[key];
    const c = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv));
    return c !== 0 ? c * m : String(a.id).localeCompare(String(b.id)) * m;
  });
}

/** Totals. Transfers are ignored (they only move money between own accounts). */
export function summarize(entries) {
  let income = 0, expense = 0;
  for (const e of entries) {
    if (e.type === 'income') income += e.amountCents;
    else if (e.type === 'expense') expense += e.amountCents;
  }
  return { incomeCents: income, expenseCents: expense, netCents: income - expense };
}

/** Expense per category, largest first. */
export function spendByCategory(entries) {
  const map = new Map();
  for (const e of entries) if (e.type === 'expense') map.set(e.category, (map.get(e.category) || 0) + e.amountCents);
  return [...map].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents || a.category.localeCompare(b.category));
}

/** Income and expense per month for the last `count` months ending at `endMonth` (YYYY-MM), oldest first. */
export function monthlySeries(entries, endMonth, count = 6) {
  const [y, m] = endMonth.split('-').map(Number);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = d.toISOString().slice(0, 7);
    const s = summarize(entries.filter((e) => monthKey(e.date) === key));
    out.push({ month: key, incomeCents: s.incomeCents, expenseCents: s.expenseCents });
  }
  return out;
}

/**
 * Monthly budget status. budgets: { [category]: limitCents }.
 * status: 'ok' below 80 %, 'warn' from 80 % up to the limit, 'over' above the limit.
 */
export function budgetStatus(entries, budgets, month) {
  const spent = new Map(spendByCategory(entries.filter((e) => monthKey(e.date) === month)).map((x) => [x.category, x.cents]));
  return Object.entries(budgets)
    .filter(([, limit]) => Number.isInteger(limit) && limit > 0)
    .map(([category, limitCents]) => {
      const spentCents = spent.get(category) || 0;
      const pct = Math.round((spentCents / limitCents) * 100);
      const status = spentCents > limitCents ? 'over' : pct >= 80 ? 'warn' : 'ok';
      return { category, limitCents, spentCents, remainingCents: limitCents - spentCents, pct, status };
    })
    .sort((a, b) => b.pct - a.pct || a.category.localeCompare(b.category));
}

function csvCell(v, guard) {
  let s = String(v ?? '');
  if (guard && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheet formula injection guard
  return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** CSV with a header row. Amount is a plain decimal with a dot, signed (expense negative). */
export function toCsv(entries, accounts = [], categories = []) {
  const acc = new Map(accounts.map((a) => [a.id, a.name]));
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const rows = [['Date', 'Type', 'Description', 'Category', 'Account', 'To account', 'Amount', 'Note']];
  for (const e of sortEntries(entries, 'date', 'asc')) {
    const signed = e.type === 'expense' ? -e.amountCents : e.amountCents;
    rows.push([e.date, e.type, e.desc, cat.get(e.category) || e.category || '', acc.get(e.account) || e.account || '', acc.get(e.to) || '', centsToDecimal(signed), e.note || '']);
  }
  return rows.map((r, i) => r.map((c, j) => csvCell(c, i > 0 && j !== 6)).join(',')).join('\r\n') + '\r\n';
}

export function centsToDecimal(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
