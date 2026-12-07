const { DatabaseSync } = require('node:sqlite');
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

// Legacy list of top-level expense names. Kept so the current screens keep
// working until they switch to the category tree.
const CATEGORIES = [
  'Food', 'Groceries', 'Home', 'Bills & Utilities', 'Transport',
  'Health', 'Shopping', 'Personal', 'Entertainment', 'Travel',
  'Education', 'Financial', 'Gifts & Giving', 'Pets', 'Miscellaneous',
];

const ACCOUNT_KINDS = ['bank', 'cash', 'wallet', 'card'];

// A node is either a string (leaf) or [name, children].
const EXPENSE_TREE = [
  ['Food', [
    'Restaurant / dining out', 'Online delivery (Swiggy, Zomato)', 'Street food & snacks',
    'Tea & coffee', 'Sweets & bakery', 'Canteen / mess', 'Party & catering',
  ]],
  ['Groceries', [
    'Vegetables', 'Fruits', 'Rice / wheat / flour', 'Pulses & dals', 'Oil & ghee',
    'Spices & masalas', 'Milk & dairy', 'Eggs / meat / fish', 'Dry fruits',
    'Packaged food', 'Beverages', 'Quick commerce (Blinkit, Zepto)',
  ]],
  ['Home', [
    'Rent', 'Furniture', 'Appliances', 'Repairs & maintenance', 'Plumbing & electrical',
    'Cleaning supplies', 'Kitchenware', 'Decor & furnishings', 'Garden & plants',
    'Domestic help', 'Pest control',
  ]],
  ['Bills & Utilities', [
    'Electricity', 'Water', 'Gas / LPG', 'Mobile recharge', 'Internet / broadband',
    'DTH / cable', 'Society maintenance', 'Property tax', 'Newspaper',
  ]],
  ['Transport', [
    'Fuel', 'Auto / cab', 'Bus / metro', 'Train', 'Vehicle service',
    'Vehicle repairs & spares', 'Parking & tolls', 'Fines / challans', 'Licence & registration',
  ]],
  ['Health', [
    ['Medicines', [
      'Tablets & capsules', 'Syrups & liquids', 'Ointments & creams',
      'Drops (eye / ear / nose)', 'Injections', 'Ayurvedic / homeopathy',
      'Vitamins & supplements',
    ]],
    ['First aid', ['Bandages & dressings', 'Cotton / gauze / plasters', 'Antiseptics']],
    'Doctor consultation', 'Lab tests & scans', 'Hospital & procedures', 'Dental',
    'Eye care & glasses', 'Medical devices (BP monitor, thermometer, glucometer)',
    'Gym & yoga',
  ]],
  ['Shopping', [
    'Clothing', 'Footwear', 'Bags & accessories', 'Jewellery', 'Electronics & gadgets',
    'Mobile accessories', 'Stationery', 'Toys', 'Online shopping',
  ]],
  ['Personal', [
    'Salon & haircut', 'Skincare & cosmetics', 'Toiletries', 'Laundry & tailoring', 'Hobbies',
  ]],
  ['Entertainment', [
    'Movies', 'OTT subscriptions', 'Games', 'Music', 'Events & concerts', 'Outings', 'Sports',
  ]],
  ['Travel', [
    'Tickets (train / bus / flight)', 'Hotels & stay', 'Local transport', 'Food on trip',
    'Sightseeing', 'Pilgrimage & temples', 'Visa & passport', 'Souvenirs',
  ]],
  ['Education', [
    'Tuition & fees', 'Coaching', 'Books', 'Stationery & supplies', 'Online courses',
    'Exam fees', 'Uniform', 'School transport',
  ]],
  ['Financial', [
    'Loan EMI', 'Credit card payment',
    'Insurance premium (life / health / vehicle)',
    'Investments (SIP, mutual funds, FD / RD, stocks, gold)',
    'Bank charges', 'Taxes',
  ]],
  ['Gifts & Giving', [
    'Gifts', 'Donations & charity', 'Festival expenses', 'Temple offerings',
    'Wedding / function contribution', 'Family support',
  ]],
  ['Pets', ['Pet food', 'Vet & vaccination', 'Grooming', 'Accessories']],
  ['Miscellaneous', [
    'Courier & postage', 'Government fees & documents', 'Lost / stolen', 'Other',
  ]],
];

