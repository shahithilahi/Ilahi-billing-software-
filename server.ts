import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  businesses,
  businessSettings,
  businessUsers,
  categories,
  creditNotes,
  customers,
  expenseCategories,
  expenses,
  invoiceItems,
  invoices,
  payments,
  products,
  purchaseItems,
  purchases,
  quotations,
  roles,
  stockMovements,
  suppliers,
  users,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  calculateInvoiceTotals,
  deriveInvoiceStatus,
  EXPENSE_CATEGORIES,
  getStateCode,
  ROLE_DEFINITIONS,
  round2,
} from './src/utils/gst.ts';
import { createSampleWorkspace } from './src/data/sampleWorkspace.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// -----------------------------------------------------------------------------
// Numeric & Row Serialization Helpers
// -----------------------------------------------------------------------------
const n = (v: unknown): number => {
  const num = Number(v);
  return Number.isFinite(num) ? round2(num) : 0;
};

const safeStr = (v: unknown, max = 500): string => String(v ?? '').trim().slice(0, max);

const safeImageUrl = (v: string): string => {
  const s = v.trim();
  if (!s) return '';
  if (s.startsWith('data:image/png;base64,') || s.startsWith('data:image/jpeg;base64,') || s.startsWith('data:image/webp;base64,')) {
    return s.length <= 2_500_000 ? s : '';
  }
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return s;
  } catch {
    // ignore invalid URL
  }
  return '';
};

const sanitizeErr = (res: Response, label: string, err: unknown, status = 500) => {
  console.error(`[API] ${label}:`, err);
  res.status(status).json({ error: `${label}. Please try again.` });
};

async function ensureRolesExist() {
  for (const def of ROLE_DEFINITIONS) {
    await db
      .insert(roles)
      .values({
        name: def.name,
        description: def.description,
        permissions: def.permissions,
      })
      .onConflictDoNothing({ target: roles.name });
  }
  return db.select().from(roles);
}

async function getOrCreateUserContext(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email || '';
  const fullName = req.user!.name || email.split('@')[0] || 'Business Owner';
  const avatarUrl = req.user!.picture || '';

  const allRoles = await ensureRolesExist();
  const ownerRole = allRoles.find((r) => r.name === 'Business Owner') || allRoles[0];

  const [userRow] = await db
    .insert(users)
    .values({ uid, email, fullName, avatarUrl })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email, fullName, avatarUrl, updatedAt: new Date() },
    })
    .returning();

  // Fetch businesses owned by or shared with this user
  const owned = await db
    .select()
    .from(businesses)
    .where(eq(businesses.ownerUserId, userRow.id));

  const memberships = await db
    .select({
      businessId: businessUsers.businessId,
      roleName: businessUsers.roleName,
      status: businessUsers.status,
    })
    .from(businessUsers)
    .where(eq(businessUsers.userId, userRow.id));

  // Also link pending email invitations automatically
  if (email) {
    await db
      .update(businessUsers)
      .set({ userId: userRow.id, status: 'active' })
      .where(and(eq(businessUsers.invitedEmail, email.toLowerCase()), eq(businessUsers.status, 'invited')));
  }

  let activeBusinessId = userRow.activeBusinessId;
  const accessibleIds = new Set<number>([
    ...owned.map((b) => b.id),
    ...memberships.map((m) => m.businessId),
  ]);

  let accessibleBusinesses = owned.map((b) => ({ ...b, roleName: 'Business Owner' as const }));
  const sharedIds = memberships
    .filter((m) => !owned.some((o) => o.id === m.businessId))
    .map((m) => m.businessId);
  if (sharedIds.length > 0) {
    const sharedRows = await db.select().from(businesses).where(inArray(businesses.id, sharedIds));
    for (const row of sharedRows) {
      const m = memberships.find((x) => x.businessId === row.id);
      accessibleBusinesses.push({
        ...row,
        roleName: (m?.roleName || 'Billing Staff') as 'Business Owner',
      });
    }
  }

  // First-time user: provision a clean default business workspace with settings & expense categories
  if (accessibleBusinesses.length === 0) {
    const [biz] = await db
      .insert(businesses)
      .values({
        name: `${fullName.split(' ')[0]} Enterprises`,
        legalName: `${fullName.split(' ')[0]} Enterprises`,
        state: 'Maharashtra',
        stateCode: '27',
        email,
        ownerUserId: userRow.id,
        hasSampleData: false,
      })
      .returning();

    await db.insert(businessSettings).values({
      businessId: biz.id,
      invoicePrefix: 'ILH',
      nextInvoiceNumber: 1,
      quotationPrefix: 'QTN',
      nextQuotationNumber: 1,
      creditNotePrefix: 'CN',
      nextCreditNoteNumber: 1,
      purchasePrefix: 'PUR',
      nextPurchaseNumber: 1,
    });

    await db.insert(businessUsers).values({
      businessId: biz.id,
      userId: userRow.id,
      invitedEmail: email.toLowerCase(),
      displayName: fullName,
      roleId: ownerRole.id,
      roleName: 'Business Owner',
      status: 'active',
    });

    for (const catName of EXPENSE_CATEGORIES) {
      await db
        .insert(expenseCategories)
        .values({ businessId: biz.id, name: catName })
        .onConflictDoNothing();
    }

    await db.update(users).set({ activeBusinessId: biz.id }).where(eq(users.id, userRow.id));
    activeBusinessId = biz.id;
    accessibleIds.add(biz.id);
    accessibleBusinesses = [{ ...biz, roleName: 'Business Owner' }];
  }

  if (!activeBusinessId || !accessibleIds.has(activeBusinessId)) {
    activeBusinessId = accessibleBusinesses[0].id;
    await db.update(users).set({ activeBusinessId }).where(eq(users.id, userRow.id));
  }

  const activeBusiness = accessibleBusinesses.find((b) => b.id === activeBusinessId)!;
  return { user: userRow, businesses: accessibleBusinesses, activeBusiness, allRoles };
}

