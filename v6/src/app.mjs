import {
  months, today, dateText, displayCurrencies, money as formatMoney, parseAmount,
  demoStorageKey, readExpenses, writeExpenses, spending, parseDateSearch, searchExpenses, groupExpensesByDate
} from './ledger.mjs';
import { playSound, unlockSound } from './sound.mjs';
import { cloudConfigured, cloudUnavailable, connectCloud, LedgerConflict, offlineAccountKey,
  privateLedger, remembersCloudSession, setRememberCloudSession } from './cloud-ledger.mjs';
import { readPending, savePending, removePending, clearPending } from './offline-ledger.mjs';

if (globalThis.montrackConfig && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(new URL('./offline-worker.js', document.baseURI)).catch(() => {
    // Online use still works when an environment blocks offline installation.
  });
}

// Page controls, saved preferences, and session state
const get = (id) => document.getElementById(id);
const root = document.documentElement;
const entry = get('entry');
const workspace = get('workspace');
const currencyField = get('currency-field');
const expenseDialog = get('expense-dialog');
const settingsDialog = get('settings-dialog');
const categoryDialog = get('category-dialog');
const categoryForm = get('category-form');
const accountDialog = get('account-dialog');
const form = get('expense-form');
const periodPicker = get('period-picker');
const expenseSearch = get('expense-search');
const fields = form.elements;
const cloudForm = get('cloud-form');
const authForms = { signin: cloudForm, signup: get('signup-form'), forgot: get('forgot-form'), reset: get('reset-form') };
const authStatus = get('cloud-auth-status');
const recoveryUrl = new URL(location.href);
recoveryUrl.search = '?recover=1';
recoveryUrl.hash = '';
let recoveryPending = new URLSearchParams(location.search).get('recover') === '1';
let recoveryUserId;
let authBusy = false;
const starterCategories = [...fields.category.options].slice(1).map((option) => ({ label: option.value, archived: false }));
const categoryCacheKey = 'montrack-v6-categories';
const darkDevice = matchMedia('(prefers-color-scheme: dark)');
const reducedDevice = matchMedia('(prefers-reduced-motion: reduce)');
const preferenceKey = 'montrack-v6-preferences';
const defaults = { theme: 'dark', motion: 'system', currency: true, sound: true, stickyTotals: true, hideTotals: true, displayCurrency: 'PHP' };
const preferences = { ...defaults };
const currencyPicker = document.querySelector('[data-preference="displayCurrency"]');
for (const [code, name] of Object.entries(displayCurrencies)) {
  currencyPicker.add(new Option(name + ' (' + code + ')', code));
}
const totalEyes = [...document.querySelectorAll('[data-total-eye]')];
const totalOverrides = new Map();

let expenses = [];
let selectedMonth = today().slice(0, 7);
let view = 'ledger';
let editingExpense = null;
let pendingId;
let saving = false;
let loading = false;
let cloud;
let cloudClient;
let activeUser;
let historyLoaded = false;
let connectionLimited = false;
let offlineCapture = false;
let accountBusy = false;
let cloudSessionEpoch = 0;
let categoryCatalog = { rows: starterCategories, icons: true };
let categoryBusy = false;
let categoryFromExpense = false;
let categoryBeingEdited;
let opener;
let introTimer;
let ledgerError = '';
let reportBusy = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// Appearance preferences and the sign-in animation
function populateCurrency() {
  if (entry.hidden || !preferences.currency || root.hasAttribute('data-reduced')) {
    currencyField.replaceChildren();
    return;
  }
  if (currencyField.childElementCount) return;
  const glyphs = ['₱', '$', '€', '£', '¥'];
  for (let index = 0; index < 22; index += 1) {
    const symbol = element('span', glyphs[index % glyphs.length]);
    const left = index % 2 === 0;
    const distance = 4 + (index * 13 % 34);
    symbol.style.setProperty('--x', (left ? distance : 100 - distance - 5) + '%');
    symbol.style.setProperty('--y', (7 + (index * 27 % 88)) + '%');
    symbol.style.setProperty('--size', (13 + (index * 7 % 18)) + 'px');
    symbol.style.setProperty('--duration', (10 + index % 7) + 's');
    symbol.style.setProperty('--delay', -(index % 10) + 's');
    currencyField.append(symbol);
  }
}

function updateTotalVisibility() {
  for (const eye of totalEyes) {
    const period = eye.dataset.totalEye;
    const amount = get(eye.getAttribute('aria-controls'));
    const hidden = totalOverrides.get(period) ?? preferences.hideTotals;
    amount.hidden = hidden;
    amount.nextElementSibling.hidden = !hidden;
    eye.setAttribute('aria-label', (hidden ? 'Show ' : 'Hide ') + period + ' total');
    eye.toggleAttribute('data-masked', hidden);
  }
}

function updatePreferences() {
  const deviceTheme = darkDevice.matches ? 'dark' : 'light';
  const theme = preferences.theme === 'system' ? deviceTheme : preferences.theme;
  root.dataset.theme = theme;
  get('theme-color').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  root.toggleAttribute('data-reduced', reducedDevice.matches || preferences.motion === 'reduced');
  root.toggleAttribute('data-totals-scroll', !preferences.stickyTotals);
  get('expense-amount-label').textContent = 'Amount (' + (preferences.displayCurrency === 'PHP' ? '₱' : preferences.displayCurrency) + ')';
  document.querySelectorAll('[data-preference]').forEach((control) => {
    const name = control.dataset.preference;
    if (control === currencyPicker) {
      control.value = preferences.displayCurrency;
      return;
    }
    control.checked = name === 'theme' ? theme === 'dark'
      : name === 'motion' ? preferences.motion === 'system'
      : preferences[name];
  });
  updateTotalVisibility();
  get('preview-sound').disabled = !preferences.sound;
  populateCurrency();
}

function loadPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    if (['dark', 'light', 'system'].includes(saved?.theme)) preferences.theme = saved.theme;
    if (['system', 'reduced'].includes(saved?.motion)) preferences.motion = saved.motion;
    if (typeof saved?.currency === 'boolean') preferences.currency = saved.currency;
    if (typeof saved?.sound === 'boolean') preferences.sound = saved.sound;
    if (typeof saved?.stickyTotals === 'boolean') preferences.stickyTotals = saved.stickyTotals;
    if (typeof saved?.hideTotals === 'boolean') preferences.hideTotals = saved.hideTotals;
    if (Object.hasOwn(displayCurrencies, saved?.displayCurrency)) preferences.displayCurrency = saved.displayCurrency;
  } catch {
    // The preview still works with defaults when browser storage is unavailable.
  }
  updatePreferences();
}

function money(amount) {
  return formatMoney(amount, preferences.displayCurrency);
}

function startIntro() {
  clearTimeout(introTimer);
  entry.classList.add('intro');
  populateCurrency();
  introTimer = setTimeout(() => {
    if (!entry.hidden && preferences.sound) playSound('opening');
  }, root.hasAttribute('data-reduced') ? 0 : 660);
}

// Demo data and ledger rendering
function refreshExpenses() {
  try {
    expenses = readExpenses();
    ledgerError = '';
  } catch {
    ledgerError = 'Could not load the saved demo expenses.';
  }
}

function totalCard(id, amount, label) {
  const card = get(id);
  const value = card.querySelector('strong');
  const formatted = ledgerError ? '-' : money(amount);
  const separators = formatted.match(/[,.]/g)?.length ?? 0;
  // Tabular digits and the peso symbol take more space than decimal and group separators.
  const widthInEms = (formatted.length - separators) * .72 + separators * .38;
  value.textContent = formatted;
  value.style.setProperty('--amount-width', widthInEms);
  card.querySelector('span').textContent = label;
}

