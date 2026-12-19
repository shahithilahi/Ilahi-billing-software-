// src/db/schema.ts
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users (synced with Firebase Auth)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  activeBusinessId: integer('active_business_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Roles
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // 'Super Admin', 'Business Owner', 'Manager', 'Accountant', 'Billing Staff'
  description: text('description').notNull().default(''),
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
});

// 3. Businesses
export const businesses = pgTable('businesses', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  legalName: text('legal_name').notNull().default(''),
  gstin: text('gstin').notNull().default(''),
  state: text('state').notNull().default('Maharashtra'),
  stateCode: text('state_code').notNull().default('27'),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default(''),
  pincode: text('pincode').notNull().default(''),
  logoUrl: text('logo_url').notNull().default(''),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  hasSampleData: boolean('has_sample_data').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Business Users (multi-user RBAC isolation per business)
export const businessUsers = pgTable(
  'business_users',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    invitedEmail: text('invited_email').notNull().default(''),
    displayName: text('display_name').notNull().default(''),
    roleId: integer('role_id')
      .references(() => roles.id)
      .notNull(),
    roleName: text('role_name').notNull().default('Billing Staff'),
    status: text('status').notNull().default('active'), // active | invited | disabled
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('business_users_biz_idx').on(table.businessId),
    userIdx: index('business_users_user_idx').on(table.userId),
  }),
);

// 5. Business Settings
export const businessSettings = pgTable('business_settings', {
  id: serial('id').primaryKey(),
  businessId: integer('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  bankName: text('bank_name').notNull().default(''),
  bankAccount: text('bank_account').notNull().default(''),
  ifsc: text('ifsc').notNull().default(''),
  upiId: text('upi_id').notNull().default(''),
  invoicePrefix: text('invoice_prefix').notNull().default('ILH'),
  nextInvoiceNumber: integer('next_invoice_number').notNull().default(1),
  quotationPrefix: text('quotation_prefix').notNull().default('QTN'),
  nextQuotationNumber: integer('next_quotation_number').notNull().default(1),
  creditNotePrefix: text('credit_note_prefix').notNull().default('CN'),
  nextCreditNoteNumber: integer('next_credit_note_number').notNull().default(1),
  purchasePrefix: text('purchase_prefix').notNull().default('PUR'),
  nextPurchaseNumber: integer('next_purchase_number').notNull().default(1),
  defaultTaxRate: numeric('default_tax_rate', { precision: 5, scale: 2 }).notNull().default('18.00'),
  currency: text('currency').notNull().default('INR'),
  currencySymbol: text('currency_symbol').notNull().default('₹'),
  financialYear: text('financial_year').notNull().default('2026-27'),
  invoiceFooter: text('invoice_footer').notNull().default('Thank you for your business.'),
  termsAndConditions: text('terms_and_conditions')
    .notNull()
    .default(
      '1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged on overdue invoices.\n3. Subject to local jurisdiction only.',
    ),
  signatureName: text('signature_name').notNull().default('Authorised Signatory'),
  defaultTemplate: text('default_template').notNull().default('gst_tax'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 6. Product Categories
export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizNameIdx: uniqueIndex('categories_biz_name_idx').on(table.businessId, table.name),
  }),
);

// 7. Customers
export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    mobile: text('mobile').notNull().default(''),
    email: text('email').notNull().default(''),
    billingAddress: text('billing_address').notNull().default(''),
    shippingAddress: text('shipping_address').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    state: text('state').notNull().default('Maharashtra'),
    customerType: text('customer_type').notNull().default('Business'), // Business | Retail | Wholesale
    openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).notNull().default('0.00'),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('customers_biz_idx').on(table.businessId),
  }),
);

// 8. Suppliers
export const suppliers = pgTable(
  'suppliers',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    contactPerson: text('contact_person').notNull().default(''),
    mobile: text('mobile').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    state: text('state').notNull().default('Maharashtra'),
    openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).notNull().default('0.00'),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('suppliers_biz_idx').on(table.businessId),
  }),
);

// 9. Products & Services
export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    productCode: text('product_code').notNull().default(''),
    sku: text('sku').notNull().default(''),
    barcode: text('barcode').notNull().default(''),
    categoryName: text('category_name').notNull().default('General'),
    hsnCode: text('hsn_code').notNull().default(''),
    itemType: text('item_type').notNull().default('product'), // product | service
    description: text('description').notNull().default(''),
    purchasePrice: numeric('purchase_price', { precision: 14, scale: 2 }).notNull().default('0.00'),
    sellingPrice: numeric('selling_price', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('18.00'),
    unit: text('unit').notNull().default('PCS'),
    openingStock: numeric('opening_stock', { precision: 14, scale: 2 }).notNull().default('0.00'),
    currentStock: numeric('current_stock', { precision: 14, scale: 2 }).notNull().default('0.00'),
    minStockLevel: numeric('min_stock_level', { precision: 14, scale: 2 }).notNull().default('5.00'),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('products_biz_idx').on(table.businessId),
    barcodeIdx: index('products_barcode_idx').on(table.businessId, table.barcode),
  }),
);

