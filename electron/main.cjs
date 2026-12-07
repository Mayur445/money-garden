const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const db = require('./database.cjs');

const DEV_URL = 'http://localhost:5173';

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#FFF8E7',
    title: 'Money Garden',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (app.isPackaged) {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  } else {
    win.loadURL(DEV_URL);
  }
}

// ---------- CSV helpers ----------

function csvCell(value) {
  let s = String(value ?? '');
  // Stop spreadsheet apps from running text that starts like a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function buildCsv(rows) {
  const header = ['Date', 'Type', 'Category', 'Account', 'Amount (INR)', 'Note'];
  const lines = [header.map(csvCell).join(',')];
  for (const t of rows) {
    lines.push(
      [
        t.date,
        t.type === 'income' ? 'Money in' : 'Money out',
        t.categoryPath,
        t.accountName,
        t.amount.toFixed(2),
        t.description,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  // BOM so Excel reads the file as UTF-8.
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

async function exportCsv(event, filters) {
  const rows = db.getAllTransactionsForExport(filters || {});
  const win = BrowserWindow.fromWebContents(event.sender);
  const stamp = new Date().toISOString().slice(0, 10);

  const result = await dialog.showSaveDialog(win, {
    title: 'Export transactions',
    defaultPath: path.join(app.getPath('documents'), `money-garden-${stamp}.csv`),
    filters: [{ name: 'CSV file', extensions: ['csv'] }],
  });

  if (result.canceled || !result.filePath) {
    return { saved: false, count: 0, path: '' };
  }

  fs.writeFileSync(result.filePath, buildCsv(rows), 'utf8');
  return { saved: true, count: rows.length, path: result.filePath };
}

// ---------- Backup and restore ----------

async function backupData(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const stamp = new Date().toISOString().slice(0, 10);

  const result = await dialog.showSaveDialog(win, {
    title: 'Save a backup of Money Garden',
    defaultPath: path.join(app.getPath('documents'), `money-garden-backup-${stamp}.db`),
    filters: [{ name: 'Money Garden backup', extensions: ['db'] }],
  });

  if (result.canceled || !result.filePath) {
    return { done: false, path: '' };
  }

  db.backupTo(result.filePath);
  return { done: true, path: result.filePath };
}

async function restoreData(event) {
  const win = BrowserWindow.fromWebContents(event.sender);

  const pick = await dialog.showOpenDialog(win, {
    title: 'Choose a Money Garden backup',
    defaultPath: app.getPath('documents'),
    properties: ['openFile'],
    filters: [{ name: 'Money Garden backup', extensions: ['db'] }],
  });

  if (pick.canceled || pick.filePaths.length === 0) {
    return { done: false, safetyCopy: '' };
  }

  const confirm = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Cancel', 'Restore'],
    defaultId: 0,
    cancelId: 0,
    title: 'Restore backup',
    message: 'Replace your current data with this backup?',
    detail:
      'A safety copy of your current data will be saved first, so you can undo this if needed.',
  });

  if (confirm.response !== 1) {
    return { done: false, safetyCopy: '' };
  }

  const res = db.restoreFrom(pick.filePaths[0]);
  return { done: true, safetyCopy: res.safetyCopy };
}

// ---------- IPC ----------

function registerHandlers() {
  ipcMain.handle('meta:categories', () => db.CATEGORIES);

  ipcMain.handle('categories:get-all', (_e, options) => db.getCategories(options || {}));
  ipcMain.handle('categories:add', (_e, input) => db.addCategory(input || {}));
  ipcMain.handle('categories:rename', (_e, id, name) => db.renameCategory(Number(id), name));
  ipcMain.handle('categories:move', (_e, id, direction) =>
    db.moveCategory(Number(id), direction === 'up' ? 'up' : 'down')
  );
  ipcMain.handle('categories:set-archived', (_e, id, archived) =>
    db.setCategoryArchived(Number(id), Boolean(archived))
  );
  ipcMain.handle('categories:delete', (_e, id) => db.deleteCategory(Number(id)));

  ipcMain.handle('accounts:get-all', () => db.getAccounts(false));
  ipcMain.handle('accounts:get-all-including-archived', () => db.getAccounts(true));
  ipcMain.handle('accounts:get-balances', () => db.getAccountBalances());
  ipcMain.handle('accounts:add', (_e, account) => db.addAccount(account));
  ipcMain.handle('accounts:set-archived', (_e, id, archived) =>
    db.setAccountArchived(Number(id), Boolean(archived))
  );

  ipcMain.handle('transactions:add', (_e, tx) => db.addTransaction(tx));
  ipcMain.handle('transactions:update', (_e, tx) => db.updateTransaction(tx));
  ipcMain.handle('transactions:delete', (_e, id) => db.deleteTransaction(Number(id)));
  ipcMain.handle('transactions:query', (_e, filters) => db.getTransactions(filters || {}));
  ipcMain.handle('transactions:export-csv', (e, filters) => exportCsv(e, filters));

  ipcMain.handle('summary:month', (_e, month) => db.getMonthSummary(String(month)));

  ipcMain.handle('settings:get-savings-goal', () => db.getSavingsGoal());
  ipcMain.handle('settings:set-savings-goal', (_e, rupees) => db.setSavingsGoal(rupees));

  ipcMain.handle('data:backup', (e) => backupData(e));
  ipcMain.handle('data:restore', (e) => restoreData(e));
}

app.whenReady().then(() => {
  db.init();
  registerHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});