const categoryIcons = {
  'Food & Drinks': 'food', Transport: 'transport', Groceries: 'bag', Shopping: 'bag', Bills: 'bill'
};
const categoryIconChoices = {
  '': 'Auto', other: 'Dots', food: 'Dining', coffee: 'Coffee', transport: 'Car', bag: 'Bag', bill: 'Receipt',
  book: 'Book', health: 'Health', home: 'Home', gift: 'Gift', fitness: 'Fitness', travel: 'Plane'
};

function categoryIcon(label, description = '') {
  const assigned = categoryCatalog.rows.find((row) => row.label === label)?.icon;
  if (assigned && Object.hasOwn(categoryIconChoices, assigned)) return assigned;
  if (/\b(coffee|latte|espresso|cappuccino)\b/i.test(description)) return 'coffee';
  return Object.hasOwn(categoryIcons, label) ? categoryIcons[label] : 'other';
}

function lineIcon(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(namespace, 'svg');
  const drawing = document.createElementNS(namespace, 'use');
  icon.classList.add('icon');
  icon.setAttribute('aria-hidden', 'true');
  drawing.setAttribute('href', '#icon-' + name);
  icon.append(drawing);
  return icon;
}

function expenseRow(expense) {
  const button = element('button', undefined, 'expense-row');
  button.type = 'button';
  button.disabled = Boolean(cloud && (loading || connectionLimited || expense.pending));
  button.dataset.expense = expense.id;
  const category = expense.category || 'Uncategorized';
  const icon = categoryIcon(category, expense.description);
  const name = element('span', expense.description, 'expense-name');
  name.title = category;
  if (expense.pending) name.append(element('small', 'Pending sync', 'pending-label'));
  button.append(lineIcon(icon), name, element('span', category, 'visually-hidden'),
    element('strong', money(expense.centavos), 'row-amount'));
  return button;
}

function renderLedger(totals, currentDate) {
  const query = expenseSearch.value.trim();
  const dateSearch = parseDateSearch(query, selectedMonth.slice(0, 4));
  const searchError = dateSearch?.error;
  const showMatchedTotal = Boolean(query && !ledgerError && !searchError);
  let matches = null;
  if (showMatchedTotal) {
    matches = dateSearch ? expenses.filter((expense) => dateSearch.dates.has(expense.date))
      : searchExpenses(expenses, query, preferences.displayCurrency);
  }
  const groups = matches ? groupExpensesByDate(matches) : totals.daily;
  const count = matches ? matches.length : totals.count;
  get('clear-expense-search').hidden = !expenseSearch.value;
  get('ledger-heading').textContent = query ? 'Search results' : get('selected-period').textContent;
  get('ledger-matched-total').hidden = !showMatchedTotal;
  get('ledger-total').textContent = showMatchedTotal ? money(groups.reduce((sum, [, group]) => sum + group.total, 0)) : '';
  const matchCount = count + (count === 1 ? ' match' : ' matches');
  get('expense-search-status').textContent = searchError || (showMatchedTotal
    ? dateSearch ? `${dateSearch.label} · ${matchCount}` : matchCount + ' across all dates'
    : '');

  const list = get('expense-list');
  const sameResults = list.dataset.period === selectedMonth && list.dataset.query === query;
  const scrollTop = sameResults ? list.scrollTop : 0;
  const closedDates = sameResults
    ? new Set([...list.querySelectorAll('details:not([open])')].map((group) => group.dataset.date))
    : new Set();
  list.dataset.period = selectedMonth;
  list.dataset.query = query;
  list.replaceChildren();
  if (searchError && !ledgerError) return;
  if (ledgerError || !count) {
    list.append(element('p', ledgerError || (query ? 'No matching expenses.' : 'No expenses this month.'), 'empty'));
    return;
  }
  for (const [date, group] of groups) {
    const day = element('details', undefined, 'day');
    day.dataset.date = date;
    day.classList.toggle('day-today', date === currentDate);
    day.open = !closedDates.has(date);
    const heading = element('summary');
    heading.append(element('span', dateText(date) + (date === currentDate ? ' (Today)' : '')),
      element('strong', money(group.total), 'row-amount'));
    day.append(heading, ...group.expenses.map(expenseRow));
    list.append(day);
  }
  list.scrollTop = scrollTop;
}

function figure(label, amount) {
  const item = element('li');
  item.append(element('span', label), element('strong', money(amount)));
  return item;
}

const axisNumber = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 });
const percentage = new Intl.NumberFormat('en-PH', { style: 'percent', maximumFractionDigits: 1 });
const shortMonth = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'UTC' });

function plotSpending(chart, points) {
  const required = Math.max(100, ...points.map(({ amount }) => amount)) / 5;
  const magnitude = 10 ** Math.floor(Math.log10(required));
  const step = [1, 2, 3, 5, 10].find((scale) => scale * magnitude >= required) * magnitude;
  const ruler = element('div', undefined, 'chart-ruler');
  for (let tick = 5; tick >= 0; tick -= 1) {
    ruler.append(element('span', axisNumber.format(tick * step / 100)));
  }

  const bars = element('div', undefined, 'chart-bars');
  const labels = element('div', undefined, 'chart-labels');
  for (const { amount, label, tick = label } of points) {
    const bar = element('span', undefined, 'chart-bar');
    bar.style.height = (amount / (step * 5) * 100) + '%';
    bar.title = label + ' · ' + money(amount);
    bars.append(bar);
    labels.append(element('span', tick));
  }
  chart.append(ruler, bars, labels);
}

function renderBreakdown(totals, year, month) {
  const annual = view === 'summary';
  const chart = get('daily-chart');
  const values = get('daily-values');
  const categoryList = get('category-list');
  chart.replaceChildren();
  chart.toggleAttribute('data-yearly', annual);
  get('daily-totals-label').textContent = annual ? 'Monthly totals' : 'Daily totals';
  values.replaceChildren();
  categoryList.replaceChildren();
  if (ledgerError) {
    categoryList.append(element('li', ledgerError));
    return;
  }
  if (annual) {
    plotSpending(chart, totals.yearly.map((amount, index) => {
      const label = shortMonth.format(Date.UTC(year, index));
      return { amount, label, tick: index % 3 === 0 || index === 11 ? label : '' };
    }));
    values.append(...totals.yearly.map((amount, index) => figure(months[index], amount)));
  } else {
    const daily = new Map(totals.daily.map(([date, group]) => [Number(date.slice(-2)), group.total]));
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const last = Math.min(days, Math.max(5, ...daily.keys()));
    const monthLabel = shortMonth.format(Date.UTC(year, month));
    plotSpending(chart, Array.from({ length: 5 }, (_, index) => {
      const day = last - 4 + index;
      return { amount: daily.get(day) ?? 0, label: monthLabel + ' ' + day };
    }));
    for (let day = 1; day <= days; day += 1) {
      values.append(figure(months[month] + ' ' + day, daily.get(day) ?? 0));
    }
  }
  const periodTotal = annual ? totals.yearTotal : totals.monthTotal;
  for (const [category, amount] of (annual ? totals.yearCategories : totals.categories)) {
    const item = element('li');
    const numbers = element('span', undefined, 'category-amount');
    numbers.append(element('strong', money(amount)), element('small', percentage.format(periodTotal ? amount / periodTotal : 0)));
    item.append(lineIcon(categoryIcon(category)), element('span', category), numbers);
    categoryList.append(item);
  }
  if (!periodTotal) categoryList.append(element('li', 'No spending recorded.'));
}

