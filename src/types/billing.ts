export type RoleName =
  | 'Super Admin'
  | 'Business Owner'
  | 'Manager'
  | 'Accountant'
  | 'Billing Staff';

export type InvoiceStatus =
  | 'Draft'
  | 'Unpaid'
  | 'Partially Paid'
  | 'Paid'
  | 'Overdue'
  | 'Cancelled';

export type InvoiceTemplateType =
  | 'standard'
  | 'gst_tax'
  | 'retail'
  | 'proforma'
  | 'estimate'
  | 'receipt'
  | 'credit_note';

export type PaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Bank Transfer'
  | 'Credit Card'
  | 'Debit Card'
  | 'Cheque'
  | 'Credit';

export type DateFilterKey =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'this_year'
  | 'all_time'
  | 'custom';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  avatarUrl: string;
  activeBusinessId: number | null;
}

export interface Business {
  id: number;
  name: string;
  legalName: string;
  gstin: string;
  state: string;
  stateCode: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  pincode: string;
  logoUrl: string;
  ownerUserId: number;
  hasSampleData: boolean;
  roleName?: RoleName;
}

export interface BusinessSettings {
  id: number;
  businessId: number;
  bankName: string;
  bankAccount: string;
  ifsc: string;
  upiId: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  quotationPrefix: string;
  nextQuotationNumber: number;
  creditNotePrefix: string;
  nextCreditNoteNumber: number;
  purchasePrefix: string;
  nextPurchaseNumber: number;
  defaultTaxRate: number;
  currency: string;
  currencySymbol: string;
  financialYear: string;
  invoiceFooter: string;
  termsAndConditions: string;
  signatureName: string;
  defaultTemplate: InvoiceTemplateType;
}

export interface TeamMember {
  id: number;
  businessId: number;
  userId: number | null;
  invitedEmail: string;
  displayName: string;
  roleName: RoleName;
  status: string;
  createdAt: string;
}

export interface Category {
  id: number;
  businessId: number;
  name: string;
  description: string;
  isSample?: boolean;
}

export interface Customer {
  id: number;
  businessId: number;
  name: string;
  mobile: string;
  email: string;
  billingAddress: string;
  shippingAddress: string;
  gstin: string;
  state: string;
  customerType: 'Business' | 'Retail' | 'Wholesale';
  openingBalance: number;
  isSample?: boolean;
  createdAt: string;
}

export interface Supplier {
  id: number;
  businessId: number;
  name: string;
  contactPerson: string;
  mobile: string;
  email: string;
  address: string;
  gstin: string;
  state: string;
  openingBalance: number;
  isSample?: boolean;
  createdAt: string;
}

export interface Product {
  id: number;
  businessId: number;
  categoryId: number | null;
  name: string;
  productCode: string;
  sku: string;
  barcode: string;
  categoryName: string;
  hsnCode: string;
  itemType: 'product' | 'service';
  description: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  unit: string;
  openingStock: number;
  currentStock: number;
  minStockLevel: number;
  isSample?: boolean;
  createdAt: string;
}

export interface InvoiceItemInput {
  productId: number | null;
  name: string;
  description: string;
  hsnCode: string;
  itemType: 'product' | 'service';
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
  gstRate: number;
}

export interface InvoiceItemCalculated extends InvoiceItemInput {
  id?: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  lineTotal: number;
}

export interface Invoice {
  id: number;
  businessId: number;
  customerId: number | null;
  invoiceNumber: string;
  invoiceType: string;
  invoiceDate: string;
  dueDate: string;
  customerName: string;
  customerMobile: string;
  customerEmail: string;
  customerAddress: string;
  customerGstin: string;
  customerState: string;
  businessState: string;
  isInterState: boolean;
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  gstTotal: number;
  shippingCharges: number;
  additionalCharges: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  amountInWords: string;
  status: InvoiceStatus;
  notes: string;
  terms: string;
  stockDeducted: boolean;
  isSample?: boolean;
  items: InvoiceItemCalculated[];
  createdAt: string;
}

export interface Payment {
  id: number;
  businessId: number;
  receiptNumber: string;
  direction: 'in' | 'out';
  invoiceId: number | null;
  customerId: number | null;
  purchaseId: number | null;
  supplierId: number | null;
  partyName: string;
  amount: number;
  method: PaymentMethod;
  paymentDate: string;
  referenceNo: string;
  notes: string;
  isSample?: boolean;
  createdAt: string;
}

export interface PurchaseItemInput {
  productId: number | null;
  name: string;
  hsnCode: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  gstRate: number;
}

export interface PurchaseItemCalculated extends PurchaseItemInput {
  id?: number;
  gstAmount: number;
  lineTotal: number;
}

export interface Purchase {
  id: number;
  businessId: number;
  supplierId: number | null;
  purchaseNumber: string;
  purchaseType: 'bill' | 'order' | 'return';
  purchaseDate: string;
  dueDate: string;
  supplierName: string;
  supplierGstin: string;
  supplierState: string;
  subtotal: number;
  gstTotal: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
  notes: string;
  isSample?: boolean;
  items: PurchaseItemCalculated[];
  createdAt: string;
}

export interface Expense {
  id: number;
  businessId: number;
  categoryId: number | null;
  categoryName: string;
  title: string;
  amount: number;
  paymentMethod: PaymentMethod;
  expenseDate: string;
  vendorName: string;
  receiptUrl: string;
  notes: string;
  isSample?: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: number;
  businessId: number;
  productId: number;
  productName: string;
  movementType: 'opening' | 'sale' | 'purchase' | 'return_in' | 'return_out' | 'adjustment';
  quantityChange: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: number | null;
  note: string;
  isSample?: boolean;
  createdAt: string;
}

export interface Quotation {
  id: number;
  businessId: number;
  customerId: number | null;
  quotationNumber: string;
  quotationDate: string;
  validUntil: string;
  customerName: string;
  customerState: string;
  items: InvoiceItemCalculated[];
  taxableAmount: number;
  gstTotal: number;
  grandTotal: number;
  status: 'Open' | 'Accepted' | 'Declined' | 'Converted';
  convertedInvoiceId: number | null;
  notes: string;
  isSample?: boolean;
  createdAt: string;
}

export interface CreditNote {
  id: number;
  businessId: number;
  invoiceId: number | null;
  customerId: number | null;
  creditNoteNumber: string;
  noteDate: string;
  customerName: string;
  reason: string;
  amount: number;
  gstAmount: number;
  totalAmount: number;
  status: 'Issued' | 'Applied' | 'Cancelled';
  isSample?: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  businessId: number;
  userEmail: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface WorkspaceData {
  business: Business;
  settings: BusinessSettings;
  team: TeamMember[];
  categories: Category[];
  customers: Customer[];
  suppliers: Supplier[];
  products: Product[];
  invoices: Invoice[];
  payments: Payment[];
  purchases: Purchase[];
  expenses: Expense[];
  stockMovements: StockMovement[];
  quotations: Quotation[];
  creditNotes: CreditNote[];
  auditLogs: AuditLog[];
}

export type AppSection =
  | 'dashboard'
  | 'invoices'
  | 'quotations'
  | 'customers'
  | 'products'
  | 'purchases'
  | 'payments'
  | 'expenses'
  | 'reports'
  | 'settings';
