export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE' | 'OTHER';
export type NormalBalance = 'DEBIT' | 'CREDIT';
export type SystemAccountKey =
  | 'CASH'
  | 'BANK'
  | 'INVENTORY'
  | 'COGS'
  | 'REVENUE'
  | 'SALES_RETURN'
  | 'PURCHASES'
  | 'PURCHASE_RETURN'
  | 'AR'
  | 'AP'
  | 'OUTPUT_TAX'
  | 'INPUT_TAX'
  | 'ADJUSTMENT_GAIN'
  | 'ADJUSTMENT_LOSS';

export type PaymentMethod = 'cash' | 'credit' | 'transfer';
export type DocumentStatus = 'draft' | 'posted';
export type Language = 'ar' | 'en';

export interface Branch {
  id: number;
  no: number;
  name: string;
  address?: string;
  phone?: string;
  managerName?: string;
  isActive: boolean;
  createdAt: string;
}

export interface Warehouse {
  id: number;
  no: number;
  name: string;
  address?: string;
  phone?: string;
  branchId: number | null;
  isActive: boolean;
  createdAt: string;
}

export interface Category {
  id: number;
  no: number;
  name: string;
  description?: string;
  parentId: number | null;
  isActive: boolean;
  createdAt: string;
}

export interface Unit {
  id: number;
  no: number;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
}