function render() {
  const date = today();
  const year = Number(selectedMonth.slice(0, 4));
  const month = Number(selectedMonth.slice(5, 7)) - 1;
  const monthName = months[month];
  const totals = spending(ledgerError ? [] : expenses, selectedMonth, date);
  const firstYear = Math.max(1900, Math.min(year, Number(date.slice(0, 4)) - 5, ...expenses.map((item) => Number(item.date.slice(0, 4)))));
  const lastYear = Math.min(9999, Math.max(year, Number(date.slice(0, 4)) + 1, ...expenses.map((item) => Number(item.date.slice(0, 4)))));
  const yearPicker = get('year');
  if (yearPicker.options[0]?.value !== String(firstYear) || yearPicker.options[yearPicker.length - 1]?.value !== String(lastYear)) {
    yearPicker.replaceChildren(...Array.from({ length: lastYear - firstYear + 1 }, (_, index) => new Option(firstYear + index)));
  }
  yearPicker.value = String(year);
  get('month').value = String(month);
  get('previous').disabled = year === 1900 && month === 0;
  get('next').disabled = year === 9999 && month === 11;
  get('page-title').textContent = view === 'ledger' ? 'Ledger' : 'Summary';
  const periodName = monthName + ' ' + year;
  get('selected-period').textContent = periodName;
  get('breakdown-period').textContent = view === 'summary' ? String(year) : periodName;
  get('ledger').hidden = view !== 'ledger';
  get('annual').hidden = view !== 'summary';
  workspace.dataset.view = view;
  document.querySelectorAll('[data-add]').forEach((button) => { button.disabled = Boolean(cloud && (loading || ledgerError)); });
  get('refresh-ledger').disabled = loading || saving;
  const pendingCount = expenses.filter((expense) => expense.pending).length;
  const syncStatus = get('offline-status');
  syncStatus.hidden = !cloud || (!connectionLimited && !pendingCount);
  syncStatus.textContent = [connectionLimited && (historyLoaded ? 'Cloud unavailable' : 'Cloud history unavailable. Totals show pending expenses only.'),
    pendingCount ? `${pendingCount} pending ${pendingCount === 1 ? 'expense' : 'expenses'}` : ''].filter(Boolean).join(' · ');

  document.querySelectorAll('[data-view].nav-item').forEach((button) => {
    const active = button.dataset.view === view;
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    button.classList.toggle('shine', active && view === 'ledger');
  });
  get('month-total').classList.toggle('active-total', view === 'ledger');
  get('year-total').classList.toggle('active-total', view === 'summary');
  totalCard('today-total', totals.todayTotal, 'Today');
  totalCard('month-total', totals.monthTotal, monthName);
  totalCard('year-total', totals.yearTotal, String(year));
  renderLedger(totals, date);
  renderBreakdown(totals, year, month);

  const annual = get('annual-list');
  annual.replaceChildren();
  totals.yearly.forEach((amount, index) => {
    const row = element('button', undefined, 'annual-row');
    row.type = 'button';
    row.dataset.month = index;
    row.append(element('span', months[index]), element('strong', ledgerError ? '—' : money(amount), 'row-amount'));
    annual.append(row);
  });
}

// Period navigation and expense editing
function selectMonth(year, month) {
  expenseSearch.value = '';
  selectedMonth = year + '-' + String(month + 1).padStart(2, '0');
  get('status').textContent = '';
  render();
}

function moveMonth(offset) {
  const next = new Date(Date.UTC(Number(get('year').value), Number(get('month').value) + offset));
  selectMonth(next.getUTCFullYear(), next.getUTCMonth());
}

function setView(nextView) {
  const viewChanged = view !== nextView;
  view = nextView;
  get('status').textContent = '';
  render();
  if (viewChanged) get('page-title').scrollIntoView({ block: 'nearest' });
}

function revealDate(date) {
  const day = [...get('expense-list').querySelectorAll('details')].find((group) => group.dataset.date === date);
  if (!day) return false;
  day.open = true;
  day.scrollIntoView({ block: 'nearest' });
  day.querySelector('summary').focus({ preventScroll: true });
  return true;
}

function openExpense(button, expense) {
  opener = button;
  editingExpense = expense ?? null;
  pendingId = null;
  form.reset();
  fields.amount.value = expense ? (expense.centavos / 100).toFixed(2) : '';
  fields.description.value = expense?.description ?? '';
  fields.date.value = expense?.date ?? today();
  fillCategoryOptions(expense?.category ?? '');
  fields.note.value = expense?.note ?? '';
  get('expense-title').textContent = expense ? 'Edit expense' : 'Add expense';
  get('save-expense').textContent = expense ? 'Save changes' : 'Save expense';
  get('expense-error').textContent = '';
  get('delete-confirm').hidden = true;
  get('expense-edit-actions').hidden = false;
  get('delete-expense').hidden = !expense;
  expenseDialog.showModal();
}

function commitDemoExpense(expense, remove = false) {
  try {
    const current = readExpenses();
    const index = current.findIndex((item) => item.id === expense.id);
    if (editingExpense && index === -1) {
      get('expense-error').textContent = 'This expense is no longer available. Close the form and try again.';
      return false;
    }
    if (remove) current.splice(index, 1);
    else if (index === -1) current.unshift(expense);
    else current[index] = expense;
    writeExpenses(current);
    expenses = current;
    ledgerError = '';
    return true;
  } catch {
    get('expense-error').textContent = 'Could not update the ledger. Your input is still here.';
    return false;
  }
}

// Switch between the entry screen and the active ledger.
function showWorkspace() {
  clearTimeout(introTimer);
  entry.classList.remove('intro');
  entry.hidden = true;
  populateCurrency();
  workspace.hidden = false;
  if (!workspace.hasAttribute('data-wallpaper')) {
    const wallpaper = new Image();
    wallpaper.addEventListener('load', () => {
      workspace.style.setProperty('--wallpaper-image', `url("${wallpaper.src}")`);
      workspace.setAttribute('data-wallpaper', '');
    }, { once: true });
    wallpaper.src = new URL('../assets/montrack-wallpaper.png', import.meta.url).href;
  }
  get('ledger-mode').textContent = cloud ? 'Private ledger' : 'Demo ledger';
  get('refresh-ledger').hidden = !cloud;
  get('leave').textContent = cloud ? 'Sign out' : 'Return to sign-in preview';
  get('account-actions').hidden = !cloud;
  get('account-address').textContent = activeUser?.email ?? (cloud ? 'MonTrack account' : 'Demo ledger');
  selectedMonth = today().slice(0, 7);
  expenseSearch.value = '';
  setView('ledger');
  get('page-title').focus();
}

function showEntry() {
  totalOverrides.clear();
  updateTotalVisibility();
  cloud = undefined;
  activeUser = undefined;
  historyLoaded = false;
  connectionLimited = false;
  offlineCapture = false;
  cloudSessionEpoch += 1;
  loading = false;
  setSaving(false);
  expenses = [];
  categoryCatalog = { rows: starterCategories, icons: true };
  ledgerError = '';
  if (settingsDialog.open) settingsDialog.close();
  if (categoryDialog.open) categoryDialog.close();
  if (expenseDialog.open) expenseDialog.close();
  if (accountDialog.open) accountDialog.close();
  workspace.hidden = true;
  expenseSearch.value = '';
  delete get('expense-list').dataset.query;
  get('expense-search-status').textContent = '';
  get('expense-list').replaceChildren();
  get('annual-list').replaceChildren();
  get('report-menu').open = false;
  get('report-status').textContent = '';
  get('daily-values').replaceChildren();
  get('category-list').replaceChildren();
  get('daily-chart').replaceChildren();
  get('ledger-matched-total').hidden = true;
  get('ledger-total').textContent = '';
  form.reset();
  editingExpense = null;
  document.querySelectorAll('.total strong:first-of-type').forEach((total) => { total.textContent = ''; });
  entry.hidden = false;
  if (cloudConfigured) showAuthView('signin');
  startIntro();
  (cloudConfigured ? cloudForm.elements.email : get('enter')).focus();
}

// Offline capture remembers only the account ID and new, unsynced expenses.
function rememberedOfflineAccount() {
  try { return remembersCloudSession() ? localStorage.getItem(offlineAccountKey) : null; } catch { return null; }
}

