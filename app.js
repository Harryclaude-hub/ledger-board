import {
  parseCents, formatCents, centsToDecimal, validateEntry, filterEntries, sortEntries, summarize,
  spendByCategory, monthlySeries, budgetStatus, accountBalances, toCsv,
} from './ledger.js';
import { makeSeed } from './seed.js';

const KEY = 'ledger-board:v1';
const $ = (s) => document.querySelector(s);
const fmt = (c) => formatCents(c);

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
const svg = (tag, attrs = {}, text) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
};

// ---------- state ----------
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.entries) && Array.isArray(d.accounts) && Array.isArray(d.categories) && d.budgets) return d;
  } catch { /* fall through to seed */ }
  return makeSeed();
}
let data = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ } };
const today = new Date();
const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
const ui = { month: thisMonth, sortKey: 'date', sortDir: 'desc', editing: null };

const catName = (id) => data.categories.find((c) => c.id === id)?.name || id || '';
const accName = (id) => data.accounts.find((a) => a.id === id)?.name || id || '';
const monthText = (m) => new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const shiftMonth = (m, d) => { const [y, mo] = m.split('-').map(Number); const t = new Date(y, mo - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };

// ---------- theme ----------
const savedTheme = localStorage.getItem('ledger-board:theme');
const prefersDark = matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.dataset.theme = savedTheme || (prefersDark ? 'dark' : 'light');
$('#theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('ledger-board:theme', next); } catch { /* ignore */ }
});

// ---------- filters ----------
const form = $('#filters');
function fillSelect(sel, items, first) {
  const keep = sel.value;
  sel.replaceChildren(...(first ? [h('option', { value: '' }, first)] : []), ...items.map(([v, t]) => h('option', { value: v }, t)));
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
}
function currentFilter() {
  const f = Object.fromEntries(new FormData(form));
  return { text: f.text, type: f.type, account: f.account, category: f.category, month: f.all ? '' : ui.month };
}
form.addEventListener('input', render);
form.addEventListener('reset', () => setTimeout(render));

// ---------- render ----------
function render() {
  fillSelect(form.elements.account, data.accounts.map((a) => [a.id, a.name]), 'All accounts');
  fillSelect(form.elements.category, data.categories.map((c) => [c.id, c.name]), 'All categories');
  $('#monthLabel').textContent = monthText(ui.month);
  $('#next').disabled = ui.month >= thisMonth;

  const monthEntries = filterEntries(data.entries, { month: ui.month });
  const s = summarize(monthEntries);
  $('#sumIn').textContent = fmt(s.incomeCents);
  $('#sumOut').textContent = fmt(s.expenseCents);
  const net = $('#sumNet'); net.textContent = fmt(s.netCents); net.className = s.netCents >= 0 ? 'pos' : 'neg';
  const balances = accountBalances(data.accounts, data.entries);
  $('#sumBal').textContent = fmt(balances.reduce((t, a) => t + a.balanceCents, 0));

  renderTable(); renderBudgets(monthEntries); renderAccounts(balances); renderCharts(monthEntries);
}

function renderTable() {
  const list = sortEntries(filterEntries(data.entries, currentFilter()), ui.sortKey, ui.sortDir);
  $('#count').textContent = `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`;
  $('#empty').hidden = list.length > 0;
  document.querySelectorAll('th').forEach((th) => th.removeAttribute('aria-sort'));
  const th = document.querySelector(`th button[data-sort="${ui.sortKey}"]`)?.parentElement;
  th?.setAttribute('aria-sort', ui.sortDir === 'asc' ? 'ascending' : 'descending');
  $('#rows').replaceChildren(...list.map((e) => {
    const sign = e.type === 'income' ? '+' : e.type === 'expense' ? '-' : '';
    const cls = e.type === 'income' ? 'pos' : e.type === 'expense' ? 'neg' : '';
    const row = h('tr', { onclick: (ev) => { if (innerWidth <= 760 && !ev.target.closest('button')) openEntry(e); } },
      h('td', { class: 'd' }, e.date),
      h('td', { class: 'n' }, e.desc),
      h('td', { class: 'c' }, h('span', { class: 'tag' }, e.type === 'transfer' ? 'Transfer' : catName(e.category))),
      h('td', { class: 'acc' }, e.type === 'transfer' ? `${accName(e.account)} \u2192 ${accName(e.to)}` : accName(e.account)),
      h('td', { class: `num a ${cls}` }, sign + fmt(e.amountCents)),
      h('td', { class: 'e' }, h('button', { class: 'edit', type: 'button', 'aria-label': `Edit ${e.desc}`, onclick: () => openEntry(e) }, 'Edit')));
    return row;
  }));
}

