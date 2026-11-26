import type {
  Account,
  AuditLog,
  Customer,
  DatabaseState,
  InventoryAdjustment,
  InvoiceLineItem,
  InvoicePurchase,
  InvoiceSales,
  JournalEntry,
  JournalLine,
  PaymentMethod,
  Product,
  ProductStock,
  ProductUnit,
  PurchaseReturn,
  SalesReturn,
  StockMovement,
  Supplier,
  SystemAccountKey,
} from '../types/erp';

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000000) / 1000000;
}

export function nextSequence(db: DatabaseState, key: string): number {
  const current = db.sequences[key] ?? 0;
  const next = current + 1;
  db.sequences[key] = next;
  return next;
}

export function calculateInvoiceTotals(
  items: Array<{ quantity: number; price: number; discount: number }>,
  taxRate = 15,
): {
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxAmount: number;
  netAmount: number;
  lineTotals: number[];
} {
  let subtotal = 0;
  let discountTotal = 0;
  const lineTotals: number[] = [];

  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.price) || 0);
    const discount = Math.max(0, Number(item.discount) || 0);
    const gross = roundMoney(qty * price);
    const lineNet = roundMoney(Math.max(0, gross - discount));
    subtotal = roundMoney(subtotal + gross);
    discountTotal = roundMoney(discountTotal + Math.min(gross, discount));
    lineTotals.push(lineNet);
  }

  const taxableAmount = roundMoney(Math.max(0, subtotal - discountTotal));
  const taxAmount = roundMoney(taxableAmount * ((Number(taxRate) || 0) / 100));
  const netAmount = roundMoney(taxableAmount + taxAmount);

  return { subtotal, discountTotal, taxableAmount, taxAmount, netAmount, lineTotals };
}

export function getSystemAccount(db: DatabaseState, key: SystemAccountKey): Account {
  const acc = db.accounts.find((a) => a.systemKey === key);
  if (!acc) {
    throw new Error(`Missing system account for key: ${key}`);
  }
  return acc;
}

function getPaymentAccountKey(paymentType: PaymentMethod, partyKey: 'AR' | 'AP'): SystemAccountKey {
  if (paymentType === 'cash') return 'CASH';
  if (paymentType === 'transfer') return 'BANK';
  return partyKey;
}

function findOrCreateStock(db: DatabaseState, productId: number, warehouseId: number): ProductStock {
  let stock = db.productStocks.find((s) => s.productId === productId && s.warehouseId === warehouseId);
  if (!stock) {
    stock = {
      id: nextSequence(db, 'productStock'),
      productId,
      warehouseId,
      quantity: 0,
    };
    db.productStocks.push(stock);
  }
  return stock;
}

function getUnitFactorAndCost(
  db: DatabaseState,
  productId: number,
  productUnitId: number,
): { factor: number; costPriceBase: number; unit: ProductUnit } {
  const pu = db.productUnits.find((u) => u.id === productUnitId && u.productId === productId);
  if (!pu) {
    throw new Error(`Product unit ${productUnitId} not found for product ${productId}`);
  }
  const factor = pu.factor > 0 ? pu.factor : 1;
  const costPriceBase = pu.costPrice > 0 ? pu.costPrice / factor : pu.purchasePrice / factor;
  return { factor, costPriceBase: roundMoney(costPriceBase), unit: pu };
}

export function recordAudit(
  db: DatabaseState,
  tableName: string,
  action: AuditLog['action'],
  summary: string,
  userId: number | null,
  recordId?: number,
): void {
  db.auditLogs.unshift({
    id: nextSequence(db, 'auditLog'),
    tableName,
    action,
    recordId,
    summary,
    userId,
    createdAt: new Date().toISOString(),
  });
}

function applyJournalLinesToAccounts(db: DatabaseState, lines: JournalLine[]): void {
  for (const line of lines) {
    const account = db.accounts.find((a) => a.id === line.accountId);
    if (!account) {
      throw new Error(`Account ${line.accountId} not found`);
    }
    if (account.normalBalance === 'DEBIT') {
      account.balance = roundMoney(account.balance + line.debit - line.credit);
    } else {
      account.balance = roundMoney(account.balance + line.credit - line.debit);
    }
  }
}

export function createBalancedJournalEntry(
  db: DatabaseState,
  params: {
    date: string;
    description: string;
    sourceType: string;
    sourceId: number | null;
    sourceNo?: number | null;
    branchId: number | null;
    userId: number | null;
    lines: Array<Omit<JournalLine, 'id' | 'journalEntryId'>>;
  },
): JournalEntry {
  if (!params.lines.length) {
    throw new Error('Journal entry must contain at least one line');
  }
  const totalDebit = roundMoney(params.lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0));
  const totalCredit = roundMoney(params.lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0));

  if (totalDebit <= 0 || totalCredit <= 0) {
    throw new Error('Journal entry totals must be greater than zero');
  }
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(`Unbalanced journal entry: debit (${totalDebit}) != credit (${totalCredit})`);
  }

  const entryId = nextSequence(db, 'journalEntry');
  const entryNo = nextSequence(db, 'journalNo');
  const builtLines: JournalLine[] = params.lines.map((l) => ({
    ...l,
    id: nextSequence(db, 'journalLine'),
    journalEntryId: entryId,
    debit: roundMoney(l.debit),
    credit: roundMoney(l.credit),
  }));

  const entry: JournalEntry = {
    id: entryId,
    no: entryNo,
    date: params.date,
    description: params.description,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    sourceNo: params.sourceNo ?? null,
    branchId: params.branchId,
    userId: params.userId,
    status: 'posted',
    postedAt: new Date().toISOString(),
    lines: builtLines,
  };

  applyJournalLinesToAccounts(db, builtLines);
  db.journalEntries.unshift(entry);
  return entry;
}

