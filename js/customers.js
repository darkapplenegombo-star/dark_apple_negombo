/* ==========================================================================
   PhoneMaster POS - Customers & Credit Ledger Module
   ========================================================================== */

const CustomersModule = {
  activeSubTab: 'customers', // 'customers' or 'credit'
  searchQuery: '',
  editingCustomerId: null,
  activeCreditEntry: null,

  async init() {
    this.setupEventListeners();
    await this.loadData();
  },

  setupEventListeners() {
    const searchInput = document.getElementById('customers-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        if (this.activeSubTab === 'customers') {
          this.renderCustomersTable();
        } else {
          this.renderCreditTable();
        }
      });
    }

    // Auto-sync Customer ID with strict 10-digit Mobile Number in Add/Edit modal
    const phoneInput = document.getElementById('cust-form-phone');
    const idInput = document.getElementById('cust-form-id');
    if (phoneInput) {
      App.bindMobileInput(phoneInput, (clean) => {
        if (idInput) idInput.value = clean;
      });
    }
  },

  setSubTab(tab) {
    this.activeSubTab = tab;

    const btnCust = document.getElementById('subtab-btn-customers');
    const btnCredit = document.getElementById('subtab-btn-credit');

    if (tab === 'customers') {
      btnCust?.classList.add('border-indigo-500', 'text-indigo-400');
      btnCust?.classList.remove('border-transparent', 'text-slate-400');
      btnCredit?.classList.remove('border-indigo-500', 'text-indigo-400');
      btnCredit?.classList.add('border-transparent', 'text-slate-400');

      document.getElementById('view-customers-list')?.classList.remove('hidden');
      document.getElementById('view-credit-ledger')?.classList.add('hidden');
      this.renderCustomersTable();
    } else {
      btnCredit?.classList.add('border-indigo-500', 'text-indigo-400');
      btnCredit?.classList.remove('border-transparent', 'text-slate-400');
      btnCust?.classList.remove('border-indigo-500', 'text-indigo-400');
      btnCust?.classList.add('border-transparent', 'text-slate-400');

      document.getElementById('view-credit-ledger')?.classList.remove('hidden');
      document.getElementById('view-customers-list')?.classList.add('hidden');
      this.renderCreditTable();
    }
  },

  async loadData() {
    this.customersList = await db.customers.toArray();
    this.creditList = await db.creditLedger.toArray();

    this.updateCreditSummaryCards();
    if (this.activeSubTab === 'customers') {
      this.renderCustomersTable();
    } else {
      this.renderCreditTable();
    }
  },

  updateCreditSummaryCards() {
    if (!this.creditList) return;

    const openCredits = this.creditList.filter(c => c.status !== 'Paid' && c.status !== 'Voided');
    const totalOutstanding = openCredits.reduce((sum, c) => sum + (c.balanceDue || 0), 0);
    const pendingCount = openCredits.length;

    const totalOutstandingEl = document.getElementById('credit-total-outstanding');
    const pendingCountEl = document.getElementById('credit-pending-count');

    if (totalOutstandingEl) totalOutstandingEl.textContent = App.formatCurrency(totalOutstanding);
    if (pendingCountEl) pendingCountEl.textContent = `${pendingCount} Open Accounts`;
  },

  /**
   * Render Customers Directory Table
   */
  async renderCustomersTable() {
    const tbody = document.getElementById('customers-table-body');
    if (!tbody || !this.customersList) return;

    let items = this.customersList;
    if (this.searchQuery) {
      items = items.filter(c => 
        c.name?.toLowerCase().includes(this.searchQuery) ||
        c.phone?.toLowerCase().includes(this.searchQuery) ||
        c.customId?.toLowerCase().includes(this.searchQuery) ||
        c.email?.toLowerCase().includes(this.searchQuery)
      );
    }

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-12 text-center text-slate-500">
            <i class="fa-solid fa-users-slash text-3xl mb-2 block opacity-40"></i>
            No customers found matching search.
          </td>
        </tr>
      `;
      return;
    }

    // Preload credit balances per customer
    const credits = await db.creditLedger.toArray();

    tbody.innerHTML = items.map(c => {
      const custCredits = credits.filter(cr => cr.customerId === c.id && cr.status !== 'Paid');
      const creditDue = custCredits.reduce((sum, cr) => sum + (cr.balanceDue || 0), 0);

      return `
        <tr class="border-b border-slate-750/70 hover:bg-slate-800/50 transition-colors">
          <td class="py-3 px-4">
            <span class="font-mono text-xs font-bold text-indigo-400 bg-indigo-950/60 border border-indigo-800 px-2.5 py-1 rounded-md">
              <i class="fa-solid fa-id-badge text-[10px] mr-1 text-indigo-300"></i>${c.customId || c.phone || 'N/A'}
            </span>
          </td>
          <td class="py-3 px-4">
            <div class="font-bold text-white text-sm">${c.name}</div>
            <div class="text-[11px] text-slate-400">${c.email || 'No email registered'}</div>
          </td>
          <td class="py-3 px-4 text-xs font-mono font-semibold text-slate-200">
            ${c.phone || '—'}
          </td>
          <td class="py-3 px-4 text-xs text-slate-400 max-w-xs truncate">
            ${c.address || '—'}
          </td>
          <td class="py-3 px-4">
            ${creditDue > 0 ? `
              <span class="inline-flex items-center gap-1 text-xs font-bold font-mono text-rose-400 bg-rose-950/80 border border-rose-800 px-2.5 py-1 rounded-md">
                <i class="fa-solid fa-triangle-exclamation text-[10px]"></i>
                ${App.formatCurrency(creditDue)} Due
              </span>
            ` : `
              <span class="text-xs text-emerald-400 font-medium">Clear (No debt)</span>
            `}
          </td>
          <td class="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
            <button 
              type="button" 
              onclick="CustomersModule.openEditModal(${c.id})"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-950/70 hover:bg-amber-900 text-amber-300 border border-amber-800 rounded-lg text-xs font-semibold transition-all shadow-sm"
              title="Edit Customer Details"
            >
              <i class="fa-solid fa-pen-to-square text-[10px]"></i> Edit Details
            </button>
            <button 
              type="button" 
              onclick="CustomersModule.viewCustomerProfile(${c.id})"
              class="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-750 rounded transition-colors"
              title="View History Profile"
            >
              <i class="fa-solid fa-eye"></i>
            </button>
            <button 
              type="button" 
              onclick="CustomersModule.deleteCustomer(${c.id})"
              class="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-750 rounded transition-colors"
              title="Delete Customer"
            >
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Render Credit Ledger Table
   */
  renderCreditTable() {
    const tbody = document.getElementById('credit-table-body');
    if (!tbody || !this.creditList) return;

    let items = this.creditList.filter(c => c.status !== 'Voided');
    if (this.searchQuery) {
      items = items.filter(c => 
        c.customerName?.toLowerCase().includes(this.searchQuery) ||
        c.customerPhone?.toLowerCase().includes(this.searchQuery) ||
        c.invoiceId?.toLowerCase().includes(this.searchQuery)
      );
    }

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" class="py-12 text-center text-slate-500">
            <i class="fa-solid fa-file-invoice-dollar text-3xl mb-2 block opacity-40"></i>
            No credit ledger records found.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = items.map(credit => {
      const isPaid = credit.status === 'Paid';
      const isPastDue = credit.dueDate && new Date(credit.dueDate) < new Date() && !isPaid;

      return `
        <tr class="border-b border-slate-750/70 hover:bg-slate-800/50 transition-colors">
          <td class="py-3 px-4 font-mono font-bold text-xs text-indigo-400">
            ${credit.invoiceId}
          </td>
          <td class="py-3 px-4">
            <div class="font-medium text-white text-sm">${credit.customerName}</div>
            <div class="text-[11px] text-slate-400 font-mono">${credit.customerPhone || ''}</div>
          </td>
          <td class="py-3 px-4 text-xs font-mono text-slate-300">
            ${App.formatCurrency(credit.totalAmount)}
          </td>
          <td class="py-3 px-4 text-xs font-mono text-emerald-400">
            ${App.formatCurrency(credit.paidAmount)}
          </td>
          <td class="py-3 px-4">
            <span class="text-xs font-mono font-bold ${credit.balanceDue > 0 ? 'text-rose-400' : 'text-slate-400'}">
              ${App.formatCurrency(credit.balanceDue)}
            </span>
          </td>
          <td class="py-3 px-4">
            <div class="text-xs ${isPastDue ? 'text-rose-400 font-bold flex items-center gap-1' : 'text-slate-300'}">
              ${isPastDue ? '<i class="fa-solid fa-clock"></i> Overdue: ' : ''}${App.formatDate(credit.dueDate)}
            </div>
            <span class="inline-block mt-1 text-[10px] uppercase font-bold px-2 py-0.5 rounded ${
              isPaid ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
              credit.status === 'Partial' ? 'bg-sky-950 text-sky-400 border border-sky-800' :
              'bg-amber-950 text-amber-400 border border-amber-800'
            }">
              ${credit.status}
            </span>
          </td>
          <td class="py-3 px-4 text-right whitespace-nowrap space-x-1">
            ${!isPaid ? `
              <button
                type="button"
                onclick="CustomersModule.sendCreditReminderSms(${credit.id})"
                class="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-bold shadow-sm transition-colors"
                title="Send outstanding payment reminder message to ${credit.customerPhone || 'customer'}"
              >
                <i class="fa-solid fa-comment-sms mr-1"></i> Send Message
              </button>
              <button 
                type="button" 
                onclick="CustomersModule.openReceivePaymentModal(${credit.id})"
                class="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold shadow-sm transition-colors"
              >
                <i class="fa-solid fa-hand-holding-dollar mr-1"></i> Receive
              </button>
            ` : `
              <button 
                type="button" 
                onclick="CustomersModule.viewCreditHistory(${credit.id})"
                class="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded text-xs transition-colors"
              >
                History
              </button>
            `}
          </td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Add Customer Modal
   */
  openAddModal() {
    this.editingCustomerId = null;
    const form = document.getElementById('customer-form');
    if (form) form.reset();

    const idInput = document.getElementById('cust-form-id');
    if (idInput) idInput.value = '';

    document.getElementById('customer-modal-title').textContent = 'Add New Customer';
    App.openModal('modal-customer');
  },

  /**
   * Edit Customer Modal
   */
  async openEditModal(id) {
    const cust = await db.customers.get(id);
    if (!cust) return;

    this.editingCustomerId = id;
    document.getElementById('customer-modal-title').textContent = `Edit Customer Details — ${cust.name}`;

    const cleanPhone = App.normalizeMobile(cust.phone || cust.customId || '');
    document.getElementById('cust-form-id').value = cleanPhone;
    document.getElementById('cust-form-name').value = cust.name || '';
    document.getElementById('cust-form-phone').value = cleanPhone;
    document.getElementById('cust-form-email').value = cust.email || '';
    document.getElementById('cust-form-address').value = cust.address || '';

    App.openModal('modal-customer');
  },

  async saveCustomer(e) {
    e.preventDefault();

    const name = document.getElementById('cust-form-name').value.trim();
    const phone = App.normalizeMobile(document.getElementById('cust-form-phone').value);
    const email = document.getElementById('cust-form-email').value.trim();
    const address = document.getElementById('cust-form-address').value.trim();

    if (!name || !phone) {
      App.showToast('Customer Name and Mobile Number are required!', 'error');
      return;
    }

    if (!App.isValidMobile(phone)) {
      App.showToast('Customer Mobile Number must be exactly 10 digits (e.g. 0771234567)!', 'error');
      return;
    }

    try {
      // Customer mobile number serves as unique Customer ID
      const data = {
        customId: phone,
        name,
        phone,
        email,
        address,
        updatedAt: new Date().toISOString()
      };

      if (this.editingCustomerId) {
        // Check if new mobile number conflicts with another customer
        const allCustomers = await db.customers.toArray();
        const conflict = allCustomers.find(c => c.id !== this.editingCustomerId && (c.phone === phone || c.customId === phone));
        if (conflict) {
          App.showToast(`Another customer (${conflict.name}) already has mobile number ${phone}!`, 'warning');
          return;
        }

        await db.customers.update(this.editingCustomerId, data);

        // Keep customer name and phone in sync across their repairs, sales, and credit ledger
        const custId = this.editingCustomerId;
        await db.repairs.where('customerId').equals(custId).modify({ customerName: name, customerPhone: phone });
        await db.sales.where('customerId').equals(custId).modify({ customerName: name, customerPhone: phone });
        await db.creditLedger.where('customerId').equals(custId).modify({ customerName: name, customerPhone: phone });

        App.showToast(`Updated customer "${name}" successfully!`, 'success');
      } else {
        // Check for duplicate mobile number
        const allCustomers = await db.customers.toArray();
        const conflict = allCustomers.find(c => c.phone === phone || c.customId === phone);
        if (conflict) {
          App.showToast(`Customer with mobile number ${phone} already exists (${conflict.name})!`, 'warning');
          return;
        }

        data.createdAt = new Date().toISOString();
        await db.customers.add(data);
        App.showToast(`Customer "${name}" created with ID ${phone}!`, 'success');
      }

      App.closeModal('modal-customer');
      await this.loadData();
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Error saving customer:', err);
      App.showToast('Failed to save customer: ' + err.message, 'error');
    }
  },

  async deleteCustomer(id) {
    const cust = await db.customers.get(id);
    if (!cust) return;

    if (confirm(`Are you sure you want to delete customer "${cust.name}"?`)) {
      try {
        await db.customers.delete(id);
        App.showToast(`Deleted "${cust.name}".`, 'info');
        await this.loadData();
        window.dispatchEvent(new CustomEvent('db-updated'));
      } catch (err) {
        console.error('Error deleting customer:', err);
        App.showToast('Failed to delete customer: ' + err.message, 'error');
      }
    }
  },

  /**
   * View Comprehensive Customer Profile (Purchases, Repairs, Credits)
   */
  async viewCustomerProfile(customerId) {
    const cust = await db.customers.get(customerId);
    if (!cust) return;

    const sales = await db.sales.where('customerId').equals(customerId).toArray();
    const repairs = await db.repairs.where('customerId').equals(customerId).toArray();
    const credits = await db.creditLedger.where('customerId').equals(customerId).toArray();

    const totalSpent = sales.reduce((sum, s) => sum + (s.grandTotal || 0), 0);
    const balanceDue = credits.filter(c => c.status !== 'Paid').reduce((sum, c) => sum + (c.balanceDue || 0), 0);

    const titleEl = document.getElementById('cust-profile-title');
    const contentEl = document.getElementById('cust-profile-content');
    if (!titleEl || !contentEl) return;

    titleEl.textContent = `${cust.name} — Profile & History`;

    contentEl.innerHTML = `
      <div class="space-y-5 text-xs">
        <!-- Customer Info & Edit Option -->
        <div class="flex items-center justify-between p-3.5 bg-slate-850 rounded-xl border border-slate-750">
          <div>
            <div class="font-bold text-white text-sm flex items-center gap-2">
              ${cust.name}
              <span class="font-mono text-xs text-indigo-400 bg-indigo-950/80 border border-indigo-800 px-2 py-0.5 rounded">
                ID: ${cust.customId || cust.phone}
              </span>
            </div>
            <div class="text-slate-400 text-xs mt-1">
              <i class="fa-solid fa-phone mr-1 text-[10px]"></i>${cust.phone || 'No phone'} · 
              <i class="fa-solid fa-envelope mr-1 text-[10px]"></i>${cust.email || 'No email'} · 
              <i class="fa-solid fa-location-dot mr-1 text-[10px]"></i>${cust.address || 'No address'}
            </div>
          </div>
          <button 
            type="button" 
            onclick="App.closeModal('modal-cust-profile'); CustomersModule.openEditModal(${cust.id});" 
            class="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow transition-colors"
          >
            <i class="fa-solid fa-pen-to-square"></i> Edit Details
          </button>
        </div>

        <!-- Top Stats Banner -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-800 rounded-xl border border-slate-700">
          <div>
            <div class="text-slate-400">Total Purchases</div>
            <div class="text-lg font-bold text-white font-mono mt-0.5">${App.formatCurrency(totalSpent)}</div>
            <div class="text-[11px] text-slate-500">${sales.length} invoices</div>
          </div>
          <div>
            <div class="text-slate-400">Repairs Logged</div>
            <div class="text-lg font-bold text-sky-400 font-mono mt-0.5">${repairs.length}</div>
            <div class="text-[11px] text-slate-500">${repairs.filter(r => r.status === 'Ongoing').length} ongoing</div>
          </div>
          <div>
            <div class="text-slate-400">Outstanding Credit</div>
            <div class="text-lg font-bold ${balanceDue > 0 ? 'text-rose-400' : 'text-emerald-400'} font-mono mt-0.5">
              ${App.formatCurrency(balanceDue)}
            </div>
            <div class="text-[11px] text-slate-500">${credits.filter(c => c.status !== 'Paid').length} open credits</div>
          </div>
        </div>

        <!-- Invoices History -->
        <div>
          <h5 class="font-bold text-slate-300 text-xs uppercase tracking-wider mb-2">Past Invoices</h5>
          ${sales.length === 0 ? `
            <div class="text-slate-500 py-3 text-center">No purchases recorded yet.</div>
          ` : `
            <div class="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              ${sales.map(s => `
                <div class="flex items-center justify-between p-2.5 bg-slate-800/80 rounded-lg border border-slate-750">
                  <div>
                    <span class="font-mono font-bold text-indigo-400">${s.invoiceNumber}</span>
                    <span class="text-slate-400 ml-2">${s.date}</span>
                    <span class="text-[10px] text-slate-500 ml-1">(${s.paymentType})</span>
                  </div>
                  <div class="font-bold text-white font-mono">${App.formatCurrency(s.grandTotal)}</div>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        <!-- Repairs History -->
        <div>
          <h5 class="font-bold text-slate-300 text-xs uppercase tracking-wider mb-2">Repair Services</h5>
          ${repairs.length === 0 ? `
            <div class="text-slate-500 py-3 text-center">No repair jobs recorded yet.</div>
          ` : `
            <div class="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              ${repairs.map(r => `
                <div class="flex items-center justify-between p-2.5 bg-slate-800/80 rounded-lg border border-slate-750">
                  <div>
                    <span class="font-mono font-bold text-indigo-400">${r.jobId}</span>
                    <span class="font-medium text-slate-200 ml-2">${r.deviceModel}</span>
                    <span class="text-[10px] text-slate-400 ml-1">(${r.status})</span>
                  </div>
                  <div class="font-bold text-white font-mono">${App.formatCurrency(r.finalTotal || r.estimatedCost)}</div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;

    App.openModal('modal-cust-profile');
  },

  /**
   * Open Receive Payment Modal for Credit Entry
   */
  async openReceivePaymentModal(creditId) {
    const credit = await db.creditLedger.get(creditId);
    if (!credit) return;

    this.activeCreditEntry = credit;

    document.getElementById('credit-pay-invoice').textContent = credit.invoiceId;
    document.getElementById('credit-pay-customer').textContent = `${credit.customerName} (${credit.customerPhone || ''})`;
    document.getElementById('credit-pay-total').textContent = App.formatCurrency(credit.totalAmount);
    document.getElementById('credit-pay-paid').textContent = App.formatCurrency(credit.paidAmount);
    document.getElementById('credit-pay-balance').textContent = App.formatCurrency(credit.balanceDue);

    const amountInput = document.getElementById('credit-pay-amount');
    if (amountInput) {
      amountInput.value = credit.balanceDue.toFixed(2);
      amountInput.max = credit.balanceDue;
    }

    App.openModal('modal-receive-credit-payment');
  },

  /**
   * Save Partial / Full Credit Payment
   */
  async confirmReceivePayment(e) {
    e.preventDefault();
    if (!this.activeCreditEntry) return;

    const credit = this.activeCreditEntry;
    const paymentAmount = Number(document.getElementById('credit-pay-amount')?.value) || 0;
    const paymentMethod = document.getElementById('credit-pay-method')?.value || 'Cash';
    const note = document.getElementById('credit-pay-note')?.value.trim();

    if (paymentAmount <= 0) {
      App.showToast('Payment amount must be greater than 0!', 'error');
      return;
    }

    if (paymentAmount > credit.balanceDue) {
      App.showToast(`Payment cannot exceed balance due (${App.formatCurrency(credit.balanceDue)})!`, 'warning');
      return;
    }

    const newPaidAmount = Math.round((credit.paidAmount + paymentAmount) * 100) / 100;
    const newBalanceDue = Math.max(0, Math.round((credit.totalAmount - newPaidAmount) * 100) / 100);
    const newStatus = newBalanceDue <= 0 ? 'Paid' : 'Partial';

    const historyEntry = {
      amount: paymentAmount,
      paymentMethod,
      date: new Date().toISOString(),
      note: note || 'Credit settlement'
    };

    const updatedHistory = [...(credit.paymentsHistory || []), historyEntry];

    try {
      const nowIso = new Date().toISOString();
      const isRepairCredit = Boolean(credit.repairId || credit.source === 'repair');

      await db.transaction('rw', db.creditLedger, db.repairs, db.sales, async () => {
        const latest = await db.creditLedger.get(credit.id);
        if (!latest || latest.paidAmount !== credit.paidAmount || latest.totalAmount !== credit.totalAmount) {
          throw new Error('This balance was changed on another device. Close this window and open it again.');
        }

        if (newStatus === 'Paid' && isRepairCredit) {
          if (credit.repairId) {
            await db.repairs.update(credit.repairId, {
              paid: true,
              paidAt: nowIso,
              updatedAt: nowIso
            });
          }
          await db.creditLedger.delete(credit.id);
        } else {
          await db.creditLedger.update(credit.id, {
            paidAmount: newPaidAmount,
            balanceDue: newBalanceDue,
            status: newStatus,
            updatedAt: nowIso,
            paymentsHistory: updatedHistory
          });
        }

        if (credit.saleId) {
          await db.sales.update(credit.saleId, {
            amountPaid: newPaidAmount,
            balance: newBalanceDue
          });
        }
      });

      App.closeModal('modal-receive-credit-payment');
      App.showToast(
        newStatus === 'Paid' && isRepairCredit
          ? `Payment received! Repair marked Paid & removed from Credit List.`
          : `Payment of ${App.formatCurrency(paymentAmount)} received!`,
        'success'
      );

      await this.loadData();
      if (window.RepairsModule?.loadRepairs) {
        await RepairsModule.loadRepairs();
      }
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Error recording payment:', err);
      App.showToast('Failed to record payment: ' + err.message, 'error');
    }
  },

  /**
   * Send outstanding payment reminder SMS from the Creditors / Credit List
   */
  async sendCreditReminderSms(creditId) {
    const credit = await db.creditLedger.get(creditId);
    if (!credit) return;

    const rawPhone = (credit.customerPhone || '').trim();
    if (!rawPhone) {
      App.showToast('Customer does not have a mobile number!', 'warning');
      return;
    }

    const settings = App.settings || {};
    const template = settings.smsTemplatePaymentReminder || DEFAULT_SETTINGS.smsTemplatePaymentReminder;
    const message = template
      .replace(/\{customer_name\}/g, credit.customerName || 'Customer')
      .replace(/\{invoice_id\}/g, credit.invoiceId || '')
      .replace(/\{balance\}/g, App.formatCurrency(credit.balanceDue || 0))
      .replace(/\{shop_name\}/g, settings.shopName || 'Our Store')
      .replace(/\{shop_phone\}/g, settings.phone || '');

    const mode = settings.smsMode || 'device_sms';
    try {
      if (mode === 'android_gateway' || mode === 'custom_api') {
        const gatewayUrl = (settings.smsGatewayUrl || '').trim();
        const token = (settings.smsGatewayToken || '').trim();
        if (!gatewayUrl) {
          App.showToast('SMS Gateway URL not configured. Opening Direct SIM SMS app.', 'warning');
          RepairsModule?.openNativeSmsLink(rawPhone, message);
          return;
        }
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = token;
        const payload = mode === 'android_gateway'
          ? { to: rawPhone, message }
          : { to: rawPhone, phone: rawPhone, message, text: message, token };
        const response = await fetch(gatewayUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error(`Gateway returned HTTP ${response.status}`);
        App.showToast(`Payment reminder SMS sent to ${rawPhone}!`, 'success');
      } else {
        if (window.RepairsModule?.openNativeSmsLink) {
          RepairsModule.openNativeSmsLink(rawPhone, message);
        }
        App.showToast(`Payment reminder SMS prepared for ${rawPhone}!`, 'info');
      }
    } catch (err) {
      console.error('Credit reminder SMS error:', err);
      App.showToast(`Could not send via gateway (${err.message}). Opening SMS app...`, 'warning');
      if (window.RepairsModule?.openNativeSmsLink) {
        RepairsModule.openNativeSmsLink(rawPhone, message);
      }
    }
  },

  /**
   * View Payment History for a Credit Entry
   */
  async viewCreditHistory(creditId) {
    const credit = await db.creditLedger.get(creditId);
    if (!credit) return;

    const history = credit.paymentsHistory || [];
    const modalTitle = document.getElementById('credit-history-title');
    const container = document.getElementById('credit-history-list');

    if (modalTitle) modalTitle.textContent = `Payment History — ${credit.invoiceId} (${credit.customerName})`;

    if (container) {
      if (history.length === 0) {
        container.innerHTML = `<div class="py-6 text-center text-slate-500 text-xs">No payments recorded.</div>`;
      } else {
        container.innerHTML = `
          <div class="space-y-2 text-xs">
            ${history.map((h, i) => `
              <div class="flex items-center justify-between p-3 bg-slate-800 rounded-lg border border-slate-700">
                <div>
                  <div class="font-bold text-emerald-400 font-mono text-sm">${App.formatCurrency(h.amount)}</div>
                  <div class="text-slate-400 mt-0.5">${h.paymentMethod} · ${h.note || 'Payment'}</div>
                </div>
                <div class="text-right text-slate-400 text-[11px]">
                  ${App.formatDateTime(h.date)}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }
    }

    App.openModal('modal-credit-history');
  }
};

window.CustomersModule = CustomersModule;