const INCOME_TREE = [
  ['Salary', []],
  ['Business', []],
  ['Freelance', []],
  ['Interest', []],
  ['Rent received', []],
  ['Refund', []],
  ['Gift received', []],
  ['Other', []],
];

let db = null;

// Amounts are stored as integer paise internally and exposed as rupees.
const toPaise = (rupees) => Math.round(Number(rupees) * 100);
const toRupees = (paise) => paise / 100;

function dbPath() {
  return path.join(app.getPath('userData'), 'money-garden.db');
}

function inTransaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------- Category seeding and migration ----------

function insertCategory(name, kind, parentId, order) {
  const res = db
    .prepare('INSERT INTO categories (name, kind, parent_id, sort_order) VALUES (?, ?, ?, ?)')
    .run(name, kind, parentId, order);
  return Number(res.lastInsertRowid);
}

function seedChildren(kind, parentId, children) {
  children.forEach((child, i) => {
    if (typeof child === 'string') {
      insertCategory(child, kind, parentId, i);
    } else {
      const [name, grandChildren] = child;
      const id = insertCategory(name, kind, parentId, i);
      seedChildren(kind, id, grandChildren);
    }
  });
}

function seedTree(kind, tree) {
  tree.forEach(([name, children], i) => {
    const id = insertCategory(name, kind, null, i);
    seedChildren(kind, id, children);
  });
}

function seedCategoriesIfEmpty() {
  const n = db.prepare('SELECT COUNT(*) AS n FROM categories').get().n;
  if (n > 0) return;
  inTransaction(() => {
    seedTree('expense', EXPENSE_TREE);
    seedTree('income', INCOME_TREE);
  });
}

// Gives every older transaction a category_id based on its saved category name.
function migrateTransactionCategories() {
  const rows = db
    .prepare('SELECT id, type, category FROM transactions WHERE category_id IS NULL')
    .all();
  if (rows.length === 0) return;

  const find = db.prepare(
    'SELECT id FROM categories WHERE parent_id IS NULL AND kind = ? AND name = ?'
  );
  const update = db.prepare('UPDATE transactions SET category_id = ? WHERE id = ?');

  inTransaction(() => {
    for (const r of rows) {
      const kind = r.type === 'income' ? 'income' : 'expense';
      const hit =
        find.get(kind, r.category) ||
        find.get(kind, kind === 'income' ? 'Other' : 'Miscellaneous');
      if (hit) update.run(hit.id, r.id);
    }
  });
}

function init() {
  if (db) return;
  db = new DatabaseSync(dbPath());
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL DEFAULT 'bank',
      opening_balance_paise INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
      parent_id INTEGER REFERENCES categories(id),
      sort_order INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_cat_unique
      ON categories(kind, COALESCE(parent_id, 0), name COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_cat_parent ON categories(parent_id);

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      category TEXT NOT NULL,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      description TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const txCols = db
    .prepare('PRAGMA table_info(transactions)')
    .all()
    .map((c) => c.name);
  if (!txCols.includes('category_id')) {
    db.exec('ALTER TABLE transactions ADD COLUMN category_id INTEGER REFERENCES categories(id)');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id)');

  seedCategoriesIfEmpty();
  migrateTransactionCategories();

  const count = db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n;
  if (count === 0) {
    db.prepare('INSERT INTO accounts (name, kind) VALUES (?, ?)').run('Cash', 'cash');
  }

  const goal = db.prepare("SELECT value FROM settings WHERE key = 'savings_goal_paise'").get();
  if (!goal) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('savings_goal_paise', ?)").run(String(toPaise(10000)));
  }
}

