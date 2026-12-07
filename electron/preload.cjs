const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('moneyGarden', {
  meta: {
    getCategories: () => call('meta:categories'),
  },
  categories: {
    getAll: (options) => call('categories:get-all', options),
    add: (input) => call('categories:add', input),
    rename: (id, name) => call('categories:rename', id, name),
    move: (id, direction) => call('categories:move', id, direction),
    setArchived: (id, archived) => call('categories:set-archived', id, archived),
    remove: (id) => call('categories:delete', id),
  },
  accounts: {
    getAll: () => call('accounts:get-all'),
    getAllIncludingArchived: () => call('accounts:get-all-including-archived'),
    getBalances: () => call('accounts:get-balances'),
    add: (account) => call('accounts:add', account),
    setArchived: (id, archived) => call('accounts:set-archived', id, archived),
  },
  transactions: {
    add: (transaction) => call('transactions:add', transaction),
    update: (transaction) => call('transactions:update', transaction),
    remove: (id) => call('transactions:delete', id),
    query: (filters) => call('transactions:query', filters),
    exportCsv: (filters) => call('transactions:export-csv', filters),
  },
  summary: {
    getMonth: (month) => call('summary:month', month),
  },
  settings: {
    getSavingsGoal: () => call('settings:get-savings-goal'),
    setSavingsGoal: (rupees) => call('settings:set-savings-goal', rupees),
  },
  data: {
    backup: () => call('data:backup'),
    restore: () => call('data:restore'),
  },
});