export function postSalesInvoice(db: DatabaseState, invoiceId: number, userId: number | null): InvoiceSales {
  const invoice = db.salesInvoices.find((inv) => inv.id === invoiceId);
  if (!invoice) throw new Error('فاتورة المبيعات غير موجودة');
  if (invoice.status === 'posted') throw new Error('الفاتورة مرحلة مسبقاً');
  if (!invoice.items.length) throw new Error('يجب إضافة صنف واحد على الأقل قبل الترحيل');
  if (invoice.paymentType === 'credit' && !invoice.customerId) {
    throw new Error('يجب تحديد العميل للفاتورة الآجلة');
  }

  const totals = calculateInvoiceTotals(invoice.items, invoice.taxRate);
  invoice.subtotal = totals.subtotal;
  invoice.discountTotal = totals.discountTotal;
  invoice.taxAmount = totals.taxAmount;
  invoice.netAmount = totals.netAmount;
  invoice.items = invoice.items.map((item, idx) => ({ ...item, total: totals.lineTotals[idx] }));

  let totalCogs = 0;

  for (const item of invoice.items) {
    const stock = findOrCreateStock(db, item.productId, invoice.warehouseId);
    const { factor, costPriceBase } = getUnitFactorAndCost(db, item.productId, item.productUnitId);
    const baseQty = roundQty(item.quantity * factor);
    const beforeQty = stock.quantity;
    if (beforeQty < baseQty) {
      const prod = db.products.find((p) => p.id === item.productId);
      throw new Error(`الكمية المتوفرة غير كافية للمنتج: ${prod?.name ?? item.productId}`);
    }
    const afterQty = roundQty(beforeQty - baseQty);
    stock.quantity = afterQty;

    const lineCost = roundMoney(baseQty * costPriceBase);
    totalCogs = roundMoney(totalCogs + lineCost);

    const movement: StockMovement = {
      id: nextSequence(db, 'stockMovement'),
      productId: item.productId,
      warehouseId: invoice.warehouseId,
      productUnitId: item.productUnitId,
      date: invoice.date,
      movementType: 'SALE',
      referenceType: 'InvoiceSales',
      referenceId: invoice.id,
      referenceNo: invoice.no,
      userId,
      branchId: invoice.branchId,
      quantity: item.quantity,
      quantityBaseIn: 0,
      quantityBaseOut: baseQty,
      beforeQtyBase: beforeQty,
      afterQtyBase: afterQty,
      unitCostBase: costPriceBase,
      totalCost: lineCost,
      note: `ترحيل فاتورة مبيعات #${invoice.no}`,
    };
    db.stockMovements.unshift(movement);
  }

  if (invoice.paymentType === 'credit' && invoice.customerId) {
    const customer = db.customers.find((c) => c.id === invoice.customerId);
    if (customer) {
      customer.currentBalance = roundMoney(customer.currentBalance + invoice.netAmount);
    }
  }

  const debitAcc = getSystemAccount(db, getPaymentAccountKey(invoice.paymentType, 'AR'));
  const salesAcc = getSystemAccount(db, 'REVENUE');
  const lines: Array<Omit<JournalLine, 'id' | 'journalEntryId'>> = [
    {
      accountId: debitAcc.id,
      debit: invoice.netAmount,
      credit: 0,
      customerId: invoice.customerId,
      warehouseId: invoice.warehouseId,
      branchId: invoice.branchId,
      note: `فاتورة مبيعات #${invoice.no}`,
    },
    {
      accountId: salesAcc.id,
      debit: 0,
      credit: totals.taxableAmount,
      warehouseId: invoice.warehouseId,
      branchId: invoice.branchId,
      note: `إيراد مبيعات #${invoice.no}`,
    },
  ];

  if (invoice.taxAmount > 0) {
    const outputTaxAcc = getSystemAccount(db, 'OUTPUT_TAX');
    lines.push({
      accountId: outputTaxAcc.id,
      debit: 0,
      credit: invoice.taxAmount,
      branchId: invoice.branchId,
      note: `ضريبة مخرجات فاتورة #${invoice.no}`,
    });
  }

  if (totalCogs > 0) {
    const cogsAcc = getSystemAccount(db, 'COGS');
    const inventoryAcc = getSystemAccount(db, 'INVENTORY');
    lines.push(
      {
        accountId: cogsAcc.id,
        debit: totalCogs,
        credit: 0,
        warehouseId: invoice.warehouseId,
        branchId: invoice.branchId,
        note: `تكلفة مبيعات #${invoice.no}`,
      },
      {
        accountId: inventoryAcc.id,
        debit: 0,
        credit: totalCogs,
        warehouseId: invoice.warehouseId,
        branchId: invoice.branchId,
        note: `صرف مخزون #${invoice.no}`,
      },
    );
  }

  createBalancedJournalEntry(db, {
    date: invoice.date,
    description: `ترحيل فاتورة مبيعات رقم #${invoice.no}`,
    sourceType: 'SALE',
    sourceId: invoice.id,
    sourceNo: invoice.no,
    branchId: invoice.branchId,
    userId,
    lines,
  });

  invoice.status = 'posted';
  invoice.postedAt = new Date().toISOString();
  recordAudit(db, 'InvoiceSales', 'POST', `ترحيل فاتورة مبيعات #${invoice.no} بمبلغ ${invoice.netAmount}`, userId, invoice.id);
  return invoice;
}

