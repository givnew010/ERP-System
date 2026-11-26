import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateInvoiceTotals,
  canDeleteEntity,
  computeFinancialSummary,
  computePartyStatement,
  computeTrialBalance,
  createBalancedJournalEntry,
  nextSequence,
  parseCsvRows,
  postInventoryAdjustment,
  postPurchaseInvoice,
  postPurchaseReturn,
  postSalesInvoice,
  postSalesReturn,
} from './accountingEngine';
import { createSeedDatabase } from './seedData';

test('calculateInvoiceTotals computes subtotal, discount, 15% tax, and net correctly', () => {
  const res = calculateInvoiceTotals(
    [
      { quantity: 2, price: 100, discount: 10 },
      { quantity: 1, price: 50, discount: 0 },
    ],
    15,
  );
  assert.equal(res.subtotal, 250);
  assert.equal(res.discountTotal, 10);
  assert.equal(res.taxableAmount, 240);
  assert.equal(res.taxAmount, 36);
  assert.equal(res.netAmount, 276);
  assert.deepEqual(res.lineTotals, [190, 50]);
});

test('seed database produces a balanced trial balance', () => {
  const db = createSeedDatabase();
  const tb = computeTrialBalance(db);
  assert.equal(tb.isBalanced, true);
  assert.equal(tb.grandDebit, tb.grandCredit);
  assert.ok(tb.rows.length > 0);
});

test('postSalesInvoice deducts stock by unit factor, updates customer balance, and creates balanced journal entry', () => {
  const db = createSeedDatabase();
  const customerBefore = db.customers.find((c) => c.id === 1)!.currentBalance;
  const stockBefore = db.productStocks.find((s) => s.productId === 2 && s.warehouseId === 1)!.quantity;
  const journalsBefore = db.journalEntries.length;

  // Sell 2 cartons of product 2 (factor = 5, so 10 base units)
  const invId = nextSequence(db, 'salesInvoice');
  const invNo = nextSequence(db, 'salesInvoiceNo');
  db.salesInvoices.push({
    id: invId,
    no: invNo,
    date: '2026-11-26',
    paymentType: 'credit',
    customerId: 1,
    warehouseId: 1,
    currencyId: 1,
    userId: 1,
    branchId: 1,
    taxRate: 15,
    subtotal: 210,
    discountTotal: 0,
    taxAmount: 31.5,
    netAmount: 241.5,
    status: 'draft',
    items: [
      { id: nextSequence(db, 'invoiceItem'), productId: 2, productUnitId: 4, unitId: 3, quantity: 2, price: 105, discount: 0, total: 210 },
    ],
    createdAt: new Date().toISOString(),
  });

  const posted = postSalesInvoice(db, invId, 1);
  assert.equal(posted.status, 'posted');
  const stockAfter = db.productStocks.find((s) => s.productId === 2 && s.warehouseId === 1)!.quantity;
  assert.equal(stockAfter, stockBefore - 10);

  const customerAfter = db.customers.find((c) => c.id === 1)!.currentBalance;
  assert.equal(customerAfter, customerBefore + 241.5);
  assert.equal(db.journalEntries.length, journalsBefore + 1);

  const tb = computeTrialBalance(db);
  assert.equal(tb.isBalanced, true);

  // Guard: cannot re-post or delete posted invoice
  assert.throws(() => postSalesInvoice(db, invId, 1));
  assert.equal(canDeleteEntity(db, 'salesInvoice', invId).allowed, false);
});

test('postSalesReturn restores stock and reduces customer balance', () => {
  const db = createSeedDatabase();
  const stockBefore = db.productStocks.find((s) => s.productId === 1 && s.warehouseId === 1)!.quantity;
  const custBefore = db.customers.find((c) => c.id === 1)!.currentBalance;

  const retId = nextSequence(db, 'salesReturn');
  const retNo = nextSequence(db, 'salesReturnNo');
  db.salesReturns.push({
    id: retId,
    no: retNo,
    date: '2026-11-26',
    saleId: 1,
    customerId: 1,
    paymentType: 'credit',
    warehouseId: 1,
    currencyId: 1,
    userId: 1,
    branchId: 1,
    taxRate: 15,
    subtotal: 1250,
    discountTotal: 0,
    taxAmount: 187.5,
    netAmount: 1437.5,
    status: 'draft',
    items: [
      { id: nextSequence(db, 'invoiceItem'), productId: 1, productUnitId: 1, unitId: 1, quantity: 1, price: 1250, discount: 0, total: 1250 },
    ],
    createdAt: new Date().toISOString(),
  });

  postSalesReturn(db, retId, 1);
  const stockAfter = db.productStocks.find((s) => s.productId === 1 && s.warehouseId === 1)!.quantity;
  const custAfter = db.customers.find((c) => c.id === 1)!.currentBalance;
  assert.equal(stockAfter, stockBefore + 1);
  assert.equal(custAfter, custBefore - 1437.5);
  assert.equal(computeTrialBalance(db).isBalanced, true);
});