function rememberOfflineAccount(user) {
  try {
    if (user && remembersCloudSession()) localStorage.setItem(offlineAccountKey, user.id);
    else localStorage.removeItem(offlineAccountKey);
  } catch { /* Reopening offline requires persistent browser storage. */ }
}

function mergeCloudExpenses(confirmed, pending) {
  const rows = new Map(confirmed.map((expense) => [expense.id, expense]));
  for (const expense of pending) {
    if (!rows.has(expense.id)) rows.set(expense.id, { ...expense, pending: true });
  }
  return [...rows.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function syncPending(source, pending) {
  const confirmed = [];
  for (const expense of pending) {
    if (source !== cloud || !navigator.onLine) break;
    try {
      const result = await source.save(expense);
      await removePending(source.offlineOwner, expense.id);
      confirmed.push(result.expense);
    } catch (error) {
      if (cloudUnavailable(error)) break;
      // Keep failed entries and let independent expenses sync.
    }
  }
  return confirmed;
}

async function saveNewCloudExpense(source, expense, epoch) {
  if (navigator.onLine && !offlineCapture) {
    try {
      return await source.save(expense);
    } catch (error) {
      if (navigator.onLine && !cloudUnavailable(error)) throw error;
    }
  }
  if (epoch !== cloudSessionEpoch) return;
  const queued = { ...expense, createdAt: new Date().toISOString() };
  try {
    await savePending(source.offlineOwner, queued);
  } catch {
    throw new LedgerConflict('Could not save on this device. Your input is still here.');
  }
  if (epoch !== cloudSessionEpoch) return;
  connectionLimited = true;
  return { expense: { ...queued, pending: true }, created: false };
}

async function refreshCloudLedger(initial = false) {
  if (!cloud || loading || saving || categoryBusy) return;
  const source = cloud;
  loading = true;
  if (initial) ledgerError = 'Loading your expenses.';
  render();
  get('status').textContent = 'Refreshing cloud ledger.';
  let pending = expenses.filter((expense) => expense.pending);
  try {
    pending = await readPending(source.offlineOwner).catch(() => pending);
    if (source !== cloud || !navigator.onLine) return;
    if (offlineCapture) {
      const { data, error } = await cloudClient.auth.getUser();
      if (error && cloudUnavailable(error)) throw error;
      if (source !== cloud) return;
      if (error || data.user?.id !== source.ownerId) {
        rememberOfflineAccount(null);
        showEntry();
        authStatus.textContent = 'Sign in again to sync expenses saved on this device.';
        return;
      }
      offlineCapture = false;
      activeUser = data.user;
      rememberOfflineAccount(activeUser);
      get('account-address').textContent = activeUser.email ?? 'MonTrack account';
    }
    const [nextExpenses, nextCategories] = await Promise.all([source.list(), source.categories()]);
    if (source !== cloud) return;
    const confirmed = await syncPending(source, pending);
    pending = await readPending(source.offlineOwner).catch(() => pending);
    if (source !== cloud) return;
    expenses = mergeCloudExpenses([...nextExpenses, ...confirmed], pending);
    historyLoaded = true;
    connectionLimited = false;
    categoryCatalog = nextCategories;
    cacheCategoryCatalog(source);
    ledgerError = '';
    get('status').textContent = pending.length ? 'Some expenses still need to sync. Refresh the cloud ledger to retry.'
      : confirmed.length ? confirmed.length + (confirmed.length === 1 ? ' expense synced.' : ' expenses synced.')
      : initial ? '' : 'Ledger refreshed.';
  } catch (error) {
    if (source !== cloud) return;
    connectionLimited = cloudUnavailable(error) || !navigator.onLine;
    if (!connectionLimited) {
      expenses = mergeCloudExpenses(expenses.filter((expense) => !expense.pending), pending);
      ledgerError = historyLoaded || pending.length ? '' : 'Could not load your ledger. Use Refresh cloud ledger to try again.';
      get('status').textContent = 'Could not refresh the cloud ledger.';
    }
  } finally {
    if (source === cloud) {
      if (!navigator.onLine || connectionLimited) {
        connectionLimited = true;
        expenses = mergeCloudExpenses(expenses.filter((expense) => !expense.pending), pending);
        ledgerError = '';
        get('status').textContent = '';
      }
      loading = false;
      render();
      if (categoryDialog.open && categoryForm.hidden) renderCategoryManager();
    }
  }
}

function openCloudLedger(session, cue = false, offline = false) {
  activeUser = session.user;
  cloud = privateLedger(cloudClient, session.user.id);
  categoryCatalog = readCategoryCatalog(cloud);
  offlineCapture = offline;
  connectionLimited = offline;
  historyLoaded = false;
  if (!offline) rememberOfflineAccount(session.user);
  expenses = [];
  ledgerError = 'Loading your expenses…';
  showWorkspace();
  if (cue && preferences.sound) playSound('signIn');
  void refreshCloudLedger(true);
}

async function openCloudClient() {
  if (!cloudClient) {
    const client = await connectCloud();
    if (cloudClient) return cloudClient;
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        if (!workspace.hidden) showEntry();
        recoveryPending = true;
        recoveryUserId = session.user.id;
        showAuthView('reset');
        return;
      }
      if (event === 'SIGNED_OUT' && recoveryUserId) {
        recoveryUserId = undefined;
        if (!authBusy) showAuthView('invalid', 'This reset session expired. Request a new link.');
      }
      if (event === 'SIGNED_OUT') rememberOfflineAccount(null);
      if (!cloud) return;
      if (offlineCapture && event === 'INITIAL_SESSION') return;
      if (event === 'SIGNED_OUT' || session?.user.id !== cloud.ownerId) showEntry();
      else if (!offlineCapture) {
        activeUser = session.user;
        get('account-address').textContent = activeUser.email ?? 'MonTrack account';
      }
    });
    cloudClient = client;
  }
  return cloudClient;
}

async function restoreCloudSession() {
  const epoch = cloudSessionEpoch;
  try {
    const client = await openCloudClient();
    const owner = rememberedOfflineAccount();
    if (!navigator.onLine && !recoveryPending && owner && epoch === cloudSessionEpoch && workspace.hidden) {
      openCloudLedger({ user: { id: owner } }, false, true);
      return;
    }
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (recoveryPending || epoch !== cloudSessionEpoch || !workspace.hidden) return;
    if (!data.session) { rememberOfflineAccount(null); return; }
    const { data: verified, error: userError } = await client.auth.getUser();
    if (recoveryPending || epoch !== cloudSessionEpoch || !workspace.hidden) return;
    if (userError?.status === 401 || userError?.status === 403 || userError?.code === 'user_not_found') {
      await client.auth.signOut({ scope: 'local' });
      return;
    }
    if (userError) throw userError;
    if (verified.user?.id === data.session.user.id) openCloudLedger({ ...data.session, user: verified.user });
  } catch (error) {
    if (epoch !== cloudSessionEpoch || !workspace.hidden) return;
    const owner = rememberedOfflineAccount();
    if (cloudClient && !recoveryPending && owner && (!navigator.onLine || cloudUnavailable(error))) {
      openCloudLedger({ user: { id: owner } }, false, true);
    } else authStatus.textContent = 'Could not restore your session. You can try signing in again.';
  }
}