export function postSalesReturn(db: DatabaseState, returnId: number, userId: number | null): SalesReturn {
  const ret = db.salesReturns.find((r) => r.id === returnId);
  if (!ret) throw new Error('فاتورة مردود المبيعات غير موجودة');
  if (ret.status === 'posted') throw new Error('مردود المبيعات مرحل مسبقاً');
  if (!ret.items.length) throw new Error('يجب إضافة صنف واحد على الأقل');

  const refInvoice = db.salesInvoices.find((i) => i.id === ret.saleId);
  if (!refInvoice || refInvoice.status !== 'posted') {
    throw new Error('يجب ربط المردود بفاتورة مبيعات مرحلة');
  }

  const totals = calculateInvoiceTotals(ret.items, ret.taxRate);
  ret.subtotal = totals.subtotal;
  ret.discountTotal = totals.discountTotal;
  ret.taxAmount = totals.taxAmount;
  ret.netAmount = totals.netAmount;
  ret.items = ret.items.map((item, idx) => ({ ...item, total: totals.lineTotals[idx] }));

  let totalCogsReturn = 0;

  for (const item of ret.items) {
    const stock = findOrCreateStock(db, item.productId, ret.warehouseId);
    const { factor, costPriceBase } = getUnitFactorAndCost(db, item.productId, item.productUnitId);
    const baseQty = roundQty(item.quantity * factor);
    const beforeQty = stock.quantity;
    const afterQty = roundQty(beforeQty + baseQty);
    stock.quantity = afterQty;

    const lineCost = roundMoney(baseQty * costPriceBase);
    totalCogsReturn = roundMoney(totalCogsReturn + lineCost);

    db.stockMovements.unshift({
      id: nextSequence(db, 'stockMovement'),
      productId: item.productId,
      warehouseId: ret.warehouseId,
      productUnitId: item.productUnitId,
      date: ret.date,
      movementType: 'SALES_RETURN',
      referenceType: 'SalesReturn',
      referenceId: ret.id,
      referenceNo: ret.no,
      userId,
      branchId: ret.branchId,
      quantity: item.quantity,
      quantityBaseIn: baseQty,
      quantityBaseOut: 0,
      beforeQtyBase: beforeQty,
      afterQtyBase: afterQty,
      unitCostBase: costPriceBase,
      totalCost: lineCost,
      note: `ترحيل مردود مبيعات #${ret.no}`,
    });
  }

  if (ret.paymentType === 'credit' && ret.customerId) {
    const customer = db.customers.find((c) => c.id === ret.customerId);
    if (customer) {
      customer.currentBalance = roundMoney(customer.currentBalance - ret.netAmount);
    }
  }

  const creditAcc = getSystemAccount(db, getPaymentAccountKey(ret.paymentType, 'AR'));
  const salesReturnAcc = getSystemAccount(db, 'SALES_RETURN');
  const lines: Array<Omit<JournalLine, 'id' | 'journalEntryId'>> = [
    {
      accountId: salesReturnAcc.id,
      debit: totals.taxableAmount,
      credit: 0,
      warehouseId: ret.warehouseId,
      branchId: ret.branchId,
      note: `مردود مبيعات #${ret.no}`,
    },
    {
      accountId: creditAcc.id,
      debit: 0,
      credit: ret.netAmount,
      customerId: ret.customerId,
      warehouseId: ret.warehouseId,
      branchId: ret.branchId,
      note: `إشعار دائن مردود مبيعات #${ret.no}`,
    },
  ];

  if (ret.taxAmount > 0) {
    const outputTaxAcc = getSystemAccount(db, 'OUTPUT_TAX');
    lines.push({
      accountId: outputTaxAcc.id,
      debit: ret.taxAmount,
      credit: 0,
      branchId: ret.branchId,
      note: `عكس ضريبة مخرجات مردود #${ret.no}`,
    });
  }

  if (totalCogsReturn > 0) {
    const cogsAcc = getSystemAccount(db, 'COGS');
    const inventoryAcc = getSystemAccount(db, 'INVENTORY');
    lines.push(
      {
        accountId: inventoryAcc.id,
        debit: totalCogsReturn,
        credit: 0,
        warehouseId: ret.warehouseId,
        branchId: ret.branchId,
        note: `استرجاع مخزون #${ret.no}`,
      },
      {
        accountId: cogsAcc.id,
        debit: 0,
        credit: totalCogsReturn,
        warehouseId: ret.warehouseId,
        branchId: ret.branchId,
        note: `عكس تكلفة مبيعات #${ret.no}`,
      },
    );
  }

  createBalancedJournalEntry(db, {
    date: ret.date,
    description: `ترحيل مردود مبيعات رقم #${ret.no} (مرجع فاتورة #${refInvoice.no})`,
    sourceType: 'SALES_RETURN',
    sourceId: ret.id,
    sourceNo: ret.no,
    branchId: ret.branchId,
    userId,
    lines,
  });

  ret.status = 'posted';
  ret.postedAt = new Date().toISOString();
  recordAudit(db, 'SalesReturn', 'POST', `ترحيل مردود مبيعات #${ret.no} بمبلغ ${ret.netAmount}`, userId, ret.id);
  return ret;
}

