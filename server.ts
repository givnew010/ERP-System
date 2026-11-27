import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  calculateInvoiceTotals,
  canDeleteEntity,
  createBalancedJournalEntry,
  nextSequence,
  parseCsvRows,
  postInventoryAdjustment,
  postPurchaseInvoice,
  postPurchaseReturn,
  postSalesInvoice,
  postSalesReturn,
  recordAudit,
  roundMoney,
} from './src/lib/accountingEngine';
import {
  findPrimaryAdmin,
  getEnvAdminPassword,
  hashPassword,
  isEnvAdminConfigured,
  LoginRateLimiter,
  needsFirstRunAdminSetup,
  sanitizeDatabaseState,
  sanitizeUser,
  signAuthToken,
  verifyAuthToken,
  verifyConstantTimeText,
  verifyPassword,
  type AuthTokenPayload,
  type ServerUser,
} from './server/auth';
import { loadDb, resetDb, saveDb } from './server/store';
import type {
  Account,
  Branch,
  Category,
  Currency,
  Customer,
  InventoryAdjustment,
  InvoicePurchase,
  InvoiceSales,
  Product,
  ProductUnit,
  PurchaseReturn,
  SalesReturn,
  Supplier,
  Unit,
  User,
  Warehouse,
} from './src/types/erp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

interface AuthenticatedRequest extends express.Request {
  authUser?: ServerUser;
  authPayload?: AuthTokenPayload;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  const revokedTokens = new Set<string>();
  const loginLimiter = new LoginRateLimiter(5, 5 * 60 * 1000, 60 * 1000);

