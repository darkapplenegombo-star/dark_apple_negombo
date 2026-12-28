# Instructions.md: Mobile Phone Shop POS & Repair Management System

## 1. Project Overview & Objectives
A comprehensive, offline-first Point of Sale (POS) and Repair Management web application tailored specifically for mobile phone retail and service shops. 
* **Tech Stack:** HTML5, Tailwind CSS (via CDN), Vanilla JavaScript (ES6+), and Dexie.js (IndexedDB wrapper for robust client-side browser storage).
* **Core Capabilities:** Inventory management, POS billing with serial/IMEI tracking, customer credit tracking, purchase logging, full repair workflow (Job Notes, Ongoing/Returns/Done tabs, and Final Repair Invoices), invoice history, and sales reporting.

---

## 2. System Architecture & Data Storage (Dexie.js Schema)
All data must be stored locally in the browser using IndexedDB via **Dexie.js**.

### Database Schema (`PhoneShopDB`)
1. **`customers`**
   * `id` (Auto-increment primary key or unique custom ID e.g., `CUST-1001`)
   * `name`, `phone`, `email`, `address`, `createdAt`
2. **`products`** (Stock / Inventory)
   * `id` (Primary Key)
   * `name`, `category` (Phone, Accessory, Spare Part), `buyPrice`, `sellPrice`, `stockQty`, `hasSerial` (boolean), `serials` (Array of strings / IMEIs in stock)
3. **`sales`**
   * `id` (Invoice Number / Primary Key, e.g., `INV-2026-001`)
   * `customerId`, `customerName`, `items` (JSON array: productId, name, qty, price, serialsSold), `subtotal`, `discount`, `grandTotal`, `paymentType` (Cash, Card, Credit), `amountPaid`, `balance`, `date`
4. **`creditLedger`**
   * `id`, `invoiceId`, `customerId`, `totalAmount`, `paidAmount`, `balanceDue`, `status` (Pending, Paid), `dueDate`, `updatedAt`
5. **`purchases`**
   * `id` (Purchase ID), `supplierName`, `items` (JSON array: productId, name, qty, buyPrice, serialsAdded), `totalCost`, `date`
6. **`repairs`**
   * `id` (Job ID / Repair Number e.g., `JOB-1001`)
   * `customerId`, `customerName`, `deviceModel`, `imeiSerial`, `defects`, `estimatedCost`, `advancePaid`, `technician`, `status` (`Ongoing`, `Returns`, `Completed`), `partsUsed` (JSON array), `laborCost`, `finalTotal`, `dateIn`, `dateOut`, `notes`

---

## 3. Business Requirements & Functional Modules

### 3.1 Dashboard & Navigation
* **Sidebar / Top Navbar** with quick access tabs:
  * POS / Sales
  * Inventory / Stock Check
  * Repairs
  * Purchases / Supplier Stock In
  * Customers & Credit Ledger
  * Reports & Invoice History

### 3.2 Inventory & Stock Check Module
* **Product Catalog:** Add, edit, and delete products.
* **Serial / IMEI Tracking:** Toggle `hasSerial`. When adding phones or high-value items, require entering individual Serial Numbers/IMEIs.
* **Stock Check View:** Real-time search table showing product name, category, buy/sell prices, current stock quantity, and available serial numbers. Alerts for low stock.

### 3.3 Sales & Billing Module (POS)
* **Customer Management:** 
  * Add new customers on the fly with a unique Customer ID (`CUST-XXXX`), Name, Phone, and Address.
  * Search existing customers by ID or phone number.
* **Invoice Creation & Serial Number Selection:**
  * Select items from stock.
  * For serialized items (phones), pop up a modal or dropdown to select the exact Serial/IMEI being sold.
  * Invoice Details to include: Shop Header, Invoice #, Date, Customer Details, Itemized list (Name, Qty, Unit Price, Serial Numbers, Total), Subtotal, Discount, Grand Total, Payment Method.
* **Automatic Stock Deduction:**
  * Upon confirming checkout/billing, instantly reduce `stockQty` in the products table and remove the selected Serial/IMEI from the product's active serial pool.
* **Credit Sales:** If payment type is "Credit", automatically create an entry in the `creditLedger` tracking the customer's balance due.

### 3.4 Purchases Module
* Log incoming stock from suppliers.
* Add purchase cost, quantity, and input new serial numbers/IMEIs into inventory.
* Automatically update stock quantities upon saving a purchase.

### 3.5 Repair Management Module
* **Job Note Generation (Intake):**
  * Collect customer details, device model, IMEI/Serial number, reported defects, estimated cost, and advance payment.
  * Generate and print a professional **Job Note** ticket with a unique Job ID.
* **Repair Section Tabs:**
  1. **Ongoing Repairs:** List of devices currently being diagnosed or repaired. Ability to update status, add parts used, and log technician notes.
  2. **Returns (Warranty / Re-checks):** List of devices returned by customers under repair warranty or post-repair issues, tracking reason and resolution.
  3. **Completed / Repair History (Done):** List of all finished repairs.
* **Final Repair Invoice:**
  * Convert a completed job into a Final Invoice.
  * Itemize labor cost and spare parts used (deducting spare parts from inventory if applicable).
  * Deduct any advance payment already made, calculate net balance due, and output a warranty receipt.

### 3.6 Invoice History & Reports
* **Past History of Invoices:** Search past sales invoices by Invoice ID, Customer Name, or Date range. Option to view full details and reprint/export.
* **Sales Reports:** 
  * Summary cards for Total Revenue, Total Profit (Selling Price - Buying Price), Total Repairs Done, and Outstanding Credit.
  * Date range filter for daily, weekly, and monthly reports.

---

## 4. Technical Requirements & Implementation Guidelines

### 4.1 UI/UX Design (Tailwind CSS)
* Responsive, clean, modern dark/light dashboard UI using Tailwind CSS utility classes.
* Use modals for adding items, selecting serial numbers, and viewing invoice details.
* Print-friendly CSS styles (`@media print`) for invoices, job notes, and reports so they format cleanly on standard thermal or A4 printers.

### 4.2 JavaScript & State Management Architecture
* Organize JavaScript into modular ES6 files or clearly separated script blocks:
  * `db.js`: Dexie database initialization and mock seed data.
  * `app.js`: Global router/tab switcher and DOM event listeners.
  * `pos.js`: Cart handling, customer selection, serial validation, checkout logic.
  * `inventory.js`: Stock CRUD and stock level alerts.
  * `repairs.js`: Job note creation, tab filtering (Ongoing, Returns, Done), and final repair invoicing.
  * `reports.js`: Calculations for revenue, profit, and invoice history searches.

### 4.3 Data Validation & Error Handling
* Ensure serial numbers / IMEIs cannot be sold twice (validate that the serial exists in stock before adding to cart).
* Prevent checkout if customer info or required product quantities are missing.
* Handle empty states gracefully with user-friendly messages across all tabs.