function showAuthView(view, message = '', email = '') {
  const titles = { signin: 'Login', signup: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password', invalid: 'Reset your password' };
  for (const [name, panel] of Object.entries(authForms)) {
    if (panel.hidden === false && name !== view) panel.reset();
    panel.hidden = name !== view;
  }
  get('entry-title').textContent = titles[view];
  get('recovery-back').hidden = view !== 'invalid';
  get('enter').hidden = view !== 'signin';
  authStatus.textContent = message;
  const panel = authForms[view];
  if (view === 'signin') panel.elements.remember.checked = remembersCloudSession();
  if (panel?.elements.email && email) panel.elements.email.value = email;
  (panel?.querySelector('input') ?? get('recovery-back')).focus();
}

function setAuthBusy(busy) {
  authBusy = busy;
  for (const panel of Object.values(authForms)) {
    panel.toggleAttribute('aria-busy', busy);
    for (const button of panel.querySelectorAll('button')) button.disabled = busy;
  }
  get('recovery-back').disabled = busy;
  get('enter').disabled = busy;
}

async function clearRecovery() {
  if (recoveryPending && cloudClient) {
    const { error } = await cloudClient.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }
  recoveryUserId = undefined;
  recoveryPending = false;
  const cleanUrl = new URL(location.href);
  cleanUrl.searchParams.delete('recover');
  cleanUrl.hash = '';
  history.replaceState(history.state, '', cleanUrl);
}

function setSaving(value) {
  saving = value;
  form.querySelectorAll('button, input, select, textarea').forEach((control) => { control.disabled = value; });
  get('refresh-ledger').disabled = value || loading;
  form.toggleAttribute('aria-busy', value);
}

// Scroll indicators for the mobile page and desktop panels
function setupMobileScrollbar() {
  const main = workspace.querySelector('.main');
  const track = get('mobile-scrollbar');
  const mobile = matchMedia('(max-width: 850px) and (forced-colors: none)');
  if (typeof ResizeObserver !== 'function') return;

  function updateThumb() {
    const visible = main.clientHeight;
    const full = main.scrollHeight;
    track.hidden = !mobile.matches || !visible || full <= visible + 1;
    if (track.hidden) return;
    const trackHeight = track.clientHeight;
    const height = Math.min(trackHeight, Math.max(22, trackHeight * visible / full));
    const progress = Math.min(1, Math.max(0, main.scrollTop / (full - visible)));
    track.style.setProperty('--thumb-height', `${height}px`);
    track.style.setProperty('--thumb-position', `${(trackHeight - height) * progress}px`);
  }

  main.setAttribute('data-scroll-indicator', '');
  main.addEventListener('scroll', updateThumb, { passive: true });
  mobile.addEventListener('change', updateThumb);
  const observer = new ResizeObserver(updateThumb);
  for (const node of [main, main.querySelector('.totals'), get('ledger'), get('annual'), get('breakdown'), get('status')]) {
    observer.observe(node);
  }
}

function setupScrollbarVisibility() {
  const timers = new WeakMap();
  const desktop = matchMedia('(min-width: 851px)');
  const main = workspace.querySelector('.main');

  function showScrollbar(scroller) {
    if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) return;
    scroller.setAttribute('data-scroll-active', '');
    clearTimeout(timers.get(scroller));
    timers.set(scroller, setTimeout(() => scroller.removeAttribute('data-scroll-active'), 850));
  }

  workspace.addEventListener('scroll', ({ target }) => {
    if (desktop.matches ? target.matches('.scrollable-list') : target === main) showScrollbar(target);
  }, { capture: true, passive: true });
  workspace.addEventListener('wheel', (event) => {
    if (!event.deltaY || event.ctrlKey) return;
    showScrollbar(desktop.matches ? event.target.closest('.scrollable-list') : main);
  }, { passive: true });
}

// Initialize the page before attaching user actions.
document.querySelectorAll('[data-coins]').forEach((node) => node.append(get('coin-mark').content.cloneNode(true)));
months.forEach((month, index) => get('month').add(new Option(month, index)));
loadPreferences();
setupMobileScrollbar();
setupScrollbarVisibility();
startIntro();
cloudForm.hidden = !cloudConfigured;
if (cloudConfigured) {
  get('demo-description').hidden = true;
  get('entry-title').textContent = 'Login';
  cloudForm.elements.remember.checked = remembersCloudSession();
  if (recoveryPending) showAuthView('invalid', 'If the reset form does not open, request a new link.');
  void restoreCloudSession();
}

// Preference, masking, and sign-in controls
darkDevice.addEventListener('change', updatePreferences);
reducedDevice.addEventListener('change', updatePreferences);
document.querySelectorAll('[data-preference]').forEach((control) => {
  control.addEventListener('change', () => {
    const name = control.dataset.preference;
    preferences[name] = name === 'theme' ? (control.checked ? 'dark' : 'light')
      : name === 'motion' ? (control.checked ? 'system' : 'reduced')
      : control === currencyPicker ? control.value
      : control.checked;
    if (name === 'hideTotals') totalOverrides.clear();
    get('settings-status').textContent = '';
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(preferences));
    } catch {
      get('settings-status').textContent = 'Preferences apply for this visit. Browser storage is unavailable.';
    }
    updatePreferences();
    if (control === currencyPicker && !workspace.hidden) render();
  });
});

for (const eye of totalEyes) {
  eye.addEventListener('click', () => {
    totalOverrides.set(eye.dataset.totalEye, !eye.hasAttribute('data-masked'));
    updateTotalVisibility();
  });
}

get('enter').addEventListener('click', () => {
  cloudSessionEpoch += 1;
  categoryCatalog = readCategoryCatalog();
  refreshExpenses();
  showWorkspace();
  if (!ledgerError && preferences.sound) playSound('signIn');
});

cloudForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (authBusy || recoveryPending) return;
  const epoch = ++cloudSessionEpoch;
  const email = cloudForm.elements.email.value.trim();
  const password = cloudForm.elements.password.value;
  if (preferences.sound) unlockSound();
  setAuthBusy(true);
  authStatus.textContent = 'Signing in…';
  try {
    const client = await openCloudClient();
    setRememberCloudSession(cloudForm.elements.remember.checked);
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      authStatus.textContent = error?.code === 'invalid_credentials'
        ? 'Sign-in failed. Double-check your email and password and try again.'
        : 'Could not sign in. Check your connection and account, then try again.';
      return;
    }
    if (epoch === cloudSessionEpoch) {
      authStatus.textContent = '';
      openCloudLedger(data.session, true);
    }
  } catch {
    authStatus.textContent = 'Could not connect to Supabase. Check the project configuration and connection.';
  } finally {
    cloudForm.elements.password.value = '';
    setAuthBusy(false);
  }
});

for (const button of document.querySelectorAll('[data-auth-view]')) {
  button.addEventListener('click', async () => {
    if (authBusy) return;
    cloudSessionEpoch += 1;
    const currentForm = button.closest('form');
    const email = currentForm?.elements.email?.value ?? '';
    if (recoveryPending) {
      setAuthBusy(true);
      try {
        await clearRecovery();
      } catch {
        authStatus.textContent = 'Could not end the reset session. Please try again.';
        return;
      } finally {
        setAuthBusy(false);
      }
    }
    showAuthView(button.dataset.authView, '', email);
  });
}

for (const name of ['signup', 'forgot', 'reset']) {
  const panel = authForms[name];
  panel.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (authBusy || (name === 'reset' ? !recoveryUserId : recoveryPending)) return;
    const email = panel.elements.email?.value.trim();
    const password = panel.elements.password?.value;
    if (panel.elements.confirmation && password !== panel.elements.confirmation.value) {
      authStatus.textContent = 'Passwords do not match.';
      panel.elements.confirmation.focus();
      return;
    }
    const epoch = ++cloudSessionEpoch;
    setAuthBusy(true);
    authStatus.textContent = name === 'signup' ? 'Creating account…' : name === 'forgot' ? 'Requesting reset link…' : 'Updating password…';
    if (name === 'signup' && preferences.sound) unlockSound();
    try {
      const client = await openCloudClient();
      if (name === 'signup') {
        const { data, error } = await client.auth.signUp({ email, password });
        if (error) throw error;
        if (epoch !== cloudSessionEpoch) return;
        if (data.session) {
          panel.reset();
          authStatus.textContent = '';
          openCloudLedger(data.session, true);
        } else {
          showAuthView('signin', 'Check your inbox for any message from MonTrack before signing in.', email);
        }
      } else if (name === 'forgot') {
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: recoveryUrl.href });
        if (error && error.code !== 'user_not_found') throw error;
        showAuthView('signin', 'If an account exists for that email, a reset link will arrive shortly.', email);
      } else {
        const { data: verified, error: verificationError } = await client.auth.getUser();
        if (verificationError || verified.user?.id !== recoveryUserId) throw new Error('Reset session expired');
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        await clearRecovery();
        showAuthView('signin', 'Password updated. Sign in with your new password.');
      }
    } catch (error) {
      authStatus.textContent = error.code === 'weak_password' ? 'Choose a stronger password.'
        : error.code === 'same_password' ? 'Choose a different password.'
        : name === 'signup' ? 'Could not create the account. If you already have one, try signing in.'
        : name === 'forgot' ? 'Could not request a reset link right now. Please try again later.'
        : 'Could not finish the reset. Try again or request a fresh reset link.';
    } finally {
      setAuthBusy(false);
    }
  });
}