export function postPurchaseInvoice(db: DatabaseState, invoiceId: number, userId: number | null): InvoicePurchase {
  const invoice = db.purchaseInvoices.find((inv) => inv.id === invoiceId);
  if (!invoice) throw new Error('فاتورة المشتريات غير موجودة');
  if (invoice.status === 'posted') throw new Error('الفاتورة مرحلة مسبقاً');
  if (!invoice.items.length) throw new Error('يجب إضافة صنف واحد على الأقل قبل الترحيل');
  if (invoice.paymentType === 'credit' && !invoice.supplierId) {
    throw new Error('يجب تحديد المورد للفاتورة الآجلة');
  }

  const totals = calculateInvoiceTotals(invoice.items, invoice.taxRate);
  invoice.subtotal = totals.subtotal;
  invoice.discountTotal = totals.discountTotal;
  invoice.taxAmount = totals.taxAmount;
  invoice.netAmount = totals.netAmount;
  invoice.items = invoice.items.map((item, idx) => ({ ...item, total: totals.lineTotals[idx] }));

  for (const item of invoice.items) {
    const stock = findOrCreateStock(db, item.productId, invoice.warehouseId);
    const { factor, unit } = getUnitFactorAndCost(db, item.productId, item.productUnitId);
    const baseQty = roundQty(item.quantity * factor);
    const beforeQty = stock.quantity;
    const afterQty = roundQty(beforeQty + baseQty);

    const netUnitPrice = item.quantity > 0 ? item.total / item.quantity : item.price;
    const unitCostBase = factor > 0 ? roundMoney(netUnitPrice / factor) : roundMoney(netUnitPrice);
    const oldValue = Math.max(0, beforeQty) * (unit.costPrice / (factor || 1));
    const newValue = baseQty * unitCostBase;
    const weightedAvgBaseCost = afterQty > 0 ? roundMoney((oldValue + newValue) / afterQty) : unitCostBase;

    stock.quantity = afterQty;
    // Update all product units' costPrice proportionally
    for (const pu of db.productUnits.filter((u) => u.productId === item.productId)) {
      pu.costPrice = roundMoney(weightedAvgBaseCost * (pu.factor || 1));
      if (pu.id === unit.id) {
        pu.purchasePrice = roundMoney(item.price);
      }
    }

    db.stockMovements.unshift({
      id: nextSequence(db, 'stockMovement'),
      productId: item.productId,
      warehouseId: invoice.warehouseId,
      productUnitId: item.productUnitId,
      date: invoice.date,
      movementType: 'PURCHASE',
      referenceType: 'InvoicePurchase',
      referenceId: invoice.id,
      referenceNo: invoice.no,
      userId,
      branchId: invoice.branchId,
      quantity: item.quantity,
      quantityBaseIn: baseQty,
      quantityBaseOut: 0,
      beforeQtyBase: beforeQty,
      afterQtyBase: afterQty,
      unitCostBase,
      totalCost: roundMoney(item.total),
      note: `ترحيل فاتورة مشتريات #${invoice.no}`,
    });
  }

  if (invoice.paymentType === 'credit' && invoice.supplierId) {
    const supplier = db.suppliers.find((s) => s.id === invoice.supplierId);
    if (supplier) {
      supplier.currentBalance = roundMoney(supplier.currentBalance + invoice.netAmount);
    }
  }

  const creditAcc = getSystemAccount(db, getPaymentAccountKey(invoice.paymentType, 'AP'));
  const inventoryAcc = getSystemAccount(db, 'INVENTORY');
  const lines: Array<Omit<JournalLine, 'id' | 'journalEntryId'>> = [
    {
      accountId: inventoryAcc.id,
      debit: totals.taxableAmount,
      credit: 0,
      warehouseId: invoice.warehouseId,
      branchId: invoice.branchId,
      note: `توريد مخزون مشتريات #${invoice.no}`,
    },
    {
      accountId: creditAcc.id,
      debit: 0,
      credit: invoice.netAmount,
      supplierId: invoice.supplierId,
      warehouseId: invoice.warehouseId,
      branchId: invoice.branchId,
      note: `فاتورة مشتريات #${invoice.no}`,
    },
  ];

  if (invoice.taxAmount > 0) {
    const inputTaxAcc = getSystemAccount(db, 'INPUT_TAX');
    lines.push({
      accountId: inputTaxAcc.id,
      debit: invoice.taxAmount,
      credit: 0,
      branchId: invoice.branchId,
      note: `ضريبة مدخلات فاتورة #${invoice.no}`,
    });
  }

  createBalancedJournalEntry(db, {
    date: invoice.date,
    description: `ترحيل فاتورة مشتريات رقم #${invoice.no}`,
    sourceType: 'PURCHASE',
    sourceId: invoice.id,
    sourceNo: invoice.no,
    branchId: invoice.branchId,
    userId,
    lines,
  });

  invoice.status = 'posted';
  invoice.postedAt = new Date().toISOString();
  recordAudit(db, 'InvoicePurchase', 'POST', `ترحيل فاتورة مشتريات #${invoice.no} بمبلغ ${invoice.netAmount}`, userId, invoice.id);
  return invoice;
}

