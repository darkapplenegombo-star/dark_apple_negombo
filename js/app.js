/* ==========================================================================
   PhoneMaster POS - Core Application Framework & Global Utilities
   ========================================================================== */

const App = {
  currentTab: 'pos',
  settings: {},

  async init() {
    try {
      // 1. Load settings (firebase-sync.js has already opened the database)
      this.settings = await getAllSettings();

      // 2. Setup Navigation
      this.setupNavigation();

      // 3. Setup Clock & Header Ticker
      this.setupClock();
      this.updateQuickStats();

      // 4. Setup Keyboard Shortcuts
      this.setupShortcuts();

      // 5. Initialize all submodules once so their event listeners are active
      if (window.PosModule?.init) await window.PosModule.init();
      if (window.InventoryModule?.init) await window.InventoryModule.init();
      if (window.RepairsModule?.init) await window.RepairsModule.init();
      if (window.PurchasesModule?.init) await window.PurchasesModule.init();
      if (window.CustomersModule?.init) await window.CustomersModule.init();
      if (window.ReportsModule?.init) await window.ReportsModule.init();
      if (window.SettingsModule?.init) await window.SettingsModule.init();
      if (window.AuthModule?.init) await window.AuthModule.init();

      // 6. Set initial active tab
      await this.switchTab('pos');

      // 7. Listen for storage/data update notifications
      window.addEventListener('db-updated', () => this.updateQuickStats());

      console.log('PhoneMaster POS initialized successfully.');
    } catch (err) {
      console.error('Initialization error:', err);
      this.showToast('Error initializing database: ' + err.message, 'error');
    }
  },

  /**
   * Navigation router between system tabs
   */
  setupNavigation() {
    const navLinks = document.querySelectorAll('[data-tab-target]');
    navLinks.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const tab = btn.getAttribute('data-tab-target');
        this.switchTab(tab);
      });
    });
  },

  async switchTab(tabName) {
    if (window.AuthModule?.currentUser && !window.AuthModule.canAccessTab(tabName)) {
      this.showToast('Admin permission required to access this section!', 'warning');
      return;
    }
    this.currentTab = tabName;

    // Update nav button active states
    document.querySelectorAll('[data-tab-target]').forEach(btn => {
      const target = btn.getAttribute('data-tab-target');
      if (target === tabName) {
        btn.classList.add('bg-indigo-600', 'text-white', 'shadow-md');
        btn.classList.remove('text-slate-400', 'hover:bg-slate-800', 'hover:text-white');
      } else {
        btn.classList.remove('bg-indigo-600', 'text-white', 'shadow-md');
        btn.classList.add('text-slate-400', 'hover:bg-slate-800', 'hover:text-white');
      }
    });

    // Hide all tab sections, show selected
    document.querySelectorAll('.tab-content').forEach(section => {
      section.classList.add('hidden');
    });

    const activeSection = document.getElementById(`tab-${tabName}`);
    if (activeSection) {
      activeSection.classList.remove('hidden');
    }

    // Trigger tab-specific refresh
    switch (tabName) {
      case 'pos':
        if (window.PosModule?.renderProductGrid) {
          window.PosModule.renderProductGrid();
          window.PosModule.loadCustomerSelector();
        }
        break;
      case 'inventory':
        if (window.InventoryModule?.loadProducts) window.InventoryModule.loadProducts();
        break;
      case 'repairs':
        if (window.RepairsModule?.loadRepairs) window.RepairsModule.loadRepairs();
        break;
      case 'purchases':
        if (window.PurchasesModule?.loadPurchasesHistory) window.PurchasesModule.loadPurchasesHistory();
        break;
      case 'customers':
        if (window.CustomersModule?.loadData) window.CustomersModule.loadData();
        break;
      case 'reports':
        if (window.ReportsModule?.loadReports) window.ReportsModule.loadReports();
        break;
      case 'settings':
        if (window.SettingsModule?.loadSettingsForm) window.SettingsModule.loadSettingsForm();
        break;
    }

    await this.updateQuickStats();
  },

  async refreshAllViews() {
    this.settings = await getAllSettings();
    try {
      if (window.PosModule?.renderProductGrid) await window.PosModule.renderProductGrid();
      if (window.PosModule?.loadCustomerSelector) await window.PosModule.loadCustomerSelector();
      if (window.InventoryModule?.loadProducts) await window.InventoryModule.loadProducts();
      if (window.RepairsModule?.loadRepairs) await window.RepairsModule.loadRepairs();
      if (window.PurchasesModule?.loadPurchasesHistory) await window.PurchasesModule.loadPurchasesHistory();
      if (window.CustomersModule?.loadData) await window.CustomersModule.loadData();
      if (window.ReportsModule?.loadReports) await window.ReportsModule.loadReports();
      if (window.SettingsModule?.loadSettingsForm) await window.SettingsModule.loadSettingsForm();
      if (window.AuthModule?.renderUsersTable) await window.AuthModule.renderUsersTable();
      if (window.AuthModule?.applyRoleUI) window.AuthModule.applyRoleUI();
    } catch (err) {
      console.error('Error refreshing views:', err);
    }
    await this.updateQuickStats();
  },

  /**
   * Real-time clock & date display
   */
  setupClock() {
    const clockEl = document.getElementById('live-clock');
    const dateEl = document.getElementById('live-date');
    const update = () => {
      const now = new Date();
      if (clockEl) {
        clockEl.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
      if (dateEl) {
        dateEl.textContent = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      }
    };
    update();
    setInterval(update, 1000);
  },

  /**
   * Header Quick KPI Counters
   */
  async updateQuickStats() {
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      
      // Today's Sales (exclude voided bills)
      const todaySales = await db.sales.where('date').equals(todayStr).toArray();
      const todaySalesTotal = todaySales
        .filter(curr => !curr.voided)
        .reduce((acc, curr) => acc + (curr.grandTotal || 0), 0);
      const statTodaySales = document.getElementById('stat-today-sales');
      if (statTodaySales) {
        statTodaySales.textContent = this.formatCurrency(todaySalesTotal);
      }

      // Active Ongoing Repairs
      const ongoingRepairs = await db.repairs.where('status').equals('Ongoing').count();
      const statOngoing = document.getElementById('stat-ongoing-repairs');
      if (statOngoing) {
        statOngoing.textContent = ongoingRepairs;
      }

      // Low Stock Alert Count (< 5 units)
      const products = await db.products.toArray();
      const lowStockCount = products.filter(p => p.stockQty <= 3).length;
      const statLowStock = document.getElementById('stat-low-stock');
      if (statLowStock) {
        statLowStock.textContent = lowStockCount;
        if (lowStockCount > 0) {
          statLowStock.parentElement.classList.add('text-amber-400');
        } else {
          statLowStock.parentElement.classList.remove('text-amber-400');
        }
      }
    } catch (err) {
      console.error('Error updating quick stats:', err);
    }
  },

  /**
   * Global Keyboard Shortcuts
   */
  setupShortcuts() {
    window.addEventListener('keydown', (e) => {
      // Don't trigger shortcuts when typing in inputs/textareas unless F-keys
      const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);

      if (e.key === 'F1') {
        e.preventDefault();
        this.openModal('modal-hotkeys');
      } else if (e.key === 'F2') {
        e.preventDefault();
        this.switchTab('pos');
      } else if (e.key === 'F3') {
        e.preventDefault();
        this.switchTab('inventory');
      } else if (e.key === 'F4') {
        e.preventDefault();
        this.switchTab('repairs');
      } else if (e.key === 'F7' && this.currentTab === 'pos') {
        e.preventDefault();
        window.PosModule?.openNewCustomerModal();
      } else if (e.key === 'F9' && this.currentTab === 'pos') {
        e.preventDefault();
        window.PosModule?.proceedToCheckout();
      } else if (e.key === 'Escape') {
        this.closeAllModals();
      }
    });
  },

  /**
   * Mobile number normalization & validation (Strict 10 digits)
   */
  normalizeMobile(val) {
    return String(val || '').replace(/\D/g, '').slice(0, 10);
  },

  isValidMobile(val) {
    return /^\d{10}$/.test(String(val || '').trim());
  },

  bindMobileInput(inputEl, onChange) {
    if (!inputEl || inputEl.dataset.mobileBound === 'true') return;
    inputEl.dataset.mobileBound = 'true';
    inputEl.setAttribute('maxlength', '10');
    inputEl.setAttribute('inputmode', 'numeric');
    inputEl.setAttribute('pattern', '[0-9]{10}');

    const enforce = () => {
      const clean = this.normalizeMobile(inputEl.value);
      if (inputEl.value !== clean) {
        inputEl.value = clean;
      }
      if (typeof onChange === 'function') {
        onChange(clean);
      }
    };

    inputEl.addEventListener('input', enforce);
    inputEl.addEventListener('blur', enforce);
  },

  /**
   * Generate next unique sequential ID based on highest existing numeric suffix
   */
  async generateNextSeqId(table, field, prefix, minNextNum = 1, padLength = 4) {
    const records = await table.toArray();
    let maxNum = minNextNum - 1;
    for (const rec of records) {
      const raw = String(rec?.[field] || '');
      if (!raw.startsWith(prefix)) continue;
      const suffix = raw.slice(prefix.length);
      if (/^\d+$/.test(suffix)) {
        const num = parseInt(suffix, 10);
        if (num > maxNum) maxNum = num;
      }
    }
    const nextNum = maxNum + 1;
    const formatted = padLength > 0 ? String(nextNum).padStart(padLength, '0') : String(nextNum);
    return `${prefix}${formatted}`;
  },

  /**
   * Currency formatter using shop setting
   */
  formatCurrency(num) {
    const val = Number(num) || 0;
    const rawSym = (this.settings?.currencySymbol || 'LKR').trim();
    const sym = /^[A-Za-z]+$/.test(rawSym) ? `${rawSym} ` : rawSym;
    return `${sym}${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  },

  /**
   * Date and Time formatters
   */
  formatDate(dateInput) {
    if (!dateInput) return '—';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  },

  formatDateTime(dateInput) {
    if (!dateInput) return '—';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  },

  /**
   * Toast notification system
   */
  showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `flex items-center gap-3 px-4 py-3 rounded-lg shadow-xl text-white font-medium text-sm toast-enter pointer-events-auto ${
      type === 'success' ? 'bg-emerald-600' :
      type === 'error' ? 'bg-rose-600' :
      type === 'warning' ? 'bg-amber-600' : 'bg-indigo-600'
    }`;

    const icon = type === 'success' ? 'fa-check-circle' :
                 type === 'error' ? 'fa-circle-xmark' :
                 type === 'warning' ? 'fa-triangle-exclamation' : 'fa-circle-info';

    toast.innerHTML = `
      <i class="fa-solid ${icon} text-lg"></i>
      <span class="flex-1">${message}</span>
      <button class="opacity-75 hover:opacity-100 transition-opacity ml-2" onclick="this.parentElement.remove()">
        <i class="fa-solid fa-xmark"></i>
      </button>
    `;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.remove('toast-enter');
      toast.classList.add('toast-exit');
      setTimeout(() => toast.remove(), 250);
    }, 3500);
  },

  /**
   * Modal Management
   */
  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  },

  closeAllModals() {
    document.querySelectorAll('.app-modal').forEach(m => {
      m.classList.add('hidden');
      m.classList.remove('flex');
    });
  },

  /**
   * Print Handler (Isolated hidden iframe so receipt never leaks onto the main screen)
   */
  printReceipt(html, format = 'a5') {
    let iframe = document.getElementById('pos-print-iframe');
    if (iframe) {
      iframe.remove();
    }

    iframe = document.createElement('iframe');
    iframe.id = 'pos-print-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const isThermal = format === 'thermal';
    const pageRule = isThermal ? '@page { margin: 4mm; size: 80mm auto; }' : '@page { size: A5; margin: 5mm; }';

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>Print Receipt (A5)</title>
        <script src="https://cdn.tailwindcss.com"><\/script>
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
        <style>
          body {
            margin: 0;
            padding: 0;
            background: #ffffff;
            color: #000000;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .thermal-receipt {
            width: 78mm !important;
            max-width: 78mm !important;
            margin: 0 auto !important;
            padding: 3mm 4mm !important;
            font-family: 'Courier New', Courier, monospace !important;
            font-size: 11px !important;
            line-height: 1.25 !important;
            color: #000 !important;
            border: none !important;
          }
          .thermal-receipt h1, .thermal-receipt h2, .thermal-receipt h3 {
            margin: 2px 0 !important;
            text-align: center !important;
          }
          .thermal-receipt .divider {
            border-top: 1px dashed #000 !important;
            margin: 6px 0 !important;
          }
          .thermal-receipt .double-divider {
            border-top: 2px dashed #000 !important;
            margin: 6px 0 !important;
          }
          .a5-invoice, .a4-invoice {
            width: 100% !important;
            max-width: 148mm !important;
            margin: 0 auto !important;
            padding: 6mm 8mm !important;
            font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
            font-size: 11px !important;
            line-height: 1.35 !important;
            color: #1e293b !important;
            border: none !important;
            box-sizing: border-box !important;
          }
          ${pageRule}
        </style>
      </head>
      <body>
        <div class="${isThermal ? 'thermal-receipt' : 'a5-invoice'}">
          ${html}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.focus();
              window.print();
            }, 150);
          };
        <\/script>
      </body>
      </html>
    `);
    doc.close();
  }
};

// Attach to window for global access
window.App = App;

// App.init() is called by firebase-sync.js after sign-in, once the shop data has loaded
