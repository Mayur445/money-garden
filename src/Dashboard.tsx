import { useEffect, useState } from 'react';
import { currentMonth, formatRupees, monthLabel, shiftMonth } from './format';

interface DashboardProps {
  refreshKey: number;
}

export default function Dashboard({ refreshKey }: DashboardProps) {
  const [month, setMonth] = useState(currentMonth());
  const [summary, setSummary] = useState<MonthSummary | null>(null);
  const [error, setError] = useState('');
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [goalVersion, setGoalVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    window.moneyGarden.summary
      .getMonth(month)
      .then((s) => {
        if (cancelled) return;
        setSummary(s);
        setError('');
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Could not load the summary.');
      });
    return () => {
      cancelled = true;
    };
  }, [month, refreshKey, goalVersion]);

  function startEditGoal() {
    setGoalInput(String(summary?.savingsGoal ?? 0));
    setEditingGoal(true);
    setError('');
  }

  async function saveGoal() {
    const value = Number(goalInput);
    if (goalInput.trim() === '' || !Number.isFinite(value) || value < 0) {
      setError('Enter a savings goal of zero or more.');
      return;
    }
    try {
      await window.moneyGarden.settings.setSavingsGoal(value);
      setEditingGoal(false);
      setGoalVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the savings goal.');
    }
  }

  const goal = summary?.savingsGoal ?? 0;
  const left = summary?.left ?? 0;
  const progress = goal > 0 ? Math.min(Math.max(left / goal, 0), 1) : 0;
  const maxCategory = summary?.byCategory[0]?.total ?? 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Dashboard</h2>
          <p>{monthLabel(month)}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            ‹ Prev
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setMonth(currentMonth())}
          >
            This month
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            Next ›
          </button>
        </div>
      </div>

      {error && (
        <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 14 }}>{error}</p>
      )}

      {!summary ? (
        <div className="empty">Loading…</div>
      ) : (
        <>
          <div className="stat-grid">
            <div className="stat opening">
              <div className="label">Carried forward</div>
              <div className="value">{formatRupees(summary.opening)}</div>
            </div>
            <div className="stat income">
              <div className="label">Money in</div>
              <div className="value">{formatRupees(summary.income)}</div>
            </div>
            <div className="stat expense">
              <div className="label">Money out</div>
              <div className="value">{formatRupees(summary.expense)}</div>
            </div>
            <div className="stat left">
              <div className="label">Money left</div>
              <div className="value">{formatRupees(summary.left)}</div>
            </div>
          </div>

          <div className="two-col">
            <div className="card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 14,
                }}
              >
                <h3 style={{ marginBottom: 0 }}>Savings goal</h3>
                {!editingGoal && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={startEditGoal}
                  >
                    Edit goal
                  </button>
                )}
              </div>

              {editingGoal && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveGoal();
                      if (e.key === 'Escape') setEditingGoal(false);
                    }}
                    autoFocus
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '2px solid var(--teal)',
                      background: 'var(--ivory)',
                    }}
                  />
                  <button type="button" className="btn btn-teal btn-small" onClick={saveGoal}>
                    Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => setEditingGoal(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}

              <div className="progress">
                <div style={{ width: `${progress * 100}%` }} />
              </div>
              <p className="progress-note">
                {formatRupees(Math.max(left, 0))} of {formatRupees(goal)} (
                {Math.round(progress * 100)}%)
              </p>
            </div>

            <div className="card">
              <h3>Where the money went</h3>
              {summary.byCategory.length === 0 ? (
                <div className="empty">
                  <div className="big">🌱</div>
                  No spending this month yet.
                </div>
              ) : (
                summary.byCategory.map((c) => (
                  <div className="cat-row" key={c.category}>
                    <span>{c.category}</span>
                    <div className="cat-bar">
                      <div style={{ width: `${maxCategory > 0 ? (c.total / maxCategory) * 100 : 0}%` }} />
                    </div>
                    <span className="cat-amt">{formatRupees(c.total)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}