// Navigation and dialog controls
document.querySelectorAll('.nav-item[data-view]').forEach((button) => {
  button.addEventListener('click', () => setView(button.dataset.view));
});
document.querySelectorAll('[data-add]').forEach((button) => {
  button.addEventListener('click', () => openExpense(button));
});
document.querySelectorAll('[data-settings]').forEach((button) => {
  button.addEventListener('click', () => {
    opener = button;
    get('settings-status').textContent = '';
    settingsDialog.showModal();
  });
});
document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => {
    const dialog = button.closest('dialog');
    if (dialog !== categoryDialog || !categoryBusy) dialog.close();
  });
});
for (const dialog of [settingsDialog, expenseDialog, accountDialog]) {
  dialog.addEventListener('close', () => {
    if (document.activeElement === document.body && opener?.isConnected) opener.focus();
  });
}

get('preview-sound').addEventListener('click', () => {
  if (preferences.sound && !playSound('coin')) get('settings-status').textContent = 'Sound playback is unavailable.';
});

// Categories are cached separately for each cloud account and for the demo.
function categoryStorage(source) {
  return source && !remembersCloudSession() ? sessionStorage : localStorage;
}

function categoryStorageKey(source) {
  return `${categoryCacheKey}:${source?.offlineOwner ?? 'demo'}`;
}

function readCategoryCatalog(source) {
  try {
    const saved = JSON.parse(categoryStorage(source).getItem(categoryStorageKey(source)));
    if (Array.isArray(saved?.rows) && saved.rows.every((row) => typeof row?.label === 'string')) return saved;
  } catch {
    // The starter list remains available when the device cache cannot be read.
  }
  return { rows: starterCategories, icons: !source };
}

function cacheCategoryCatalog(source) {
  try {
    categoryStorage(source).setItem(categoryStorageKey(source), JSON.stringify(categoryCatalog));
  } catch (error) {
    if (!source) throw error;
    // Cloud edits can still succeed when local device storage is unavailable.
  }
}

function fillCategoryOptions(selected) {
  const labels = categoryCatalog.rows.filter(({ archived }) => !archived).map(({ label }) => label);
  if (selected && !labels.includes(selected)) labels.push(selected);
  fields.category.replaceChildren(new Option('Uncategorized', ''), ...labels.map((label) => new Option(label)));
  fields.category.value = selected;
}

function canManageCategories() {
  return !cloud || (navigator.onLine && !loading && !offlineCapture && !connectionLimited);
}

function renderCategoryManager() {
  const list = get('managed-category-list');
  const writable = canManageCategories();
  get('category-title').textContent = 'Categories';
  categoryForm.hidden = true;
  get('category-manager').hidden = false;
  get('new-managed-category').disabled = !writable;
  list.replaceChildren();
  for (const { label, archived } of categoryCatalog.rows) {
    const item = element('li');
    const name = element('span', label, 'managed-category-name');
    if (archived) name.append(element('small', 'Archived'));
    item.append(lineIcon(categoryIcon(label)), name);
    if (categoryCatalog.icons) {
      const edit = element('button', 'Edit icon', 'secondary');
      edit.type = 'button';
      edit.disabled = !writable;
      edit.setAttribute('aria-label', `Edit icon for ${label}`);
      edit.addEventListener('click', () => showCategoryForm(label));
      item.append(edit);
    }
    const toggle = element('button', archived ? 'Restore' : 'Archive', 'secondary');
    toggle.type = 'button';
    toggle.disabled = !writable;
    toggle.setAttribute('aria-label', `${toggle.textContent} ${label}`);
    toggle.addEventListener('click', () => void saveCategory(label, { archived: !archived }));
    item.append(toggle);
    list.append(item);
  }
}

function showCategoryForm(label) {
  if (!canManageCategories()) {
    get('category-status').textContent = 'Connect to manage categories.';
    return;
  }
  categoryBeingEdited = label;
  get('category-status').textContent = '';
  get('category-title').textContent = label ? `Icon for ${label}` : 'New category';
  get('category-manager').hidden = true;
  categoryForm.hidden = false;
  const nameField = categoryForm.elements.label;
  get('category-name-field').hidden = Boolean(label);
  nameField.disabled = Boolean(label);
  nameField.value = '';
  get('category-icon-field').hidden = !categoryCatalog.icons;
  const icon = categoryCatalog.rows.find((row) => row.label === label)?.icon ?? '';
  categoryForm.querySelectorAll('[name="icon"]').forEach((choice) => { choice.checked = choice.value === icon; });
  get('save-category').textContent = label ? 'Save icon' : 'Save category';
  (label ? categoryForm.querySelector('[name="icon"]:checked') : nameField)?.focus();
}

async function saveCategory(label, changes, create = false) {
  const status = get('category-status');
  if (categoryBusy) return;
  if (!canManageCategories()) {
    status.textContent = 'Connect to manage categories.';
    return;
  }
  const source = cloud;
  const epoch = cloudSessionEpoch;
  categoryBusy = true;
  categoryDialog.setAttribute('aria-busy', 'true');
  status.textContent = 'Saving…';
  get('save-category').disabled = true;
  try {
    const current = categoryCatalog.rows.find((row) => row.label === label);
    const updated = source
      ? await (create ? source.addCategory(label, changes.icon, categoryCatalog.icons)
        : source.updateCategory(label, changes, categoryCatalog.icons))
      : { ...current, label, archived: current?.archived ?? false, ...changes };
    if (epoch !== cloudSessionEpoch) return;
    const previous = categoryCatalog;
    const rows = [...previous.rows.filter((row) => row.label !== label), updated];
    categoryCatalog = { ...previous, rows: rows.sort((a, b) => a.label.localeCompare(b.label)) };
    try { cacheCategoryCatalog(source); } catch (error) { categoryCatalog = previous; throw error; }
    render();
    if (categoryFromExpense && create && expenseDialog.open) {
      fillCategoryOptions(label);
      categoryDialog.close();
      fields.category.focus();
    } else {
      renderCategoryManager();
      status.textContent = create ? 'Category added.' : changes.archived === true ? 'Category archived.'
        : changes.archived === false ? 'Category restored.' : 'Icon saved.';
      get('new-managed-category').focus();
    }
  } catch (error) {
    if (epoch === cloudSessionEpoch) {
      status.textContent = error.code === '23505' ? 'That category already exists. Restore it if it’s archived.'
        : error instanceof LedgerConflict ? error.message : 'Could not save the category. Try again.';
    }
  } finally {
    categoryBusy = false;
    categoryDialog.removeAttribute('aria-busy');
    get('save-category').disabled = false;
  }
}

for (const [value, name] of Object.entries(categoryIconChoices)) {
  const label = element('label');
  const choice = element('input');
  choice.type = 'radio';
  choice.name = 'icon';
  choice.value = value;
  label.append(choice, lineIcon(value || 'other'), element('span', name));
  get('category-icon-choices').append(label);
}