async function logAudit(
  businessId: number,
  userId: number,
  userEmail: string,
  action: string,
  entity: string,
  entityId: string,
  details: string,
) {
  try {
    await db.insert(auditLogs).values({
      businessId,
      userId,
      userEmail,
      action,
      entity,
      entityId,
      details,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

async function hydrateWorkspace(businessId: number, roleName: string) {
  const [bizRow] = await db.select().from(businesses).where(eq(businesses.id, businessId));
  let [settingsRow] = await db
    .select()
    .from(businessSettings)
    .where(eq(businessSettings.businessId, businessId));

  if (!settingsRow) {
    [settingsRow] = await db.insert(businessSettings).values({ businessId }).returning();
  }

  const [
    teamRows,
    catRows,
    custRows,
    suppRows,
    prodRows,
    invRows,
    payRows,
    purRows,
    expRows,
    stockRows,
    quotRows,
    cnRows,
    auditRows,
  ] = await Promise.all([
    db.select().from(businessUsers).where(eq(businessUsers.businessId, businessId)),
    db.select().from(categories).where(eq(categories.businessId, businessId)),
    db.select().from(customers).where(eq(customers.businessId, businessId)).orderBy(desc(customers.id)),
    db.select().from(suppliers).where(eq(suppliers.businessId, businessId)).orderBy(desc(suppliers.id)),
    db.select().from(products).where(eq(products.businessId, businessId)).orderBy(desc(products.id)),
    db.select().from(invoices).where(eq(invoices.businessId, businessId)).orderBy(desc(invoices.id)),
    db.select().from(payments).where(eq(payments.businessId, businessId)).orderBy(desc(payments.id)),
    db.select().from(purchases).where(eq(purchases.businessId, businessId)).orderBy(desc(purchases.id)),
    db.select().from(expenses).where(eq(expenses.businessId, businessId)).orderBy(desc(expenses.id)),
    db.select().from(stockMovements).where(eq(stockMovements.businessId, businessId)).orderBy(desc(stockMovements.id)),
    db.select().from(quotations).where(eq(quotations.businessId, businessId)).orderBy(desc(quotations.id)),
    db.select().from(creditNotes).where(eq(creditNotes.businessId, businessId)).orderBy(desc(creditNotes.id)),
    db.select().from(auditLogs).where(eq(auditLogs.businessId, businessId)).orderBy(desc(auditLogs.id)),
  ]);

  const invIds = invRows.map((i) => i.id);
  const invItemRows =
    invIds.length > 0
      ? await db.select().from(invoiceItems).where(inArray(invoiceItems.invoiceId, invIds))
      : [];

  const purIds = purRows.map((p) => p.id);
  const purItemRows =
    purIds.length > 0
      ? await db.select().from(purchaseItems).where(inArray(purchaseItems.purchaseId, purIds))
      : [];

  return {
    business: { ...bizRow, roleName },
    settings: {
      ...settingsRow,
      defaultTaxRate: n(settingsRow.defaultTaxRate),
    },
    team: teamRows.map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString(),
    })),
    categories: catRows,
    customers: custRows.map((c) => ({
      ...c,
      openingBalance: n(c.openingBalance),
      createdAt: c.createdAt.toISOString().slice(0, 10),
    })),
    suppliers: suppRows.map((s) => ({
      ...s,
      openingBalance: n(s.openingBalance),
      createdAt: s.createdAt.toISOString().slice(0, 10),
    })),
    products: prodRows.map((p) => ({
      ...p,
      purchasePrice: n(p.purchasePrice),
      sellingPrice: n(p.sellingPrice),
      gstRate: n(p.gstRate),
      openingStock: n(p.openingStock),
      currentStock: n(p.currentStock),
      minStockLevel: n(p.minStockLevel),
      createdAt: p.createdAt.toISOString().slice(0, 10),
    })),
    invoices: invRows.map((inv) => ({
      ...inv,
      subtotal: n(inv.subtotal),
      discountTotal: n(inv.discountTotal),
      taxableAmount: n(inv.taxableAmount),
      cgstTotal: n(inv.cgstTotal),
      sgstTotal: n(inv.sgstTotal),
      igstTotal: n(inv.igstTotal),
      gstTotal: n(inv.gstTotal),
      shippingCharges: n(inv.shippingCharges),
      additionalCharges: n(inv.additionalCharges),
      roundOff: n(inv.roundOff),
      grandTotal: n(inv.grandTotal),
      amountPaid: n(inv.amountPaid),
      balanceDue: n(inv.balanceDue),
      items: invItemRows
        .filter((it) => it.invoiceId === inv.id)
        .map((it) => ({
          id: it.id,
          productId: it.productId,
          name: it.name,
          description: it.description,
          hsnCode: it.hsnCode,
          itemType: it.itemType as 'product' | 'service',
          quantity: n(it.quantity),
          unit: it.unit,
          unitPrice: n(it.unitPrice),
          discountPercent: n(it.discountPercent),
          discountAmount: n(it.discountAmount),
          gstRate: n(it.gstRate),
          taxableAmount: n(it.taxableAmount),
          cgstAmount: n(it.cgstAmount),
          sgstAmount: n(it.sgstAmount),
          igstAmount: n(it.igstAmount),
          gstAmount: n(it.gstAmount),
          lineTotal: n(it.lineTotal),
        })),
      createdAt: inv.createdAt.toISOString().slice(0, 10),
    })),
    payments: payRows.map((p) => ({
      ...p,
      amount: n(p.amount),
      createdAt: p.createdAt.toISOString().slice(0, 10),
    })),
    purchases: purRows.map((p) => ({
      ...p,
      subtotal: n(p.subtotal),
      gstTotal: n(p.gstTotal),
      grandTotal: n(p.grandTotal),
      amountPaid: n(p.amountPaid),
      balanceDue: n(p.balanceDue),
      items: purItemRows
        .filter((it) => it.purchaseId === p.id)
        .map((it) => ({
          id: it.id,
          productId: it.productId,
          name: it.name,
          hsnCode: it.hsnCode,
          quantity: n(it.quantity),
          unit: it.unit,
          unitPrice: n(it.unitPrice),
          gstRate: n(it.gstRate),
          gstAmount: n(it.gstAmount),
          lineTotal: n(it.lineTotal),
        })),
      createdAt: p.createdAt.toISOString().slice(0, 10),
    })),
    expenses: expRows.map((e) => ({
      ...e,
      amount: n(e.amount),
      createdAt: e.createdAt.toISOString().slice(0, 10),
    })),
    stockMovements: stockRows.map((m) => ({
      ...m,
      quantityChange: n(m.quantityChange),
      balanceAfter: n(m.balanceAfter),
      createdAt: m.createdAt.toISOString().slice(0, 10),
    })),
    quotations: quotRows.map((q) => ({
      ...q,
      taxableAmount: n(q.taxableAmount),
      gstTotal: n(q.gstTotal),
      grandTotal: n(q.grandTotal),
      createdAt: q.createdAt.toISOString().slice(0, 10),
    })),
    creditNotes: cnRows.map((c) => ({
      ...c,
      amount: n(c.amount),
      gstAmount: n(c.gstAmount),
      totalAmount: n(c.totalAmount),
      createdAt: c.createdAt.toISOString().slice(0, 10),
    })),
    auditLogs: auditRows.slice(0, 100).map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString().slice(0, 10),
    })),
  };
}

// -----------------------------------------------------------------------------
// Validation Schemas
// -----------------------------------------------------------------------------
const lineItemSchema = z.object({
  productId: z.number().int().positive().nullable().optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(400).optional().default(''),
  hsnCode: z.string().max(20).optional().default(''),
  itemType: z.enum(['product', 'service']).optional().default('product'),
  quantity: z.number().positive(),
  unit: z.string().max(20).optional().default('PCS'),
  unitPrice: z.number().min(0),
  discountPercent: z.number().min(0).max(100).optional().default(0),
  gstRate: z.number().min(0).max(100),
});

const invoicePayloadSchema = z.object({
  customerId: z.number().int().positive().nullable().optional(),
  invoiceNumber: z.string().max(50).optional(),
  invoiceType: z.string().max(30).optional().default('gst_tax'),
  invoiceDate: z.string().min(8).max(20),
  dueDate: z.string().min(8).max(20),
  customerName: z.string().min(1).max(200),
  customerMobile: z.string().max(30).optional().default(''),
  customerEmail: z.string().max(150).optional().default(''),
  customerAddress: z.string().max(500).optional().default(''),
  customerGstin: z.string().max(20).optional().default(''),
  customerState: z.string().min(1).max(80),
  shippingCharges: z.number().min(0).optional().default(0),
  additionalCharges: z.number().min(0).optional().default(0),
  status: z.enum(['Draft', 'Unpaid', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled']).optional().default('Unpaid'),
  notes: z.string().max(1000).optional().default(''),
  terms: z.string().max(2000).optional().default(''),
  items: z.array(lineItemSchema).min(1),
});

// -----------------------------------------------------------------------------
// API Routes (All strictly protected by Firebase Auth token verification)
// -----------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'ILAHI Billings Software' });
});

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    res.json({
      user: ctx.user,
      businesses: ctx.businesses,
      activeBusiness: ctx.activeBusiness,
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to load profile', err);
  }
});

app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const workspace = await hydrateWorkspace(
      ctx.activeBusiness.id,
      ctx.activeBusiness.roleName || 'Business Owner',
    );
    res.json({
      user: ctx.user,
      businesses: ctx.businesses,
      workspace,
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to load workspace', err);
  }
});

app.post('/api/businesses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const name = safeStr(req.body?.name, 160);
    const state = safeStr(req.body?.state, 80) || 'Maharashtra';
    if (!name) {
      res.status(400).json({ error: 'Business name is required.' });
      return;
    }
    const ownerRole = ctx.allRoles.find((r) => r.name === 'Business Owner') || ctx.allRoles[0];
    const [biz] = await db
      .insert(businesses)
      .values({
        name,
        legalName: safeStr(req.body?.legalName, 160) || name,
        gstin: safeStr(req.body?.gstin, 20).toUpperCase(),
        state,
        stateCode: getStateCode(state) || '27',
        phone: safeStr(req.body?.phone, 30),
        email: safeStr(req.body?.email, 150) || ctx.user.email,
        address: safeStr(req.body?.address, 400),
        city: safeStr(req.body?.city, 80),
        pincode: safeStr(req.body?.pincode, 12),
        ownerUserId: ctx.user.id,
      })
      .returning();

    await db.insert(businessSettings).values({ businessId: biz.id });
    await db.insert(businessUsers).values({
      businessId: biz.id,
      userId: ctx.user.id,
      invitedEmail: ctx.user.email.toLowerCase(),
      displayName: ctx.user.fullName,
      roleId: ownerRole.id,
      roleName: 'Business Owner',
      status: 'active',
    });
    for (const catName of EXPENSE_CATEGORIES) {
      await db.insert(expenseCategories).values({ businessId: biz.id, name: catName }).onConflictDoNothing();
    }
    await db.update(users).set({ activeBusinessId: biz.id }).where(eq(users.id, ctx.user.id));
    await logAudit(biz.id, ctx.user.id, ctx.user.email, 'CREATE', 'Business', String(biz.id), `Created business ${name}`);
    const workspace = await hydrateWorkspace(biz.id, 'Business Owner');
    res.status(201).json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to create business', err);
  }
});

app.post('/api/businesses/switch', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const businessId = Number(req.body?.businessId);
    const match = ctx.businesses.find((b) => b.id === businessId);
    if (!match) {
      res.status(403).json({ error: 'You do not have access to this business.' });
      return;
    }
    await db.update(users).set({ activeBusinessId: businessId }).where(eq(users.id, ctx.user.id));
    const workspace = await hydrateWorkspace(businessId, match.roleName || 'Billing Staff');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to switch business', err);
  }
});