export function postPurchaseReturn(db: DatabaseState, returnId: number, userId: number | null): PurchaseReturn {
  const ret = db.purchaseReturns.find((r) => r.id === returnId);
  if (!ret) throw new Error('فاتورة مردود المشتريات غير موجودة');
  if (ret.status === 'posted') throw new Error('مردود المشتريات مرحل مسبقاً');
  if (!ret.items.length) throw new Error('يجب إضافة صنف واحد على الأقل');

  const refInvoice = db.purchaseInvoices.find((i) => i.id === ret.purchaseId);
  if (!refInvoice || refInvoice.status !== 'posted') {
    throw new Error('يجب ربط المردود بفاتورة مشتريات مرحلة');
  }

  const totals = calculateInvoiceTotals(ret.items, ret.taxRate);
  ret.subtotal = totals.subtotal;
  ret.discountTotal = totals.discountTotal;
  ret.taxAmount = totals.taxAmount;
  ret.netAmount = totals.netAmount;
  ret.items = ret.items.map((item, idx) => ({ ...item, total: totals.lineTotals[idx] }));

  for (const item of ret.items) {
    const stock = findOrCreateStock(db, item.productId, ret.warehouseId);
    const { factor, costPriceBase } = getUnitFactorAndCost(db, item.productId, item.productUnitId);
    const baseQty = roundQty(item.quantity * factor);
    const beforeQty = stock.quantity;
    if (beforeQty < baseQty) {
      const prod = db.products.find((p) => p.id === item.productId);
      throw new Error(`الكمية المتوفرة غير كافية لإرجاع المنتج: ${prod?.name ?? item.productId}`);
    }
    const afterQty = roundQty(beforeQty - baseQty);
    stock.quantity = afterQty;

    db.stockMovements.unshift({
      id: nextSequence(db, 'stockMovement'),
      productId: item.productId,
      warehouseId: ret.warehouseId,
      productUnitId: item.productUnitId,
      date: ret.date,
      movementType: 'PURCHASE_RETURN',
      referenceType: 'PurchaseReturn',
      referenceId: ret.id,
      referenceNo: ret.no,
      userId,
      branchId: ret.branchId,
      quantity: item.quantity,
      quantityBaseIn: 0,
      quantityBaseOut: baseQty,
      beforeQtyBase: beforeQty,
      afterQtyBase: afterQty,
      unitCostBase: costPriceBase,
      totalCost: roundMoney(item.total),
      note: `ترحيل مردود مشتريات #${ret.no}`,
    });
  }

  if (ret.paymentType === 'credit' && ret.supplierId) {
    const supplier = db.suppliers.find((s) => s.id === ret.supplierId);
    if (supplier) {
      supplier.currentBalance = roundMoney(supplier.currentBalance - ret.netAmount);
    }
  }

  const debitAcc = getSystemAccount(db, getPaymentAccountKey(ret.paymentType, 'AP'));
  const inventoryAcc = getSystemAccount(db, 'INVENTORY');
  const lines: Array<Omit<JournalLine, 'id' | 'journalEntryId'>> = [
    {
      accountId: debitAcc.id,
      debit: ret.netAmount,
      credit: 0,
      supplierId: ret.supplierId,
      warehouseId: ret.warehouseId,
      branchId: ret.branchId,
      note: `مردود مشتريات #${ret.no}`,
    },
    {
      accountId: inventoryAcc.id,
      debit: 0,
      credit: totals.taxableAmount,
      warehouseId: ret.warehouseId,
      branchId: ret.branchId,
      note: `صرف مخزون مردود مشتريات #${ret.no}`,
    },
  ];

  if (ret.taxAmount > 0) {
    const inputTaxAcc = getSystemAccount(db, 'INPUT_TAX');
    lines.push({
      accountId: inputTaxAcc.id,
      debit: 0,
      credit: ret.taxAmount,
      branchId: ret.branchId,
      note: `عكس ضريبة مدخلات مردود #${ret.no}`,
    });
  }

  createBalancedJournalEntry(db, {
    date: ret.date,
    description: `ترحيل مردود مشتريات رقم #${ret.no} (مرجع فاتورة #${refInvoice.no})`,
    sourceType: 'PURCHASE_RETURN',
    sourceId: ret.id,
    sourceNo: ret.no,
    branchId: ret.branchId,
    userId,
    lines,
  });

  ret.status = 'posted';
  ret.postedAt = new Date().toISOString();
  recordAudit(db, 'PurchaseReturn', 'POST', `ترحيل مردود مشتريات #${ret.no} بمبلغ ${ret.netAmount}`, userId, ret.id);
  return ret;
}