// ---------- Mapping ----------

function mapAccount(r) {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    openingBalance: toRupees(r.opening_balance_paise),
    archived: r.archived === 1,
  };
}

function mapTransaction(r) {
  // g = grandparent, p = parent, c = the chosen category (top level first).
  const parts = [r.g_name, r.p_name, r.c_name].filter(Boolean);
  const names = parts.length ? parts : [r.category];
  return {
    id: r.id,
    accountId: r.account_id,
    accountName: r.account_name,
    type: r.type,
    categoryId: r.category_id ?? null,
    category: names[0],
    categoryPath: names.join(' › '),
    amount: toRupees(r.amount_paise),
    description: r.description,
    date: r.date,
  };
}

function mapCategory(r) {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    parentId: r.parent_id,
    sortOrder: r.sort_order,
    archived: r.archived === 1,
    txCount: r.tx_count,
  };
}

// ---------- Accounts ----------

function getAccounts(includeArchived = false) {
  const sql = includeArchived
    ? 'SELECT * FROM accounts ORDER BY archived, name'
    : 'SELECT * FROM accounts WHERE archived = 0 ORDER BY name';
  return db.prepare(sql).all().map(mapAccount);
}

function addAccount({ name, kind, openingBalance }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Account name is required.');
  const cleanKind = ACCOUNT_KINDS.includes(kind) ? kind : 'bank';
  const paise = toPaise(openingBalance || 0);
  if (!Number.isFinite(paise)) throw new Error('Invalid opening balance.');
  const res = db
    .prepare('INSERT INTO accounts (name, kind, opening_balance_paise) VALUES (?, ?, ?)')
    .run(cleanName, cleanKind, paise);
  return mapAccount(db.prepare('SELECT * FROM accounts WHERE id = ?').get(res.lastInsertRowid));
}

function setAccountArchived(id, archived) {
  db.prepare('UPDATE accounts SET archived = ? WHERE id = ?').run(archived ? 1 : 0, id);
  return true;
}

function getAccountBalances() {
  const rows = db
    .prepare(`
      SELECT a.*,
        a.opening_balance_paise + COALESCE(SUM(
          CASE t.type WHEN 'income' THEN t.amount_paise ELSE -t.amount_paise END
        ), 0) AS balance_paise
      FROM accounts a
      LEFT JOIN transactions t ON t.account_id = a.id
      WHERE a.archived = 0
      GROUP BY a.id
      ORDER BY a.name
    `)
    .all();
  return rows.map((r) => ({ ...mapAccount(r), balance: toRupees(r.balance_paise) }));
}

// ---------- Categories ----------

// Names from the top level down to the given category.
function pathNames(id) {
  const names = [];
  let cur = db.prepare('SELECT id, name, parent_id FROM categories WHERE id = ?').get(id);
  let guard = 0;
  while (cur && guard < 6) {
    names.unshift(cur.name);
    cur = cur.parent_id
      ? db.prepare('SELECT id, name, parent_id FROM categories WHERE id = ?').get(cur.parent_id)
      : null;
    guard += 1;
  }
  return names;
}

function nameTaken(kind, parentId, name, exceptId = 0) {
  const row = db
    .prepare(`
      SELECT id FROM categories
      WHERE kind = ? AND COALESCE(parent_id, 0) = ? AND name = ? COLLATE NOCASE AND id != ?
    `)
    .get(kind, parentId || 0, name, exceptId);
  return Boolean(row);
}

function cleanCategoryName(name) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Category name is required.');
  if (clean.length > 60) throw new Error('Category name is too long (60 characters at most).');
  return clean;
}