app.put('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const bizId = ctx.activeBusiness.id;
    const b = req.body?.business || {};
    const s = req.body?.settings || {};

    if (b.name !== undefined) {
      const state = safeStr(b.state || ctx.activeBusiness.state, 80);
      await db
        .update(businesses)
        .set({
          name: safeStr(b.name, 160) || ctx.activeBusiness.name,
          legalName: safeStr(b.legalName, 160),
          gstin: safeStr(b.gstin, 20).toUpperCase(),
          state,
          stateCode: getStateCode(state) || '27',
          phone: safeStr(b.phone, 30),
          email: safeStr(b.email, 150),
          address: safeStr(b.address, 400),
          city: safeStr(b.city, 80),
          pincode: safeStr(b.pincode, 12),
          logoUrl: b.logoUrl !== undefined ? safeImageUrl(String(b.logoUrl)) : ctx.activeBusiness.logoUrl,
          updatedAt: new Date(),
        })
        .where(eq(businesses.id, bizId));
    }

    if (Object.keys(s).length > 0) {
      await db
        .update(businessSettings)
        .set({
          bankName: safeStr(s.bankName, 120),
          bankAccount: safeStr(s.bankAccount, 40),
          ifsc: safeStr(s.ifsc, 20).toUpperCase(),
          upiId: safeStr(s.upiId, 100),
          invoicePrefix: safeStr(s.invoicePrefix, 15).toUpperCase() || 'ILH',
          nextInvoiceNumber: Math.max(1, Number(s.nextInvoiceNumber) || 1),
          quotationPrefix: safeStr(s.quotationPrefix, 15).toUpperCase() || 'QTN',
          nextQuotationNumber: Math.max(1, Number(s.nextQuotationNumber) || 1),
          creditNotePrefix: safeStr(s.creditNotePrefix, 15).toUpperCase() || 'CN',
          nextCreditNoteNumber: Math.max(1, Number(s.nextCreditNoteNumber) || 1),
          purchasePrefix: safeStr(s.purchasePrefix, 15).toUpperCase() || 'PUR',
          nextPurchaseNumber: Math.max(1, Number(s.nextPurchaseNumber) || 1),
          defaultTaxRate: String(round2(Number(s.defaultTaxRate) || 18)),
          currency: safeStr(s.currency, 8) || 'INR',
          currencySymbol: safeStr(s.currencySymbol, 4) || '₹',
          financialYear: safeStr(s.financialYear, 12) || '2026-27',
          invoiceFooter: safeStr(s.invoiceFooter, 500),
          termsAndConditions: safeStr(s.termsAndConditions, 2000),
          signatureName: safeStr(s.signatureName, 120) || 'Authorised Signatory',
          defaultTemplate: safeStr(s.defaultTemplate, 30) || 'gst_tax',
          updatedAt: new Date(),
        })
        .where(eq(businessSettings.businessId, bizId));
    }

    await logAudit(bizId, ctx.user.id, ctx.user.email, 'UPDATE', 'Settings', String(bizId), 'Updated business & billing settings');
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to update settings', err);
  }
});

// Team / RBAC
app.post('/api/team', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    if (!['Super Admin', 'Business Owner', 'Manager'].includes(ctx.activeBusiness.roleName || '')) {
      res.status(403).json({ error: 'Insufficient role permissions to invite team members.' });
      return;
    }
    const email = safeStr(req.body?.email, 150).toLowerCase();
    const displayName = safeStr(req.body?.displayName, 120) || email.split('@')[0];
    const roleName = safeStr(req.body?.roleName, 40);
    const matchedRole = ctx.allRoles.find((r) => r.name === roleName);
    if (!email || !matchedRole) {
      res.status(400).json({ error: 'Valid email and role are required.' });
      return;
    }
    const [existingUser] = await db.select().from(users).where(eq(users.email, email));
    const [row] = await db
      .insert(businessUsers)
      .values({
        businessId: ctx.activeBusiness.id,
        userId: existingUser?.id || null,
        invitedEmail: email,
        displayName,
        roleId: matchedRole.id,
        roleName: matchedRole.name,
        status: existingUser ? 'active' : 'invited',
      })
      .returning();
    await logAudit(ctx.activeBusiness.id, ctx.user.id, ctx.user.email, 'INVITE', 'Team', String(row.id), `Invited ${email} as ${matchedRole.name}`);
    res.status(201).json({ member: { ...row, createdAt: row.createdAt.toISOString() } });
  } catch (err) {
    sanitizeErr(res, 'Failed to add team member', err);
  }
});

app.delete('/api/team/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    await db
      .delete(businessUsers)
      .where(and(eq(businessUsers.id, id), eq(businessUsers.businessId, ctx.activeBusiness.id)));
    res.json({ ok: true });
  } catch (err) {
    sanitizeErr(res, 'Failed to remove team member', err);
  }
});

// Customers CRUD
app.post('/api/customers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const name = safeStr(req.body?.name, 200);
    if (!name) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }
    const [row] = await db
      .insert(customers)
      .values({
        businessId: ctx.activeBusiness.id,
        name,
        mobile: safeStr(req.body?.mobile, 30),
        email: safeStr(req.body?.email, 150),
        billingAddress: safeStr(req.body?.billingAddress, 500),
        shippingAddress: safeStr(req.body?.shippingAddress, 500) || safeStr(req.body?.billingAddress, 500),
        gstin: safeStr(req.body?.gstin, 20).toUpperCase(),
        state: safeStr(req.body?.state, 80) || ctx.activeBusiness.state,
        customerType: safeStr(req.body?.customerType, 30) || 'Business',
        openingBalance: String(round2(Number(req.body?.openingBalance) || 0)),
      })
      .returning();
    await logAudit(ctx.activeBusiness.id, ctx.user.id, ctx.user.email, 'CREATE', 'Customer', String(row.id), `Added customer ${name}`);
    res.status(201).json({
      customer: { ...row, openingBalance: n(row.openingBalance), createdAt: row.createdAt.toISOString().slice(0, 10) },
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to save customer', err);
  }
});

app.put('/api/customers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    const [row] = await db
      .update(customers)
      .set({
        name: safeStr(req.body?.name, 200),
        mobile: safeStr(req.body?.mobile, 30),
        email: safeStr(req.body?.email, 150),
        billingAddress: safeStr(req.body?.billingAddress, 500),
        shippingAddress: safeStr(req.body?.shippingAddress, 500),
        gstin: safeStr(req.body?.gstin, 20).toUpperCase(),
        state: safeStr(req.body?.state, 80) || ctx.activeBusiness.state,
        customerType: safeStr(req.body?.customerType, 30) || 'Business',
        openingBalance: String(round2(Number(req.body?.openingBalance) || 0)),
        updatedAt: new Date(),
      })
      .where(and(eq(customers.id, id), eq(customers.businessId, ctx.activeBusiness.id)))
      .returning();
    if (!row) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    res.json({
      customer: { ...row, openingBalance: n(row.openingBalance), createdAt: row.createdAt.toISOString().slice(0, 10) },
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to update customer', err);
  }
});

app.delete('/api/customers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    await db.delete(customers).where(and(eq(customers.id, id), eq(customers.businessId, ctx.activeBusiness.id)));
    res.json({ ok: true });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete customer', err);
  }
});

// Suppliers CRUD
app.post('/api/suppliers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const name = safeStr(req.body?.name, 200);
    if (!name) {
      res.status(400).json({ error: 'Supplier name is required.' });
      return;
    }
    const [row] = await db
      .insert(suppliers)
      .values({
        businessId: ctx.activeBusiness.id,
        name,
        contactPerson: safeStr(req.body?.contactPerson, 120),
        mobile: safeStr(req.body?.mobile, 30),
        email: safeStr(req.body?.email, 150),
        address: safeStr(req.body?.address, 500),
        gstin: safeStr(req.body?.gstin, 20).toUpperCase(),
        state: safeStr(req.body?.state, 80) || ctx.activeBusiness.state,
        openingBalance: String(round2(Number(req.body?.openingBalance) || 0)),
      })
      .returning();
    res.status(201).json({
      supplier: { ...row, openingBalance: n(row.openingBalance), createdAt: row.createdAt.toISOString().slice(0, 10) },
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to create supplier', err);
  }
});

app.put('/api/suppliers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    const [row] = await db
      .update(suppliers)
      .set({
        name: safeStr(req.body?.name, 200),
        contactPerson: safeStr(req.body?.contactPerson, 120),
        mobile: safeStr(req.body?.mobile, 30),
        email: safeStr(req.body?.email, 150),
        address: safeStr(req.body?.address, 500),
        gstin: safeStr(req.body?.gstin, 20).toUpperCase(),
        state: safeStr(req.body?.state, 80) || ctx.activeBusiness.state,
        openingBalance: String(round2(Number(req.body?.openingBalance) || 0)),
        updatedAt: new Date(),
      })
      .where(and(eq(suppliers.id, id), eq(suppliers.businessId, ctx.activeBusiness.id)))
      .returning();
    if (!row) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    res.json({
      supplier: { ...row, openingBalance: n(row.openingBalance), createdAt: row.createdAt.toISOString().slice(0, 10) },
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to update supplier', err);
  }
});

app.delete('/api/suppliers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    await db
      .delete(suppliers)
      .where(and(eq(suppliers.id, Number(req.params.id)), eq(suppliers.businessId, ctx.activeBusiness.id)));
    res.json({ ok: true });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete supplier', err);
  }
});