// 10. Invoices
export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    invoiceNumber: text('invoice_number').notNull(),
    invoiceType: text('invoice_type').notNull().default('gst_tax'), // standard | gst_tax | retail | proforma
    invoiceDate: text('invoice_date').notNull(), // YYYY-MM-DD
    dueDate: text('due_date').notNull(),
    customerName: text('customer_name').notNull(),
    customerMobile: text('customer_mobile').notNull().default(''),
    customerEmail: text('customer_email').notNull().default(''),
    customerAddress: text('customer_address').notNull().default(''),
    customerGstin: text('customer_gstin').notNull().default(''),
    customerState: text('customer_state').notNull().default('Maharashtra'),
    businessState: text('business_state').notNull().default('Maharashtra'),
    isInterState: boolean('is_inter_state').notNull().default(false),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull().default('0.00'),
    discountTotal: numeric('discount_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    cgstTotal: numeric('cgst_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    sgstTotal: numeric('sgst_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    igstTotal: numeric('igst_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstTotal: numeric('gst_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    shippingCharges: numeric('shipping_charges', { precision: 14, scale: 2 }).notNull().default('0.00'),
    additionalCharges: numeric('additional_charges', { precision: 14, scale: 2 }).notNull().default('0.00'),
    roundOff: numeric('round_off', { precision: 14, scale: 2 }).notNull().default('0.00'),
    grandTotal: numeric('grand_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    amountPaid: numeric('amount_paid', { precision: 14, scale: 2 }).notNull().default('0.00'),
    balanceDue: numeric('balance_due', { precision: 14, scale: 2 }).notNull().default('0.00'),
    amountInWords: text('amount_in_words').notNull().default(''),
    status: text('status').notNull().default('Unpaid'), // Draft | Unpaid | Partially Paid | Paid | Overdue | Cancelled
    notes: text('notes').notNull().default(''),
    terms: text('terms').notNull().default(''),
    stockDeducted: boolean('stock_deducted').notNull().default(false),
    isSample: boolean('is_sample').notNull().default(false),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    bizNumIdx: uniqueIndex('invoices_biz_num_idx').on(table.businessId, table.invoiceNumber),
    bizDateIdx: index('invoices_biz_date_idx').on(table.businessId, table.invoiceDate),
    bizStatusIdx: index('invoices_biz_status_idx').on(table.businessId, table.status),
  }),
);

// 11. Invoice Items (snapshots original line item details, tax rates & calculations)
export const invoiceItems = pgTable(
  'invoice_items',
  {
    id: serial('id').primaryKey(),
    invoiceId: integer('invoice_id')
      .references(() => invoices.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    hsnCode: text('hsn_code').notNull().default(''),
    itemType: text('item_type').notNull().default('product'),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull().default('1.000'),
    unit: text('unit').notNull().default('PCS'),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull().default('0.00'),
    discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).notNull().default('0.00'),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('0.00'),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    cgstAmount: numeric('cgst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    sgstAmount: numeric('sgst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    igstAmount: numeric('igst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstAmount: numeric('gst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
  },
  (table) => ({
    invIdx: index('invoice_items_inv_idx').on(table.invoiceId),
  }),
);

// 12. Payments (for invoices, advances, or supplier payouts)
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    receiptNumber: text('receipt_number').notNull(),
    direction: text('direction').notNull().default('in'), // in (customer) | out (supplier)
    invoiceId: integer('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    purchaseId: integer('purchase_id'),
    supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    partyName: text('party_name').notNull().default(''),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    method: text('method').notNull().default('UPI'), // Cash | UPI | Bank Transfer | Credit Card | Debit Card | Cheque | Credit
    paymentDate: text('payment_date').notNull(),
    referenceNo: text('reference_no').notNull().default(''),
    notes: text('notes').notNull().default(''),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('payments_biz_idx').on(table.businessId),
    invIdx: index('payments_inv_idx').on(table.invoiceId),
  }),
);

// 13. Purchases & Purchase Orders / Returns
export const purchases = pgTable(
  'purchases',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    purchaseNumber: text('purchase_number').notNull(),
    purchaseType: text('purchase_type').notNull().default('bill'), // bill | order | return
    purchaseDate: text('purchase_date').notNull(),
    dueDate: text('due_date').notNull().default(''),
    supplierName: text('supplier_name').notNull(),
    supplierGstin: text('supplier_gstin').notNull().default(''),
    supplierState: text('supplier_state').notNull().default('Maharashtra'),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstTotal: numeric('gst_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    grandTotal: numeric('grand_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    amountPaid: numeric('amount_paid', { precision: 14, scale: 2 }).notNull().default('0.00'),
    balanceDue: numeric('balance_due', { precision: 14, scale: 2 }).notNull().default('0.00'),
    status: text('status').notNull().default('Unpaid'), // Ordered | Received | Unpaid | Partially Paid | Paid | Returned
    notes: text('notes').notNull().default(''),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('purchases_biz_idx').on(table.businessId),
  }),
);

