import { useCallback, useEffect, useState } from 'react';
import Dashboard from './Dashboard';
import Accounts from './Accounts';
import History from './History';
import QuickAdd from './QuickAdd';
import Categories from './Categories';
import Backup from './Backup';

type Page = 'dashboard' | 'history' | 'accounts' | 'categories' | 'backup';

const NAV: { id: Page; icon: string; label: string }[] = [
  { id: 'dashboard', icon: '🏵️', label: 'Dashboard' },
  { id: 'history', icon: '📜', label: 'History' },
  { id: 'accounts', icon: '🏛️', label: 'Accounts' },
  { id: 'categories', icon: '🪷', label: 'Categories' },
  { id: 'backup', icon: '🗝️', label: 'Backup' },
];

export default function App() {
  const [page, setPage] = useState<Page>('dashboard');
  const [accounts, setAccounts] = useState<MoneyGardenAccount[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    window.moneyGarden.accounts
      .getAll()
      .then((rows) => {
        if (!cancelled) setAccounts(rows);
      })
      .catch(() => {
        if (!cancelled) setToast({ text: 'Could not load accounts.', error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  function handleSaved() {
    setShowQuickAdd(false);
    setToast({ text: 'Transaction saved', error: false });
    refresh();
  }

  function handleRestored() {
    setPage('dashboard');
    setToast({ text: 'Backup restored', error: false });
    refresh();
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-arch">🌿</div>
          <h1>Money Garden</h1>
          <p>Grow what you keep</p>
        </div>

        {NAV.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`nav-item ${page === n.id ? 'active' : ''}`}
            onClick={() => setPage(n.id)}
          >
            <span>{n.icon}</span>
            {n.label}
          </button>
        ))}

        <div className="sidebar-foot">Stored only on this computer</div>
      </aside>

      <main className="main">
        {page === 'dashboard' && <Dashboard refreshKey={refreshKey} />}
        {page === 'history' && (
          <History refreshKey={refreshKey} accounts={accounts} onChanged={refresh} />
        )}
        {page === 'accounts' && <Accounts refreshKey={refreshKey} onChanged={refresh} />}
        {page === 'categories' && <Categories refreshKey={refreshKey} onChanged={refresh} />}
        {page === 'backup' && <Backup onRestored={handleRestored} />}
      </main>

      <button
        type="button"
        className="fab"
        title="Add a transaction"
        onClick={() => setShowQuickAdd(true)}
        disabled={accounts.length === 0}
      >
        +
      </button>

      {showQuickAdd && (
        <QuickAdd
          accounts={accounts}
          onClose={() => setShowQuickAdd(false)}
          onSaved={handleSaved}
        />
      )}

      {toast && <div className={`toast ${toast.error ? 'error' : ''}`}>{toast.text}</div>}
    </div>
  );
}