// Categories
app.post('/api/categories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const name = safeStr(req.body?.name, 100);
    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const [row] = await db
      .insert(categories)
      .values({
        businessId: ctx.activeBusiness.id,
        name,
        description: safeStr(req.body?.description, 250),
      })
      .onConflictDoNothing()
      .returning();
    res.status(201).json({ category: row });
  } catch (err) {
    sanitizeErr(res, 'Failed to add category', err);
  }
});

// Products & Stock Management
app.post('/api/products', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const name = safeStr(req.body?.name, 200);
    if (!name) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    const openingStock = round2(Number(req.body?.openingStock) || 0);
    const currentStock = req.body?.currentStock !== undefined ? round2(Number(req.body?.currentStock) || 0) : openingStock;
    const categoryName = safeStr(req.body?.categoryName, 100) || 'General';

    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(products)
        .values({
          businessId: ctx.activeBusiness.id,
          name,
          productCode: safeStr(req.body?.productCode, 40),
          sku: safeStr(req.body?.sku, 60),
          barcode: safeStr(req.body?.barcode, 80),
          categoryName,
          hsnCode: safeStr(req.body?.hsnCode, 20),
          itemType: req.body?.itemType === 'service' ? 'service' : 'product',
          description: safeStr(req.body?.description, 500),
          purchasePrice: String(round2(Math.max(0, Number(req.body?.purchasePrice) || 0))),
          sellingPrice: String(round2(Math.max(0, Number(req.body?.sellingPrice) || 0))),
          gstRate: String(round2(Math.max(0, Number(req.body?.gstRate) || 0))),
          unit: safeStr(req.body?.unit, 20) || 'PCS',
          openingStock: String(openingStock),
          currentStock: String(currentStock),
          minStockLevel: String(round2(Math.max(0, Number(req.body?.minStockLevel) || 5))),
        })
        .returning();

      if (row.itemType === 'product' && currentStock !== 0) {
        await tx.insert(stockMovements).values({
          businessId: ctx.activeBusiness.id,
          productId: row.id,
          productName: row.name,
          movementType: 'opening',
          quantityChange: String(currentStock),
          balanceAfter: String(currentStock),
          referenceType: 'manual',
          note: 'Opening stock',
        });
      }
      return row;
    });

    await logAudit(ctx.activeBusiness.id, ctx.user.id, ctx.user.email, 'CREATE', 'Product', String(result.id), `Added product ${name}`);
    res.status(201).json({
      product: {
        ...result,
        purchasePrice: n(result.purchasePrice),
        sellingPrice: n(result.sellingPrice),
        gstRate: n(result.gstRate),
        openingStock: n(result.openingStock),
        currentStock: n(result.currentStock),
        minStockLevel: n(result.minStockLevel),
        createdAt: result.createdAt.toISOString().slice(0, 10),
      },
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to create product', err);
  }
});

app.put('/api/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    const [row] = await db
      .update(products)
      .set({
        name: safeStr(req.body?.name, 200),
        productCode: safeStr(req.body?.productCode, 40),
        sku: safeStr(req.body?.sku, 60),
        barcode: safeStr(req.body?.barcode, 80),
        categoryName: safeStr(req.body?.categoryName, 100) || 'General',
        hsnCode: safeStr(req.body?.hsnCode, 20),
        itemType: req.body?.itemType === 'service' ? 'service' : 'product',
        description: safeStr(req.body?.description, 500),
        purchasePrice: String(round2(Math.max(0, Number(req.body?.purchasePrice) || 0))),
        sellingPrice: String(round2(Math.max(0, Number(req.body?.sellingPrice) || 0))),
        gstRate: String(round2(Math.max(0, Number(req.body?.gstRate) || 0))),
        unit: safeStr(req.body?.unit, 20) || 'PCS',
        minStockLevel: String(round2(Math.max(0, Number(req.body?.minStockLevel) || 5))),
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), eq(products.businessId, ctx.activeBusiness.id)))
      .returning();
    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({
      product: {
        ...row,
        purchasePrice: n(row.purchasePrice),
        sellingPrice: n(row.sellingPrice),
        gstRate: n(row.gstRate),
        openingStock: n(row.openingStock),
        currentStock: n(row.currentStock),
        minStockLevel: n(row.minStockLevel),
        createdAt: row.createdAt.toISOString().slice(0, 10),
      },
    });
  } catch (err) {
    sanitizeErr(res, 'Failed to update product', err);
  }
});

app.post('/api/products/:id/adjust-stock', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    const qtyChange = round2(Number(req.body?.quantityChange) || 0);
    const movementType = safeStr(req.body?.movementType, 30) || 'adjustment';
    const note = safeStr(req.body?.note, 300) || 'Manual stock adjustment';
    if (qtyChange === 0) {
      res.status(400).json({ error: 'Quantity adjustment cannot be zero.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [prod] = await tx
        .select()
        .from(products)
        .where(and(eq(products.id, id), eq(products.businessId, ctx.activeBusiness.id)));
      if (!prod) return null;

      const newBalance = round2(n(prod.currentStock) + qtyChange);
      const [saved] = await tx
        .update(products)
        .set({ currentStock: String(newBalance), updatedAt: new Date() })
        .where(eq(products.id, prod.id))
        .returning();

      await tx.insert(stockMovements).values({
        businessId: ctx.activeBusiness.id,
        productId: prod.id,
        productName: prod.name,
        movementType,
        quantityChange: String(qtyChange),
        balanceAfter: String(newBalance),
        referenceType: 'adjustment',
        note,
      });

      return saved;
    });

    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ currentStock: n(updated.currentStock) });
  } catch (err) {
    sanitizeErr(res, 'Failed to adjust stock', err);
  }
});

app.post('/api/products/bulk-import', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const rows = Array.isArray(req.body?.products) ? req.body.products.slice(0, 500) : [];
    let count = 0;
    for (const r of rows) {
      const name = safeStr(r?.name, 200);
      if (!name) continue;
      const stock = round2(Math.max(0, Number(r?.openingStock ?? r?.currentStock) || 0));
      await db.insert(products).values({
        businessId: ctx.activeBusiness.id,
        name,
        sku: safeStr(r?.sku, 60),
        barcode: safeStr(r?.barcode, 80),
        categoryName: safeStr(r?.categoryName, 100) || 'General',
        hsnCode: safeStr(r?.hsnCode, 20),
        itemType: r?.itemType === 'service' ? 'service' : 'product',
        purchasePrice: String(round2(Math.max(0, Number(r?.purchasePrice) || 0))),
        sellingPrice: String(round2(Math.max(0, Number(r?.sellingPrice) || 0))),
        gstRate: String(round2(Math.max(0, Number(r?.gstRate) || 18))),
        unit: safeStr(r?.unit, 20) || 'PCS',
        openingStock: String(stock),
        currentStock: String(stock),
        minStockLevel: String(round2(Math.max(0, Number(r?.minStockLevel) || 5))),
      });
      count += 1;
    }
    res.json({ imported: count });
  } catch (err) {
    sanitizeErr(res, 'Failed to import products', err);
  }
});

app.delete('/api/products/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    await db
      .delete(products)
      .where(and(eq(products.id, Number(req.params.id)), eq(products.businessId, ctx.activeBusiness.id)));
    res.json({ ok: true });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete product', err);
  }
});

