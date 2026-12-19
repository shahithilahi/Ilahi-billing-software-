# ILAHI Billings Software — User Manual

## 1. Getting Started & Authentication
- Click **Continue with Google** to access your isolated cloud PostgreSQL workspace.
- Use **Open Sample Workspace** (or add `?autostart=1` to the URL) to explore the full app with preloaded Indian GST data before signing in.
- Manage additional businesses and team roles (`Super Admin`, `Business Owner`, `Manager`, `Accountant`, `Billing Staff`) under **Settings → Users & Roles**.

## 2. Business & GST Setup
Navigate to **Settings**:
- **Business Profile**: Configure legal name, GSTIN, business state (used to determine CGST+SGST vs IGST), address, phone, email, and logo.
- **Billing & Bank / UPI**: Configure invoice prefixes, starting numbers, default GST slab, financial year, bank account/IFSC, and UPI ID (generates scannable UPI QR codes on invoices).

## 3. Creating GST Invoices
1. Click **New Invoice** from the header or **Invoices → Create New Invoice**.
2. Choose an existing customer or click **+ Add new customer**.
3. Verify the customer's state:
   - Same state as business → **CGST + SGST** automatically split equally.
   - Different state → **IGST** automatically calculated.
4. Add products or custom services with HSN/SAC, quantity, unit, rate, discount %, and GST rate (0%, 5%, 12%, 18%, 28%).
5. Save the invoice. Stock is automatically deducted for physical products (Draft and Cancelled invoices do not deduct stock).

## 4. A4 Invoice Templates, PDF & Sharing
Click the eye icon on any invoice to preview:
- Switch between **GST Tax Invoice**, **Standard Invoice**, **Retail Bill**, **Proforma Invoice**, **Estimate / Quotation**, **Payment Receipt**, and **Credit Note**.
- Click **Print A4** for crisp browser printing, **Download PDF** for a real A4 PDF file, **WhatsApp** to share summary directly, or **Email** to open your mail client.

## 5. Payments, Purchases, Expenses & Reports
- **Payments**: Invoices remain **Unpaid** or **Partially Paid** until recorded payments cover the full payable total.
- **Purchases**: Recording a Purchase Bill automatically increases product stock; Purchase Returns reduce stock.
- **Expenses**: Track operating costs across 8 categories with receipt image uploads.
- **Reports**: Open **Reports** for all 13 live reports and export to **PDF**, **Excel (.xls)**, **CSV**, or **Print**.

> Note: GST summaries and tax invoices are formatted for Indian GST workflows. This app does not claim direct government GST portal integration or automated GST return filing.
