import { useEffect, useMemo, useState } from 'react';
import { formatDate, formatRupees } from './format';
import QuickAdd from './QuickAdd';

interface HistoryProps {
  refreshKey: number;
  accounts: MoneyGardenAccount[];
  categories?: string[]; // no longer used; kept so App.tsx still compiles
  onChanged: () => void;
}

const PAGE_SIZE = 50;

// Wider category column for full paths; last column fits edit and delete buttons.
const ROW_STYLE = { gridTemplateColumns: '100px 1fr 240px 130px 110px 76px' };

interface CategoryGroup {
  kind: CategoryKind;
  label: string;
  items: { id: number; text: string }[];
}

function buildGroups(all: MoneyGardenCategory[], only: string): CategoryGroup[] {
  const kinds: CategoryKind[] =
    only === 'expense' ? ['expense'] : only === 'income' ? ['income'] : ['expense', 'income'];

  return kinds.map((kind) => {
    const items: { id: number; text: string }[] = [];
    const walk = (parentId: number | null, depth: number) => {
      for (const c of all) {
        if (c.kind !== kind || c.parentId !== parentId) continue;
        const indent = '\u00A0\u00A0\u00A0'.repeat(depth);
        const mark = depth > 0 ? '– ' : '';
        items.push({ id: c.id, text: `${indent}${mark}${c.name}${c.archived ? ' (hidden)' : ''}` });
        walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    return { kind, label: kind === 'expense' ? 'Money out' : 'Money in', items };
  });
}

export default function History({ refreshKey, accounts, onChanged }: HistoryProps) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [accountId, setAccountId] = useState('');
  const [type, setType] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<TransactionPage>({ rows: [], total: 0 });
  const [allCats, setAllCats] = useState<MoneyGardenCategory[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<MoneyGardenTransaction | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  // Hidden categories are included so old transactions can still be filtered.
  useEffect(() => {
    let cancelled = false;
    window.moneyGarden.categories
      .getAll({ includeArchived: true })
      .then((rows) => {
        if (!cancelled) setAllCats(rows);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load categories.');
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const groups = useMemo(() => buildGroups(allCats, type), [allCats, type]);

  function currentFilters(): TransactionFilters {
    return {
      search: debouncedSearch || undefined,
      accountId: accountId ? Number(accountId) : undefined,
      type: type ? (type as TransactionType) : undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      from: from || undefined,
      to: to || undefined,
    };
  }

  useEffect(() => {
    let cancelled = false;
    const filters: TransactionFilters = {
      search: debouncedSearch || undefined,
      accountId: accountId ? Number(accountId) : undefined,
      type: type ? (type as TransactionType) : undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      from: from || undefined,
      to: to || undefined,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    };
    window.moneyGarden.transactions
      .query(filters)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError('');
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Could not load transactions.');
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, accountId, type, categoryId, from, to, page, refreshKey]);

  function changeFilter(setter: (v: string) => void, value: string) {
    setter(value);
    setPage(0);
  }

  function changeType(value: string) {
    setType(value);
    // Drop the category filter if it belongs to the other kind.
    if (value && categoryId) {
      const chosen = allCats.find((c) => c.id === Number(categoryId));
      if (chosen && chosen.kind !== value) setCategoryId('');
    }
    setPage(0);
  }

  function clearFilters() {
    setSearch('');
    setDebouncedSearch('');
    setAccountId('');
    setType('');
    setCategoryId('');
    setFrom('');
    setTo('');
    setPage(0);
  }

  async function remove(id: number) {
    if (!window.confirm('Delete this transaction?')) return;
    try {
      await window.moneyGarden.transactions.remove(id);
      setNotice('');
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the transaction.');
    }
  }

  async function exportCsv() {
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const res = await window.moneyGarden.transactions.exportCsv(currentFilters());
      if (res.saved) {
        setNotice(`Exported ${res.count} transaction${res.count === 1 ? '' : 's'} to ${res.path}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export the transactions.');
    } finally {
      setExporting(false);
    }
  }

  function handleEdited() {
    setEditing(null);
    setNotice('Transaction updated.');
    onChanged();
  }

  const totalPages = Math.max(Math.ceil(data.total / PAGE_SIZE), 1);
  const firstShown = data.total === 0 ? 0 : page * PAGE_SIZE + 1;
  const lastShown = Math.min((page + 1) * PAGE_SIZE, data.total);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>History</h2>
          <p>{data.total} transaction{data.total === 1 ? '' : 's'} found</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-teal"
            onClick={exportCsv}
            disabled={exporting || data.total === 0}
          >
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      </div>

      <div className="filters">
        <input
          type="text"
          placeholder="Search notes, category, account…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={accountId} onChange={(e) => changeFilter(setAccountId, e.target.value)}>
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select value={type} onChange={(e) => changeType(e.target.value)}>
          <option value="">In and out</option>
          <option value="income">Money in</option>
          <option value="expense">Money out</option>
        </select>
        <select value={categoryId} onChange={(e) => changeFilter(setCategoryId, e.target.value)}>
          <option value="">All categories</option>
          {groups.map((g) => (
            <optgroup key={g.kind} label={g.label}>
              {g.items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.text}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <input
          type="date"
          title="From date"
          value={from}
          onChange={(e) => changeFilter(setFrom, e.target.value)}
        />
        <input
          type="date"
          title="To date"
          value={to}
          onChange={(e) => changeFilter(setTo, e.target.value)}
        />
      </div>

      {error && (
        <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 14 }}>{error}</p>
      )}
      {notice && (
        <p style={{ color: 'var(--teal-deep)', fontWeight: 600, marginBottom: 14 }}>{notice}</p>
      )}

      <div className="card">
        {data.rows.length === 0 ? (
          <div className="empty">
            <div className="big">🪷</div>
            No transactions match.
          </div>
        ) : (
          <>
            <div className="tx-row head" style={ROW_STYLE}>
              <span>Date</span>
              <span>Note</span>
              <span>Category</span>
              <span>Account</span>
              <span style={{ textAlign: 'right' }}>Amount</span>
              <span />
            </div>
            {data.rows.map((t) => (
              <div className="tx-row" style={ROW_STYLE} key={t.id}>
                <span>{formatDate(t.date)}</span>
                <span className="tx-desc">{t.description || '—'}</span>
                <span>
                  <span className="pill">{t.categoryPath}</span>
                </span>
                <span>{t.accountName}</span>
                <span className={`amount ${t.type}`}>
                  {t.type === 'income' ? '+' : '−'}
                  {formatRupees(t.amount)}
                </span>
                <span style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Edit"
                    onClick={() => setEditing(t)}
                  >
                    ✏️
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Delete"
                    onClick={() => remove(t.id)}
                  >
                    🗑
                  </button>
                </span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="pager">
        <span>
          Showing {firstShown}–{lastShown} of {data.total}
        </span>
        <div>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            ‹ Previous
          </button>
          <span style={{ alignSelf: 'center' }}>
            Page {page + 1} of {totalPages}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            Next ›
          </button>
        </div>
      </div>

      {editing && (
        <QuickAdd
          accounts={accounts}
          transaction={editing}
          onClose={() => setEditing(null)}
          onSaved={handleEdited}
        />
      )}
    </div>
  );
}