// Invoices CRUD (server-recalculated GST + atomic stock deduction)
app.post('/api/invoices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const parsed = invoicePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invoice payload.', details: parsed.error.flatten() });
      return;
    }
    const data = parsed.data;
    const bizId = ctx.activeBusiness.id;
    const businessState = ctx.activeBusiness.state;

    const calc = calculateInvoiceTotals(
      data.items.map((it) => ({
        productId: it.productId ?? null,
        name: it.name,
        description: it.description,
        hsnCode: it.hsnCode,
        itemType: it.itemType,
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitPrice,
        discountPercent: it.discountPercent,
        gstRate: it.gstRate,
      })),
      businessState,
      data.customerState,
      data.shippingCharges,
      data.additionalCharges,
      true,
    );

    const created = await db.transaction(async (tx) => {
      const [settingsRow] = await tx
        .select()
        .from(businessSettings)
        .where(eq(businessSettings.businessId, bizId));
      const prefix = settingsRow?.invoicePrefix || 'ILH';
      const nextNum = settingsRow?.nextInvoiceNumber || 1;
      const invoiceNumber =
        data.invoiceNumber?.trim() || `${prefix}-${String(nextNum).padStart(3, '0')}`;

      const initialStatus = deriveInvoiceStatus(
        calc.grandTotal,
        0,
        data.dueDate,
        data.status === 'Draft' ? 'Draft' : data.status === 'Cancelled' ? 'Cancelled' : 'Unpaid',
      );
      const shouldDeduct = initialStatus !== 'Draft' && initialStatus !== 'Cancelled';

      const [inv] = await tx
        .insert(invoices)
        .values({
          businessId: bizId,
          customerId: data.customerId ?? null,
          invoiceNumber,
          invoiceType: data.invoiceType,
          invoiceDate: data.invoiceDate,
          dueDate: data.dueDate,
          customerName: data.customerName,
          customerMobile: data.customerMobile,
          customerEmail: data.customerEmail,
          customerAddress: data.customerAddress,
          customerGstin: data.customerGstin.toUpperCase(),
          customerState: data.customerState,
          businessState,
          isInterState: calc.isInterState,
          subtotal: String(calc.subtotal),
          discountTotal: String(calc.discountTotal),
          taxableAmount: String(calc.taxableAmount),
          cgstTotal: String(calc.cgstTotal),
          sgstTotal: String(calc.sgstTotal),
          igstTotal: String(calc.igstTotal),
          gstTotal: String(calc.gstTotal),
          shippingCharges: String(calc.shippingCharges),
          additionalCharges: String(calc.additionalCharges),
          roundOff: String(calc.roundOff),
          grandTotal: String(calc.grandTotal),
          amountPaid: '0.00',
          balanceDue: String(calc.grandTotal),
          amountInWords: calc.amountInWords,
          status: initialStatus,
          notes: data.notes,
          terms: data.terms || settingsRow?.termsAndConditions || '',
          stockDeducted: shouldDeduct,
          createdByUserId: ctx.user.id,
        })
        .returning();

      for (const item of calc.items) {
        await tx.insert(invoiceItems).values({
          invoiceId: inv.id,
          productId: item.productId,
          name: item.name,
          description: item.description,
          hsnCode: item.hsnCode,
          itemType: item.itemType,
          quantity: String(item.quantity),
          unit: item.unit,
          unitPrice: String(item.unitPrice),
          discountPercent: String(item.discountPercent),
          discountAmount: String(item.discountAmount),
          gstRate: String(item.gstRate),
          taxableAmount: String(item.taxableAmount),
          cgstAmount: String(item.cgstAmount),
          sgstAmount: String(item.sgstAmount),
          igstAmount: String(item.igstAmount),
          gstAmount: String(item.gstAmount),
          lineTotal: String(item.lineTotal),
        });

        if (shouldDeduct && item.productId && item.itemType === 'product') {
          const [prod] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, item.productId), eq(products.businessId, bizId)));
          if (prod) {
            const newStock = round2(n(prod.currentStock) - item.quantity);
            await tx
              .update(products)
              .set({ currentStock: String(newStock), updatedAt: new Date() })
              .where(eq(products.id, prod.id));
            await tx.insert(stockMovements).values({
              businessId: bizId,
              productId: prod.id,
              productName: prod.name,
              movementType: 'sale',
              quantityChange: String(-item.quantity),
              balanceAfter: String(newStock),
              referenceType: 'invoice',
              referenceId: inv.id,
              note: `Sold via ${invoiceNumber}`,
            });
          }
        }
      }

      if (!data.invoiceNumber?.trim() && settingsRow) {
        await tx
          .update(businessSettings)
          .set({ nextInvoiceNumber: nextNum + 1 })
          .where(eq(businessSettings.id, settingsRow.id));
      }

      return inv;
    });

    await logAudit(
      bizId,
      ctx.user.id,
      ctx.user.email,
      'CREATE',
      'Invoice',
      created.invoiceNumber,
      `Created invoice ${created.invoiceNumber} for ₹${calc.grandTotal}`,
    );
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.status(201).json({ invoiceId: created.id, workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to create invoice', err);
  }
});

app.put('/api/invoices/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    const bizId = ctx.activeBusiness.id;
    const parsed = invoicePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invoice payload.' });
      return;
    }
    const data = parsed.data;

    const calc = calculateInvoiceTotals(
      data.items.map((it) => ({
        productId: it.productId ?? null,
        name: it.name,
        description: it.description,
        hsnCode: it.hsnCode,
        itemType: it.itemType,
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitPrice,
        discountPercent: it.discountPercent,
        gstRate: it.gstRate,
      })),
      ctx.activeBusiness.state,
      data.customerState,
      data.shippingCharges,
      data.additionalCharges,
      true,
    );

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, id), eq(invoices.businessId, bizId)));
      if (!existing) return null;

      // Reverse previous stock deductions if any
      if (existing.stockDeducted) {
        const prevItems = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, id));
        for (const pi of prevItems) {
          if (pi.productId && pi.itemType === 'product') {
            const [prod] = await tx
              .select()
              .from(products)
              .where(and(eq(products.id, pi.productId), eq(products.businessId, bizId)));
            if (prod) {
              const restored = round2(n(prod.currentStock) + n(pi.quantity));
              await tx.update(products).set({ currentStock: String(restored) }).where(eq(products.id, prod.id));
            }
          }
        }
      }

      const paid = n(existing.amountPaid);
      const nextStatus = deriveInvoiceStatus(
        calc.grandTotal,
        paid,
        data.dueDate,
        data.status,
      );
      const shouldDeduct = nextStatus !== 'Draft' && nextStatus !== 'Cancelled';

      const [inv] = await tx
        .update(invoices)
        .set({
          customerId: data.customerId ?? null,
          invoiceType: data.invoiceType,
          invoiceDate: data.invoiceDate,
          dueDate: data.dueDate,
          customerName: data.customerName,
          customerMobile: data.customerMobile,
          customerEmail: data.customerEmail,
          customerAddress: data.customerAddress,
          customerGstin: data.customerGstin.toUpperCase(),
          customerState: data.customerState,
          isInterState: calc.isInterState,
          subtotal: String(calc.subtotal),
          discountTotal: String(calc.discountTotal),
          taxableAmount: String(calc.taxableAmount),
          cgstTotal: String(calc.cgstTotal),
          sgstTotal: String(calc.sgstTotal),
          igstTotal: String(calc.igstTotal),
          gstTotal: String(calc.gstTotal),
          shippingCharges: String(calc.shippingCharges),
          additionalCharges: String(calc.additionalCharges),
          roundOff: String(calc.roundOff),
          grandTotal: String(calc.grandTotal),
          balanceDue: String(round2(Math.max(0, calc.grandTotal - paid))),
          amountInWords: calc.amountInWords,
          status: nextStatus,
          notes: data.notes,
          terms: data.terms,
          stockDeducted: shouldDeduct,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, id))
        .returning();

      await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
      for (const item of calc.items) {
        await tx.insert(invoiceItems).values({
          invoiceId: id,
          productId: item.productId,
          name: item.name,
          description: item.description,
          hsnCode: item.hsnCode,
          itemType: item.itemType,
          quantity: String(item.quantity),
          unit: item.unit,
          unitPrice: String(item.unitPrice),
          discountPercent: String(item.discountPercent),
          discountAmount: String(item.discountAmount),
          gstRate: String(item.gstRate),
          taxableAmount: String(item.taxableAmount),
          cgstAmount: String(item.cgstAmount),
          sgstAmount: String(item.sgstAmount),
          igstAmount: String(item.igstAmount),
          gstAmount: String(item.gstAmount),
          lineTotal: String(item.lineTotal),
        });
        if (shouldDeduct && item.productId && item.itemType === 'product') {
          const [prod] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, item.productId), eq(products.businessId, bizId)));
          if (prod) {
            const newStock = round2(n(prod.currentStock) - item.quantity);
            await tx.update(products).set({ currentStock: String(newStock) }).where(eq(products.id, prod.id));
          }
        }
      }
      return inv;
    });

    if (!updated) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to update invoice', err);
  }
});

app.delete('/api/invoices/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    const bizId = ctx.activeBusiness.id;

    await db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, id), eq(invoices.businessId, bizId)));
      if (!inv) return;

      if (inv.stockDeducted) {
        const items = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, id));
        for (const it of items) {
          if (it.productId && it.itemType === 'product') {
            const [prod] = await tx
              .select()
              .from(products)
              .where(and(eq(products.id, it.productId), eq(products.businessId, bizId)));
            if (prod) {
              const restored = round2(n(prod.currentStock) + n(it.quantity));
              await tx.update(products).set({ currentStock: String(restored) }).where(eq(products.id, prod.id));
              await tx.insert(stockMovements).values({
                businessId: bizId,
                productId: prod.id,
                productName: prod.name,
                movementType: 'return_in',
                quantityChange: String(n(it.quantity)),
                balanceAfter: String(restored),
                referenceType: 'invoice_delete',
                note: `Restored from deleted ${inv.invoiceNumber}`,
              });
            }
          }
        }
      }
      await tx.delete(invoices).where(eq(invoices.id, id));
    });

    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete invoice', err);
  }
});