export function postInventoryAdjustment(
  db: DatabaseState,
  adjustmentId: number,
  userId: number | null,
): InventoryAdjustment {
  const adj = db.inventoryAdjustments.find((a) => a.id === adjustmentId);
  if (!adj) throw new Error('سجل الجرد غير موجود');
  if (adj.status === 'posted') throw new Error('تم ترحيل الجرد مسبقاً');
  if (!adj.items.length) throw new Error('يجب إضافة صنف واحد على الأقل');

  let gainTotal = 0;
  let lossTotal = 0;

  for (const item of adj.items) {
    const stock = findOrCreateStock(db, item.productId, adj.warehouseId);
    const beforeQty = stock.quantity;
    const diff = roundQty(item.actualQtyBase - beforeQty);
    item.systemQtyBase = beforeQty;
    item.quantityDifference = diff;

    const baseUnit = db.productUnits.find((pu) => pu.productId === item.productId && pu.isBaseUnit)
      ?? db.productUnits.find((pu) => pu.productId === item.productId);
    const factor = baseUnit?.factor || 1;
    const unitCostBase = baseUnit ? roundMoney(baseUnit.costPrice / factor) : 0;
    item.unitCostBase = unitCostBase;
    item.valueDifference = roundMoney(diff * unitCostBase);

    if (diff === 0) continue;

    stock.quantity = roundQty(item.actualQtyBase);

    if (diff > 0) {
      gainTotal = roundMoney(gainTotal + diff * unitCostBase);
    } else {
      lossTotal = roundMoney(lossTotal + Math.abs(diff) * unitCostBase);
    }

    db.stockMovements.unshift({
      id: nextSequence(db, 'stockMovement'),
      productId: item.productId,
      warehouseId: adj.warehouseId,
      productUnitId: baseUnit?.id ?? null,
      date: adj.date,
      movementType: 'ADJUSTMENT',
      referenceType: 'InventoryAdjustment',
      referenceId: adj.id,
      referenceNo: adj.no,
      userId,
      branchId: adj.branchId,
      quantity: Math.abs(diff),
      quantityBaseIn: diff > 0 ? diff : 0,
      quantityBaseOut: diff < 0 ? Math.abs(diff) : 0,
      beforeQtyBase: beforeQty,
      afterQtyBase: stock.quantity,
      unitCostBase,
      totalCost: roundMoney(Math.abs(diff) * unitCostBase),
      note: item.reason || `جرد مخزني #${adj.no}`,
    });
  }

  const inventoryAcc = getSystemAccount(db, 'INVENTORY');
  const lines: Array<Omit<JournalLine, 'id' | 'journalEntryId'>> = [];

  if (gainTotal > 0) {
    const gainAcc = getSystemAccount(db, 'ADJUSTMENT_GAIN');
    lines.push(
      {
        accountId: inventoryAcc.id,
        debit: gainTotal,
        credit: 0,
        warehouseId: adj.warehouseId,
        branchId: adj.branchId,
        note: `زيادة جرد مخزني #${adj.no}`,
      },
      {
        accountId: gainAcc.id,
        debit: 0,
        credit: gainTotal,
        warehouseId: adj.warehouseId,
        branchId: adj.branchId,
        note: `أرباح فروق جرد #${adj.no}`,
      },
    );
  }

  if (lossTotal > 0) {
    const lossAcc = getSystemAccount(db, 'ADJUSTMENT_LOSS');
    lines.push(
      {
        accountId: lossAcc.id,
        debit: lossTotal,
        credit: 0,
        warehouseId: adj.warehouseId,
        branchId: adj.branchId,
        note: `خسائر فروق جرد #${adj.no}`,
      },
      {
        accountId: inventoryAcc.id,
        debit: 0,
        credit: lossTotal,
        warehouseId: adj.warehouseId,
        branchId: adj.branchId,
        note: `عجز جرد مخزني #${adj.no}`,
      },
    );
  }

  if (lines.length > 0) {
    createBalancedJournalEntry(db, {
      date: adj.date,
      description: `ترحيل تسوية جرد مخزني #${adj.no}`,
      sourceType: 'ADJUSTMENT',
      sourceId: adj.id,
      sourceNo: adj.no,
      branchId: adj.branchId,
      userId,
      lines,
    });
  }

  adj.status = 'posted';
  adj.postedAt = new Date().toISOString();
  recordAudit(db, 'InventoryAdjustment', 'POST', `اعتماد جرد مخزني #${adj.no}`, userId, adj.id);
  return adj;
}

export function canDeleteEntity(
  db: DatabaseState,
  entity:
    | 'customer'
    | 'supplier'
    | 'product'
    | 'category'
    | 'unit'
    | 'branch'
    | 'warehouse'
    | 'currency'
    | 'user'
    | 'account'
    | 'salesInvoice'
    | 'purchaseInvoice'
    | 'salesReturn'
    | 'purchaseReturn'
    | 'inventoryAdjustment',
  id: number,
): { allowed: boolean; reason?: string } {
  switch (entity) {
    case 'customer': {
      const hasInv = db.salesInvoices.some((i) => i.customerId === id) || db.salesReturns.some((r) => r.customerId === id);
      return hasInv ? { allowed: false, reason: 'لا يمكن حذف عميل مرتبط بفواتير أو مردودات' } : { allowed: true };
    }
    case 'supplier': {
      const hasInv = db.purchaseInvoices.some((i) => i.supplierId === id) || db.purchaseReturns.some((r) => r.supplierId === id);
      return hasInv ? { allowed: false, reason: 'لا يمكن حذف مورد مرتبط بفواتير أو مردودات' } : { allowed: true };
    }
    case 'product': {
      const used =
        db.salesInvoices.some((i) => i.items.some((it) => it.productId === id)) ||
        db.purchaseInvoices.some((i) => i.items.some((it) => it.productId === id)) ||
        db.stockMovements.some((m) => m.productId === id);
      return used ? { allowed: false, reason: 'لا يمكن حذف منتج مرتبط بحركات مخزنية أو فواتير' } : { allowed: true };
    }
    case 'category': {
      const used = db.products.some((p) => p.categoryId === id) || db.categories.some((c) => c.parentId === id);
      return used ? { allowed: false, reason: 'لا يمكن حذف تصنيف مرتبط بمنتجات أو تصنيفات فرعية' } : { allowed: true };
    }
    case 'unit': {
      const used = db.productUnits.some((pu) => pu.unitId === id);
      return used ? { allowed: false, reason: 'لا يمكن حذف وحدة مستخدمة في المنتجات' } : { allowed: true };
    }
    case 'warehouse': {
      const used =
        db.stockMovements.some((m) => m.warehouseId === id) ||
        db.salesInvoices.some((i) => i.warehouseId === id) ||
        db.purchaseInvoices.some((i) => i.warehouseId === id);
      return used ? { allowed: false, reason: 'لا يمكن حذف مستودع مرتبط بعمليات' } : { allowed: true };
    }
    case 'branch': {
      const used = db.warehouses.some((w) => w.branchId === id) || db.users.some((u) => u.branchId === id);
      return used ? { allowed: false, reason: 'لا يمكن حذف فرع مرتبط بمستودعات أو مستخدمين' } : { allowed: true };
    }
    case 'currency': {
      const cur = db.currencies.find((c) => c.id === id);
      if (cur?.isDefault) return { allowed: false, reason: 'لا يمكن حذف العملة الافتراضية' };
      const used = db.salesInvoices.some((i) => i.currencyId === id) || db.purchaseInvoices.some((i) => i.currencyId === id);
      return used ? { allowed: false, reason: 'لا يمكن حذف عملة مرتبطة بفواتير' } : { allowed: true };
    }
    case 'user': {
      if (db.users.length <= 1) return { allowed: false, reason: 'يجب إبقاء مستخدم واحد على الأقل' };
      return { allowed: true };
    }
    case 'account': {
      const acc = db.accounts.find((a) => a.id === id);
      if (acc?.isSystem) return { allowed: false, reason: 'لا يمكن حذف حساب نظام أساسي' };
      const used = db.journalEntries.some((j) => j.lines.some((l) => l.accountId === id));
      return used ? { allowed: false, reason: 'لا يمكن حذف حساب مرتبط بقيود محاسبية' } : { allowed: true };
    }
    case 'salesInvoice': {
      const inv = db.salesInvoices.find((i) => i.id === id);
      return inv?.status === 'posted'
        ? { allowed: false, reason: 'لا يمكن حذف فاتورة مرحلة (يمكن إصدار مردود مبيعات بدلاً من ذلك)' }
        : { allowed: true };
    }
    case 'purchaseInvoice': {
      const inv = db.purchaseInvoices.find((i) => i.id === id);
      return inv?.status === 'posted'
        ? { allowed: false, reason: 'لا يمكن حذف فاتورة مشتريات مرحلة' }
        : { allowed: true };
    }
    case 'salesReturn': {
      const ret = db.salesReturns.find((r) => r.id === id);
      return ret?.status === 'posted' ? { allowed: false, reason: 'لا يمكن حذف مردود مرحل' } : { allowed: true };
    }
    case 'purchaseReturn': {
      const ret = db.purchaseReturns.find((r) => r.id === id);
      return ret?.status === 'posted' ? { allowed: false, reason: 'لا يمكن حذف مردود مرحل' } : { allowed: true };
    }
    case 'inventoryAdjustment': {
      const adj = db.inventoryAdjustments.find((a) => a.id === id);
      return adj?.status === 'posted' ? { allowed: false, reason: 'لا يمكن حذف جرد مخزني معتمد' } : { allowed: true };
    }
  }
}

