import { useEffect, useMemo, useState } from 'react';
import { todayISO } from './format';

interface QuickAddProps {
  accounts: MoneyGardenAccount[];
  categories?: string[]; // no longer used; kept so other screens still compile
  transaction?: MoneyGardenTransaction;
  onClose: () => void;
  onSaved: () => void;
}

// Ids from the top-level category down to the given category.
function chainOf(cats: MoneyGardenCategory[], id: number): number[] {
  const byId = new Map(cats.map((c) => [c.id, c]));
  const chain: number[] = [];
  let cur = byId.get(id);
  let guard = 0;
  while (cur && guard < 6) {
    chain.unshift(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    guard += 1;
  }
  return chain;
}

function label(c: MoneyGardenCategory): string {
  return c.archived ? `${c.name} (hidden)` : c.name;
}

export default function QuickAdd({ accounts, transaction, onClose, onSaved }: QuickAddProps) {
  const editing = Boolean(transaction);

  const [type, setType] = useState<TransactionType>(transaction?.type ?? 'expense');
  const [amount, setAmount] = useState(transaction ? String(transaction.amount) : '');
  const [accountId, setAccountId] = useState<number>(
    transaction?.accountId ?? accounts[0]?.id ?? 0
  );
  const [allCats, setAllCats] = useState<MoneyGardenCategory[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [l1, setL1] = useState(0);
  const [l2, setL2] = useState(0);
  const [l3, setL3] = useState(0);
  const [description, setDescription] = useState(transaction?.description ?? '');
  const [date, setDate] = useState(transaction?.date ?? todayISO());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Load the category tree once and set the starting selection.
  useEffect(() => {
    let cancelled = false;
    const startType: TransactionType = transaction?.type ?? 'expense';
    window.moneyGarden.categories
      .getAll({ includeArchived: true })
      .then((rows) => {
        if (cancelled) return;
        setAllCats(rows);
        if (transaction?.categoryId) {
          const chain = chainOf(rows, transaction.categoryId);
          setL1(chain[0] ?? 0);
          setL2(chain[1] ?? 0);
          setL3(chain[2] ?? 0);
        } else {
          const first = rows.find(
            (c) => c.kind === startType && c.parentId === null && !c.archived
          );
          setL1(first?.id ?? 0);
        }
        setLoaded(true);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Could not load categories.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hidden categories stay selectable only if this transaction already uses them.
  const originalIds = useMemo(
    () =>
      transaction?.categoryId
        ? new Set(chainOf(allCats, transaction.categoryId))
        : new Set<number>(),
    [allCats, transaction]
  );

  const visible = (c: MoneyGardenCategory) => !c.archived || originalIds.has(c.id);

  const topList = allCats.filter((c) => c.kind === type && c.parentId === null && visible(c));
  const secondList = l1 ? allCats.filter((c) => c.parentId === l1 && visible(c)) : [];
  const thirdList = l2 ? allCats.filter((c) => c.parentId === l2 && visible(c)) : [];

  function changeType(next: TransactionType) {
    setType(next);
    const first = allCats.find((c) => c.kind === next && c.parentId === null && !c.archived);
    setL1(first?.id ?? 0);
    setL2(0);
    setL3(0);
  }

  function changeL1(id: number) {
    setL1(id);
    setL2(0);
    setL3(0);
  }

  function changeL2(id: number) {
    setL2(id);
    setL3(0);
  }

  // If the transaction belongs to an archived account, keep that account selectable.
  const accountOptions =
    transaction && !accounts.some((a) => a.id === transaction.accountId)
      ? [
          ...accounts,
          {
            id: transaction.accountId,
            name: `${transaction.accountName} (archived)`,
          },
        ]
      : accounts;

  async function save() {
    setError('');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (!accountId) {
      setError('Choose an account.');
      return;
    }
    const categoryId = l3 || l2 || l1;
    if (!categoryId) {
      setError('Choose a category.');
      return;
    }
    setSaving(true);
    try {
      if (transaction) {
        await window.moneyGarden.transactions.update({
          id: transaction.id,
          accountId,
          type,
          categoryId,
          amount: value,
          description,
          date,
        });
      } else {
        await window.moneyGarden.transactions.add({
          accountId,
          type,
          categoryId,
          amount: value,
          description,
          date,
        });
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the transaction.');
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{editing ? 'Edit transaction' : 'Add a transaction'}</h3>

        <div className="seg">
          <button
            type="button"
            className={type === 'expense' ? 'on-expense' : ''}
            onClick={() => changeType('expense')}
          >
            Money out
          </button>
          <button
            type="button"
            className={type === 'income' ? 'on-income' : ''}
            onClick={() => changeType('income')}
          >
            Money in
          </button>
        </div>

        <div className="field">
          <label htmlFor="qa-amount">Amount (₹)</label>
          <input
            id="qa-amount"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus
          />
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="qa-account">Account</label>
            <select
              id="qa-account"
              value={accountId}
              onChange={(e) => setAccountId(Number(e.target.value))}
            >
              {accountOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="qa-category">Category</label>
            <select
              id="qa-category"
              value={l1}
              onChange={(e) => changeL1(Number(e.target.value))}
            >
              {topList.map((c) => (
                <option key={c.id} value={c.id}>
                  {label(c)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {secondList.length > 0 && (
          <div className="form-row">
            <div className="field">
              <label htmlFor="qa-sub">Sub-category</label>
              <select
                id="qa-sub"
                value={l2}
                onChange={(e) => changeL2(Number(e.target.value))}
              >
                <option value={0}>None</option>
                {secondList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {label(c)}
                  </option>
                ))}
              </select>
            </div>

            {l2 !== 0 && thirdList.length > 0 && (
              <div className="field">
                <label htmlFor="qa-type">Type</label>
                <select
                  id="qa-type"
                  value={l3}
                  onChange={(e) => setL3(Number(e.target.value))}
                >
                  <option value={0}>None</option>
                  {thirdList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {label(c)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        <div className="field">
          <label htmlFor="qa-desc">Note (optional)</label>
          <input
            id="qa-desc"
            type="text"
            placeholder="e.g. Paracetamol for fever"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="qa-date">Date</label>
          <input
            id="qa-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>

        {error && (
          <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 10 }}>
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={save}
            disabled={saving || !loaded}
          >
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}