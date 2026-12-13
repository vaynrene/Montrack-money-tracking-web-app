// Cloud configuration and expense query fields
const columns = 'id,purchased_on,centavos,description,category,note,revision,created_at';
const pageSize = 500;

const url = (import.meta.env?.VITE_SUPABASE_URL ?? globalThis.montrackConfig?.url)?.trim();
const publishableKey = (import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ?? globalThis.montrackConfig?.publishableKey)?.trim();
export const cloudConfigured = Boolean(url && publishableKey);
export const offlineAccountKey = `montrack-v6-offline-account:${url}`;

// Authentication storage and client setup
let connection;
const rememberKey = 'montrack-v6-auth-tab-only';
const fallbackStorage = new Map();
let remember = true;
try {
  remember = sessionStorage.getItem(rememberKey) !== 'true';
} catch {
  // Storage can be unavailable in restricted browser contexts.
}

export function remembersCloudSession() { return remember; }

export function setRememberCloudSession(value) {
  remember = value;
  try {
    if (value) sessionStorage.removeItem(rememberKey);
    else sessionStorage.setItem(rememberKey, 'true');
  } catch {
    // The choice still applies for this visit.
  }
}

function withAuthStorage(operation, fallback) {
  try {
    return operation(remember ? localStorage : sessionStorage);
  } catch {
    return fallback();
  }
}

const authStorage = {
  getItem: (key) => withAuthStorage((store) => store.getItem(key), () => fallbackStorage.get(key) ?? null),
  setItem: (key, value) => withAuthStorage((store) => store.setItem(key, value), () => { fallbackStorage.set(key, value); }),
  removeItem: (key) => withAuthStorage((store) => store.removeItem(key), () => { fallbackStorage.delete(key); })
};

export function connectCloud() {
  connection ??= (async () => {
    if (!url?.startsWith('https://') || !publishableKey?.startsWith('sb_publishable_')) {
      throw new Error('Enter the HTTPS project URL and a Supabase publishable key.');
    }
    const { createClient } = globalThis.supabase ?? await import('@supabase/supabase-js');
    return createClient(url, publishableKey, { auth: { storage: authStorage } });
  })().catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

// Convert database results into ledger records.
export class LedgerConflict extends Error {}
export class CloudUnavailable extends Error {}

export function cloudUnavailable(error) {
  return error instanceof CloudUnavailable || error?.name === 'AuthRetryableFetchError' ||
    [502, 503, 504].includes(error?.status);
}

function requireData(result) {
  if (result.error && [0, 502, 503, 504].includes(result.status)) {
    throw new CloudUnavailable('Could not reach the cloud ledger.');
  }
  if (result.error) throw result.error;
  return result.data;
}

function expenseFromRow(row) {
  return {
    id: row.id,
    date: row.purchased_on,
    centavos: Number(row.centavos),
    description: row.description,
    category: row.category ?? '',
    note: row.note,
    revision: row.revision,
    createdAt: row.created_at
  };
}

// Owner-scoped query, save, and deletion operations
export function privateLedger(client, ownerId) {
  const ownExpenses = () => client.from('expenses');
  const categoryRows = 'label,archived';

  async function ownerAuthorization() {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (data.session?.user.id !== ownerId) throw new LedgerConflict('Sign in to this account again to save changes.');
    return `Bearer ${data.session.access_token}`;
  }

  return {
    ownerId,
    offlineOwner: `${offlineAccountKey}:${ownerId}`,

    async categories() {
      requireData(await client.rpc('seed_montrack_categories'));
      const query = (fields) => client.from('categories').select(fields).eq('owner_id', ownerId).order('label');
      const result = await query(`${categoryRows},icon`);
      if (result.error?.code === '42703') return { rows: requireData(await query(categoryRows)), icons: false };
      return { rows: requireData(result), icons: true };
    },

    async addCategory(label, icon, icons) {
      const authorization = await ownerAuthorization();
      const row = icons ? { label, icon } : { label };
      return requireData(await client.from('categories').insert(row)
        .select(icons ? `${categoryRows},icon` : categoryRows).single().setHeader('Authorization', authorization));
    },

    async updateCategory(label, changes, icons) {
      const authorization = await ownerAuthorization();
      const row = requireData(await client.from('categories').update(changes).eq('owner_id', ownerId).eq('label', label)
        .select(icons ? `${categoryRows},icon` : categoryRows).maybeSingle().setHeader('Authorization', authorization));
      if (!row) throw new LedgerConflict('This category is unavailable. Refresh the cloud ledger and try again.');
      return row;
    },

    async list() {
      const expenses = [];
      let cursor;
      for (;;) {
        let query = ownExpenses().select(columns).eq('owner_id', ownerId).order('id').limit(pageSize);
        if (cursor) query = query.gt('id', cursor);
        const page = requireData(await query);
        expenses.push(...page.map(expenseFromRow));
        if (page.length < pageSize) break;
        cursor = page.at(-1).id;
      }
      return expenses.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async save(input) {
      const values = {
        purchased_on: input.date,
        centavos: input.centavos,
        description: input.description,
        category: input.category || null,
        note: input.note
      };
      if (input.revision !== undefined) {
        const updated = requireData(await ownExpenses().update(values).eq('owner_id', ownerId)
          .eq('id', input.id).eq('revision', input.revision).select(columns).maybeSingle());
        if (!updated) throw new LedgerConflict('This expense changed on another device. Refresh the ledger and reopen it.');
        return { expense: expenseFromRow(updated), created: false };
      }

      // Bind the insert to this account even if another tab switches sessions mid-request.
      const authorization = await ownerAuthorization();
      const inserted = requireData(await ownExpenses()
        .upsert({ id: input.id, ...values }, { onConflict: 'id', ignoreDuplicates: true })
        .select(columns).maybeSingle().setHeader('Authorization', authorization));
      if (inserted) return { expense: expenseFromRow(inserted), created: true };

      const existing = requireData(await ownExpenses().select(columns)
        .eq('owner_id', ownerId).eq('id', input.id).maybeSingle().setHeader('Authorization', authorization));
      if (!existing) throw new LedgerConflict('This expense could not be confirmed. Close the form and try again.');
      return { expense: expenseFromRow(existing), created: false, alreadySaved: true };
    },

    async remove(expense) {
      const deleted = requireData(await ownExpenses().delete().eq('owner_id', ownerId)
        .eq('id', expense.id).eq('revision', expense.revision).select('id').maybeSingle());
      if (!deleted) throw new LedgerConflict('This expense changed or was removed. Refresh the ledger and reopen it.');
    }
  };
}
