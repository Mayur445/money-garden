export {};

declare global {
  type AccountKind = 'bank' | 'cash' | 'wallet' | 'card';
  type TransactionType = 'income' | 'expense';
  type CategoryKind = 'expense' | 'income';

  interface MoneyGardenAccount {
    id: number;
    name: string;
    kind: AccountKind;
    openingBalance: number;
    archived: boolean;
  }

  interface MoneyGardenAccountBalance extends MoneyGardenAccount {
    balance: number;
  }

  interface MoneyGardenCategory {
    id: number;
    name: string;
    kind: CategoryKind;
    parentId: number | null;
    sortOrder: number;
    archived: boolean;
    txCount: number;
  }

  interface CategoryListOptions {
    kind?: CategoryKind;
    includeArchived?: boolean;
  }

  interface NewCategoryInput {
    name: string;
    kind?: CategoryKind;
    parentId?: number | null;
  }

  interface MoneyGardenTransaction {
    id: number;
    accountId: number;
    accountName: string;
    type: TransactionType;
    categoryId: number | null;
    category: string;
    categoryPath: string;
    amount: number;
    description: string;
    date: string;
  }

  interface NewAccountInput {
    name: string;
    kind: AccountKind;
    openingBalance: number;
  }

  interface NewTransactionInput {
    accountId: number;
    type: TransactionType;
    category?: string;
    categoryId?: number;
    amount: number;
    description: string;
    date: string;
  }

  interface UpdateTransactionInput extends NewTransactionInput {
    id: number;
  }

  interface TransactionFilters {
    accountId?: number;
    type?: TransactionType;
    category?: string;
    categoryId?: number;
    from?: string;
    to?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }

  interface TransactionPage {
    rows: MoneyGardenTransaction[];
    total: number;
  }

  interface ExportResult {
    saved: boolean;
    count: number;
    path: string;
  }

  interface BackupResult {
    done: boolean;
    path: string;
  }

  interface RestoreResult {
    done: boolean;
    safetyCopy: string;
  }

  interface CategoryTotal {
    category: string;
    total: number;
  }

  interface MonthSummary {
    month: string;
    opening: number;
    income: number;
    expense: number;
    left: number;
    savingsGoal: number;
    byCategory: CategoryTotal[];
  }

  interface MoneyGardenApi {
    meta: {
      getCategories(): Promise<string[]>;
    };
    categories: {
      getAll(options?: CategoryListOptions): Promise<MoneyGardenCategory[]>;
      add(input: NewCategoryInput): Promise<MoneyGardenCategory>;
      rename(id: number, name: string): Promise<boolean>;
      move(id: number, direction: 'up' | 'down'): Promise<boolean>;
      setArchived(id: number, archived: boolean): Promise<boolean>;
      remove(id: number): Promise<boolean>;
    };
    accounts: {
      getAll(): Promise<MoneyGardenAccount[]>;
      getAllIncludingArchived(): Promise<MoneyGardenAccount[]>;
      getBalances(): Promise<MoneyGardenAccountBalance[]>;
      add(account: NewAccountInput): Promise<MoneyGardenAccount>;
      setArchived(id: number, archived: boolean): Promise<boolean>;
    };
    transactions: {
      add(transaction: NewTransactionInput): Promise<MoneyGardenTransaction>;
      update(transaction: UpdateTransactionInput): Promise<MoneyGardenTransaction>;
      remove(id: number): Promise<boolean>;
      query(filters?: TransactionFilters): Promise<TransactionPage>;
      exportCsv(filters?: TransactionFilters): Promise<ExportResult>;
    };
    summary: {
      getMonth(month: string): Promise<MonthSummary>;
    };
    settings: {
      getSavingsGoal(): Promise<number>;
      setSavingsGoal(rupees: number): Promise<number>;
    };
    data: {
      backup(): Promise<BackupResult>;
      restore(): Promise<RestoreResult>;
    };
  }

  interface Window {
    moneyGarden: MoneyGardenApi;
  }
}