// Payments CRUD (enforces rule: invoice only Paid when recorded payments cover payable total)
app.post('/api/payments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const bizId = ctx.activeBusiness.id;
    const amount = round2(Number(req.body?.amount) || 0);
    if (amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const direction = req.body?.direction === 'out' ? 'out' : 'in';
    const invoiceId = req.body?.invoiceId ? Number(req.body.invoiceId) : null;
    const purchaseId = req.body?.purchaseId ? Number(req.body.purchaseId) : null;
    const method = safeStr(req.body?.method, 30) || 'UPI';
    const paymentDate = safeStr(req.body?.paymentDate, 20) || new Date().toISOString().slice(0, 10);

    await db.transaction(async (tx) => {
      const existingCount = (await tx.select().from(payments).where(eq(payments.businessId, bizId))).length;
      const receiptNumber = `RCP-${String(existingCount + 1).padStart(3, '0')}`;

      let partyName = safeStr(req.body?.partyName, 200);
      let customerId = req.body?.customerId ? Number(req.body.customerId) : null;
      let supplierId = req.body?.supplierId ? Number(req.body.supplierId) : null;

      if (direction === 'in' && invoiceId) {
        const [inv] = await tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.id, invoiceId), eq(invoices.businessId, bizId)));
        if (inv) {
          partyName = partyName || inv.customerName;
          customerId = customerId || inv.customerId;
          const newPaid = round2(n(inv.amountPaid) + amount);
          const balance = round2(Math.max(0, n(inv.grandTotal) - newPaid));
          const status = deriveInvoiceStatus(n(inv.grandTotal), newPaid, inv.dueDate, 'Unpaid');
          await tx
            .update(invoices)
            .set({
              amountPaid: String(newPaid),
              balanceDue: String(balance),
              status,
              updatedAt: new Date(),
            })
            .where(eq(invoices.id, inv.id));
        }
      } else if (direction === 'out' && purchaseId) {
        const [pur] = await tx
          .select()
          .from(purchases)
          .where(and(eq(purchases.id, purchaseId), eq(purchases.businessId, bizId)));
        if (pur) {
          partyName = partyName || pur.supplierName;
          supplierId = supplierId || pur.supplierId;
          const newPaid = round2(n(pur.amountPaid) + amount);
          const balance = round2(Math.max(0, n(pur.grandTotal) - newPaid));
          const status = newPaid >= n(pur.grandTotal) - 0.009 ? 'Paid' : 'Partially Paid';
          await tx
            .update(purchases)
            .set({ amountPaid: String(newPaid), balanceDue: String(balance), status })
            .where(eq(purchases.id, pur.id));
        }
      }

      await tx.insert(payments).values({
        businessId: bizId,
        receiptNumber,
        direction,
        invoiceId,
        customerId,
        purchaseId,
        supplierId,
        partyName: partyName || 'Customer',
        amount: String(amount),
        method,
        paymentDate,
        referenceNo: safeStr(req.body?.referenceNo, 80),
        notes: safeStr(req.body?.notes, 500),
      });
    });

    await logAudit(bizId, ctx.user.id, ctx.user.email, 'PAYMENT', 'Payment', String(invoiceId || purchaseId || ''), `Recorded ${method} payment ₹${amount}`);
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.status(201).json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to record payment', err);
  }
});

app.delete('/api/payments/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    const bizId = ctx.activeBusiness.id;

    await db.transaction(async (tx) => {
      const [pay] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.id, id), eq(payments.businessId, bizId)));
      if (!pay) return;
      if (pay.invoiceId && pay.direction === 'in') {
        const [inv] = await tx
          .select()
          .from(invoices)
          .where(and(eq(invoices.id, pay.invoiceId), eq(invoices.businessId, bizId)));
        if (inv) {
          const newPaid = round2(Math.max(0, n(inv.amountPaid) - n(pay.amount)));
          const balance = round2(Math.max(0, n(inv.grandTotal) - newPaid));
          const status = deriveInvoiceStatus(n(inv.grandTotal), newPaid, inv.dueDate, 'Unpaid');
          await tx
            .update(invoices)
            .set({ amountPaid: String(newPaid), balanceDue: String(balance), status })
            .where(eq(invoices.id, inv.id));
        }
      }
      await tx.delete(payments).where(eq(payments.id, id));
    });

    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete payment', err);
  }
});

// Purchases CRUD (automatic inventory update)
app.post('/api/purchases', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const bizId = ctx.activeBusiness.id;
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'At least one purchase item is required.' });
      return;
    }

    await db.transaction(async (tx) => {
      const [settingsRow] = await tx
        .select()
        .from(businessSettings)
        .where(eq(businessSettings.businessId, bizId));
      const prefix = settingsRow?.purchasePrefix || 'PUR';
      const nextNum = settingsRow?.nextPurchaseNumber || 1;
      const purchaseNumber = safeStr(req.body?.purchaseNumber, 40) || `${prefix}-${String(nextNum).padStart(3, '0')}`;
      const purchaseType = ['bill', 'order', 'return'].includes(req.body?.purchaseType)
        ? req.body.purchaseType
        : 'bill';

      let subtotal = 0;
      let gstTotal = 0;
      const calcItems = items.map((it: Record<string, unknown>) => {
        const qty = Math.max(0.001, Number(it.quantity) || 1);
        const price = Math.max(0, Number(it.unitPrice) || 0);
        const rate = Math.max(0, Number(it.gstRate) || 0);
        const base = round2(qty * price);
        const gst = round2((base * rate) / 100);
        subtotal = round2(subtotal + base);
        gstTotal = round2(gstTotal + gst);
        return {
          productId: it.productId ? Number(it.productId) : null,
          name: safeStr(it.name, 200),
          hsnCode: safeStr(it.hsnCode, 20),
          quantity: qty,
          unit: safeStr(it.unit, 20) || 'PCS',
          unitPrice: price,
          gstRate: rate,
          gstAmount: gst,
          lineTotal: round2(base + gst),
        };
      });
      const grandTotal = round2(subtotal + gstTotal);

      const [pur] = await tx
        .insert(purchases)
        .values({
          businessId: bizId,
          supplierId: req.body?.supplierId ? Number(req.body.supplierId) : null,
          purchaseNumber,
          purchaseType,
          purchaseDate: safeStr(req.body?.purchaseDate, 20) || new Date().toISOString().slice(0, 10),
          dueDate: safeStr(req.body?.dueDate, 20),
          supplierName: safeStr(req.body?.supplierName, 200) || 'Supplier',
          supplierGstin: safeStr(req.body?.supplierGstin, 20).toUpperCase(),
          supplierState: safeStr(req.body?.supplierState, 80) || ctx.activeBusiness.state,
          subtotal: String(subtotal),
          gstTotal: String(gstTotal),
          grandTotal: String(grandTotal),
          amountPaid: '0.00',
          balanceDue: String(grandTotal),
          status: purchaseType === 'order' ? 'Ordered' : purchaseType === 'return' ? 'Returned' : 'Unpaid',
          notes: safeStr(req.body?.notes, 500),
        })
        .returning();

      for (const it of calcItems) {
        await tx.insert(purchaseItems).values({
          purchaseId: pur.id,
          productId: it.productId,
          name: it.name,
          hsnCode: it.hsnCode,
          quantity: String(it.quantity),
          unit: it.unit,
          unitPrice: String(it.unitPrice),
          gstRate: String(it.gstRate),
          gstAmount: String(it.gstAmount),
          lineTotal: String(it.lineTotal),
        });
        if (it.productId && (purchaseType === 'bill' || purchaseType === 'return')) {
          const [prod] = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, it.productId), eq(products.businessId, bizId)));
          if (prod) {
            const delta = purchaseType === 'return' ? -it.quantity : it.quantity;
            const newStock = round2(n(prod.currentStock) + delta);
            await tx.update(products).set({ currentStock: String(newStock) }).where(eq(products.id, prod.id));
            await tx.insert(stockMovements).values({
              businessId: bizId,
              productId: prod.id,
              productName: prod.name,
              movementType: purchaseType === 'return' ? 'return_out' : 'purchase',
              quantityChange: String(delta),
              balanceAfter: String(newStock),
              referenceType: 'purchase',
              referenceId: pur.id,
              note: `${purchaseNumber} (${purchaseType})`,
            });
          }
        }
      }

      if (settingsRow) {
        await tx
          .update(businessSettings)
          .set({ nextPurchaseNumber: nextNum + 1 })
          .where(eq(businessSettings.id, settingsRow.id));
      }
    });

    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.status(201).json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to record purchase', err);
  }
});

app.delete('/api/purchases/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    await db
      .delete(purchases)
      .where(and(eq(purchases.id, Number(req.params.id)), eq(purchases.businessId, ctx.activeBusiness.id)));
    const workspace = await hydrateWorkspace(ctx.activeBusiness.id, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete purchase', err);
  }
});

// Expenses CRUD
app.post('/api/expenses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const title = safeStr(req.body?.title, 200);
    const amount = round2(Number(req.body?.amount) || 0);
    if (!title || amount <= 0) {
      res.status(400).json({ error: 'Title and valid positive amount are required.' });
      return;
    }
    const [row] = await db
      .insert(expenses)
      .values({
        businessId: ctx.activeBusiness.id,
        categoryName: safeStr(req.body?.categoryName, 80) || 'Other Expenses',
        title,
        amount: String(amount),
        paymentMethod: safeStr(req.body?.paymentMethod, 30) || 'UPI',
        expenseDate: safeStr(req.body?.expenseDate, 20) || new Date().toISOString().slice(0, 10),
        vendorName: safeStr(req.body?.vendorName, 160),
        receiptUrl: safeImageUrl(String(req.body?.receiptUrl || '')),
        notes: safeStr(req.body?.notes, 500),
      })
      .returning();
    await logAudit(ctx.activeBusiness.id, ctx.user.id, ctx.user.email, 'CREATE', 'Expense', String(row.id), `Logged ${title} ₹${amount}`);
    const workspace = await hydrateWorkspace(ctx.activeBusiness.id, ctx.activeBusiness.roleName || 'Business Owner');
    res.status(201).json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to record expense', err);
  }
});

