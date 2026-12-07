import { Fragment, useEffect, useState } from 'react';

interface CategoriesProps {
  refreshKey: number;
  onChanged: () => void;
}

interface AddTarget {
  parentId: number | null;
  title: string;
}

const MAX_DEPTH = 2; // 0 = category, 1 = sub-category, 2 = type

export default function Categories({ refreshKey, onChanged }: CategoriesProps) {
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [cats, setCats] = useState<MoneyGardenCategory[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameText, setRenameText] = useState('');
  const [adding, setAdding] = useState<AddTarget | null>(null);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');
  const [addError, setAddError] = useState('');

  useEffect(() => {
    let cancelled = false;
    window.moneyGarden.categories
      .getAll({ includeArchived: true })
      .then((rows) => {
        if (!cancelled) setCats(rows);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load categories.');
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const childrenOf = (parentId: number | null) =>
    cats.filter(
      (c) => c.kind === kind && c.parentId === parentId && (showHidden || !c.archived)
    );

  async function run(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    }
  }

  function startRename(c: MoneyGardenCategory) {
    setRenamingId(c.id);
    setRenameText(c.name);
    setError('');
  }

  async function saveRename() {
    if (renamingId === null) return;
    const id = renamingId;
    setError('');
    try {
      await window.moneyGarden.categories.rename(id, renameText);
      setRenamingId(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename.');
    }
  }

  function openAdd(parentId: number | null, title: string) {
    setAdding({ parentId, title });
    setNewName('');
    setAddError('');
  }

  async function saveAdd() {
    if (!adding) return;
    setAddError('');
    try {
      await window.moneyGarden.categories.add({
        name: newName,
        kind,
        parentId: adding.parentId,
      });
      setAdding(null);
      onChanged();
    } catch (e) {
      setAddError(e instanceof Error ? e.message : 'Could not add the category.');
    }
  }

  function remove(c: MoneyGardenCategory) {
    if (!window.confirm(`Delete "${c.name}"? This cannot be undone.`)) return;
    run(() => window.moneyGarden.categories.remove(c.id));
  }

  function renderLevel(parentId: number | null, depth: number) {
    const list = childrenOf(parentId);
    return list.map((c, i) => {
      const isRenaming = renamingId === c.id;
      return (
        <Fragment key={c.id}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 6px',
              paddingLeft: 6 + depth * 28,
              borderBottom: '1px solid var(--sandstone)',
              opacity: c.archived ? 0.55 : 1,
            }}
          >
            {isRenaming ? (
              <input
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveRename();
                  if (e.key === 'Escape') setRenamingId(null);
                }}
                autoFocus
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: '2px solid var(--teal)',
                  background: 'var(--ivory)',
                }}
              />
            ) : (
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontWeight: depth === 0 ? 700 : 500,
                  fontFamily: depth === 0 ? 'var(--font-head)' : undefined,
                  fontSize: depth === 0 ? 16 : 15,
                }}
              >
                {depth > 0 && '– '}
                {c.name}
                {c.archived && ' (hidden)'}
              </span>
            )}

            {!isRenaming && c.txCount > 0 && (
              <span className="pill">
                {c.txCount} transaction{c.txCount === 1 ? '' : 's'}
              </span>
            )}

            {isRenaming ? (
              <>
                <button type="button" className="btn btn-teal btn-small" onClick={saveRename}>
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => setRenamingId(null)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  title="Move up"
                  disabled={i === 0}
                  onClick={() => run(() => window.moneyGarden.categories.move(c.id, 'up'))}
                >
                  ▲
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Move down"
                  disabled={i === list.length - 1}
                  onClick={() => run(() => window.moneyGarden.categories.move(c.id, 'down'))}
                >
                  ▼
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Rename"
                  onClick={() => startRename(c)}
                >
                  ✏️
                </button>
                {depth < MAX_DEPTH && !c.archived && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => openAdd(c.id, `Add inside "${c.name}"`)}
                  >
                    + Sub
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() =>
                    run(() => window.moneyGarden.categories.setArchived(c.id, !c.archived))
                  }
                >
                  {c.archived ? 'Show' : 'Hide'}
                </button>
                {c.txCount === 0 && (
                  <button
                    type="button"
                    className="icon-btn"
                    title="Delete"
                    onClick={() => remove(c)}
                  >
                    🗑
                  </button>
                )}
              </>
            )}
          </div>
          {renderLevel(c.id, depth + 1)}
        </Fragment>
      );
    });
  }

  const topCount = childrenOf(null).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Categories</h2>
          <p>Organise your spending and income, with sub-categories</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(e) => setShowHidden(e.target.checked)}
            />
            Show hidden
          </label>
          <button
            type="button"
            className="btn btn-teal"
            onClick={() =>
              openAdd(
                null,
                kind === 'expense' ? 'New money-out category' : 'New money-in category'
              )
            }
          >
            + New category
          </button>
        </div>
      </div>

      <div className="seg" style={{ maxWidth: 360 }}>
        <button
          type="button"
          className={kind === 'expense' ? 'on-expense' : ''}
          onClick={() => {
            setKind('expense');
            setRenamingId(null);
          }}
        >
          Money out
        </button>
        <button
          type="button"
          className={kind === 'income' ? 'on-income' : ''}
          onClick={() => {
            setKind('income');
            setRenamingId(null);
          }}
        >
          Money in
        </button>
      </div>

      {error && (
        <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 14 }}>{error}</p>
      )}

      <div className="card">
        {topCount === 0 ? (
          <div className="empty">
            <div className="big">🌱</div>
            No categories here yet.
          </div>
        ) : (
          renderLevel(null, 0)
        )}
      </div>

      <p style={{ color: 'var(--wood-soft)', fontSize: 13, marginTop: 14 }}>
        Renaming updates old transactions too. A category with transactions can be hidden but not
        deleted. Hidden categories are not offered for new transactions.
      </p>

      {adding && (
        <div className="modal-backdrop" onClick={() => setAdding(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{adding.title}</h3>

            <div className="field">
              <label htmlFor="cat-name">Name</label>
              <input
                id="cat-name"
                type="text"
                placeholder="e.g. Baby care"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveAdd();
                }}
                autoFocus
              />
            </div>

            {addError && (
              <p style={{ color: 'var(--terracotta)', fontWeight: 600, marginBottom: 10 }}>
                {addError}
              </p>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-teal" onClick={saveAdd}>
                Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}