function getCategories({ kind, includeArchived } = {}) {
  const where = [];
  const params = [];
  if (kind === 'expense' || kind === 'income') {
    where.push('c.kind = ?');
    params.push(kind);
  }
  if (!includeArchived) where.push('c.archived = 0');

  const sql = `
    SELECT c.*,
      (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id) AS tx_count
    FROM categories c
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY c.sort_order, c.name
  `;
  return db.prepare(sql).all(...params).map(mapCategory);
}

function addCategory({ name, kind, parentId }) {
  const clean = cleanCategoryName(name);
  let useKind = kind;
  let parent = null;

  if (parentId) {
    parent = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(parentId));
    if (!parent) throw new Error('Parent category not found.');
    if (parent.archived === 1) throw new Error('Show the parent category first.');
    if (pathNames(parent.id).length >= 3) {
      throw new Error('Categories can go three levels deep at most.');
    }
    useKind = parent.kind;
  } else if (useKind !== 'expense' && useKind !== 'income') {
    throw new Error('Choose expense or income.');
  }

  if (nameTaken(useKind, parent ? parent.id : 0, clean)) {
    throw new Error('A category with this name already exists here.');
  }

  const next = db
    .prepare(`
      SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM categories
      WHERE kind = ? AND COALESCE(parent_id, 0) = ?
    `)
    .get(useKind, parent ? parent.id : 0).n;

  const id = insertCategory(clean, useKind, parent ? parent.id : null, next);
  return mapCategory({ ...db.prepare('SELECT * FROM categories WHERE id = ?').get(id), tx_count: 0 });
}

function renameCategory(id, name) {
  const clean = cleanCategoryName(name);
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(id));
  if (!cat) throw new Error('Category not found.');
  if (nameTaken(cat.kind, cat.parent_id, clean, cat.id)) {
    throw new Error('A category with this name already exists here.');
  }
  db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(clean, cat.id);
  return true;
}

function moveCategory(id, direction) {
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(id));
  if (!cat) throw new Error('Category not found.');

  const siblings = db
    .prepare(`
      SELECT id FROM categories
      WHERE kind = ? AND COALESCE(parent_id, 0) = ?
      ORDER BY sort_order, name
    `)
    .all(cat.kind, cat.parent_id || 0)
    .map((r) => r.id);

  const i = siblings.indexOf(cat.id);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= siblings.length) return true;

  [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
  const update = db.prepare('UPDATE categories SET sort_order = ? WHERE id = ?');
  inTransaction(() => {
    siblings.forEach((sid, idx) => update.run(idx, sid));
  });
  return true;
}

function setCategoryArchived(id, archived) {
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(id));
  if (!cat) throw new Error('Category not found.');

  if (!archived) {
    if (cat.parent_id) {
      const parent = db.prepare('SELECT archived FROM categories WHERE id = ?').get(cat.parent_id);
      if (parent && parent.archived === 1) throw new Error('Show the parent category first.');
    }
    db.prepare('UPDATE categories SET archived = 0 WHERE id = ?').run(cat.id);
    return true;
  }

  // Hiding a category also hides everything inside it.
  const ids = db
    .prepare(`
      WITH RECURSIVE tree(id) AS (
        SELECT id FROM categories WHERE id = ?
        UNION ALL
        SELECT c.id FROM categories c JOIN tree t ON c.parent_id = t.id
      )
      SELECT id FROM tree
    `)
    .all(cat.id)
    .map((r) => r.id);

  const update = db.prepare('UPDATE categories SET archived = 1 WHERE id = ?');
  inTransaction(() => {
    ids.forEach((cid) => update.run(cid));
  });
  return true;
}

function deleteCategory(id) {
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(id));
  if (!cat) throw new Error('Category not found.');

  const children = db
    .prepare('SELECT COUNT(*) AS n FROM categories WHERE parent_id = ?')
    .get(cat.id).n;
  if (children > 0) throw new Error('This category has sub-categories. Remove or hide it instead.');

  const used = db
    .prepare('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?')
    .get(cat.id).n;
  if (used > 0) throw new Error('This category has transactions. Hide it instead.');

  db.prepare('DELETE FROM categories WHERE id = ?').run(cat.id);
  return true;
}