test('postPurchaseInvoice and postPurchaseReturn update stock, supplier balance, and keep trial balance equal', () => {
  const db = createSeedDatabase();
  const stockBefore = db.productStocks.find((s) => s.productId === 3 && s.warehouseId === 1)!.quantity;
  const supBefore = db.suppliers.find((s) => s.id === 2)!.currentBalance;

  const purId = nextSequence(db, 'purchaseInvoice');
  const purNo = nextSequence(db, 'purchaseInvoiceNo');
  db.purchaseInvoices.push({
    id: purId,
    no: purNo,
    date: '2026-11-26',
    paymentType: 'credit',
    supplierId: 2,
    warehouseId: 1,
    currencyId: 1,
    userId: 1,
    branchId: 1,
    taxRate: 15,
    subtotal: 3000,
    discountTotal: 0,
    taxAmount: 450,
    netAmount: 3450,
    status: 'draft',
    items: [
      { id: nextSequence(db, 'invoiceItem'), productId: 3, productUnitId: 5, unitId: 1, quantity: 10, price: 300, discount: 0, total: 3000 },
    ],
    createdAt: new Date().toISOString(),
  });

  postPurchaseInvoice(db, purId, 1);
  assert.equal(db.productStocks.find((s) => s.productId === 3 && s.warehouseId === 1)!.quantity, stockBefore + 10);
  assert.equal(db.suppliers.find((s) => s.id === 2)!.currentBalance, supBefore + 3450);

  const prId = nextSequence(db, 'purchaseReturn');
  const prNo = nextSequence(db, 'purchaseReturnNo');
  db.purchaseReturns.push({
    id: prId,
    no: prNo,
    date: '2026-11-26',
    purchaseId: purId,
    supplierId: 2,
    paymentType: 'credit',
    warehouseId: 1,
    currencyId: 1,
    userId: 1,
    branchId: 1,
    taxRate: 15,
    subtotal: 600,
    discountTotal: 0,
    taxAmount: 90,
    netAmount: 690,
    status: 'draft',
    items: [
      { id: nextSequence(db, 'invoiceItem'), productId: 3, productUnitId: 5, unitId: 1, quantity: 2, price: 300, discount: 0, total: 600 },
    ],
    createdAt: new Date().toISOString(),
  });

  postPurchaseReturn(db, prId, 1);
  assert.equal(db.productStocks.find((s) => s.productId === 3 && s.warehouseId === 1)!.quantity, stockBefore + 8);
  assert.equal(db.suppliers.find((s) => s.id === 2)!.currentBalance, supBefore + 3450 - 690);
  assert.equal(computeTrialBalance(db).isBalanced, true);
});

test('postInventoryAdjustment updates stock to actual count and posts balanced variance journal', () => {
  const db = createSeedDatabase();
  const adjId = nextSequence(db, 'inventoryAdjustment');
  const adjNo = nextSequence(db, 'inventoryAdjustmentNo');
  const currentQty = db.productStocks.find((s) => s.productId === 1 && s.warehouseId === 1)!.quantity;

  db.inventoryAdjustments.push({
    id: adjId,
    no: adjNo,
    date: '2026-11-26',
    userId: 1,
    warehouseId: 1,
    branchId: 1,
    status: 'draft',
    note: 'جرد شهري',
    items: [
      {
        id: 1,
        productId: 1,
        productUnitId: 1,
        systemQtyBase: currentQty,
        actualQtyBase: currentQty - 2,
        quantityDifference: -2,
        unitCostBase: 920,
        valueDifference: -1840,
        reason: 'تلف أثناء النقل',
      },
    ],
    createdAt: new Date().toISOString(),
  });

  postInventoryAdjustment(db, adjId, 1);
  assert.equal(db.productStocks.find((s) => s.productId === 1 && s.warehouseId === 1)!.quantity, currentQty - 2);
  assert.equal(computeTrialBalance(db).isBalanced, true);
  assert.ok(computeFinancialSummary(db).stockValuation > 0);
});

test('createBalancedJournalEntry rejects unbalanced entries and canDeleteEntity protects referenced records', () => {
  const db = createSeedDatabase();
  assert.throws(() =>
    createBalancedJournalEntry(db, {
      date: '2026-11-26',
      description: 'قيد غير متوازن',
      sourceType: 'MANUAL',
      sourceId: null,
      branchId: 1,
      userId: 1,
      lines: [
        { accountId: 2, debit: 500, credit: 0 },
        { accountId: 3, debit: 0, credit: 400 },
      ],
    }),
  );

  assert.equal(canDeleteEntity(db, 'customer', 1).allowed, false);
  assert.equal(canDeleteEntity(db, 'customer', 3).allowed, true);
  assert.equal(canDeleteEntity(db, 'account', 2).allowed, false);

  const stmt = computePartyStatement(db, 'customer', 1);
  assert.ok(stmt.length >= 2);
});

test('parseCsvRows parses quoted CSV rows accurately', () => {
  const { headers, rows } = parseCsvRows('name,phone,openingBalance\n"شركة الخير",0501112223,1500');
  assert.deepEqual(headers, ['name', 'phone', 'openingBalance']);
  assert.equal(rows[0].name, 'شركة الخير');
  assert.equal(rows[0].openingBalance, '1500');
});