get('manage-categories').addEventListener('click', () => {
  categoryFromExpense = false;
  get('category-status').textContent = canManageCategories()
    ? (categoryCatalog.icons ? '' : 'Icon editing is unavailable until the cloud database is updated.')
    : 'Connect to manage categories.';
  renderCategoryManager();
  categoryDialog.showModal();
});
get('new-expense-category').addEventListener('click', () => {
  if (!canManageCategories()) {
    get('expense-error').textContent = 'Connect to create a category. Your expense is still here.';
    return;
  }
  categoryFromExpense = true;
  showCategoryForm();
  categoryDialog.showModal();
  categoryForm.elements.label.focus();
});
get('new-managed-category').addEventListener('click', () => showCategoryForm());
get('category-form-back').addEventListener('click', () => {
  if (categoryBusy) return;
  if (categoryFromExpense) categoryDialog.close();
  else {
    get('category-status').textContent = '';
    renderCategoryManager();
    get('new-managed-category').focus();
  }
});
categoryDialog.addEventListener('cancel', (event) => { if (categoryBusy) event.preventDefault(); });
categoryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const icon = categoryForm.elements.icon.value || null;
  if (categoryBeingEdited) {
    void saveCategory(categoryBeingEdited, { icon });
    return;
  }
  const label = categoryForm.elements.label.value.trim();
  if (!label || label.toLowerCase() === 'uncategorized') {
    get('category-status').textContent = 'Enter a category name other than Uncategorized.';
    return;
  }
  if (categoryCatalog.rows.some((row) => row.label.trim().toLowerCase() === label.toLowerCase())) {
    get('category-status').textContent = 'That category already exists. Restore it if it’s archived.';
    return;
  }
  void saveCategory(label, { icon }, true);
});

// Account form state and actions
const accountViews = {
  home: get('account-home'),
  email: get('email-form'),
  password: get('password-form'),
  delete: get('delete-form')
};

function accountStatus(message, error = false) {
  const status = get('account-status');
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

function showAccountView(view) {
  for (const [name, panel] of Object.entries(accountViews)) {
    panel.hidden = name !== view;
    if (panel.hidden && panel.tagName === 'FORM') panel.reset();
  }
  accountStatus('');
}

function setAccountBusy(value) {
  accountBusy = value;
  accountDialog.querySelectorAll('button, input').forEach((control) => { control.disabled = value; });
  accountDialog.toggleAttribute('aria-busy', value);
}

class AccountActionError extends Error {}

async function runAccountAction(action, failure) {
  if (!cloud || accountBusy) return;
  const epoch = cloudSessionEpoch;
  setAccountBusy(true);
  accountStatus('Working…');
  try {
    const message = await action(() => epoch === cloudSessionEpoch);
    if (epoch === cloudSessionEpoch && message) {
      showAccountView('home');
      accountStatus(message);
    }
  } catch (error) {
    if (epoch === cloudSessionEpoch) {
      accountStatus(error instanceof AccountActionError ? error.message : failure, true);
    }
  } finally {
    accountDialog.querySelectorAll('input[type="password"]').forEach((input) => { input.value = ''; });
    setAccountBusy(false);
  }
}

get('open-account').addEventListener('click', (event) => {
  opener = event.currentTarget;
  showAccountView('home');
  accountDialog.showModal();
});
accountDialog.addEventListener('cancel', (event) => {
  if (accountBusy) event.preventDefault();
});
accountDialog.addEventListener('close', () => showAccountView('home'));
accountDialog.querySelectorAll('[data-account-view]').forEach((button) => {
  button.addEventListener('click', () => {
    const view = button.dataset.accountView;
    showAccountView(view);
    if (view === 'home') accountViews.home.querySelector('button:not([hidden])').focus();
    else accountViews[view].querySelector('input').focus();
  });
});

accountViews.email.addEventListener('submit', (event) => {
  event.preventDefault();
  const email = accountViews.email.elements.email.value.trim();
  if (email.toLowerCase() === activeUser?.email?.toLowerCase()) {
    accountStatus('Enter a different email address.', true);
    return;
  }
  void runAccountAction(async () => {
    const { data, error } = await cloudClient.auth.updateUser({ email });
    if (error) {
      if (error.code === 'over_email_send_rate_limit') throw new AccountActionError('Wait a moment before requesting another confirmation email.');
      throw error;
    }
    return data.user.email === email
      ? 'Your email address was updated.'
      : 'Check your inboxes for the email change confirmation.';
  }, 'Could not request the email change. Check the address and try again.');
});

accountViews.password.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!activeUser?.email) return;
  const fields = accountViews.password.elements;
  const currentPassword = fields.currentPassword.value;
  const password = fields.password.value;
  if (password !== fields.confirmation.value) {
    accountStatus('The new passwords do not match.', true);
    fields.confirmation.focus();
    return;
  }
  const { id, email } = activeUser;
  void runAccountAction(async (stillCurrent) => {
    const { data, error } = await cloudClient.auth.signInWithPassword({ email, password: currentPassword });
    if (error?.code === 'invalid_credentials') throw new AccountActionError('The current password is incorrect.');
    if (error || data.user?.id !== id || !stillCurrent()) throw new Error('Account verification failed');
    const { error: updateError } = await cloudClient.auth.updateUser({ password, current_password: currentPassword });
    if (updateError?.code === 'weak_password') throw new AccountActionError('Choose a stronger password.');
    if (updateError?.code === 'same_password') throw new AccountActionError('Choose a different password.');
    if (updateError) throw updateError;
    return 'Your password was updated.';
  }, 'Could not change the password. Try again.');
});

accountViews.delete.addEventListener('submit', (event) => {
  event.preventDefault();
  const password = accountViews.delete.elements.password.value;
  void runAccountAction(async (stillCurrent) => {
    const { data, error } = await cloudClient.functions.invoke('delete-account', { body: { password } });
    if (error?.context?.status === 403) throw new AccountActionError('Could not verify your current password.');
    if (error?.context?.status === 404) throw new AccountActionError('Account deletion is currently unavailable.');
    if (error?.context?.status === 429) throw new AccountActionError('Wait a moment before trying again.');
    if (error) throw error;
    if (data?.deleted !== true) throw new Error('Account deletion was not confirmed');
    if (!stillCurrent()) return;
    try {
      rememberOfflineAccount(null);
      await clearPending(cloud.offlineOwner).catch(() => {});
      await cloudClient.auth.signOut({ scope: 'local' });
    } finally {
      if (stillCurrent()) showEntry();
      authStatus.textContent = 'Account deleted. You can no longer sign in with this account.';
    }
  }, 'Could not confirm account deletion. Try again.');
});

