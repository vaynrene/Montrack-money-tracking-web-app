// Date and currency formatting
export const months = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat('en-PH', { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2020, month))
);

const manila = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
});
const dateLabel = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'
});
export const displayCurrencies = Object.freeze({
  PHP: 'Philippine Peso',
  AED: 'UAE Dirham',
  USD: 'US Dollar',
  EUR: 'Euro',
  GBP: 'British Pound',
  JPY: 'Japanese Yen',
  SGD: 'Singapore Dollar',
  AUD: 'Australian Dollar',
  CAD: 'Canadian Dollar',
  HKD: 'Hong Kong Dollar',
});
const currencyFormats = new Map();
export const demoStorageKey = 'montrack-v6-demo-ledger';

export function today() {
  const parts = Object.fromEntries(manila.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
}

export function dateText(date) {
  return dateLabel.format(new Date(date + 'T00:00:00Z'));
}

export function money(centavos, currency = 'PHP') {
  if (!Object.hasOwn(displayCurrencies, currency)) currency = 'PHP';
  if (!currencyFormats.has(currency)) {
    currencyFormats.set(currency, new Intl.NumberFormat('en-PH', {
      style: 'currency', currency, currencyDisplay: currency === 'AED' ? 'code' : 'symbol',
      minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger'
    }));
  }
  const formatted = currencyFormats.get(currency).format(centavos / 100);
  return formatted.replace(/^(-?[A-Z]+\p{Sc})(?=\d)/u, '$1\u00a0');
}

export function parseAmount(input) {
  const match = /^(?:(\d{1,10})(?:\.(\d{1,2}))?|\.(\d{1,2}))$/.exec(input.trim());
  if (!match) return 0;
  return Number(match[1] ?? 0) * 100 + Number((match[2] ?? match[3] ?? '').padEnd(2, '0'));
}

export function parseDateSearch(input, selectedYear) {
  const namedDate = /^([a-z]+)\.?\s+(\d[\d,\s–—-]*)$/i.exec(input.trim());
  if (!namedDate) return null;
  const monthName = namedDate[1].toLowerCase();
  const month = months.findIndex((name) => {
    const lower = name.toLowerCase();
    return lower === monthName || lower.slice(0, 3) === monthName || (lower === 'september' && monthName === 'sept');
  });
  let days = namedDate[2];
  if (month === -1 || /^\d{4}$/.test(days)) return null;

  const explicitYear = /(?:\s*,\s*|\s+)(\d{4})$/.exec(days);
  const year = Number(explicitYear?.[1] ?? selectedYear);
  if (explicitYear) days = days.slice(0, explicitYear.index);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const dates = new Set();
  const labels = new Set();
  const invalid = { error: 'Enter valid dates like Dec 8, 9, 10 or Dec 8–10.' };
  if (!Number.isInteger(year) || year < 1900 || year > 9999) return invalid;

  const period = year + '-' + String(month + 1).padStart(2, '0') + '-';
  for (const part of days.split(',')) {
    const range = /^(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?$/.exec(part.trim());
    if (!range) return invalid;
    const first = Number(range[1]);
    const last = Number(range[2] ?? first);
    if (first < 1 || last < first || last > lastDay) return invalid;
    labels.add(first === last ? String(first) : `${first}–${last}`);
    for (let day = first; day <= last; day++) dates.add(period + String(day).padStart(2, '0'));
  }
  return { dates, label: `${months[month].slice(0, 3)} ${[...labels].join(', ')}, ${year}` };
}

export function searchExpenses(expenses, input, currency = 'PHP') {
  const normalize = (value) => value.toLowerCase().replaceAll(',', ' ').trim().replace(/\s+/g, ' ');
  const query = normalize(input);
  if (!query) return expenses;

  let amountQuery = input.trim().toLowerCase();
  const symbol = money(0, currency).replace(/\d.*$/, '').trim().toLowerCase();
  for (const prefix of [currency.toLowerCase(), symbol]) {
    if (prefix && amountQuery.startsWith(prefix)) {
      amountQuery = amountQuery.slice(prefix.length).trim();
      break;
    }
  }
  const amount = parseAmount(amountQuery.replace(/(?<=\d),(?=\d{3}(?:[,.]|$))/g, ''));
  const slashDate = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(query);
  const isoQuery = /^\d{4}(?:-\d{1,2}(?:-\d{1,2})?)?$/.test(query)
    ? query.split('-').map((part, index) => index ? part.padStart(2, '0') : part).join('-')
    : '';
  const textDate = /[a-z]/.test(query);

  return expenses.filter((expense) => {
    if ([expense.description, expense.category || 'Uncategorized'].some((text) => normalize(text).includes(query))) return true;
    if (amount > 0 && expense.centavos === amount) return true;
    if (isoQuery && expense.date.startsWith(isoQuery)) return true;
    const [year, month, day] = expense.date.split('-');
    if (slashDate && Number(month) === Number(slashDate[1]) && Number(day) === Number(slashDate[2])
      && (!slashDate[3] || year === slashDate[3])) return true;
    return textDate && [dateText(expense.date), months[Number(month) - 1] + ' ' + Number(day) + ' ' + year]
      .some((text) => normalize(text).includes(query));
  });
}

// Demo records and browser-local storage
export function demoExpenses(date) {
  const month = date.slice(0, 7);
  const day = Number(date.slice(-2));
  const recent = (offset) => month + '-' + String(Math.max(1, day - offset)).padStart(2, '0');
  return [
    ['Lunch', 14500, 'Food & Drinks', 0], ['Tricycle', 3500, 'Transport', 0], ['Coffee', 4000, 'Food & Drinks', 0],
    ['Lunch', 16000, 'Food & Drinks', 1], ['Tricycle', 4000, 'Transport', 1], ['Coffee', 12000, 'Food & Drinks', 1],
    ['Lunch', 15000, 'Food & Drinks', 2], ['Tricycle', 3500, 'Transport', 2], ['Coffee', 10000, 'Food & Drinks', 2],
    ['Groceries', 65025, 'Groceries', 3], ['Mobile data', 9900, 'Bills', 4]
  ].map(([description, centavos, category, offset], index) => ({
    id: 'sample-' + index, description, centavos, date: recent(offset), category, note: ''
  }));
}

export function readExpenses() {
  const value = localStorage.getItem(demoStorageKey);
  if (value === null) return demoExpenses(today());
  const expenses = JSON.parse(value);
  if (!Array.isArray(expenses)) throw new Error('Invalid saved ledger');
  return expenses;
}

export function writeExpenses(expenses) {
  localStorage.setItem(demoStorageKey, JSON.stringify(expenses));
}

function addExpenseToDay(daily, expense) {
  const group = daily.get(expense.date) ?? { total: 0, expenses: [] };
  group.total += expense.centavos;
  group.expenses.push(expense);
  daily.set(expense.date, group);
}

const newestDaysFirst = ([a], [b]) => b.localeCompare(a);
const highestAmountsFirst = ([, a], [, b]) => b - a;

export function groupExpensesByDate(expenses) {
  const daily = new Map();
  for (const expense of expenses) addExpenseToDay(daily, expense);
  return [...daily].sort(newestDaysFirst);
}

// Aggregate integer amounts before formatting them for display.
export function spending(expenses, month, date) {
  const daily = new Map();
  const categories = new Map();
  const yearCategories = new Map();
  const yearly = Array(12).fill(0);
  let todayTotal = 0;
  let monthTotal = 0;
  let count = 0;

  for (const expense of expenses) {
    const { centavos } = expense;
    if (expense.date === date) todayTotal += centavos;
    if (expense.date.slice(0, 4) !== month.slice(0, 4)) continue;
    yearly[Number(expense.date.slice(5, 7)) - 1] += centavos;
    const category = expense.category || 'Uncategorized';
    yearCategories.set(category, (yearCategories.get(category) ?? 0) + centavos);
    if (expense.date.slice(0, 7) !== month) continue;

    count += 1;
    monthTotal += centavos;
    addExpenseToDay(daily, expense);
    categories.set(category, (categories.get(category) ?? 0) + centavos);
  }
  return {
    daily: [...daily].sort(newestDaysFirst),
    categories: [...categories].sort(highestAmountsFirst),
    yearCategories: [...yearCategories].sort(highestAmountsFirst),
    count, todayTotal, monthTotal, yearly, yearTotal: yearly.reduce((total, amount) => total + amount, 0)
  };
}