app.put('/api/expenses/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const id = Number(req.params.id);
    await db
      .update(expenses)
      .set({
        categoryName: safeStr(req.body?.categoryName, 80) || 'Other Expenses',
        title: safeStr(req.body?.title, 200),
        amount: String(round2(Math.max(0.01, Number(req.body?.amount) || 0.01))),
        paymentMethod: safeStr(req.body?.paymentMethod, 30) || 'UPI',
        expenseDate: safeStr(req.body?.expenseDate, 20),
        vendorName: safeStr(req.body?.vendorName, 160),
        receiptUrl: req.body?.receiptUrl !== undefined ? safeImageUrl(String(req.body.receiptUrl)) : undefined,
        notes: safeStr(req.body?.notes, 500),
      })
      .where(and(eq(expenses.id, id), eq(expenses.businessId, ctx.activeBusiness.id)));
    const workspace = await hydrateWorkspace(ctx.activeBusiness.id, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to update expense', err);
  }
});

app.delete('/api/expenses/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    await db
      .delete(expenses)
      .where(and(eq(expenses.id, Number(req.params.id)), eq(expenses.businessId, ctx.activeBusiness.id)));
    const workspace = await hydrateWorkspace(ctx.activeBusiness.id, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete expense', err);
  }
});

// Quotations CRUD + Convert to Invoice
app.post('/api/quotations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const bizId = ctx.activeBusiness.id;
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const calc = calculateInvoiceTotals(
      rawItems.map((it: Record<string, unknown>) => ({
        productId: it.productId ? Number(it.productId) : null,
        name: safeStr(it.name, 200),
        description: safeStr(it.description, 300),
        hsnCode: safeStr(it.hsnCode, 20),
        itemType: it.itemType === 'service' ? 'service' : 'product',
        quantity: Number(it.quantity) || 1,
        unit: safeStr(it.unit, 20) || 'PCS',
        unitPrice: Number(it.unitPrice) || 0,
        discountPercent: Number(it.discountPercent) || 0,
        gstRate: Number(it.gstRate) || 18,
      })),
      ctx.activeBusiness.state,
      safeStr(req.body?.customerState, 80) || ctx.activeBusiness.state,
    );
    const [settingsRow] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.businessId, bizId));
    const prefix = settingsRow?.quotationPrefix || 'QTN';
    const nextNum = settingsRow?.nextQuotationNumber || 1;
    const quotationNumber = `${prefix}-${String(nextNum).padStart(3, '0')}`;

    await db.insert(quotations).values({
      businessId: bizId,
      customerId: req.body?.customerId ? Number(req.body.customerId) : null,
      quotationNumber,
      quotationDate: safeStr(req.body?.quotationDate, 20) || new Date().toISOString().slice(0, 10),
      validUntil: safeStr(req.body?.validUntil, 20) || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      customerName: safeStr(req.body?.customerName, 200) || 'Customer',
      customerState: safeStr(req.body?.customerState, 80) || ctx.activeBusiness.state,
      items: calc.items as unknown as Record<string, unknown>[],
      taxableAmount: String(calc.taxableAmount),
      gstTotal: String(calc.gstTotal),
      grandTotal: String(calc.grandTotal),
      status: 'Open',
      notes: safeStr(req.body?.notes, 500),
    });
    if (settingsRow) {
      await db.update(businessSettings).set({ nextQuotationNumber: nextNum + 1 }).where(eq(businessSettings.id, settingsRow.id));
    }
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.status(201).json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to create quotation', err);
  }
});

app.delete('/api/quotations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    await db
      .delete(quotations)
      .where(and(eq(quotations.id, Number(req.params.id)), eq(quotations.businessId, ctx.activeBusiness.id)));
    const workspace = await hydrateWorkspace(ctx.activeBusiness.id, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete quotation', err);
  }
});

// Credit Notes CRUD
app.post('/api/credit-notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const bizId = ctx.activeBusiness.id;
    const amount = round2(Math.max(0, Number(req.body?.amount) || 0));
    const gstAmount = round2(Math.max(0, Number(req.body?.gstAmount) || 0));
    const totalAmount = round2(amount + gstAmount);
    const [settingsRow] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.businessId, bizId));
    const prefix = settingsRow?.creditNotePrefix || 'CN';
    const nextNum = settingsRow?.nextCreditNoteNumber || 1;
    await db.insert(creditNotes).values({
      businessId: bizId,
      invoiceId: req.body?.invoiceId ? Number(req.body.invoiceId) : null,
      customerId: req.body?.customerId ? Number(req.body.customerId) : null,
      creditNoteNumber: `${prefix}-${String(nextNum).padStart(3, '0')}`,
      noteDate: safeStr(req.body?.noteDate, 20) || new Date().toISOString().slice(0, 10),
      customerName: safeStr(req.body?.customerName, 200) || 'Customer',
      reason: safeStr(req.body?.reason, 300) || 'Sales Return',
      amount: String(amount),
      gstAmount: String(gstAmount),
      totalAmount: String(totalAmount),
      status: 'Issued',
    });
    if (settingsRow) {
      await db.update(businessSettings).set({ nextCreditNoteNumber: nextNum + 1 }).where(eq(businessSettings.id, settingsRow.id));
    }
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.status(201).json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to create credit note', err);
  }
});

app.delete('/api/credit-notes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    await db
      .delete(creditNotes)
      .where(and(eq(creditNotes.id, Number(req.params.id)), eq(creditNotes.businessId, ctx.activeBusiness.id)));
    const workspace = await hydrateWorkspace(ctx.activeBusiness.id, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to delete credit note', err);
  }
});