export interface TrialBalanceRow {
  accountId: number;
  code: string;
  name: string;
  nameEn: string;
  type: Account['type'];
  totalDebit: number;
  totalCredit: number;
  netBalance: number;
}

export function computeTrialBalance(db: DatabaseState): {
  rows: TrialBalanceRow[];
  grandDebit: number;
  grandCredit: number;
  isBalanced: boolean;
} {
  const debitMap = new Map<number, number>();
  const creditMap = new Map<number, number>();

  for (const entry of db.journalEntries) {
    if (entry.status !== 'posted') continue;
    for (const line of entry.lines) {
      debitMap.set(line.accountId, roundMoney((debitMap.get(line.accountId) ?? 0) + line.debit));
      creditMap.set(line.accountId, roundMoney((creditMap.get(line.accountId) ?? 0) + line.credit));
    }
  }

  let grandDebit = 0;
  let grandCredit = 0;
  const rows: TrialBalanceRow[] = db.accounts
    .filter((a) => a.isLeaf)
    .map((acc) => {
      const totalDebit = debitMap.get(acc.id) ?? 0;
      const totalCredit = creditMap.get(acc.id) ?? 0;
      grandDebit = roundMoney(grandDebit + totalDebit);
      grandCredit = roundMoney(grandCredit + totalCredit);
      const netBalance =
        acc.normalBalance === 'DEBIT'
          ? roundMoney(totalDebit - totalCredit)
          : roundMoney(totalCredit - totalDebit);
      return {
        accountId: acc.id,
        code: acc.code,
        name: acc.name,
        nameEn: acc.nameEn,
        type: acc.type,
        totalDebit,
        totalCredit,
        netBalance,
      };
    })
    .filter((r) => r.totalDebit > 0 || r.totalCredit > 0 || r.netBalance !== 0);

  return {
    rows,
    grandDebit,
    grandCredit,
    isBalanced: Math.abs(grandDebit - grandCredit) < 0.01,
  };
}

export function computeFinancialSummary(db: DatabaseState): {
  totalRevenue: number;
  totalSalesReturns: number;
  netRevenue: number;
  totalCogs: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  stockValuation: number;
} {
  const { rows } = computeTrialBalance(db);
  const byCode = (code: string) => rows.find((r) => r.code === code)?.netBalance ?? 0;

  const totalRevenue = byCode('3101');
  const totalSalesReturns = byCode('3102');
  const adjustmentGain = byCode('3104');
  const netRevenue = roundMoney(totalRevenue - totalSalesReturns + adjustmentGain);

  const totalCogs = byCode('4103');
  const adjustmentLoss = byCode('4104');
  const grossProfit = roundMoney(netRevenue - totalCogs);
  const totalExpenses = roundMoney(totalCogs + adjustmentLoss);
  const netProfit = roundMoney(netRevenue - totalExpenses);

  const totalAssets = roundMoney(
    rows.filter((r) => r.type === 'ASSET').reduce((s, r) => s + r.netBalance, 0),
  );
  const totalLiabilities = roundMoney(
    rows.filter((r) => r.type === 'LIABILITY').reduce((s, r) => s + r.netBalance, 0),
  );
  const totalEquity = roundMoney(
    rows.filter((r) => r.type === 'EQUITY').reduce((s, r) => s + r.netBalance, 0) + netProfit,
  );

  let stockValuation = 0;
  for (const st of db.productStocks) {
    const baseUnit = db.productUnits.find((pu) => pu.productId === st.productId && pu.isBaseUnit)
      ?? db.productUnits.find((pu) => pu.productId === st.productId);
    const factor = baseUnit?.factor || 1;
    const costBase = baseUnit ? baseUnit.costPrice / factor : 0;
    stockValuation = roundMoney(stockValuation + st.quantity * costBase);
  }

  return {
    totalRevenue,
    totalSalesReturns,
    netRevenue,
    totalCogs,
    grossProfit,
    totalExpenses,
    netProfit,
    totalAssets,
    totalLiabilities,
    totalEquity,
    stockValuation,
  };
}