function renderBudgets(monthEntries) {
  const st = budgetStatus(monthEntries, data.budgets, ui.month);
  $('#budgets').replaceChildren(...(st.length ? st.map((b) =>
    h('div', { class: `bud ${b.status}` },
      h('div', {}, h('b', {}, catName(b.category)), h('small', {}, `${fmt(b.spentCents)} of ${fmt(b.limitCents)}`)),
      h('div', { class: 'track', role: 'progressbar', 'aria-valuenow': Math.min(b.pct, 100), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': `${catName(b.category)} budget used` },
        h('i', { style: `width:${Math.min(b.pct, 100)}%` })),
      h('small', {}, b.remainingCents >= 0 ? `${fmt(b.remainingCents)} left` : `${fmt(-b.remainingCents)} over`))) : [h('p', { class: 'hint' }, 'No budgets set.')]));
}

function renderAccounts(balances) {
  $('#accounts').replaceChildren(...balances.map((a) => h('li', {}, h('span', {}, a.name), h('b', { class: a.balanceCents < 0 ? 'neg' : '' }, fmt(a.balanceCents)))));
}

function renderCharts(monthEntries) {
  // spending by category: horizontal bars
  const spend = spendByCategory(monthEntries).slice(0, 8);
  const cat = $('#catChart');
  if (!spend.length) cat.replaceChildren(h('p', { class: 'hint' }, 'No expenses this month.'));
  else {
    const max = spend[0].cents, rowH = 28, w = 360, labelW = 92;
    const root = svg('svg', { viewBox: `0 0 ${w} ${spend.length * rowH}`, role: 'img', 'aria-label': 'Spending by category' });
    spend.forEach((x, i) => {
      const y = i * rowH, bw = Math.max(2, ((w - labelW - 70) * x.cents) / max);
      root.append(svg('text', { x: 0, y: y + 17 }, catName(x.category)),
        svg('rect', { x: labelW, y: y + 5, width: bw, height: 16, rx: 4, fill: 'var(--brand)' }),
        svg('text', { x: labelW + bw + 6, y: y + 17 }, fmt(x.cents)));
    });
    cat.replaceChildren(root);
  }
  // last six months: grouped columns
  const series = monthlySeries(data.entries, ui.month, 6);
  const top = Math.max(1, ...series.flatMap((x) => [x.incomeCents, x.expenseCents]));
  const W = 360, H = 170, base = H - 22, plot = base - 8, slot = W / series.length;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Income and expenses for the last six months' });
  root.append(svg('line', { x1: 0, x2: W, y1: base, y2: base, stroke: 'var(--line)' }));
  series.forEach((x, i) => {
    const cx = i * slot + slot / 2, bw = slot * 0.28;
    [[x.incomeCents, 'var(--in)', -bw - 1], [x.expenseCents, 'var(--out)', 1]].forEach(([v, color, dx]) => {
      const bh = (plot * v) / top;
      const r = svg('rect', { x: cx + dx, y: base - bh, width: bw, height: Math.max(v ? 1 : 0, bh), rx: 3, fill: color });
      r.append(svg('title', {}, `${monthText(x.month)}: ${fmt(v)}`));
      root.append(r);
    });
    root.append(svg('text', { x: cx, y: H - 6, 'text-anchor': 'middle' }, new Date(x.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short' })));
  });
  $('#monthChart').replaceChildren(root);
}

// ---------- entry dialog ----------
const dlg = $('#dlg'), ef = $('#form');
function setType(t) {
  ef.elements.type.value = t;
  $('#toWrap').hidden = t !== 'transfer';
  $('#catWrap').hidden = t === 'transfer';
  const kind = t === 'income' ? 'income' : 'expense';
  fillSelect(ef.elements.category, data.categories.filter((c) => c.kind === kind).map((c) => [c.id, c.name]));
}
ef.querySelectorAll('input[name=type]').forEach((r) => r.addEventListener('change', () => setType(r.value)));
function openEntry(e) {
  ui.editing = e || null;
  $('#dlgTitle').textContent = e ? 'Edit entry' : 'New entry';
  $('#del').hidden = !e; $('#err').textContent = '';
  const accounts = data.accounts.map((a) => [a.id, a.name]);
  fillSelect(ef.elements.account, accounts); fillSelect(ef.elements.to, accounts);
  setType(e?.type || 'expense');
  ef.elements.date.value = e?.date || `${thisMonth}-${String(today.getDate()).padStart(2, '0')}`;
  ef.elements.amount.value = e ? centsToDecimal(e.amountCents) : '';
  ef.elements.desc.value = e?.desc || ''; ef.elements.note.value = e?.note || '';
  if (e?.category) ef.elements.category.value = e.category;
  ef.elements.account.value = e?.account || data.accounts[0]?.id;
  ef.elements.to.value = e?.to || data.accounts[1]?.id || data.accounts[0]?.id;
  dlg.showModal(); ef.elements.amount.focus();
}
$('#add').addEventListener('click', () => openEntry(null));
ef.addEventListener('submit', (ev) => {
  if (ev.submitter?.value === 'cancel') return;
  ev.preventDefault();
  const f = ef.elements, type = f.type.value;
  const entry = {
    id: ui.editing?.id || 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    date: f.date.value, type, desc: f.desc.value.trim(), account: f.account.value,
    category: type === 'transfer' ? '' : f.category.value, amountCents: parseCents(f.amount.value) ?? 0,
    ...(type === 'transfer' ? { to: f.to.value } : {}), note: f.note.value.trim(),
  };
  const errs = validateEntry(entry, data.accounts);
  if (errs.length) { $('#err').textContent = errs[0]; return; }
  data.entries = ui.editing ? data.entries.map((x) => (x.id === entry.id ? entry : x)) : [...data.entries, entry];
  save(); dlg.close(); render();
});
$('#del').addEventListener('click', () => {
  if (!ui.editing || !confirm('Delete this entry?')) return;
  data.entries = data.entries.filter((x) => x.id !== ui.editing.id);
  save(); dlg.close(); render();
});

// ---------- budgets dialog ----------
const bdlg = $('#bdlg'), bf = $('#bform');
$('#editBudgets').addEventListener('click', () => {
  $('#bfields').replaceChildren(...data.categories.filter((c) => c.kind === 'expense').map((c) =>
    h('label', {}, c.name, h('input', { name: c.id, inputmode: 'decimal', placeholder: 'no limit', value: data.budgets[c.id] ? centsToDecimal(data.budgets[c.id]) : '' }))));
  bdlg.showModal();
});
bf.addEventListener('submit', (ev) => {
  if (ev.submitter?.value === 'cancel') return;
  const next = {};
  for (const c of data.categories.filter((x) => x.kind === 'expense')) {
    const v = parseCents(bf.elements[c.id].value);
    if (v) next[c.id] = v;
  }
  data.budgets = next; save(); render();
});

// ---------- misc controls ----------
$('#prev').addEventListener('click', () => { ui.month = shiftMonth(ui.month, -1); render(); });
$('#next').addEventListener('click', () => { if (ui.month < thisMonth) { ui.month = shiftMonth(ui.month, 1); render(); } });
document.querySelectorAll('th button[data-sort]').forEach((b) => b.addEventListener('click', () => {
  const k = b.dataset.sort;
  ui.sortDir = ui.sortKey === k && ui.sortDir === 'desc' ? 'asc' : 'desc'; ui.sortKey = k; renderTable();
}));
$('#csv').addEventListener('click', () => {
  const list = filterEntries(data.entries, currentFilter());
  const blob = new Blob(['\ufeff' + toCsv(list, data.accounts, data.categories)], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `ledger-board-${currentFilter().month || 'all'}.csv` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('#reset').addEventListener('click', () => {
  if (!confirm('Replace all data with the example data?')) return;
  data = makeSeed(); save(); form.reset(); ui.month = thisMonth; render();
});

render();
