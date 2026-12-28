# PhoneMaster Pro - Mobile Phone POS & Repair Management System

A Point of Sale (POS) and Repair Management web application built specifically for mobile phone retail and service shops.

## 🚀 Key Features

* **Online, Firebase-backed:** Static HTML, Tailwind CSS (CDN) and vanilla JavaScript, hosted on Vercel. All data is stored in Firebase Firestore and updates live on every device. An internet connection is required.
* **POS & Billing Terminal:**
  * Visual product card catalog with category filters and rapid search.
  * Direct Barcode / IMEI scanning support (press Enter to auto-add matched phone).
  * IMEI / Serial Selection Modal: Ensures serialized phones cannot be sold twice and tracks individual IMEIs on receipts.
  * Flexible checkout: Cash (with quick bills & change return calculator), Card, and Credit sales.
  * Celebratory confetti animation upon checkout completion.
  * Dual-format receipt printing: Compact **Thermal 80mm receipt** and professional **Standard A4 invoice**.
* **Inventory & Serial Tracking:**
  * Complete product catalog (Phones, Accessories, Spare Parts).
  * Serial / IMEI tracking with automatic count, deduplication, and serial viewer modal with one-click copy.
  * Real-time stock status filters and low-stock warning banners.
* **Service Center & Repair Workflow:**
  * **Automated Customer Intake:** Enter customer mobile number and name when creating a job note; the system automatically detects existing customers or creates a new customer using their **mobile number as their unique Customer ID**.
  * **Intake Claim Tickets:** Log device model, IMEI, defect description, estimated cost, and advance payment. Print customer claim slip.
  * **3 Dedicated Tabs:** Ongoing Repairs, Returns, and Completed History.
  * **Progress & Spare Parts Logging:** Log technician notes and allocate spare parts from inventory.
  * **Final Repair Invoicing:** Deducts advance payments, items labor + spare parts, deducts used parts from stock, and outputs a warranty certificate (30/90 days).
* **Purchases & Inward Stock:**
  * Log supplier deliveries, bill numbers, and purchase costs.
  * Automatically increments product stock and pushes new IMEIs into inventory.
* **Customer Directory & Credit Ledger (Creditors):**
  * Uses **Customer Mobile Number as unique Customer ID** across all tabs.
  * **Full Edit Capability:** Instant "Edit Details" button on each customer row and within the customer profile modal to update name, mobile number, email, and address.
  * Full customer profiles with purchase history, repair service records, and credit balance.
  * Credit Ledger: Tracks overdue balances, repayment due dates, and partial/full payment settlements with audit history.
* **Financial Reports & Analytics:**
  * Real-time KPI summary cards: Total Revenue, Gross Profit (Revenue - Cost of Goods), Completed Repairs, and Outstanding Debt.
  * Interactive Chart.js charts: Daily Revenue vs Profit trend and category revenue share.
  * Invoices History table with search, payment filters, view/reprint, and **Export to CSV**.
* **Settings & Backup:**
  * Customizable store name, address, phone, currency symbol (`$`, `₹`, `€`, `£`, etc.), tax rate, and receipt footer.
  * One-click **Export Backup (JSON)** and **Restore Backup (JSON)**.
  * Start with a completely clean database (0 sample records) ready for your own inventory and customers.

---

## 💻 How to Run

See [FIREBASE_SETUP.md](FIREBASE_SETUP.md) for Vercel and Firebase setup. To run locally, serve this folder with any static web server (for example `python -m http.server`). It uses the same live Firebase data.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| **F1** | Open Keyboard Shortcuts Help Modal |
| **F2** | Switch to Invoice Terminal |
| **F3** | Switch to Inventory & Stock Check |
| **F4** | Switch to Repair Service Center |
| **F7** | Register New Customer on the fly (POS) |
| **F9** | Proceed to Checkout & Payment (POS) |
| **ESC** | Close any active modal dialog |
| **Enter** in Search | Quick scan Barcode / IMEI to add item |

---

## 📂 Project Structure

```
c:\Users\MCS\Desktop\POS MINI\
├── index.html            # Main single-page application layout & modals
├── instructions.md       # Requirements specification
├── README.md             # Documentation and usage guide
├── css/
│   └── styles.css        # Thermal 80mm & A4 print CSS, animations, scrollbars
└── js/
    ├── firestore-db.js   # Firestore database layer (tables, transactions, live updates)
    ├── firebase-sync.js  # Firebase sign-in, startup, connection status
    ├── auth.js           # Staff login and permissions
    ├── db.js             # Default settings, first admin user, data helpers
    ├── app.js            # Router, clock, stats ticker, toasts, formatters, hotkeys
    ├── pos.js            # POS terminal, cart, serial selector, checkout, receipts
    ├── inventory.js      # Product CRUD, stock status filters, IMEI pool viewer
    ├── repairs.js        # Repair intake, claim slip, ongoing/returns/done, final billing
    ├── purchases.js      # Supplier stock-in, stock auto-increment, purchase history
    ├── customers.js      # Customer directory, profiles, credit ledger settlements
    ├── reports.js        # Financial KPIs, Chart.js graphs, invoice search, CSV export
    └── settings.js       # Store configuration, JSON backup/restore, factory reset
```