export interface PartyStatementLine {
  date: string;
  reference: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export function computePartyStatement(
  db: DatabaseState,
  partyType: 'customer' | 'supplier',
  partyId: number,
): PartyStatementLine[] {
  const lines: PartyStatementLine[] = [];
  if (partyType === 'customer') {
    const cust = db.customers.find((c) => c.id === partyId);
    if (!cust) return [];
    let running = cust.balanceType === 'debit' ? cust.openingBalance : -cust.openingBalance;
    if (cust.openingBalance !== 0) {
      lines.push({
        date: cust.createdAt.slice(0, 10),
        reference: 'OPN',
        description: 'رصيد افتتاحي',
        debit: cust.balanceType === 'debit' ? cust.openingBalance : 0,
        credit: cust.balanceType === 'credit' ? cust.openingBalance : 0,
        runningBalance: roundMoney(running),
      });
    }
    const events: Array<{ date: string; ref: string; desc: string; debit: number; credit: number }> = [];
    for (const inv of db.salesInvoices) {
      if (inv.customerId === partyId && inv.status === 'posted' && inv.paymentType === 'credit') {
        events.push({
          date: inv.date,
          ref: `INV-${inv.no}`,
          desc: `فاتورة مبيعات #${inv.no}`,
          debit: inv.netAmount,
          credit: 0,
        });
      }
    }
    for (const ret of db.salesReturns) {
      if (ret.customerId === partyId && ret.status === 'posted' && ret.paymentType === 'credit') {
        events.push({
          date: ret.date,
          ref: `SR-${ret.no}`,
          desc: `مردود مبيعات #${ret.no}`,
          debit: 0,
          credit: ret.netAmount,
        });
      }
    }
    events.sort((a, b) => a.date.localeCompare(b.date));
    for (const ev of events) {
      running = roundMoney(running + ev.debit - ev.credit);
      lines.push({
        date: ev.date,
        reference: ev.ref,
        description: ev.desc,
        debit: ev.debit,
        credit: ev.credit,
        runningBalance: running,
      });
    }
  } else {
    const sup = db.suppliers.find((s) => s.id === partyId);
    if (!sup) return [];
    let running = sup.balanceType === 'credit' ? sup.openingBalance : -sup.openingBalance;
    if (sup.openingBalance !== 0) {
      lines.push({
        date: sup.createdAt.slice(0, 10),
        reference: 'OPN',
        description: 'رصيد افتتاحي',
        debit: sup.balanceType === 'debit' ? sup.openingBalance : 0,
        credit: sup.balanceType === 'credit' ? sup.openingBalance : 0,
        runningBalance: roundMoney(running),
      });
    }
    const events: Array<{ date: string; ref: string; desc: string; debit: number; credit: number }> = [];
    for (const inv of db.purchaseInvoices) {
      if (inv.supplierId === partyId && inv.status === 'posted' && inv.paymentType === 'credit') {
        events.push({
          date: inv.date,
          ref: `PUR-${inv.no}`,
          desc: `فاتورة مشتريات #${inv.no}`,
          debit: 0,
          credit: inv.netAmount,
        });
      }
    }
    for (const ret of db.purchaseReturns) {
      if (ret.supplierId === partyId && ret.status === 'posted' && ret.paymentType === 'credit') {
        events.push({
          date: ret.date,
          ref: `PR-${ret.no}`,
          desc: `مردود مشتريات #${ret.no}`,
          debit: ret.netAmount,
          credit: 0,
        });
      }
    }
    events.sort((a, b) => a.date.localeCompare(b.date));
    for (const ev of events) {
      running = roundMoney(running + ev.credit - ev.debit);
      lines.push({
        date: ev.date,
        reference: ev.ref,
        description: ev.desc,
        debit: ev.debit,
        credit: ev.credit,
        runningBalance: running,
      });
    }
  }
  return lines;
}

export function parseCsvRows(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (rawLines.length < 2) {
    throw new Error('يجب أن يحتوي الملف على سطر العناوين وصف بيانات واحد على الأقل');
  }
  const splitLine = (line: string) => line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''));
  const headers = splitLine(rawLines[0]);
  const rows = rawLines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? '';
    });
    return obj;
  });
  return { headers, rows };
}

export function getProductTotalStock(db: DatabaseState, productId: number, warehouseId?: number): number {
  return roundQty(
    db.productStocks
      .filter((s) => s.productId === productId && (warehouseId ? s.warehouseId === warehouseId : true))
      .reduce((sum, s) => sum + s.quantity, 0),
  );
}