// 14. Purchase Items
export const purchaseItems = pgTable(
  'purchase_items',
  {
    id: serial('id').primaryKey(),
    purchaseId: integer('purchase_id')
      .references(() => purchases.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    hsnCode: text('hsn_code').notNull().default(''),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull().default('1.000'),
    unit: text('unit').notNull().default('PCS'),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstRate: numeric('gst_rate', { precision: 5, scale: 2 }).notNull().default('0.00'),
    gstAmount: numeric('gst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
  },
  (table) => ({
    purchaseIdx: index('purchase_items_idx').on(table.purchaseId),
  }),
);

// 15. Expense Categories
export const expenseCategories = pgTable(
  'expense_categories',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
  },
  (table) => ({
    bizNameIdx: uniqueIndex('expense_cat_biz_name_idx').on(table.businessId, table.name),
  }),
);

// 16. Expenses
export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id').references(() => expenseCategories.id, { onDelete: 'set null' }),
    categoryName: text('category_name').notNull(),
    title: text('title').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull().default('UPI'),
    expenseDate: text('expense_date').notNull(),
    vendorName: text('vendor_name').notNull().default(''),
    receiptUrl: text('receipt_url').notNull().default(''),
    notes: text('notes').notNull().default(''),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('expenses_biz_idx').on(table.businessId),
    bizDateIdx: index('expenses_biz_date_idx').on(table.businessId, table.expenseDate),
  }),
);

// 17. Stock Movements
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    productName: text('product_name').notNull(),
    movementType: text('movement_type').notNull(), // opening | sale | purchase | return_in | return_out | adjustment
    quantityChange: numeric('quantity_change', { precision: 14, scale: 3 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 14, scale: 3 }).notNull(),
    referenceType: text('reference_type').notNull().default('manual'),
    referenceId: integer('reference_id'),
    note: text('note').notNull().default(''),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizProdIdx: index('stock_movements_biz_prod_idx').on(table.businessId, table.productId),
  }),
);

// 18. Quotations / Estimates
export const quotations = pgTable(
  'quotations',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    quotationNumber: text('quotation_number').notNull(),
    quotationDate: text('quotation_date').notNull(),
    validUntil: text('valid_until').notNull(),
    customerName: text('customer_name').notNull(),
    customerState: text('customer_state').notNull().default('Maharashtra'),
    items: jsonb('items').$type<Record<string, unknown>[]>().notNull().default([]),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstTotal: numeric('gst_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    grandTotal: numeric('grand_total', { precision: 14, scale: 2 }).notNull().default('0.00'),
    status: text('status').notNull().default('Open'), // Open | Accepted | Declined | Converted
    convertedInvoiceId: integer('converted_invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    notes: text('notes').notNull().default(''),
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('quotations_biz_idx').on(table.businessId),
  }),
);

// 19. Credit Notes
export const creditNotes = pgTable(
  'credit_notes',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    invoiceId: integer('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    creditNoteNumber: text('credit_note_number').notNull(),
    noteDate: text('note_date').notNull(),
    customerName: text('customer_name').notNull(),
    reason: text('reason').notNull().default('Sales Return'),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    gstAmount: numeric('gst_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    status: text('status').notNull().default('Issued'), // Issued | Applied | Cancelled
    isSample: boolean('is_sample').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('credit_notes_biz_idx').on(table.businessId),
  }),
);

// 20. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    businessId: integer('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    userEmail: text('user_email').notNull().default(''),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull().default(''),
    details: text('details').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    bizIdx: index('audit_logs_biz_idx').on(table.businessId),
  }),
);