// Finds the category for a transaction. Accepts a categoryId, or (for the older
// screens) a top-level category name.
function resolveCategory({ categoryId, category, type }) {
  const kind = type === 'income' ? 'income' : 'expense';
  let row;
  if (categoryId) {
    row = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(categoryId));
  } else {
    const find = db.prepare(
      'SELECT * FROM categories WHERE parent_id IS NULL AND kind = ? AND name = ?'
    );
    row =
      find.get(kind, String(category || '')) ||
      (kind === 'income' ? find.get('income', 'Other') : undefined);
  }
  if (!row) throw new Error('Invalid category.');
  if (row.kind !== kind) throw new Error('Category does not match the transaction type.');
  return row;
}

// ---------- Transactions ----------

const TX_COLUMNS = `
  t.*, a.name AS account_name,
  c.name AS c_name, p.name AS p_name, g.name AS g_name
`;

const TX_JOINS = `
  FROM transactions t
  JOIN accounts a ON a.id = t.account_id
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN categories p ON p.id = c.parent_id
  LEFT JOIN categories g ON g.id = p.parent_id
`;

function validateTransaction({ type, amount, date }) {
  if (!['income', 'expense'].includes(type)) throw new Error('Invalid type.');
  const paise = toPaise(amount);
  if (!Number.isFinite(paise) || paise <= 0) throw new Error('Amount must be greater than zero.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('Invalid date.');
  return paise;
}

function addTransaction({ accountId, type, category, categoryId, amount, description, date }) {
  const paise = validateTransaction({ type, amount, date });
  const cat = resolveCategory({ categoryId, category, type });
  if (cat.archived === 1) throw new Error('This category is hidden. Choose another.');
  const acc = db.prepare('SELECT id FROM accounts WHERE id = ? AND archived = 0').get(accountId);
  if (!acc) throw new Error('Account not found.');

  const res = db
    .prepare(`
      INSERT INTO transactions
        (account_id, type, category, category_id, amount_paise, description, date)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      accountId,
      type,
      pathNames(cat.id)[0],
      cat.id,
      paise,
      String(description || '').trim(),
      date
    );
  return getTransactionById(res.lastInsertRowid);
}

function updateTransaction({ id, accountId, type, category, categoryId, amount, description, date }) {
  const paise = validateTransaction({ type, amount, date });
  const existing = db
    .prepare('SELECT id, account_id, category_id FROM transactions WHERE id = ?')
    .get(Number(id));
  if (!existing) throw new Error('Transaction not found.');

  const cat = resolveCategory({ categoryId, category, type });
  if (cat.archived === 1 && cat.id !== existing.category_id) {
    throw new Error('This category is hidden. Choose another.');
  }

  const acc = db.prepare('SELECT id, archived FROM accounts WHERE id = ?').get(Number(accountId));
  if (!acc) throw new Error('Account not found.');
  // An archived account is allowed only if the transaction already belongs to it.
  if (acc.archived === 1 && existing.account_id !== acc.id) {
    throw new Error('Cannot move a transaction to an archived account.');
  }

  db.prepare(`
    UPDATE transactions
    SET account_id = ?, type = ?, category = ?, category_id = ?,
        amount_paise = ?, description = ?, date = ?
    WHERE id = ?
  `).run(
    acc.id,
    type,
    pathNames(cat.id)[0],
    cat.id,
    paise,
    String(description || '').trim(),
    date,
    existing.id
  );

  return getTransactionById(existing.id);
}

function getTransactionById(id) {
  const r = db
    .prepare(`SELECT ${TX_COLUMNS} ${TX_JOINS} WHERE t.id = ?`)
    .get(id);
  return r ? mapTransaction(r) : null;
}

function deleteTransaction(id) {
  db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
  return true;
}

function buildWhere(filters = {}) {
  const where = [];
  const params = [];

  if (filters.accountId) { where.push('t.account_id = ?'); params.push(Number(filters.accountId)); }
  if (filters.type === 'income' || filters.type === 'expense') { where.push('t.type = ?'); params.push(filters.type); }
  if (filters.categoryId) {
    // Includes everything inside the chosen category.
    where.push('(c.id = ? OR p.id = ? OR g.id = ?)');
    const cid = Number(filters.categoryId);
    params.push(cid, cid, cid);
  } else if (filters.category) {
    where.push('COALESCE(g.name, p.name, c.name, t.category) = ?');
    params.push(filters.category);
  }
  if (filters.from) { where.push('t.date >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('t.date <= ?'); params.push(filters.to); }
  if (filters.search) {
    const like = `%${String(filters.search).trim()}%`;
    where.push(
      '(t.description LIKE ? OR a.name LIKE ? OR c.name LIKE ? OR p.name LIKE ? OR g.name LIKE ?)'
    );
    params.push(like, like, like, like, like);
  }

  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// Filtered, paginated history. No hard 100-record cap.
function getTransactions(filters = {}) {
  const { whereSql, params } = buildWhere(filters);
  const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 1000);
  const offset = Math.max(Number(filters.offset) || 0, 0);

  const total = db
    .prepare(`SELECT COUNT(*) AS n ${TX_JOINS} ${whereSql}`)
    .get(...params).n;

  const rows = db
    .prepare(`
      SELECT ${TX_COLUMNS}
      ${TX_JOINS}
      ${whereSql}
      ORDER BY t.date DESC, t.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset);

  return { rows: rows.map(mapTransaction), total };
}

// Every row matching the filters (used for CSV export). Ignores limit/offset.
function getAllTransactionsForExport(filters = {}) {
  const { whereSql, params } = buildWhere(filters);
  const rows = db
    .prepare(`
      SELECT ${TX_COLUMNS}
      ${TX_JOINS}
      ${whereSql}
      ORDER BY t.date DESC, t.id DESC
    `)
    .all(...params);
  return rows.map(mapTransaction);
}

// ---------- Monthly summary (with carry-forward) ----------

function nextMonthStart(month) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function getMonthSummary(month) {
  if (!/^\d{4}-\d{2}$/.test(String(month))) throw new Error('Invalid month.');
  const start = `${month}-01`;
  const end = nextMonthStart(month);

  const openingAccounts = db
    .prepare('SELECT COALESCE(SUM(opening_balance_paise), 0) AS v FROM accounts WHERE archived = 0')
    .get().v;

  const before = db
    .prepare(`
      SELECT COALESCE(SUM(CASE t.type WHEN 'income' THEN t.amount_paise ELSE -t.amount_paise END), 0) AS v
      FROM transactions t JOIN accounts a ON a.id = t.account_id
      WHERE a.archived = 0 AND t.date < ?
    `)
    .get(start).v;

  const inMonth = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_paise END), 0) AS income,
        COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_paise END), 0) AS expense
      FROM transactions t JOIN accounts a ON a.id = t.account_id
      WHERE a.archived = 0 AND t.date >= ? AND t.date < ?
    `)
    .get(start, end);

  // Spending is grouped by top-level category.
  const byCategory = db
    .prepare(`
      SELECT COALESCE(g.name, p.name, c.name, t.category) AS top_name,
             SUM(t.amount_paise) AS total
      ${TX_JOINS}
      WHERE a.archived = 0 AND t.type = 'expense' AND t.date >= ? AND t.date < ?
      GROUP BY top_name
      ORDER BY total DESC
    `)
    .all(start, end)
    .map((r) => ({ category: r.top_name, total: toRupees(r.total) }));

  const opening = openingAccounts + before;
  const left = opening + inMonth.income - inMonth.expense;
  const goal = Number(
    db.prepare("SELECT value FROM settings WHERE key = 'savings_goal_paise'").get().value
  );

  return {
    month,
    opening: toRupees(opening),
    income: toRupees(inMonth.income),
    expense: toRupees(inMonth.expense),
    left: toRupees(left),
    savingsGoal: toRupees(goal),
    byCategory,
  };
}

// ---------- Settings ----------

function getSavingsGoal() {
  const v = db.prepare("SELECT value FROM settings WHERE key = 'savings_goal_paise'").get().value;
  return toRupees(Number(v));
}

function setSavingsGoal(rupees) {
  const paise = toPaise(rupees);
  if (!Number.isFinite(paise) || paise < 0) throw new Error('Invalid savings goal.');
  db.prepare("UPDATE settings SET value = ? WHERE key = 'savings_goal_paise'").run(String(paise));
  return toRupees(paise);
}

// ---------- Backup and restore ----------

// Writes a complete, self-contained copy of the database to filePath.
function backupTo(filePath) {
  const target = String(filePath || '');
  if (!target) throw new Error('No backup location chosen.');
  if (path.resolve(target) === path.resolve(dbPath())) {
    throw new Error('Choose a different location from the live database.');
  }
  if (fs.existsSync(target)) fs.unlinkSync(target);
  const quoted = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${quoted}'`);
  return true;
}