export interface Currency {
  id: number;
  no: number;
  code: string;
  name: string;
  symbol: string;
  exchangeRate: number;
  decimal: number;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface User {
  id: number;
  no: number;
  username: string;
  name: string;
  email: string;
  hasPassword?: boolean;
  role: string;
  branchId: number | null;
  avatarUrl?: string;
  isActive: boolean;
  createdAt: string;
}

export interface ProductUnit {
  id: number;
  productId: number;
  unitId: number;
  isBaseUnit: boolean;
  factor: number;
  salePrice: number;
  purchasePrice: number;
  costPrice: number;
}

export interface ProductStock {
  id: number;
  productId: number;
  warehouseId: number;
  quantity: number; // stored in base unit
}

export interface Product {
  id: number;
  no: number;
  name: string;
  barcode?: string;
  categoryId: number;
  defaultWarehouseId: number;
  isStopped: boolean;
  expiryDate?: string;
  notes?: string;
  createdAt: string;
}

export interface Customer {
  id: number;
  no: number;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  taxNumber?: string;
  commercialReg?: string;
  customerType?: string;
  openingBalance: number;
  balanceType: 'debit' | 'credit';
  currentBalance: number; // positive = debit (customer owes us), negative = credit
  isActive: boolean;
  createdAt: string;
}

export interface Supplier {
  id: number;
  no: number;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  commercialReg?: string;
  supplierType?: string;
  openingBalance: number;
  balanceType: 'debit' | 'credit';
  currentBalance: number; // positive = credit (we owe supplier), negative = debit
  isActive: boolean;
  createdAt: string;
}

export interface InvoiceLineItem {
  id: number;
  productId: number;
  productUnitId: number;
  unitId: number;
  quantity: number;
  price: number;
  discount: number;
  total: number;
}

export interface InvoiceSales {
  id: number;
  no: number;
  date: string;
  paymentType: PaymentMethod;
  customerId: number | null;
  warehouseId: number;
  currencyId: number;
  userId: number | null;
  branchId: number | null;
  taxRate: number;
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  netAmount: number;
  status: DocumentStatus;
  note?: string;
  items: InvoiceLineItem[];
  createdAt: string;
  postedAt?: string;
}

export interface SalesReturn {
  id: number;
  no: number;
  date: string;
  saleId: number; // reference InvoiceSales id
  customerId: number | null;
  paymentType: PaymentMethod;
  warehouseId: number;
  currencyId: number;
  userId: number | null;
  branchId: number | null;
  taxRate: number;
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  netAmount: number;
  status: DocumentStatus;
  note?: string;
  items: InvoiceLineItem[];
  createdAt: string;
  postedAt?: string;
}

export interface InvoicePurchase {
  id: number;
  no: number;
  date: string;
  paymentType: PaymentMethod;
  supplierId: number | null;
  warehouseId: number;
  currencyId: number;
  userId: number | null;
  branchId: number | null;
  taxRate: number;
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  netAmount: number;
  status: DocumentStatus;
  note?: string;
  items: InvoiceLineItem[];
  createdAt: string;
  postedAt?: string;
}

export interface PurchaseReturn {
  id: number;
  no: number;
  date: string;
  purchaseId: number; // reference InvoicePurchase id
  supplierId: number | null;
  paymentType: PaymentMethod;
  warehouseId: number;
  currencyId: number;
  userId: number | null;
  branchId: number | null;
  taxRate: number;
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  netAmount: number;
  status: DocumentStatus;
  note?: string;
  items: InvoiceLineItem[];
  createdAt: string;
  postedAt?: string;
}

export interface StockMovement {
  id: number;
  productId: number;
  warehouseId: number;
  productUnitId: number | null;
  date: string;
  movementType: 'SALE' | 'SALES_RETURN' | 'PURCHASE' | 'PURCHASE_RETURN' | 'ADJUSTMENT' | 'OPENING';
  referenceType: string;
  referenceId: number;
  referenceNo: number;
  userId: number | null;
  branchId: number | null;
  quantity: number;
  quantityBaseIn: number;
  quantityBaseOut: number;
  beforeQtyBase: number;
  afterQtyBase: number;
  unitCostBase: number;
  totalCost: number;
  note?: string;
}

export interface InventoryAdjustmentItem {
  id: number;
  productId: number;
  productUnitId: number | null;
  systemQtyBase: number;
  actualQtyBase: number;
  quantityDifference: number;
  unitCostBase: number;
  valueDifference: number;
  reason?: string;
}

export interface InventoryAdjustment {
  id: number;
  no: number;
  date: string;
  userId: number | null;
  warehouseId: number;
  branchId: number | null;
  status: DocumentStatus;
  note?: string;
  items: InventoryAdjustmentItem[];
  createdAt: string;
  postedAt?: string;
}

export interface Account {
  id: number;
  code: string;
  name: string;
  nameEn: string;
  type: AccountType;
  normalBalance: NormalBalance;
  isSystem: boolean;
  systemKey?: SystemAccountKey;
  isActive: boolean;
  isLeaf: boolean;
  parentId: number | null;
  balance: number;
}

export interface JournalLine {
  id: number;
  journalEntryId: number;
  accountId: number;
  debit: number;
  credit: number;
  customerId?: number | null;
  supplierId?: number | null;
  productId?: number | null;
  warehouseId?: number | null;
  branchId?: number | null;
  note?: string;
}

export interface JournalEntry {
  id: number;
  no: number;
  date: string;
  description: string;
  sourceType: string; // 'SALE' | 'SALES_RETURN' | 'PURCHASE' | 'PURCHASE_RETURN' | 'ADJUSTMENT' | 'MANUAL'
  sourceId: number | null;
  sourceNo?: number | null;
  branchId: number | null;
  userId: number | null;
  status: DocumentStatus;
  postedAt: string;
  lines: JournalLine[];
}

export interface AuditLog {
  id: number;
  tableName: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'POST' | 'IMPORT';
  recordId?: number;
  summary: string;
  userId: number | null;
  createdAt: string;
}

export interface DatabaseState {
  branches: Branch[];
  warehouses: Warehouse[];
  categories: Category[];
  units: Unit[];
  currencies: Currency[];
  users: User[];
  products: Product[];
  productUnits: ProductUnit[];
  productStocks: ProductStock[];
  customers: Customer[];
  suppliers: Supplier[];
  salesInvoices: InvoiceSales[];
  salesReturns: SalesReturn[];
  purchaseInvoices: InvoicePurchase[];
  purchaseReturns: PurchaseReturn[];
  inventoryAdjustments: InventoryAdjustment[];
  stockMovements: StockMovement[];
  accounts: Account[];
  journalEntries: JournalEntry[];
  auditLogs: AuditLog[];
  sequences: Record<string, number>;
}