// Load & Clear Sample Data (Real PostgreSQL transactions isolated by businessId)
app.post('/api/business/seed-sample', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const bizId = ctx.activeBusiness.id;
    const sample = createSampleWorkspace();

    await db.transaction(async (tx) => {
      // Remove any existing sample rows first so seeding is idempotent
      await tx.delete(payments).where(and(eq(payments.businessId, bizId), eq(payments.isSample, true)));
      await tx.delete(creditNotes).where(and(eq(creditNotes.businessId, bizId), eq(creditNotes.isSample, true)));
      await tx.delete(quotations).where(and(eq(quotations.businessId, bizId), eq(quotations.isSample, true)));
      await tx.delete(invoices).where(and(eq(invoices.businessId, bizId), eq(invoices.isSample, true)));
      await tx.delete(purchases).where(and(eq(purchases.businessId, bizId), eq(purchases.isSample, true)));
      await tx.delete(expenses).where(and(eq(expenses.businessId, bizId), eq(expenses.isSample, true)));
      await tx.delete(stockMovements).where(and(eq(stockMovements.businessId, bizId), eq(stockMovements.isSample, true)));
      await tx.delete(products).where(and(eq(products.businessId, bizId), eq(products.isSample, true)));
      await tx.delete(customers).where(and(eq(customers.businessId, bizId), eq(customers.isSample, true)));
      await tx.delete(suppliers).where(and(eq(suppliers.businessId, bizId), eq(suppliers.isSample, true)));
      await tx.delete(categories).where(and(eq(categories.businessId, bizId), eq(categories.isSample, true)));

      const custMap = new Map<number, number>();
      for (const c of sample.customers) {
        const [inserted] = await tx
          .insert(customers)
          .values({
            businessId: bizId,
            name: c.name,
            mobile: c.mobile,
            email: c.email,
            billingAddress: c.billingAddress,
            shippingAddress: c.shippingAddress,
            gstin: c.gstin,
            state: c.state,
            customerType: c.customerType,
            openingBalance: String(c.openingBalance),
            isSample: true,
          })
          .returning();
        custMap.set(c.id, inserted.id);
      }

      const suppMap = new Map<number, number>();
      for (const s of sample.suppliers) {
        const [inserted] = await tx
          .insert(suppliers)
          .values({
            businessId: bizId,
            name: s.name,
            contactPerson: s.contactPerson,
            mobile: s.mobile,
            email: s.email,
            address: s.address,
            gstin: s.gstin,
            state: s.state,
            openingBalance: String(s.openingBalance),
            isSample: true,
          })
          .returning();
        suppMap.set(s.id, inserted.id);
      }

      const prodMap = new Map<number, number>();
      for (const p of sample.products) {
        const [inserted] = await tx
          .insert(products)
          .values({
            businessId: bizId,
            name: p.name,
            productCode: p.productCode,
            sku: p.sku,
            barcode: p.barcode,
            categoryName: p.categoryName,
            hsnCode: p.hsnCode,
            itemType: p.itemType,
            description: p.description,
            purchasePrice: String(p.purchasePrice),
            sellingPrice: String(p.sellingPrice),
            gstRate: String(p.gstRate),
            unit: p.unit,
            openingStock: String(p.openingStock),
            currentStock: String(p.currentStock),
            minStockLevel: String(p.minStockLevel),
            isSample: true,
          })
          .returning();
        prodMap.set(p.id, inserted.id);
      }

      const invMap = new Map<number, number>();
      for (const inv of sample.invoices) {
        const [inserted] = await tx
          .insert(invoices)
          .values({
            businessId: bizId,
            customerId: inv.customerId ? custMap.get(inv.customerId) ?? null : null,
            invoiceNumber: `${inv.invoiceNumber}`,
            invoiceType: inv.invoiceType,
            invoiceDate: inv.invoiceDate,
            dueDate: inv.dueDate,
            customerName: inv.customerName,
            customerMobile: inv.customerMobile,
            customerEmail: inv.customerEmail,
            customerAddress: inv.customerAddress,
            customerGstin: inv.customerGstin,
            customerState: inv.customerState,
            businessState: inv.businessState,
            isInterState: inv.isInterState,
            subtotal: String(inv.subtotal),
            discountTotal: String(inv.discountTotal),
            taxableAmount: String(inv.taxableAmount),
            cgstTotal: String(inv.cgstTotal),
            sgstTotal: String(inv.sgstTotal),
            igstTotal: String(inv.igstTotal),
            gstTotal: String(inv.gstTotal),
            shippingCharges: String(inv.shippingCharges),
            additionalCharges: String(inv.additionalCharges),
            roundOff: String(inv.roundOff),
            grandTotal: String(inv.grandTotal),
            amountPaid: String(inv.amountPaid),
            balanceDue: String(inv.balanceDue),
            amountInWords: inv.amountInWords,
            status: inv.status,
            notes: inv.notes,
            terms: inv.terms,
            stockDeducted: inv.stockDeducted,
            isSample: true,
            createdByUserId: ctx.user.id,
          })
          .returning();
        invMap.set(inv.id, inserted.id);

        for (const it of inv.items) {
          await tx.insert(invoiceItems).values({
            invoiceId: inserted.id,
            productId: it.productId ? prodMap.get(it.productId) ?? null : null,
            name: it.name,
            description: it.description,
            hsnCode: it.hsnCode,
            itemType: it.itemType,
            quantity: String(it.quantity),
            unit: it.unit,
            unitPrice: String(it.unitPrice),
            discountPercent: String(it.discountPercent),
            discountAmount: String(it.discountAmount),
            gstRate: String(it.gstRate),
            taxableAmount: String(it.taxableAmount),
            cgstAmount: String(it.cgstAmount),
            sgstAmount: String(it.sgstAmount),
            igstAmount: String(it.igstAmount),
            gstAmount: String(it.gstAmount),
            lineTotal: String(it.lineTotal),
          });
        }
      }

      for (const pay of sample.payments) {
        await tx.insert(payments).values({
          businessId: bizId,
          receiptNumber: pay.receiptNumber,
          direction: pay.direction,
          invoiceId: pay.invoiceId ? invMap.get(pay.invoiceId) ?? null : null,
          customerId: pay.customerId ? custMap.get(pay.customerId) ?? null : null,
          partyName: pay.partyName,
          amount: String(pay.amount),
          method: pay.method,
          paymentDate: pay.paymentDate,
          referenceNo: pay.referenceNo,
          notes: pay.notes,
          isSample: true,
        });
      }

      for (const pur of sample.purchases) {
        const [inserted] = await tx
          .insert(purchases)
          .values({
            businessId: bizId,
            supplierId: pur.supplierId ? suppMap.get(pur.supplierId) ?? null : null,
            purchaseNumber: pur.purchaseNumber,
            purchaseType: pur.purchaseType,
            purchaseDate: pur.purchaseDate,
            dueDate: pur.dueDate,
            supplierName: pur.supplierName,
            supplierGstin: pur.supplierGstin,
            supplierState: pur.supplierState,
            subtotal: String(pur.subtotal),
            gstTotal: String(pur.gstTotal),
            grandTotal: String(pur.grandTotal),
            amountPaid: String(pur.amountPaid),
            balanceDue: String(pur.balanceDue),
            status: pur.status,
            notes: pur.notes,
            isSample: true,
          })
          .returning();
        for (const it of pur.items) {
          await tx.insert(purchaseItems).values({
            purchaseId: inserted.id,
            productId: it.productId ? prodMap.get(it.productId) ?? null : null,
            name: it.name,
            hsnCode: it.hsnCode,
            quantity: String(it.quantity),
            unit: it.unit,
            unitPrice: String(it.unitPrice),
            gstRate: String(it.gstRate),
            gstAmount: String(it.gstAmount),
            lineTotal: String(it.lineTotal),
          });
        }
      }

      for (const e of sample.expenses) {
        await tx.insert(expenses).values({
          businessId: bizId,
          categoryName: e.categoryName,
          title: e.title,
          amount: String(e.amount),
          paymentMethod: e.paymentMethod,
          expenseDate: e.expenseDate,
          vendorName: e.vendorName,
          receiptUrl: '',
          notes: e.notes,
          isSample: true,
        });
      }

      for (const q of sample.quotations) {
        await tx.insert(quotations).values({
          businessId: bizId,
          customerId: q.customerId ? custMap.get(q.customerId) ?? null : null,
          quotationNumber: q.quotationNumber,
          quotationDate: q.quotationDate,
          validUntil: q.validUntil,
          customerName: q.customerName,
          customerState: q.customerState,
          items: q.items as unknown as Record<string, unknown>[],
          taxableAmount: String(q.taxableAmount),
          gstTotal: String(q.gstTotal),
          grandTotal: String(q.grandTotal),
          status: q.status,
          notes: q.notes,
          isSample: true,
        });
      }

      for (const cn of sample.creditNotes) {
        await tx.insert(creditNotes).values({
          businessId: bizId,
          invoiceId: cn.invoiceId ? invMap.get(cn.invoiceId) ?? null : null,
          customerId: cn.customerId ? custMap.get(cn.customerId) ?? null : null,
          creditNoteNumber: cn.creditNoteNumber,
          noteDate: cn.noteDate,
          customerName: cn.customerName,
          reason: cn.reason,
          amount: String(cn.amount),
          gstAmount: String(cn.gstAmount),
          totalAmount: String(cn.totalAmount),
          status: cn.status,
          isSample: true,
        });
      }

      await tx.update(businesses).set({ hasSampleData: true }).where(eq(businesses.id, bizId));
      await tx
        .update(businessSettings)
        .set({ nextInvoiceNumber: 9, nextQuotationNumber: 2, nextCreditNoteNumber: 2, nextPurchaseNumber: 4 })
        .where(eq(businessSettings.businessId, bizId));
    });

    await logAudit(bizId, ctx.user.id, ctx.user.email, 'SEED', 'Workspace', String(bizId), 'Loaded Indian GST sample dataset');
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to load sample data', err);
  }
});

app.post('/api/business/clear-sample', requireAuth, async (req: AuthRequest, res) => {
  try {
    const ctx = await getOrCreateUserContext(req);
    const bizId = ctx.activeBusiness.id;
    await db.transaction(async (tx) => {
      await tx.delete(payments).where(and(eq(payments.businessId, bizId), eq(payments.isSample, true)));
      await tx.delete(creditNotes).where(and(eq(creditNotes.businessId, bizId), eq(creditNotes.isSample, true)));
      await tx.delete(quotations).where(and(eq(quotations.businessId, bizId), eq(quotations.isSample, true)));
      await tx.delete(invoices).where(and(eq(invoices.businessId, bizId), eq(invoices.isSample, true)));
      await tx.delete(purchases).where(and(eq(purchases.businessId, bizId), eq(purchases.isSample, true)));
      await tx.delete(expenses).where(and(eq(expenses.businessId, bizId), eq(expenses.isSample, true)));
      await tx.delete(stockMovements).where(and(eq(stockMovements.businessId, bizId), eq(stockMovements.isSample, true)));
      await tx.delete(products).where(and(eq(products.businessId, bizId), eq(products.isSample, true)));
      await tx.delete(customers).where(and(eq(customers.businessId, bizId), eq(customers.isSample, true)));
      await tx.delete(suppliers).where(and(eq(suppliers.businessId, bizId), eq(suppliers.isSample, true)));
      await tx.delete(categories).where(and(eq(categories.businessId, bizId), eq(categories.isSample, true)));
      await tx.update(businesses).set({ hasSampleData: false }).where(eq(businesses.id, bizId));
    });
    const workspace = await hydrateWorkspace(bizId, ctx.activeBusiness.roleName || 'Business Owner');
    res.json({ workspace });
  } catch (err) {
    sanitizeErr(res, 'Failed to remove sample data', err);
  }
});

// -----------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Serving
// -----------------------------------------------------------------------------
async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ILAHI Billings Software listening on http://0.0.0.0:${port}`);
  });
}

start().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