get('leave').addEventListener('click', () => {
  if (!cloud) {
    showEntry();
    return;
  }
  void runAccountAction(async (stillCurrent) => {
    const { error } = await cloudClient.auth.signOut({ scope: 'local' });
    if (error) throw error;
    rememberOfflineAccount(null);
    if (stillCurrent()) showEntry();
  }, 'Could not sign out. Check your connection and try again.');
});
// Keep browser-local settings and demo changes in sync across tabs.
window.addEventListener('storage', (event) => {
  if (offlineCapture && event.key === offlineAccountKey && event.newValue !== cloud?.ownerId) showEntry();
  if (event.key === preferenceKey || event.key === null) {
    const previousCurrency = preferences.displayCurrency;
    totalOverrides.clear();
    Object.assign(preferences, defaults);
    loadPreferences();
    if (previousCurrency !== preferences.displayCurrency && !workspace.hidden) render();
  }
  if (!workspace.hidden && !cloud && (event.key === demoStorageKey || event.key === null)) {
    refreshExpenses();
    render();
  }
  if (!workspace.hidden && !cloud && event.key === categoryStorageKey()) {
    categoryCatalog = readCategoryCatalog();
    if (categoryDialog.open && categoryForm.hidden) renderCategoryManager();
    render();
  }
});
get('refresh-ledger').addEventListener('click', () => {
  settingsDialog.close();
  void refreshCloudLedger();
});
window.addEventListener('offline', () => {
  if (!cloud) return;
  connectionLimited = true;
  render();
});
function retryOfflineWork() {
  if (cloud && navigator.onLine && !document.hidden && !expenseDialog.open &&
      (connectionLimited || expenses.some((expense) => expense.pending))) void refreshCloudLedger(true);
}
window.addEventListener('online', retryOfflineWork);
document.addEventListener('visibilitychange', retryOfflineWork);
setInterval(retryOfflineWork, 30_000);
get('previous').addEventListener('click', () => moveMonth(-1));
get('next').addEventListener('click', () => moveMonth(1));
document.addEventListener('click', (event) => {
  if (periodPicker.open && !periodPicker.contains(event.target)) periodPicker.open = false;
});
periodPicker.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && periodPicker.open) {
    periodPicker.open = false;
    periodPicker.querySelector('summary').focus();
  }
});
for (const id of ['year', 'month']) {
  get(id).addEventListener('change', () => selectMonth(Number(get('year').value), Number(get('month').value)));
}
// Export the selected period from a snapshot of the loaded expenses.
for (const button of document.querySelectorAll('[data-report]')) {
  button.addEventListener('click', async () => {
    if (reportBusy) return;
    const message = get('report-status');
    if (cloud && (connectionLimited || !navigator.onLine || expenses.some((expense) => expense.pending))) {
      message.textContent = 'Connect and sync your pending expenses before exporting.';
      return;
    }
    if (loading || saving || ledgerError) {
      message.textContent = 'Wait for the ledger to finish loading or saving, then try again.';
      if (ledgerError && !loading) message.textContent = 'Refresh your ledger before exporting.';
      return;
    }
    const period = get('report-period').value === 'year' ? selectedMonth.slice(0, 4) : selectedMonth;
    const format = button.dataset.report;
    const epoch = cloudSessionEpoch;
    const snapshot = expenses;
    const currency = preferences.displayCurrency;
    reportBusy = true;
    document.querySelectorAll('[data-report]').forEach((control) => { control.disabled = true; });
    message.textContent = 'Preparing report…';
    try {
      const { buildReport } = await import('./reports.mjs');
      const report = await buildReport(snapshot, period, format, currency);
      if (epoch !== cloudSessionEpoch || workspace.hidden) return;
      const url = URL.createObjectURL(report);
      const link = element('a');
      link.href = url;
      link.download = `montrack-${period}.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      message.textContent = '';
    } catch {
      if (epoch === cloudSessionEpoch) message.textContent = 'Could not export the report. Please try again.';
    } finally {
      reportBusy = false;
      document.querySelectorAll('[data-report]').forEach((control) => { control.disabled = false; });
    }
  });
}
get('today-total').addEventListener('click', () => {
  const date = today();
  expenseSearch.value = '';
  selectedMonth = date.slice(0, 7);
  setView('ledger');
  get('status').textContent = revealDate(date) ? '' : ledgerError || 'No expenses today.';
});
get('month-total').addEventListener('click', () => setView('ledger'));
get('year-total').addEventListener('click', () => setView('summary'));
get('annual-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-month]');
  if (!button) return;
  view = 'ledger';
  selectMonth(Number(get('year').value), Number(button.dataset.month));
  get('page-title').focus();
});
// Expense form events and confirmation
function updateExpenseSearch() {
  const date = today();
  renderLedger(spending(ledgerError ? [] : expenses, selectedMonth, date), date);
}

expenseSearch.addEventListener('input', updateExpenseSearch);
get('clear-expense-search').addEventListener('click', () => {
  expenseSearch.value = '';
  updateExpenseSearch();
  expenseSearch.focus();
});

get('expense-list').addEventListener('click', (event) => {
  const button = event.target.closest('[data-expense]');
  if (!button) return;
  const expense = expenses.find((item) => item.id === button.dataset.expense);
  if (expense) openExpense(button, expense);
});
get('delete-expense').addEventListener('click', () => {
  get('expense-edit-actions').hidden = true;
  get('delete-confirm').hidden = false;
  get('cancel-delete').focus();
});
get('cancel-delete').addEventListener('click', () => {
  get('delete-confirm').hidden = true;
  get('expense-edit-actions').hidden = false;
  get('expense-error').textContent = '';
  get('delete-expense').focus();
});
get('confirm-delete').addEventListener('click', async () => {
  if (!editingExpense || saving) return;
  if (cloud && (connectionLimited || !navigator.onLine)) {
    get('expense-error').textContent = 'Reconnect to delete this expense.';
    return;
  }
  const expense = editingExpense;
  const source = cloud;
  const epoch = cloudSessionEpoch;
  get('expense-error').textContent = '';
  setSaving(true);
  try {
    if (source) {
      await source.remove(expense);
      if (epoch !== cloudSessionEpoch) return;
      expenses = expenses.filter((item) => item.id !== expense.id);
    } else if (!commitDemoExpense(expense, true)) return;
    expenseDialog.close();
    render();
    get('page-title').focus();
    get('status').textContent = 'Expense deleted.';
  } catch (error) {
    if (epoch === cloudSessionEpoch) {
      get('expense-error').textContent = error instanceof LedgerConflict ? error.message : 'Could not delete the expense. Try again.';
    }
  } finally {
    if (epoch === cloudSessionEpoch) setSaving(false);
  }
});
expenseDialog.addEventListener('cancel', (event) => {
  if (saving) event.preventDefault();
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!get('delete-confirm').hidden) return;
  if (!expenseDialog.open || saving) return;
  const centavos = parseAmount(fields.amount.value);
  const description = fields.description.value.trim();
  if (!centavos || !description) {
    get('expense-error').textContent = !centavos ? 'Enter an amount greater than zero with up to two decimal places.' : 'Enter a description.';
    (centavos ? fields.description : fields.amount).focus();
    return;
  }
  const isNew = editingExpense === null;
  const source = cloud;
  if (source && !isNew && (connectionLimited || !navigator.onLine)) {
    get('expense-error').textContent = 'Reconnect to edit this expense.';
    return;
  }
  const epoch = cloudSessionEpoch;
  pendingId ??= editingExpense?.id ?? crypto.randomUUID();
  const expense = {
    id: pendingId,
    centavos, description,
    date: fields.date.value,
    category: fields.category.value,
    note: fields.note.value.trim(),
    revision: editingExpense?.revision
  };
  if (isNew && preferences.sound) unlockSound();
  get('expense-error').textContent = source ? 'Saving…' : '';
  setSaving(true);
  try {
    let result = { expense, created: isNew };
    if (source) {
      result = isNew ? await saveNewCloudExpense(source, expense, epoch) : await source.save(expense);
      if (epoch !== cloudSessionEpoch) return;
      if (isNew) expenses = [result.expense, ...expenses.filter((item) => item.id !== pendingId)];
      else expenses = expenses.map((item) => item.id === pendingId ? result.expense : item);
    } else if (!commitDemoExpense(expense)) return;
    expenseDialog.close();
    if (!expenseSearch.value.trim()) selectedMonth = result.expense.date.slice(0, 7);
    setView('ledger');
    revealDate(result.expense.date);
    get('status').textContent = result.expense.pending ? 'Saved on this device. Pending sync.'
      : result.alreadySaved ? 'The earlier save was confirmed. Open the expense to make any changes.'
      : isNew ? 'Expense saved.' : 'Expense updated.';
    if (result.created && preferences.sound) playSound('coin');
  } catch (error) {
    if (epoch === cloudSessionEpoch) {
      get('expense-error').textContent = error instanceof LedgerConflict ? error.message : 'Could not confirm the save. Your input is still here.';
    }
  } finally {
    if (epoch === cloudSessionEpoch) setSaving(false);
  }
});