// Checks that a file is a usable Money Garden backup. Works on a temporary copy.
function validateBackupFile(filePath) {
  const tmp = path.join(app.getPath('userData'), 'restore-check.db');
  fs.copyFileSync(filePath, tmp);
  let test = null;
  try {
    test = new DatabaseSync(tmp);
    const tables = test
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => r.name);
    for (const t of ['accounts', 'transactions', 'settings']) {
      if (!tables.includes(t)) throw new Error('This file is not a Money Garden backup.');
    }
    const cols = test
      .prepare('PRAGMA table_info(transactions)')
      .all()
      .map((c) => c.name);
    for (const c of ['account_id', 'type', 'category', 'amount_paise', 'date']) {
      if (!cols.includes(c)) throw new Error('This backup is from an incompatible version.');
    }
    const check = test.prepare('PRAGMA integrity_check').get();
    if (Object.values(check)[0] !== 'ok') throw new Error('This backup file is damaged.');
  } catch (e) {
    if (e instanceof Error && /not a Money Garden|incompatible|damaged/.test(e.message)) throw e;
    throw new Error('This file is not a valid Money Garden backup.');
  } finally {
    try { if (test) test.close(); } catch { /* ignore */ }
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

// Replaces the live database with a backup. Saves a safety copy of current data first.
function restoreFrom(filePath) {
  const source = String(filePath || '');
  if (!source || !fs.existsSync(source)) throw new Error('Backup file not found.');
  const target = dbPath();
  if (path.resolve(source) === path.resolve(target)) {
    throw new Error('Choose a backup file, not the live database.');
  }

  validateBackupFile(source);

  const backupDir = path.join(app.getPath('userData'), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safetyCopy = path.join(backupDir, `before-restore-${stamp}.db`);
  backupTo(safetyCopy);

  db.close();
  db = null;
  try {
    for (const ext of ['-wal', '-shm']) {
      try { fs.unlinkSync(target + ext); } catch { /* ignore */ }
    }
    fs.copyFileSync(source, target);
  } finally {
    // init() also upgrades backups made before categories existed.
    init();
  }
  return { safetyCopy };
}

module.exports = {
  CATEGORIES,
  ACCOUNT_KINDS,
  init,
  getAccounts,
  addAccount,
  setAccountArchived,
  getAccountBalances,
  getCategories,
  addCategory,
  renameCategory,
  moveCategory,
  setCategoryArchived,
  deleteCategory,
  addTransaction,
  updateTransaction,
  deleteTransaction,
  getTransactions,
  getAllTransactionsForExport,
  getMonthSummary,
  getSavingsGoal,
  setSavingsGoal,
  backupTo,
  restoreFrom,
};