import { useEffect, useState } from 'react';
import { formatRupees } from './format';

interface AccountsProps {
  refreshKey: number;
  onChanged: () => void;
}

const KINDS: { value: AccountKind; label: string }[] = [
  { value: 'bank', label: 'Bank' },
  { value: 'cash', label: 'Cash' },
  { value: 'wallet', label: 'Wallet / UPI' },
  { value: 'card', label: 'Card' },
];

export default function Accounts({ refreshKey, onChanged }: AccountsProps) {
  const [accounts, setAccounts] = useState<MoneyGardenAccountBalance[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('bank');
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    window.moneyGarden.accounts
      .getBalances()
      .then((rows) => {
        if (!cancelled) setAccounts(rows);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load accounts.');
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  function closeForm() {
    setShowForm(false);
    setName('');
    setKind('bank');
    setOpening('');
    setError('');
  }

  async function save() {
    setError('');
    if (!name.trim()) {
      setError('Enter an account name.');
      return;
    }
    const value = opening.trim() === '' ? 0 : Number(opening);
    if (!Number.isFinite(value)) {
      setError('Opening balance must be a number.');
      return;
    }
    try {
      await window.moneyGarden.accounts.add({
        name: name.trim(),
        kind,
        openingBalance: value,
      });
      closeForm();
      onChanged();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setError(msg.includes('UNIQUE') ? 'An account with this name already exists.' : msg || 'Could not add the account.');
    }
  }

  async function archive(id: number) {
    if (!window.confirm('Archive this account? Its past transactions are kept.')) return;
    try {
      await window.moneyGarden.accounts.setArchived(id, true);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not archive the account.');
    }
  }

  const total = accounts.reduce((sum, a) => sum + a.balance, 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Accounts</h2>
          <p>Total across accounts: {formatRupees(total)}</p>
        </div>
        <button type="button" className="btn btn-teal" onClick={() => setShowForm(true)}>
          + New account
        </button>
      </div>

      {error && !showForm && (
        <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 14 }}>{error}</p>
      )}

      {accounts.length === 0 ? (
        <div className="empty">
          <div className="big">🏛️</div>
          No accounts yet.
        </div>
      ) : (
        <div className="account-grid">
          {accounts.map((a) => (
            <div className={`account-card kind-${a.kind}`} key={a.id}>
              <div className="name">{a.name}</div>
              <div className="kind">{a.kind}</div>
              <div className="bal">{formatRupees(a.balance)}</div>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => archive(a.id)}
              >
                Archive
              </button>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="modal-backdrop" onClick={closeForm}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>New account</h3>

            <div className="field">
              <label htmlFor="ac-name">Name</label>
              <input
                id="ac-name"
                type="text"
                placeholder="e.g. Canara Bank"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-row">
              <div className="field">
                <label htmlFor="ac-kind">Type</label>
                <select
                  id="ac-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as AccountKind)}
                >
                  {KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="ac-open">Opening balance (₹)</label>
                <input
                  id="ac-open"
                  type="number"
                  step="0.01"
                  placeholder="0"
                  value={opening}
                  onChange={(e) => setOpening(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 10 }}>
                {error}
              </p>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={closeForm}>
                Cancel
              </button>
              <button type="button" className="btn btn-teal" onClick={save}>
                Add account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}