  // Ensure no API response ever leaks password hashes or legacy password fields
  app.use('/api', (_req, res, next) => {
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        if ('db' in record && record.db && typeof record.db === 'object') {
          record.db = sanitizeDatabaseState(record.db as ReturnType<typeof loadDb>);
        }
        if ('users' in record && Array.isArray(record.users)) {
          record.users = (record.users as ServerUser[]).map(sanitizeUser);
        }
      }
      return originalJson(body);
    }) as typeof res.json;
    next();
  });

  // Public Auth Endpoints
  app.get('/api/auth/status', (_req, res) => {
    const db = loadDb();
    return res.json({
      needsAdminSetup: needsFirstRunAdminSetup(db.users as ServerUser[]),
      envOverrideActive: isEnvAdminConfigured(),
    });
  });

  app.post('/api/auth/setup-admin', (req, res) => {
    const db = loadDb();
    const users = db.users as ServerUser[];
    if (!needsFirstRunAdminSetup(users)) {
      return res.status(409).json({ error: 'تم إعداد حساب مدير النظام مسبقاً' });
    }
    const { password } = req.body as { password?: string };
    const cleanPassword = typeof password === 'string' ? password : '';
    if (cleanPassword.length < 6) {
      return res.status(400).json({ error: 'كلمة المرور يجب أن لا تقل عن 6 أحرف' });
    }
    const admin = findPrimaryAdmin(users);
    if (!admin) {
      return res.status(404).json({ error: 'حساب مدير النظام غير موجود' });
    }
    admin.passwordHash = hashPassword(cleanPassword);
    admin.hasPassword = true;
    delete admin.password;
    recordAudit(db, 'User', 'UPDATE', `تعيين كلمة مرور مدير النظام: ${admin.username}`, admin.id, admin.id);
    saveDb(db);

    const token = signAuthToken(admin);
    return res.json({ token, user: sanitizeUser(admin) });
  });

  app.post('/api/auth/login', (req, res) => {
    const db = loadDb();
    const users = db.users as ServerUser[];
    const { username, password } = req.body as { username?: string; password?: string };
    const identifier = String(username ?? '').trim().toLowerCase();
    const candidatePassword = typeof password === 'string' ? password : '';
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateKey = `${clientIp}:${identifier || 'empty'}`;

    const rateCheck = loginLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        error: `تم تجاوز عدد محاولات الدخول المسموحة. يرجى المحاولة بعد ${rateCheck.retryAfterSeconds} ثانية`,
      });
    }

    if (!identifier || !candidatePassword) {
      return res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور' });
    }

    if (needsFirstRunAdminSetup(users) && (identifier === 'admin' || identifier === 'admin@mizanpro.sa')) {
      return res.status(403).json({ error: 'يرجى إتمام إعداد كلمة مرور مدير النظام أولاً' });
    }

    const user = users.find(
      (u) => u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier,
    );

    let passwordMatches = false;
    if (user) {
      const envAdminPass = getEnvAdminPassword();
      const isPrimaryAdmin = user.username.toLowerCase() === 'admin';
      if (isPrimaryAdmin && envAdminPass) {
        passwordMatches = verifyConstantTimeText(candidatePassword, envAdminPass);
      } else {
        passwordMatches = verifyPassword(candidatePassword, user.passwordHash);
      }
    }

    if (!user || !passwordMatches) {
      loginLimiter.recordFailure(rateKey);
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: 'هذا الحساب موقوف حالياً' });
    }

    loginLimiter.recordSuccess(rateKey);
    const token = signAuthToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  });

  // Require valid Bearer token on every remaining /api/* route
  const requireAuth: express.RequestHandler = (req, res, next) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyAuthToken(token, { revokedJtis: revokedTokens });
    if (!payload) {
      return res.status(401).json({ error: 'انتهت الجلسة أو التوثيق غير صالح. يرجى تسجيل الدخول' });
    }
    const db = loadDb();
    const user = (db.users as ServerUser[]).find((u) => u.id === payload.uid);
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'الحساب غير نشط أو غير موجود' });
    }
    (req as AuthenticatedRequest).authUser = user;
    (req as AuthenticatedRequest).authPayload = payload;
    return next();
  };

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const authReq = req as AuthenticatedRequest;
    if (!authReq.authUser || authReq.authUser.role !== 'مدير النظام') {
      return res.status(403).json({ error: 'هذا الإجراء متاح لمدير النظام فقط' });
    }
    return next();
  };

  app.use('/api', requireAuth);

  app.get('/api/auth/me', (req, res) => {
    const authReq = req as AuthenticatedRequest;
    return res.json({ user: sanitizeUser(authReq.authUser!) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const authReq = req as AuthenticatedRequest;
    if (authReq.authPayload?.jti) {
      revokedTokens.add(authReq.authPayload.jti);
    }
    return res.json({ ok: true });
  });

  // Bootstrap full state (sanitized)
  app.get('/api/bootstrap', (_req, res) => {
    const db = loadDb();
    return res.json(sanitizeDatabaseState(db));
  });

  app.post('/api/reset-demo', requireAdmin, (_req, res) => {
    const db = resetDb();
    return res.json(sanitizeDatabaseState(db));
  });

  // Customers CRUD
  app.post('/api/customers', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Customer> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم العميل مطلوب' });
    const openingBalance = roundMoney(Number(body.openingBalance) || 0);
    const balanceType = body.balanceType === 'credit' ? 'credit' : 'debit';
    const customer: Customer = {
      id: nextSequence(db, 'customer'),
      no: body.no ?? nextSequence(db, 'customerNo'),
      name: body.name.trim(),
      email: body.email?.trim() || '',
      phone: body.phone?.trim() || '',
      address: body.address?.trim() || '',
      taxNumber: body.taxNumber?.trim() || '',
      commercialReg: body.commercialReg?.trim() || '',
      customerType: body.customerType?.trim() || 'عام',
      openingBalance,
      balanceType,
      currentBalance: balanceType === 'debit' ? openingBalance : -openingBalance,
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    db.customers.unshift(customer);
    recordAudit(db, 'Customer', 'CREATE', `إضافة عميل: ${customer.name}`, body.userId ?? null, customer.id);
    saveDb(db);
    return res.json({ customer, db });
  });

  app.put('/api/customers/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const customer = db.customers.find((c) => c.id === id);
    if (!customer) return res.status(404).json({ error: 'العميل غير موجود' });
    const body = req.body as Partial<Customer> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم العميل مطلوب' });

    const oldSignedOpening = customer.balanceType === 'debit' ? customer.openingBalance : -customer.openingBalance;
    const newOpening = roundMoney(Number(body.openingBalance ?? customer.openingBalance) || 0);
    const newType = body.balanceType ?? customer.balanceType;
    const newSignedOpening = newType === 'debit' ? newOpening : -newOpening;
    const diff = roundMoney(newSignedOpening - oldSignedOpening);

    customer.name = body.name.trim();
    customer.email = body.email ?? customer.email;
    customer.phone = body.phone ?? customer.phone;
    customer.address = body.address ?? customer.address;
    customer.taxNumber = body.taxNumber ?? customer.taxNumber;
    customer.commercialReg = body.commercialReg ?? customer.commercialReg;
    customer.customerType = body.customerType ?? customer.customerType;
    customer.openingBalance = newOpening;
    customer.balanceType = newType;
    customer.currentBalance = roundMoney(customer.currentBalance + diff);
    customer.isActive = body.isActive ?? customer.isActive;

    recordAudit(db, 'Customer', 'UPDATE', `تعديل بيانات العميل: ${customer.name}`, body.userId ?? null, customer.id);
    saveDb(db);
    return res.json({ customer, db });
  });

  app.delete('/api/customers/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'customer', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.customers.findIndex((c) => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'العميل غير موجود' });
    const [removed] = db.customers.splice(idx, 1);
    recordAudit(db, 'Customer', 'DELETE', `حذف عميل: ${removed.name}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Suppliers CRUD
  app.post('/api/suppliers', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Supplier> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم المورد مطلوب' });
    const openingBalance = roundMoney(Number(body.openingBalance) || 0);
    const balanceType = body.balanceType === 'debit' ? 'debit' : 'credit';
    const supplier: Supplier = {
      id: nextSequence(db, 'supplier'),
      no: body.no ?? nextSequence(db, 'supplierNo'),
      name: body.name.trim(),
      email: body.email?.trim() || '',
      phone: body.phone?.trim() || '',
      address: body.address?.trim() || '',
      commercialReg: body.commercialReg?.trim() || '',
      supplierType: body.supplierType?.trim() || 'مورد عام',
      openingBalance,
      balanceType,
      currentBalance: balanceType === 'credit' ? openingBalance : -openingBalance,
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    db.suppliers.unshift(supplier);
    recordAudit(db, 'Supplier', 'CREATE', `إضافة مورد: ${supplier.name}`, body.userId ?? null, supplier.id);
    saveDb(db);
    return res.json({ supplier, db });
  });

  app.put('/api/suppliers/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const supplier = db.suppliers.find((s) => s.id === id);
    if (!supplier) return res.status(404).json({ error: 'المورد غير موجود' });
    const body = req.body as Partial<Supplier> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم المورد مطلوب' });

    const oldSigned = supplier.balanceType === 'credit' ? supplier.openingBalance : -supplier.openingBalance;
    const newOpening = roundMoney(Number(body.openingBalance ?? supplier.openingBalance) || 0);
    const newType = body.balanceType ?? supplier.balanceType;
    const newSigned = newType === 'credit' ? newOpening : -newOpening;
    const diff = roundMoney(newSigned - oldSigned);

    supplier.name = body.name.trim();
    supplier.email = body.email ?? supplier.email;
    supplier.phone = body.phone ?? supplier.phone;
    supplier.address = body.address ?? supplier.address;
    supplier.commercialReg = body.commercialReg ?? supplier.commercialReg;
    supplier.supplierType = body.supplierType ?? supplier.supplierType;
    supplier.openingBalance = newOpening;
    supplier.balanceType = newType;
    supplier.currentBalance = roundMoney(supplier.currentBalance + diff);
    supplier.isActive = body.isActive ?? supplier.isActive;

    recordAudit(db, 'Supplier', 'UPDATE', `تعديل بيانات المورد: ${supplier.name}`, body.userId ?? null, supplier.id);
    saveDb(db);
    return res.json({ supplier, db });
  });

  app.delete('/api/suppliers/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'supplier', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.suppliers.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'المورد غير موجود' });
    const [removed] = db.suppliers.splice(idx, 1);
    recordAudit(db, 'Supplier', 'DELETE', `حذف مورد: ${removed.name}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Categories CRUD
  app.post('/api/categories', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Category> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم التصنيف مطلوب' });
    const category: Category = {
      id: nextSequence(db, 'category'),
      no: body.no ?? nextSequence(db, 'categoryNo'),
      name: body.name.trim(),
      description: body.description?.trim() || '',
      parentId: body.parentId ?? null,
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    db.categories.unshift(category);
    recordAudit(db, 'Category', 'CREATE', `إضافة تصنيف: ${category.name}`, body.userId ?? null, category.id);
    saveDb(db);
    return res.json({ category, db });
  });

  app.put('/api/categories/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const category = db.categories.find((c) => c.id === id);
    if (!category) return res.status(404).json({ error: 'التصنيف غير موجود' });
    const body = req.body as Partial<Category> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم التصنيف مطلوب' });
    category.name = body.name.trim();
    category.description = body.description ?? category.description;
    category.parentId = body.parentId === id ? null : (body.parentId ?? category.parentId);
    category.isActive = body.isActive ?? category.isActive;
    recordAudit(db, 'Category', 'UPDATE', `تعديل تصنيف: ${category.name}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ category, db });
  });

  app.delete('/api/categories/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'category', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.categories.findIndex((c) => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'التصنيف غير موجود' });
    const [removed] = db.categories.splice(idx, 1);
    recordAudit(db, 'Category', 'DELETE', `حذف تصنيف: ${removed.name}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Units CRUD
  app.post('/api/units', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Unit> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم الوحدة مطلوب' });
    const unit: Unit = {
      id: nextSequence(db, 'unit'),
      no: body.no ?? nextSequence(db, 'unitNo'),
      name: body.name.trim(),
      description: body.description?.trim() || '',
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    db.units.unshift(unit);
    recordAudit(db, 'Unit', 'CREATE', `إضافة وحدة: ${unit.name}`, body.userId ?? null, unit.id);
    saveDb(db);
    return res.json({ unit, db });
  });

  app.put('/api/units/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const unit = db.units.find((u) => u.id === id);
    if (!unit) return res.status(404).json({ error: 'الوحدة غير موجودة' });
    const body = req.body as Partial<Unit> & { userId?: number };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم الوحدة مطلوب' });
    unit.name = body.name.trim();
    unit.description = body.description ?? unit.description;
    unit.isActive = body.isActive ?? unit.isActive;
    recordAudit(db, 'Unit', 'UPDATE', `تعديل وحدة: ${unit.name}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ unit, db });
  });

  app.delete('/api/units/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'unit', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.units.findIndex((u) => u.id === id);
    if (idx === -1) return res.status(404).json({ error: 'الوحدة غير موجودة' });
    const [removed] = db.units.splice(idx, 1);
    recordAudit(db, 'Unit', 'DELETE', `حذف وحدة: ${removed.name}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Products CRUD
  app.post('/api/products', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Product> & {
      units?: Array<Partial<ProductUnit>>;
      initialQty?: number;
      userId?: number;
    };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم المنتج مطلوب' });
    if (!body.units || !body.units.length) return res.status(400).json({ error: 'يجب إضافة وحدة واحدة على الأقل للمنتج' });

    const productId = nextSequence(db, 'product');
    const product: Product = {
      id: productId,
      no: body.no ?? 1000 + productId,
      name: body.name.trim(),
      barcode: body.barcode?.trim() || '',
      categoryId: Number(body.categoryId) || db.categories[0]?.id || 1,
      defaultWarehouseId: Number(body.defaultWarehouseId) || db.warehouses[0]?.id || 1,
      isStopped: body.isStopped ?? false,
      expiryDate: body.expiryDate || '',
      notes: body.notes?.trim() || '',
      createdAt: new Date().toISOString(),
    };
    db.products.unshift(product);

    body.units.forEach((u, index) => {
      db.productUnits.push({
        id: nextSequence(db, 'productUnit'),
        productId,
        unitId: Number(u.unitId) || db.units[0]?.id || 1,
        isBaseUnit: index === 0 ? true : Boolean(u.isBaseUnit),
        factor: Math.max(0.0001, Number(u.factor) || 1),
        salePrice: roundMoney(Number(u.salePrice) || 0),
        purchasePrice: roundMoney(Number(u.purchasePrice) || 0),
        costPrice: roundMoney(Number(u.costPrice) || Number(u.purchasePrice) || 0),
      });
    });

    db.productStocks.push({
      id: nextSequence(db, 'productStock'),
      productId,
      warehouseId: product.defaultWarehouseId,
      quantity: Math.max(0, Number(body.initialQty) || 0),
    });

    recordAudit(db, 'Product', 'CREATE', `إضافة منتج: ${product.name}`, body.userId ?? null, productId);
    saveDb(db);
    return res.json({ product, db });
  });

  app.put('/api/products/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const product = db.products.find((p) => p.id === id);
    if (!product) return res.status(404).json({ error: 'المنتج غير موجود' });
    const body = req.body as Partial<Product> & {
      units?: Array<Partial<ProductUnit>>;
      userId?: number;
    };
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم المنتج مطلوب' });

    if (body.no !== undefined && Number(body.no) > 0) product.no = Number(body.no);
    product.name = body.name.trim();
    product.barcode = body.barcode ?? product.barcode;
    product.categoryId = Number(body.categoryId) || product.categoryId;
    product.defaultWarehouseId = Number(body.defaultWarehouseId) || product.defaultWarehouseId;
    product.isStopped = body.isStopped ?? product.isStopped;
    product.expiryDate = body.expiryDate ?? product.expiryDate;
    product.notes = body.notes ?? product.notes;

    if (body.units && body.units.length) {
      const existing = db.productUnits.filter((pu) => pu.productId === id);
      const keepIds = new Set<number>();
      body.units.forEach((u, idx) => {
        if (u.id && existing.some((e) => e.id === u.id)) {
          const target = existing.find((e) => e.id === u.id)!;
          target.unitId = Number(u.unitId) || target.unitId;
          target.isBaseUnit = idx === 0 ? true : Boolean(u.isBaseUnit);
          target.factor = Math.max(0.0001, Number(u.factor) || 1);
          target.salePrice = roundMoney(Number(u.salePrice) || 0);
          target.purchasePrice = roundMoney(Number(u.purchasePrice) || 0);
          target.costPrice = roundMoney(Number(u.costPrice) || 0);
          keepIds.add(target.id);
        } else {
          const newId = nextSequence(db, 'productUnit');
          db.productUnits.push({
            id: newId,
            productId: id,
            unitId: Number(u.unitId) || db.units[0]?.id || 1,
            isBaseUnit: idx === 0 ? true : Boolean(u.isBaseUnit),
            factor: Math.max(0.0001, Number(u.factor) || 1),
            salePrice: roundMoney(Number(u.salePrice) || 0),
            purchasePrice: roundMoney(Number(u.purchasePrice) || 0),
            costPrice: roundMoney(Number(u.costPrice) || 0),
          });
          keepIds.add(newId);
        }
      });
      db.productUnits = db.productUnits.filter((pu) => pu.productId !== id || keepIds.has(pu.id));
    }

    recordAudit(db, 'Product', 'UPDATE', `تعديل منتج: ${product.name}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ product, db });
  });

  app.delete('/api/products/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'product', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.products.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'المنتج غير موجود' });
    const [removed] = db.products.splice(idx, 1);
    db.productUnits = db.productUnits.filter((pu) => pu.productId !== id);
    db.productStocks = db.productStocks.filter((ps) => ps.productId !== id);
    recordAudit(db, 'Product', 'DELETE', `حذف منتج: ${removed.name}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Sales Invoices
  app.post('/api/sales-invoices', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<InvoiceSales>;
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });
    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? 15);
    const id = nextSequence(db, 'salesInvoice');
    const no = nextSequence(db, 'salesInvoiceNo');
    const invoice: InvoiceSales = {
      id,
      no,
      date: body.date || new Date().toISOString().slice(0, 10),
      paymentType: body.paymentType || 'cash',
      customerId: body.customerId ?? null,
      warehouseId: Number(body.warehouseId) || db.warehouses[0]?.id || 1,
      currencyId: Number(body.currencyId) || db.currencies[0]?.id || 1,
      userId: body.userId ?? null,
      branchId: body.branchId ?? 1,
      taxRate: body.taxRate ?? 15,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxAmount: totals.taxAmount,
      netAmount: totals.netAmount,
      status: 'draft',
      note: body.note || '',
      items: body.items.map((it, idx) => ({
        id: nextSequence(db, 'invoiceItem'),
        productId: Number(it.productId),
        productUnitId: Number(it.productUnitId),
        unitId: Number(it.unitId),
        quantity: Number(it.quantity) || 0,
        price: Number(it.price) || 0,
        discount: Number(it.discount) || 0,
        total: totals.lineTotals[idx],
      })),
      createdAt: new Date().toISOString(),
    };
    db.salesInvoices.unshift(invoice);
    recordAudit(db, 'InvoiceSales', 'CREATE', `إنشاء فاتورة مبيعات #${invoice.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice, db });
  });

  app.put('/api/sales-invoices/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const invoice = db.salesInvoices.find((i) => i.id === id);
    if (!invoice) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
    if (invoice.status === 'posted') return res.status(400).json({ error: 'لا يمكن تعديل فاتورة مرحلة' });
    const body = req.body as Partial<InvoiceSales>;
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });

    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? invoice.taxRate);
    invoice.date = body.date ?? invoice.date;
    invoice.paymentType = body.paymentType ?? invoice.paymentType;
    invoice.customerId = body.customerId ?? null;
    invoice.warehouseId = Number(body.warehouseId) || invoice.warehouseId;
    invoice.currencyId = Number(body.currencyId) || invoice.currencyId;
    invoice.taxRate = body.taxRate ?? invoice.taxRate;
    invoice.note = body.note ?? invoice.note;
    invoice.subtotal = totals.subtotal;
    invoice.discountTotal = totals.discountTotal;
    invoice.taxAmount = totals.taxAmount;
    invoice.netAmount = totals.netAmount;
    invoice.items = body.items.map((it, idx) => ({
      id: it.id || nextSequence(db, 'invoiceItem'),
      productId: Number(it.productId),
      productUnitId: Number(it.productUnitId),
      unitId: Number(it.unitId),
      quantity: Number(it.quantity) || 0,
      price: Number(it.price) || 0,
      discount: Number(it.discount) || 0,
      total: totals.lineTotals[idx],
    }));
    recordAudit(db, 'InvoiceSales', 'UPDATE', `تعديل فاتورة مبيعات #${invoice.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice, db });
  });

  app.post('/api/sales-invoices/:id/post', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const userId = (req.body as { userId?: number })?.userId ?? null;
    try {
      const invoice = postSalesInvoice(db, id, userId);
      saveDb(db);
      return res.json({ invoice, db });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/sales-invoices/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'salesInvoice', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.salesInvoices.findIndex((i) => i.id === id);
    if (idx === -1) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
    const [removed] = db.salesInvoices.splice(idx, 1);
    recordAudit(db, 'InvoiceSales', 'DELETE', `حذف فاتورة مبيعات #${removed.no}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Sales Returns
  app.post('/api/sales-returns', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<SalesReturn>;
    if (!body.saleId) return res.status(400).json({ error: 'يجب اختيار فاتورة المبيعات المرجعية' });
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });
    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? 15);
    const id = nextSequence(db, 'salesReturn');
    const no = nextSequence(db, 'salesReturnNo');
    const ret: SalesReturn = {
      id,
      no,
      date: body.date || new Date().toISOString().slice(0, 10),
      saleId: Number(body.saleId),
      customerId: body.customerId ?? null,
      paymentType: body.paymentType || 'cash',
      warehouseId: Number(body.warehouseId) || db.warehouses[0]?.id || 1,
      currencyId: Number(body.currencyId) || db.currencies[0]?.id || 1,
      userId: body.userId ?? null,
      branchId: body.branchId ?? 1,
      taxRate: body.taxRate ?? 15,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxAmount: totals.taxAmount,
      netAmount: totals.netAmount,
      status: 'draft',
      note: body.note || '',
      items: body.items.map((it, idx) => ({
        id: nextSequence(db, 'invoiceItem'),
        productId: Number(it.productId),
        productUnitId: Number(it.productUnitId),
        unitId: Number(it.unitId),
        quantity: Number(it.quantity) || 0,
        price: Number(it.price) || 0,
        discount: Number(it.discount) || 0,
        total: totals.lineTotals[idx],
      })),
      createdAt: new Date().toISOString(),
    };
    db.salesReturns.unshift(ret);
    recordAudit(db, 'SalesReturn', 'CREATE', `إنشاء مردود مبيعات #${ret.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice: ret, db });
  });

  app.put('/api/sales-returns/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const ret = db.salesReturns.find((r) => r.id === id);
    if (!ret) return res.status(404).json({ error: 'مردود المبيعات غير موجود' });
    if (ret.status === 'posted') return res.status(400).json({ error: 'لا يمكن تعديل مردود مرحل' });
    const body = req.body as Partial<SalesReturn>;
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });
    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? ret.taxRate);
    ret.date = body.date ?? ret.date;
    ret.saleId = Number(body.saleId) || ret.saleId;
    ret.customerId = body.customerId ?? null;
    ret.paymentType = body.paymentType ?? ret.paymentType;
    ret.warehouseId = Number(body.warehouseId) || ret.warehouseId;
    ret.currencyId = Number(body.currencyId) || ret.currencyId;
    ret.note = body.note ?? ret.note;
    ret.subtotal = totals.subtotal;
    ret.discountTotal = totals.discountTotal;
    ret.taxAmount = totals.taxAmount;
    ret.netAmount = totals.netAmount;
    ret.items = body.items.map((it, idx) => ({
      id: it.id || nextSequence(db, 'invoiceItem'),
      productId: Number(it.productId),
      productUnitId: Number(it.productUnitId),
      unitId: Number(it.unitId),
      quantity: Number(it.quantity) || 0,
      price: Number(it.price) || 0,
      discount: Number(it.discount) || 0,
      total: totals.lineTotals[idx],
    }));
    recordAudit(db, 'SalesReturn', 'UPDATE', `تعديل مردود مبيعات #${ret.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice: ret, db });
  });

  app.post('/api/sales-returns/:id/post', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const userId = (req.body as { userId?: number })?.userId ?? null;
    try {
      const invoice = postSalesReturn(db, id, userId);
      saveDb(db);
      return res.json({ invoice, db });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/sales-returns/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'salesReturn', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.salesReturns.findIndex((r) => r.id === id);
    if (idx === -1) return res.status(404).json({ error: 'السجل غير موجود' });
    const [removed] = db.salesReturns.splice(idx, 1);
    recordAudit(db, 'SalesReturn', 'DELETE', `حذف مردود مبيعات #${removed.no}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Purchase Invoices
  app.post('/api/purchase-invoices', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<InvoicePurchase>;
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });
    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? 15);
    const id = nextSequence(db, 'purchaseInvoice');
    const no = nextSequence(db, 'purchaseInvoiceNo');
    const invoice: InvoicePurchase = {
      id,
      no,
      date: body.date || new Date().toISOString().slice(0, 10),
      paymentType: body.paymentType || 'cash',
      supplierId: body.supplierId ?? null,
      warehouseId: Number(body.warehouseId) || db.warehouses[0]?.id || 1,
      currencyId: Number(body.currencyId) || db.currencies[0]?.id || 1,
      userId: body.userId ?? null,
      branchId: body.branchId ?? 1,
      taxRate: body.taxRate ?? 15,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxAmount: totals.taxAmount,
      netAmount: totals.netAmount,
      status: 'draft',
      note: body.note || '',
      items: body.items.map((it, idx) => ({
        id: nextSequence(db, 'invoiceItem'),
        productId: Number(it.productId),
        productUnitId: Number(it.productUnitId),
        unitId: Number(it.unitId),
        quantity: Number(it.quantity) || 0,
        price: Number(it.price) || 0,
        discount: Number(it.discount) || 0,
        total: totals.lineTotals[idx],
      })),
      createdAt: new Date().toISOString(),
    };
    db.purchaseInvoices.unshift(invoice);
    recordAudit(db, 'InvoicePurchase', 'CREATE', `إنشاء فاتورة مشتريات #${invoice.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice, db });
  });

  app.put('/api/purchase-invoices/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const invoice = db.purchaseInvoices.find((i) => i.id === id);
    if (!invoice) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
    if (invoice.status === 'posted') return res.status(400).json({ error: 'لا يمكن تعديل فاتورة مرحلة' });
    const body = req.body as Partial<InvoicePurchase>;
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });
    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? invoice.taxRate);
    invoice.date = body.date ?? invoice.date;
    invoice.paymentType = body.paymentType ?? invoice.paymentType;
    invoice.supplierId = body.supplierId ?? null;
    invoice.warehouseId = Number(body.warehouseId) || invoice.warehouseId;
    invoice.currencyId = Number(body.currencyId) || invoice.currencyId;
    invoice.note = body.note ?? invoice.note;
    invoice.subtotal = totals.subtotal;
    invoice.discountTotal = totals.discountTotal;
    invoice.taxAmount = totals.taxAmount;
    invoice.netAmount = totals.netAmount;
    invoice.items = body.items.map((it, idx) => ({
      id: it.id || nextSequence(db, 'invoiceItem'),
      productId: Number(it.productId),
      productUnitId: Number(it.productUnitId),
      unitId: Number(it.unitId),
      quantity: Number(it.quantity) || 0,
      price: Number(it.price) || 0,
      discount: Number(it.discount) || 0,
      total: totals.lineTotals[idx],
    }));
    recordAudit(db, 'InvoicePurchase', 'UPDATE', `تعديل فاتورة مشتريات #${invoice.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice, db });
  });

  app.post('/api/purchase-invoices/:id/post', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const userId = (req.body as { userId?: number })?.userId ?? null;
    try {
      const invoice = postPurchaseInvoice(db, id, userId);
      saveDb(db);
      return res.json({ invoice, db });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/purchase-invoices/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'purchaseInvoice', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.purchaseInvoices.findIndex((i) => i.id === id);
    if (idx === -1) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
    const [removed] = db.purchaseInvoices.splice(idx, 1);
    recordAudit(db, 'InvoicePurchase', 'DELETE', `حذف فاتورة مشتريات #${removed.no}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Purchase Returns
  app.post('/api/purchase-returns', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<PurchaseReturn>;
    if (!body.purchaseId) return res.status(400).json({ error: 'يجب اختيار فاتورة المشتريات المرجعية' });
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });
    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? 15);
    const id = nextSequence(db, 'purchaseReturn');
    const no = nextSequence(db, 'purchaseReturnNo');
    const ret: PurchaseReturn = {
      id,
      no,
      date: body.date || new Date().toISOString().slice(0, 10),
      purchaseId: Number(body.purchaseId),
      supplierId: body.supplierId ?? null,
      paymentType: body.paymentType || 'cash',
      warehouseId: Number(body.warehouseId) || db.warehouses[0]?.id || 1,
      currencyId: Number(body.currencyId) || db.currencies[0]?.id || 1,
      userId: body.userId ?? null,
      branchId: body.branchId ?? 1,
      taxRate: body.taxRate ?? 15,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxAmount: totals.taxAmount,
      netAmount: totals.netAmount,
      status: 'draft',
      note: body.note || '',
      items: body.items.map((it, idx) => ({
        id: nextSequence(db, 'invoiceItem'),
        productId: Number(it.productId),
        productUnitId: Number(it.productUnitId),
        unitId: Number(it.unitId),
        quantity: Number(it.quantity) || 0,
        price: Number(it.price) || 0,
        discount: Number(it.discount) || 0,
        total: totals.lineTotals[idx],
      })),
      createdAt: new Date().toISOString(),
    };
    db.purchaseReturns.unshift(ret);
    recordAudit(db, 'PurchaseReturn', 'CREATE', `إنشاء مردود مشتريات #${ret.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice: ret, db });
  });

  app.put('/api/purchase-returns/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const ret = db.purchaseReturns.find((r) => r.id === id);
    if (!ret) return res.status(404).json({ error: 'مردود المشتريات غير موجود' });
    if (ret.status === 'posted') return res.status(400).json({ error: 'لا يمكن تعديل مردود مرحل' });
    const body = req.body as Partial<PurchaseReturn>;
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل' });
    const totals = calculateInvoiceTotals(body.items, body.taxRate ?? ret.taxRate);
    ret.date = body.date ?? ret.date;
    ret.purchaseId = Number(body.purchaseId) || ret.purchaseId;
    ret.supplierId = body.supplierId ?? null;
    ret.paymentType = body.paymentType ?? ret.paymentType;
    ret.warehouseId = Number(body.warehouseId) || ret.warehouseId;
    ret.currencyId = Number(body.currencyId) || ret.currencyId;
    ret.note = body.note ?? ret.note;
    ret.subtotal = totals.subtotal;
    ret.discountTotal = totals.discountTotal;
    ret.taxAmount = totals.taxAmount;
    ret.netAmount = totals.netAmount;
    ret.items = body.items.map((it, idx) => ({
      id: it.id || nextSequence(db, 'invoiceItem'),
      productId: Number(it.productId),
      productUnitId: Number(it.productUnitId),
      unitId: Number(it.unitId),
      quantity: Number(it.quantity) || 0,
      price: Number(it.price) || 0,
      discount: Number(it.discount) || 0,
      total: totals.lineTotals[idx],
    }));
    recordAudit(db, 'PurchaseReturn', 'UPDATE', `تعديل مردود مشتريات #${ret.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ invoice: ret, db });
  });

  app.post('/api/purchase-returns/:id/post', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const userId = (req.body as { userId?: number })?.userId ?? null;
    try {
      const invoice = postPurchaseReturn(db, id, userId);
      saveDb(db);
      return res.json({ invoice, db });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/purchase-returns/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'purchaseReturn', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.purchaseReturns.findIndex((r) => r.id === id);
    if (idx === -1) return res.status(404).json({ error: 'السجل غير موجود' });
    const [removed] = db.purchaseReturns.splice(idx, 1);
    recordAudit(db, 'PurchaseReturn', 'DELETE', `حذف مردود مشتريات #${removed.no}`, null, id);
    saveDb(db);
    return res.json({ db });
  });

  // Inventory Adjustments (الجرد المخزني)
  app.post('/api/inventory-adjustments', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<InventoryAdjustment>;
    if (!body.items?.length) return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل للجرد' });
    const id = nextSequence(db, 'inventoryAdjustment');
    const no = nextSequence(db, 'inventoryAdjustmentNo');
    const adj: InventoryAdjustment = {
      id,
      no,
      date: body.date || new Date().toISOString().slice(0, 10),
      userId: body.userId ?? null,
      warehouseId: Number(body.warehouseId) || db.warehouses[0]?.id || 1,
      branchId: body.branchId ?? 1,
      status: 'draft',
      note: body.note || '',
      items: body.items.map((it, idx) => ({
        id: idx + 1,
        productId: Number(it.productId),
        productUnitId: it.productUnitId ?? null,
        systemQtyBase: Number(it.systemQtyBase) || 0,
        actualQtyBase: Number(it.actualQtyBase) || 0,
        quantityDifference: Number(it.actualQtyBase || 0) - Number(it.systemQtyBase || 0),
        unitCostBase: Number(it.unitCostBase) || 0,
        valueDifference: (Number(it.actualQtyBase || 0) - Number(it.systemQtyBase || 0)) * (Number(it.unitCostBase) || 0),
        reason: it.reason || '',
      })),
      createdAt: new Date().toISOString(),
    };
    db.inventoryAdjustments.unshift(adj);
    recordAudit(db, 'InventoryAdjustment', 'CREATE', `إنشاء محضر جرد #${adj.no}`, body.userId ?? null, id);
    saveDb(db);
    return res.json({ adjustment: adj, db });
  });

  app.post('/api/inventory-adjustments/:id/post', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const userId = (req.body as { userId?: number })?.userId ?? null;
    try {
      const adjustment = postInventoryAdjustment(db, id, userId);
      saveDb(db);
      return res.json({ adjustment, db });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/inventory-adjustments/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'inventoryAdjustment', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.inventoryAdjustments.findIndex((a) => a.id === id);
    if (idx === -1) return res.status(404).json({ error: 'السجل غير موجود' });
    db.inventoryAdjustments.splice(idx, 1);
    saveDb(db);
    return res.json({ db });
  });

  // Accounts & Journal Entries
  app.post('/api/accounts', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Account> & { userId?: number };
    if (!body.code?.trim() || !body.name?.trim()) return res.status(400).json({ error: 'كود الحساب واسمه مطلوبان' });
    if (db.accounts.some((a) => a.code === body.code?.trim())) {
      return res.status(400).json({ error: 'كود الحساب مستخدم مسبقاً' });
    }
    const account: Account = {
      id: nextSequence(db, 'account'),
      code: body.code.trim(),
      name: body.name.trim(),
      nameEn: body.nameEn?.trim() || body.name.trim(),
      type: body.type || 'ASSET',
      normalBalance: body.normalBalance || 'DEBIT',
      isSystem: false,
      isActive: body.isActive ?? true,
      isLeaf: body.isLeaf ?? true,
      parentId: body.parentId ?? null,
      balance: 0,
    };
    db.accounts.push(account);
    recordAudit(db, 'Account', 'CREATE', `إضافة حساب: ${account.code} ${account.name}`, body.userId ?? null, account.id);
    saveDb(db);
    return res.json({ account, db });
  });

  app.delete('/api/accounts/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'account', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    const idx = db.accounts.findIndex((a) => a.id === id);
    if (idx === -1) return res.status(404).json({ error: 'الحساب غير موجود' });
    db.accounts.splice(idx, 1);
    saveDb(db);
    return res.json({ db });
  });

  app.post('/api/journal-entries', (req, res) => {
    const db = loadDb();
    const body = req.body as {
      date: string;
      description: string;
      branchId?: number | null;
      userId?: number | null;
      lines: Array<{ accountId: number; debit: number; credit: number; note?: string }>;
    };
    try {
      const entry = createBalancedJournalEntry(db, {
        date: body.date || new Date().toISOString().slice(0, 10),
        description: body.description || 'قيد يومية يدوي',
        sourceType: 'MANUAL',
        sourceId: null,
        branchId: body.branchId ?? 1,
        userId: body.userId ?? null,
        lines: body.lines,
      });
      recordAudit(db, 'JournalEntry', 'CREATE', `إضافة قيد يومية يدوي #${entry.no}`, body.userId ?? null, entry.id);
      saveDb(db);
      return res.json({ entry, db });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  // Settings: Users, Currencies, Branches, Warehouses
  app.post('/api/users', requireAdmin, (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<User> & { password?: string };
    if (!body.name?.trim() || !body.username?.trim() || !body.email?.trim()) {
      return res.status(400).json({ error: 'الاسم واسم المستخدم والبريد مطلوبة' });
    }
    const rawPassword = typeof body.password === 'string' ? body.password : '';
    if (rawPassword.length < 6) {
      return res.status(400).json({ error: 'كلمة المرور مطلوبة ويجب أن لا تقل عن 6 أحرف' });
    }
    const cleanUsername = body.username.trim();
    const cleanEmail = body.email.trim();
    if (
      db.users.some(
        (u) =>
          u.username.toLowerCase() === cleanUsername.toLowerCase() ||
          u.email.toLowerCase() === cleanEmail.toLowerCase(),
      )
    ) {
      return res.status(400).json({ error: 'اسم المستخدم أو البريد مسجل مسبقاً' });
    }
    const user: ServerUser = {
      id: nextSequence(db, 'user'),
      no: nextSequence(db, 'userNo'),
      username: cleanUsername,
      name: body.name.trim(),
      email: cleanEmail,
      passwordHash: hashPassword(rawPassword),
      hasPassword: true,
      role: body.role?.trim() || 'محاسب مالي',
      branchId: body.branchId ?? 1,
      avatarUrl: db.users[0]?.avatarUrl,
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    (db.users as ServerUser[]).unshift(user);
    const actorId = (req as AuthenticatedRequest).authUser?.id ?? null;
    recordAudit(db, 'User', 'CREATE', `إضافة مستخدم: ${user.username}`, actorId, user.id);
    saveDb(db);
    return res.json({ user: sanitizeUser(user), db });
  });

  app.put('/api/users/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const user = (db.users as ServerUser[]).find((u) => u.id === id);
    if (!user) return res.status(404).json({ error: 'المستخدم غير موجود' });
    const body = req.body as Partial<User> & { password?: string };
    user.name = body.name?.trim() || user.name;
    user.username = body.username?.trim() || user.username;
    user.email = body.email?.trim() || user.email;
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 6) {
        return res.status(400).json({ error: 'كلمة المرور يجب أن لا تقل عن 6 أحرف' });
      }
      user.passwordHash = hashPassword(body.password);
      user.hasPassword = true;
    }
    user.role = body.role?.trim() || user.role;
    user.branchId = body.branchId ?? user.branchId;
    user.isActive = body.isActive ?? user.isActive;
    const actorId = (req as AuthenticatedRequest).authUser?.id ?? null;
    recordAudit(db, 'User', 'UPDATE', `تعديل مستخدم: ${user.username}`, actorId, user.id);
    saveDb(db);
    return res.json({ user: sanitizeUser(user), db });
  });

  app.delete('/api/users/:id', requireAdmin, (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const actorId = (req as AuthenticatedRequest).authUser?.id ?? null;
    if (actorId === id) {
      return res.status(400).json({ error: 'لا يمكن حذف المستخدم المسجل حالياً' });
    }
    const check = canDeleteEntity(db, 'user', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    db.users = db.users.filter((u) => u.id !== id);
    recordAudit(db, 'User', 'DELETE', `حذف مستخدم #${id}`, actorId, id);
    saveDb(db);
    return res.json({ db });
  });

  app.post('/api/currencies', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Currency>;
    if (!body.name?.trim() || !body.code?.trim()) return res.status(400).json({ error: 'الاسم والرمز مطلوبان' });
    const currency: Currency = {
      id: nextSequence(db, 'currency'),
      no: nextSequence(db, 'currencyNo'),
      code: body.code.trim().toUpperCase(),
      name: body.name.trim(),
      symbol: body.symbol?.trim() || body.code.trim(),
      exchangeRate: Math.max(0.0001, Number(body.exchangeRate) || 1),
      decimal: Number(body.decimal) || 2,
      isDefault: Boolean(body.isDefault),
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    if (currency.isDefault) db.currencies.forEach((c) => { c.isDefault = false; });
    db.currencies.push(currency);
    saveDb(db);
    return res.json({ currency, db });
  });

  app.put('/api/currencies/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const currency = db.currencies.find((c) => c.id === id);
    if (!currency) return res.status(404).json({ error: 'العملة غير موجودة' });
    const body = req.body as Partial<Currency>;
    currency.name = body.name?.trim() || currency.name;
    currency.code = body.code?.trim().toUpperCase() || currency.code;
    currency.symbol = body.symbol?.trim() || currency.symbol;
    currency.exchangeRate = Math.max(0.0001, Number(body.exchangeRate ?? currency.exchangeRate));
    currency.isActive = body.isActive ?? currency.isActive;
    if (body.isDefault) {
      db.currencies.forEach((c) => { c.isDefault = false; });
      currency.isDefault = true;
    }
    saveDb(db);
    return res.json({ currency, db });
  });

  app.delete('/api/currencies/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'currency', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    db.currencies = db.currencies.filter((c) => c.id !== id);
    saveDb(db);
    return res.json({ db });
  });

  app.post('/api/branches', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Branch>;
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم الفرع مطلوب' });
    const branch: Branch = {
      id: nextSequence(db, 'branch'),
      no: nextSequence(db, 'branchNo'),
      name: body.name.trim(),
      address: body.address?.trim() || '',
      phone: body.phone?.trim() || '',
      managerName: body.managerName?.trim() || '',
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    db.branches.push(branch);
    saveDb(db);
    return res.json({ branch, db });
  });

  app.put('/api/branches/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const branch = db.branches.find((b) => b.id === id);
    if (!branch) return res.status(404).json({ error: 'الفرع غير موجود' });
    const body = req.body as Partial<Branch>;
    branch.name = body.name?.trim() || branch.name;
    branch.address = body.address ?? branch.address;
    branch.phone = body.phone ?? branch.phone;
    branch.managerName = body.managerName ?? branch.managerName;
    branch.isActive = body.isActive ?? branch.isActive;
    saveDb(db);
    return res.json({ branch, db });
  });

  app.delete('/api/branches/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'branch', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    db.branches = db.branches.filter((b) => b.id !== id);
    saveDb(db);
    return res.json({ db });
  });

  app.post('/api/warehouses', (req, res) => {
    const db = loadDb();
    const body = req.body as Partial<Warehouse>;
    if (!body.name?.trim()) return res.status(400).json({ error: 'اسم المستودع مطلوب' });
    const warehouse: Warehouse = {
      id: nextSequence(db, 'warehouse'),
      no: nextSequence(db, 'warehouseNo'),
      name: body.name.trim(),
      address: body.address?.trim() || '',
      phone: body.phone?.trim() || '',
      branchId: body.branchId ?? db.branches[0]?.id ?? null,
      isActive: body.isActive ?? true,
      createdAt: new Date().toISOString(),
    };
    db.warehouses.push(warehouse);
    saveDb(db);
    return res.json({ warehouse, db });
  });

  app.put('/api/warehouses/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const warehouse = db.warehouses.find((w) => w.id === id);
    if (!warehouse) return res.status(404).json({ error: 'المستودع غير موجود' });
    const body = req.body as Partial<Warehouse>;
    warehouse.name = body.name?.trim() || warehouse.name;
    warehouse.address = body.address ?? warehouse.address;
    warehouse.phone = body.phone ?? warehouse.phone;
    warehouse.branchId = body.branchId ?? warehouse.branchId;
    warehouse.isActive = body.isActive ?? warehouse.isActive;
    saveDb(db);
    return res.json({ warehouse, db });
  });

  app.delete('/api/warehouses/:id', (req, res) => {
    const db = loadDb();
    const id = Number(req.params.id);
    const check = canDeleteEntity(db, 'warehouse', id);
    if (!check.allowed) return res.status(400).json({ error: check.reason });
    db.warehouses = db.warehouses.filter((w) => w.id !== id);
    saveDb(db);
    return res.json({ db });
  });

  // Batch CSV Import (Products, Customers, Suppliers)
  app.post('/api/import/:entity', (req, res) => {
    const db = loadDb();
    const entity = req.params.entity;
    const { csvText, userId } = req.body as { csvText?: string; userId?: number };
    if (!csvText?.trim()) return res.status(400).json({ error: 'محتوى CSV فارغ' });

    try {
      const { rows } = parseCsvRows(csvText);
      let imported = 0;

      if (entity === 'customers') {
        for (const r of rows) {
          if (!r.name?.trim()) throw new Error('يوجد صف عميل بدون اسم');
          const opening = roundMoney(Number(r.openingBalance) || 0);
          db.customers.unshift({
            id: nextSequence(db, 'customer'),
            no: nextSequence(db, 'customerNo'),
            name: r.name.trim(),
            phone: r.phone || '',
            email: r.email || '',
            address: r.address || '',
            openingBalance: opening,
            balanceType: r.balanceType === 'credit' ? 'credit' : 'debit',
            currentBalance: r.balanceType === 'credit' ? -opening : opening,
            isActive: true,
            createdAt: new Date().toISOString(),
          });
          imported++;
        }
        recordAudit(db, 'Customer', 'IMPORT', `استيراد ${imported} عملاء عبر CSV`, userId ?? null);
      } else if (entity === 'suppliers') {
        for (const r of rows) {
          if (!r.name?.trim()) throw new Error('يوجد صف مورد بدون اسم');
          const opening = roundMoney(Number(r.openingBalance) || 0);
          db.suppliers.unshift({
            id: nextSequence(db, 'supplier'),
            no: nextSequence(db, 'supplierNo'),
            name: r.name.trim(),
            phone: r.phone || '',
            email: r.email || '',
            address: r.address || '',
            openingBalance: opening,
            balanceType: r.balanceType === 'debit' ? 'debit' : 'credit',
            currentBalance: r.balanceType === 'debit' ? -opening : opening,
            isActive: true,
            createdAt: new Date().toISOString(),
          });
          imported++;
        }
        recordAudit(db, 'Supplier', 'IMPORT', `استيراد ${imported} موردين عبر CSV`, userId ?? null);
      } else if (entity === 'products') {
        for (const r of rows) {
          if (!r.name?.trim()) throw new Error('يوجد صف منتج بدون اسم');
          const productId = nextSequence(db, 'product');
          const whId = db.warehouses[0]?.id || 1;
          db.products.unshift({
            id: productId,
            no: 1000 + productId,
            name: r.name.trim(),
            barcode: r.barcode || '',
            categoryId: db.categories[0]?.id || 1,
            defaultWarehouseId: whId,
            isStopped: false,
            notes: r.notes || '',
            createdAt: new Date().toISOString(),
          });
          db.productUnits.push({
            id: nextSequence(db, 'productUnit'),
            productId,
            unitId: db.units[0]?.id || 1,
            isBaseUnit: true,
            factor: 1,
            salePrice: roundMoney(Number(r.salePrice) || 0),
            purchasePrice: roundMoney(Number(r.purchasePrice) || 0),
            costPrice: roundMoney(Number(r.costPrice || r.purchasePrice) || 0),
          });
          db.productStocks.push({
            id: nextSequence(db, 'productStock'),
            productId,
            warehouseId: whId,
            quantity: Math.max(0, Number(r.quantity) || 0),
          });
          imported++;
        }
        recordAudit(db, 'Product', 'IMPORT', `استيراد ${imported} منتجات عبر CSV`, userId ?? null);
      } else {
        return res.status(400).json({ error: 'نوع الاستيراد غير مدعوم' });
      }

      saveDb(db);
      return res.json({ imported, db });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  // Catch unknown API routes before falling through to SPA index.html
  app.all('/api/*', (_req, res) => {
    return res.status(404).json({ error: 'نقطة النهاية غير موجودة' });
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Accounting ERP server listening on http://localhost:${PORT}`);
  });
}

startServer();
