/* ==========================================================================
   PhoneMaster POS - Repair Management & Service Center Module
   ========================================================================== */

const RepairsModule = {
  activeSubTab: 'Ongoing', // Ongoing, Returns, Completed
  searchQuery: '',
  selectedJobForEdit: null,
  selectedJobForInvoice: null,
  activeClaimJob: null,

  async init() {
    this.setupEventListeners();
    await this.loadRepairs();
  },

  setupEventListeners() {
    // Repair Search
    const searchInput = document.getElementById('repairs-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        this.renderRepairsTable();
      });
    }

    // Live customer mobile number lookup in New Repair modal (strict 10 digits)
    const phoneInput = document.getElementById('job-customer-phone');
    if (phoneInput) {
      App.bindMobileInput(phoneInput, (clean) => {
        this.lookupCustomerByPhone(clean);
      });
    }
  },

  async lookupCustomerByPhone(phone) {
    const clean = App.normalizeMobile(phone);
    const badge = document.getElementById('job-customer-status-badge');
    const nameInput = document.getElementById('job-customer-name');
    if (!clean) {
      if (badge) badge.innerHTML = '';
      return;
    }

    if (clean.length < 10) {
      if (badge) {
        badge.innerHTML = `
          <span class="text-amber-300 flex items-center gap-1">
            <i class="fa-solid fa-hashtag text-[10px]"></i> Enter 10-digit mobile number (${clean.length}/10 digits)
          </span>
        `;
      }
      return;
    }

    const customers = await db.customers.toArray();
    const existing = customers.find(c => 
      c.phone?.trim() === clean || 
      c.customId?.trim() === clean
    );

    if (existing) {
      if (badge) {
        badge.innerHTML = `
          <span class="text-emerald-400 font-semibold flex items-center gap-1">
            <i class="fa-solid fa-circle-check"></i> Existing Customer: <strong>${existing.name}</strong>
          </span>
        `;
      }
      if (nameInput && (!nameInput.value || nameInput.dataset.autoFilled === 'true')) {
        nameInput.value = existing.name;
        nameInput.dataset.autoFilled = 'true';
      }
    } else {
      if (badge) {
        badge.innerHTML = `
          <span class="text-indigo-300 flex items-center gap-1">
            <i class="fa-solid fa-user-plus text-[10px]"></i> New Customer will be created with ID: <strong class="font-mono text-white">${clean}</strong>
          </span>
        `;
      }
      if (nameInput && nameInput.dataset.autoFilled === 'true') {
        nameInput.value = '';
        nameInput.dataset.autoFilled = 'false';
      }
    }
  },

  setSubTab(subTab) {
    this.activeSubTab = subTab;

    // Update tab button styles
    ['Ongoing', 'Returns', 'Completed'].forEach(tab => {
      const btn = document.getElementById(`repair-tab-btn-${tab.toLowerCase()}`);
      if (btn) {
        if (tab === subTab) {
          btn.className = 'px-3 sm:px-4 py-2 border-b-2 border-indigo-500 font-bold text-xs sm:text-sm text-indigo-400 flex items-center gap-1.5 sm:gap-2 shrink-0';
        } else {
          btn.className = 'px-3 sm:px-4 py-2 border-b-2 border-transparent font-medium text-xs sm:text-sm text-slate-400 hover:text-slate-200 flex items-center gap-1.5 sm:gap-2 shrink-0';
        }
      }
    });

    this.renderRepairsTable();
  },

  async loadRepairs() {
    this.repairsList = await db.repairs.toArray();
    this.updateTabCounters();
    this.renderRepairsTable();
  },

  updateTabCounters() {
    if (!this.repairsList) return;

    const ongoingCount = this.repairsList.filter(r => r.status === 'Ongoing').length;
    const returnsCount = this.repairsList.filter(r => r.status === 'Returns').length;
    const completedCount = this.repairsList.filter(r => r.status === 'Completed').length;

    const ongoingEl = document.getElementById('counter-repairs-ongoing');
    const returnsEl = document.getElementById('counter-repairs-returns');
    const completedEl = document.getElementById('counter-repairs-completed');

    if (ongoingEl) ongoingEl.textContent = ongoingCount;
    if (returnsEl) returnsEl.textContent = returnsCount;
    if (completedEl) completedEl.textContent = completedCount;
  },

  renderRepairsTable() {
    const tbody = document.getElementById('repairs-table-body');
    if (!tbody || !this.repairsList) return;

    let items = this.repairsList.filter(r => r.status === this.activeSubTab);

    if (this.searchQuery) {
      items = items.filter(r => {
        const matchJobId = r.jobId?.toLowerCase().includes(this.searchQuery);
        const matchCustomer = r.customerName?.toLowerCase().includes(this.searchQuery);
        const matchPhone = r.customerPhone?.toLowerCase().includes(this.searchQuery);
        const matchDevice = r.deviceModel?.toLowerCase().includes(this.searchQuery);
        const matchImei = r.imeiSerial?.toLowerCase().includes(this.searchQuery);
        return matchJobId || matchCustomer || matchPhone || matchDevice || matchImei;
      });
    }

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" class="py-12 text-center text-slate-500">
            <i class="fa-solid fa-screwdriver-wrench text-3xl mb-2 block opacity-40"></i>
            No ${this.activeSubTab} repair tickets found.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = items.map(job => {
      const partsTotal = (job.partsUsed || []).reduce((acc, p) => acc + (p.cost * p.qty), 0);
      const estOrFinal = job.status === 'Completed' ? job.finalTotal : job.estimatedCost;

      return `
        <tr class="border-b border-slate-750/70 hover:bg-slate-800/50 transition-colors">
          <td class="py-3 px-4">
            <div class="font-bold font-mono text-indigo-400 text-sm">${job.jobId}</div>
            <div class="text-[11px] text-slate-400 mt-0.5">${App.formatDate(job.dateIn)}</div>
          </td>
          <td class="py-3 px-4">
            <div class="font-medium text-white text-sm">${job.customerName}</div>
            <div class="text-[11px] text-slate-400 font-mono">${job.customerPhone || 'No phone'}</div>
          </td>
          <td class="py-3 px-4">
            <div class="font-semibold text-slate-200 text-sm">${job.deviceModel}</div>
            <div class="text-[11px] text-slate-400 font-mono">IMEI: ${job.imeiSerial || 'N/A'}</div>
          </td>
          <td class="py-3 px-4 max-w-xs">
            <div class="text-xs text-slate-300 line-clamp-2" title="${job.defects}">
              ${job.defects}
            </div>
            ${job.returnReason ? `
              <div class="text-[11px] text-rose-400 font-medium mt-1 bg-rose-950/50 border border-rose-800/60 px-2 py-0.5 rounded">
                <i class="fa-solid fa-rotate-left mr-1"></i>Return Reason: ${job.returnReason}
              </div>
            ` : ''}
            ${job.technician ? `
              <div class="text-[10px] text-slate-500 mt-1">
                <i class="fa-solid fa-user-gear mr-1"></i>Tech: ${job.technician}
              </div>
            ` : ''}
          </td>
          <td class="py-3 px-4">
            <span class="text-xs font-semibold px-2.5 py-0.5 rounded-full ${
              job.status === 'Ongoing' ? 'bg-sky-950 text-sky-400 border border-sky-800' :
              job.status === 'Returns' ? 'bg-rose-950 text-rose-400 border border-rose-800' :
              'bg-emerald-950 text-emerald-400 border border-emerald-800'
            }">
              ${job.status}
            </span>
            ${job.partsUsed?.length > 0 ? `
              <div class="text-[10px] text-amber-400 mt-1">
                ${job.partsUsed.length} part(s) logged
              </div>
            ` : ''}
          </td>
          <td class="py-3 px-4">
            <div class="text-xs font-bold text-white">${App.formatCurrency(estOrFinal)}</div>
            ${job.advancePaid > 0 ? `
              <div class="text-[10px] text-emerald-400">
                Adv: ${App.formatCurrency(job.advancePaid)}
              </div>
            ` : ''}
          </td>
          <td class="py-3 px-4 text-right space-x-1 whitespace-nowrap">
            <button 
              type="button" 
              onclick="RepairsModule.sendManualSms(${job.id})"
              class="p-1.5 text-emerald-400 hover:text-emerald-300 hover:bg-slate-750 rounded transition-colors"
              title="Send Direct SMS to Customer (${job.customerPhone || 'No number'})"
            >
              <i class="fa-solid fa-comment-sms"></i>
            </button>
            <button 
              type="button" 
              onclick="RepairsModule.printJobClaimSlip(${job.id})"
              class="p-1.5 text-slate-400 hover:text-indigo-300 hover:bg-slate-750 rounded transition-colors"
              title="${job.status === 'Returns' ? 'Print Return Note Receipt' : 'Print Intake Claim Slip'}"
            >
              <i class="fa-solid fa-print"></i>
            </button>
            <button 
              type="button" 
              onclick="RepairsModule.openEditJobModal(${job.id})"
              class="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-750 rounded transition-colors"
              title="Update Job Details & Add Parts"
            >
              <i class="fa-solid fa-pen-to-square"></i>
            </button>
            ${job.status === 'Ongoing' ? `
              <button 
                type="button" 
                onclick="RepairsModule.openReturnReasonModal(${job.id})"
                class="px-2 py-1 bg-rose-950/80 hover:bg-rose-900 text-rose-300 border border-rose-800/80 rounded text-xs font-semibold transition-colors"
                title="Move to Returns"
              >
                <i class="fa-solid fa-rotate-left mr-1"></i> Return
              </button>
              <button 
                type="button" 
                onclick="RepairsModule.quickChangeStatus(${job.id}, 'Completed')"
                class="px-2 py-1 bg-indigo-950/80 hover:bg-indigo-900 text-indigo-300 border border-indigo-800/80 rounded text-xs font-semibold transition-colors"
                title="Move to Completed (Done)"
              >
                <i class="fa-solid fa-check mr-1"></i> Complete
              </button>
            ` : ''}
            ${job.status === 'Ongoing' ? `
              <button 
                type="button" 
                onclick="RepairsModule.printJobClaimSlip(${job.id})"
                class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold shadow-sm transition-colors"
                title="Print Job Note Bill (stays in Ongoing)"
              >
                <i class="fa-solid fa-print mr-1"></i> Job Note Bill
              </button>
            ` : job.status !== 'Completed' ? `
              <button 
                type="button" 
                onclick="RepairsModule.openFinalInvoiceModal(${job.id})"
                class="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold shadow-sm transition-colors"
                title="Complete & Invoicing"
              >
                <i class="fa-solid fa-file-invoice-dollar mr-1"></i> Bill
              </button>
            ` : `
              <button
                type="button"
                onclick="RepairsModule.toggleCollectedStatus(${job.id})"
                class="px-2.5 py-1 rounded text-xs font-bold border transition-colors ${
                  job.collected
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500'
                }"
                title="${job.collected ? `Collected${job.collectedDate ? ' on ' + job.collectedDate : ''} — click to mark Not Collected` : 'Not Collected — click to mark Collected & send SMS'}"
              >
                <i class="fa-solid ${job.collected ? 'fa-circle-check' : 'fa-clock'} mr-1"></i>${job.collected ? 'Collected' : 'Not Collected'}
              </button>
              <button
                type="button"
                onclick="RepairsModule.togglePaidStatus(${job.id})"
                class="px-2.5 py-1 rounded text-xs font-bold border transition-colors ${
                  job.paid
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500'
                }"
                title="${job.paid ? `Paid${job.paidAt ? ' on ' + job.paidAt.split('T')[0] : ''} — click to mark Not Paid (adds to Credit List)` : 'Not Paid — click to mark Paid (removes from Credit List)'}"
              >
                <i class="fa-solid ${job.paid ? 'fa-circle-check' : 'fa-circle-exclamation'} mr-1"></i>${job.paid ? 'Paid' : 'Not Paid'}
              </button>
              <button 
                type="button" 
                onclick="RepairsModule.viewCompletedInvoice(${job.id})"
                class="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded text-xs font-semibold border border-slate-700 transition-colors"
                title="View Final Receipt"
              >
                Receipt
              </button>
            `}
          </td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Open New Job Intake Modal
   */
  async openNewJobModal() {
    const form = document.getElementById('new-job-form');
    if (form) form.reset();

    const badge = document.getElementById('job-customer-status-badge');
    if (badge) badge.innerHTML = '';

    const nameInput = document.getElementById('job-customer-name');
    if (nameInput) nameInput.dataset.autoFilled = 'false';

    // Auto unique sequential Job ID
    const prefix = App.settings.jobPrefix || 'JOB-';
    const nextJobId = await App.generateNextSeqId(db.repairs, 'jobId', prefix, 1001, 0);
    const jobIdInput = document.getElementById('job-id-input');
    if (jobIdInput) jobIdInput.value = nextJobId;

    this.toggleNewJobReturnReason();
    App.openModal('modal-new-job');
  },

  toggleNewJobReturnReason() {
    const status = document.getElementById('job-initial-status')?.value || 'Ongoing';
    const box = document.getElementById('new-job-return-reason-box');
    const input = document.getElementById('job-return-reason');
    if (status === 'Returns') {
      box?.classList.remove('hidden');
      if (input) input.required = true;
    } else {
      box?.classList.add('hidden');
      if (input) {
        input.required = false;
        input.value = '';
      }
    }
  },

  /**
   * Save New Repair Job - Automatically creates/links customer using mobile number as Customer ID
   */
  async saveNewJob(e) {
    e.preventDefault();

    const jobId = document.getElementById('job-id-input').value;
    const custPhone = App.normalizeMobile(document.getElementById('job-customer-phone').value);
    const custName = document.getElementById('job-customer-name').value.trim();
    const deviceModel = document.getElementById('job-device-model').value.trim();
    const imeiSerial = document.getElementById('job-imei-serial').value.trim();
    const defects = document.getElementById('job-defects').value.trim();
    const estimatedCost = Number(document.getElementById('job-est-cost').value) || 0;
    const advancePaid = Number(document.getElementById('job-advance-paid').value) || 0;
    const technician = document.getElementById('job-technician').value.trim();
    const status = document.getElementById('job-initial-status').value;
    const returnReason = document.getElementById('job-return-reason')?.value.trim() || '';
    const notes = document.getElementById('job-intake-notes').value.trim();

    if (!custPhone || !custName || !deviceModel || !defects) {
      App.showToast('Customer Mobile No, Customer Name, Device Model, and Defects are required!', 'error');
      return;
    }

    if (!App.isValidMobile(custPhone)) {
      App.showToast('Customer Mobile Number must be exactly 10 digits (e.g. 0771234567)!', 'error');
      return;
    }

    if (status === 'Returns' && !returnReason) {
      App.showToast('Please enter a Reason for Return!', 'warning');
      return;
    }

    try {
      // 1. Check if customer exists by mobile number / customId
      const customers = await db.customers.toArray();
      let customer = customers.find(c => 
        c.phone?.trim() === custPhone || 
        c.customId?.trim() === custPhone
      );

      if (customer) {
        // Customer exists: if name updated in job intake, update customer profile
        if (custName && customer.name !== custName) {
          await db.customers.update(customer.id, { name: custName });
          customer.name = custName;
        }
      } else {
        // Automatically create new customer!
        // Using customer mobile number as unique Customer ID
        const newCustomerId = await db.customers.add({
          customId: custPhone,
          name: custName,
          phone: custPhone,
          email: '',
          address: '',
          createdAt: new Date().toISOString()
        });
        customer = await db.customers.get(newCustomerId);
        App.showToast(`New Customer "${custName}" (ID: ${custPhone}) registered!`, 'info');
      }

      // 2. Create Repair Record linked to customer
      const nowIso = new Date().toISOString();
      const newJobRecord = {
        jobId,
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: custPhone,
        deviceModel,
        imeiSerial,
        defects,
        estimatedCost,
        advancePaid,
        technician: technician || 'Service Team',
        status: status || 'Ongoing',
        returnReason: status === 'Returns' ? returnReason : '',
        partsUsed: [],
        laborCost: 0,
        finalTotal: estimatedCost,
        dateIn: nowIso.split('T')[0],
        dateOut: null,
        notes: notes || '',
        createdAt: nowIso,
        updatedAt: nowIso
      };

      let newId;
      try {
        newId = await db.repairs.add(newJobRecord);
      } catch (err) {
        if (err.code !== 'duplicate-id') throw err;
        const freshId = await App.generateNextSeqId(db.repairs, 'jobId', App.settings.jobPrefix || 'JOB-', 1001, 0);
        document.getElementById('job-id-input').value = freshId;
        App.showToast(`${jobId} was just used on another device. The number is now ${freshId}; please press save again.`, 'warning');
        return;
      }
      App.closeModal('modal-new-job');
      App.showToast(`Repair Ticket ${jobId} created!`, 'success');

      await this.loadRepairs();
      window.dispatchEvent(new CustomEvent('db-updated'));

      // Automatically send Direct SMS for New Job Intake (or Returns if created directly under Returns)
      const createdJob = await db.repairs.get(newId);
      if (createdJob) {
        await this.triggerCustomerSms(createdJob, createdJob.status === 'Returns' ? 'Returns' : 'Intake');
      }

      // Offer to print intake claim slip immediately
      this.printJobClaimSlip(newId);
    } catch (err) {
      console.error('Error creating repair ticket:', err);
      App.showToast('Failed to create ticket: ' + err.message, 'error');
    }
  },

  /**
   * Open Edit / Update Job Modal (Status, Notes, Parts Used)
   */
  async openEditJobModal(id) {
    const job = await db.repairs.get(id);
    if (!job) return;

    this.selectedJobForEdit = job;

    document.getElementById('edit-job-title').textContent = `Update Job ${job.jobId} — ${job.deviceModel}`;
    document.getElementById('edit-job-status').value = job.status;
    document.getElementById('edit-job-technician').value = job.technician || '';
    document.getElementById('edit-job-notes').value = job.notes || '';
    document.getElementById('edit-job-est-cost').value = job.estimatedCost;
    document.getElementById('edit-job-advance-paid').value = job.advancePaid;

    const reasonInput = document.getElementById('edit-job-return-reason');
    if (reasonInput) reasonInput.value = job.returnReason || '';
    this.toggleEditJobReturnReason();

    // Load available Spare Parts into parts selector
    await this.loadSparePartsSelector();
    this.renderEditJobPartsList();

    App.openModal('modal-edit-job');
  },

  toggleEditJobReturnReason() {
    const status = document.getElementById('edit-job-status')?.value || 'Ongoing';
    const box = document.getElementById('edit-job-return-reason-box');
    const input = document.getElementById('edit-job-return-reason');
    if (status === 'Returns') {
      box?.classList.remove('hidden');
      if (input) input.required = true;
    } else {
      box?.classList.add('hidden');
      if (input) input.required = false;
    }
  },

  async loadSparePartsSelector() {
    const select = document.getElementById('edit-job-add-part-select');
    if (!select) return;

    const spareParts = await db.products.where('category').equals('Spare Part').toArray();
    select.innerHTML = `
      <option value="">-- Select Spare Part from Stock --</option>
      ${spareParts.map(sp => `
        <option value="${sp.id}" data-price="${sp.sellPrice}" data-stock="${sp.stockQty}">
          [${sp.itemCode || `ITM-${1000 + sp.id}`}] ${sp.name} (${App.formatCurrency(sp.sellPrice)} - ${sp.stockQty} in stock)
        </option>
      `).join('')}
    `;
  },

  renderEditJobPartsList() {
    const container = document.getElementById('edit-job-parts-list');
    if (!container || !this.selectedJobForEdit) return;

    const parts = this.selectedJobForEdit.partsUsed || [];
    if (parts.length === 0) {
      container.innerHTML = `
        <div class="text-xs text-slate-500 py-3 text-center">
          No spare parts logged for this repair yet.
        </div>
      `;
      return;
    }

    container.innerHTML = parts.map((part, idx) => `
      <div class="flex items-center justify-between p-2.5 bg-slate-800 rounded-lg border border-slate-700 text-xs">
        <div>
          <div class="font-medium text-slate-200">${part.name}</div>
          <div class="text-slate-400 text-[11px]">${part.qty} × ${App.formatCurrency(part.cost)}</div>
        </div>
        <div class="flex items-center gap-3">
          <span class="font-bold text-white">${App.formatCurrency(part.qty * part.cost)}</span>
          <button 
            type="button" 
            onclick="RepairsModule.removePartFromJob(${idx})"
            class="text-slate-400 hover:text-rose-400"
          >
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      </div>
    `).join('');
  },

  async addPartToJob() {
    const select = document.getElementById('edit-job-add-part-select');
    if (!select || !select.value) {
      App.showToast('Please select a spare part to add', 'warning');
      return;
    }

    const prodId = Number(select.value);
    const product = await db.products.get(prodId);
    if (!product) return;

    if (product.stockQty <= 0) {
      App.showToast('This spare part is currently out of stock!', 'warning');
      return;
    }

    if (!this.selectedJobForEdit.partsUsed) {
      this.selectedJobForEdit.partsUsed = [];
    }

    const existing = this.selectedJobForEdit.partsUsed.find(p => p.productId === prodId);
    if (existing) {
      existing.qty += 1;
    } else {
      this.selectedJobForEdit.partsUsed.push({
        productId: product.id,
        name: product.name,
        qty: 1,
        cost: product.sellPrice
      });
    }

    select.value = '';
    this.renderEditJobPartsList();
  },

  removePartFromJob(idx) {
    if (!this.selectedJobForEdit?.partsUsed) return;
    this.selectedJobForEdit.partsUsed.splice(idx, 1);
    this.renderEditJobPartsList();
  },

  async saveJobUpdate(e) {
    e.preventDefault();
    if (!this.selectedJobForEdit) return;

    const status = document.getElementById('edit-job-status').value;
    const technician = document.getElementById('edit-job-technician').value.trim();
    const notes = document.getElementById('edit-job-notes').value.trim();
    const estimatedCost = Number(document.getElementById('edit-job-est-cost').value) || 0;
    const advancePaid = Number(document.getElementById('edit-job-advance-paid').value) || 0;
    const returnReason = document.getElementById('edit-job-return-reason')?.value.trim() || '';
    const prevStatus = this.selectedJobForEdit.status;

    if (status === 'Returns' && !returnReason) {
      App.showToast('Please enter a Reason for Return!', 'warning');
      return;
    }

    try {
      await db.repairs.update(this.selectedJobForEdit.id, {
        status,
        technician,
        notes,
        estimatedCost,
        advancePaid,
        returnReason: status === 'Returns' ? returnReason : (this.selectedJobForEdit.returnReason || ''),
        partsUsed: this.selectedJobForEdit.partsUsed || [],
        updatedAt: new Date().toISOString()
      });

      const updatedJob = await db.repairs.get(this.selectedJobForEdit.id);
      if (updatedJob && status === 'Completed' && updatedJob.paid !== true) {
        await this.syncRepairCreditLedger(updatedJob, false);
        if (window.CustomersModule?.loadData) await CustomersModule.loadData();
      }

      App.closeModal('modal-edit-job');
      App.showToast(`Updated Job ${this.selectedJobForEdit.jobId}`, 'success');
      await this.loadRepairs();
      window.dispatchEvent(new CustomEvent('db-updated'));

      // Automatically trigger SMS if status changed to Returns or Completed
      if (updatedJob && status !== prevStatus && (status === 'Returns' || status === 'Completed')) {
        await this.triggerCustomerSms(updatedJob, status);
      }
      // If moved to Returns, open Return Note Receipt preview
      if (updatedJob && status === 'Returns' && prevStatus !== 'Returns') {
        this.printJobClaimSlip(updatedJob.id);
      }
    } catch (err) {
      console.error('Error updating job:', err);
      App.showToast('Failed to update job: ' + err.message, 'error');
    }
  },

  /**
   * Open Return Reason Modal when clicking the "Return" button on an Ongoing repair
   */
  async openReturnReasonModal(jobId) {
    const job = await db.repairs.get(jobId);
    if (!job) return;

    this.selectedJobForReturn = job;
    const infoEl = document.getElementById('return-modal-job-info');
    if (infoEl) infoEl.textContent = `${job.jobId} — ${job.deviceModel} (${job.customerName})`;

    const inputEl = document.getElementById('return-modal-reason-input');
    if (inputEl) inputEl.value = job.returnReason || '';

    App.openModal('modal-return-reason');
    setTimeout(() => inputEl?.focus(), 100);
  },

  /**
   * Confirm moving repair to Returns with Reason, Direct SMS, and Return Note Receipt
   */
  async confirmMoveToReturns(e) {
    e.preventDefault();
    if (!this.selectedJobForReturn) return;

    const reason = document.getElementById('return-modal-reason-input')?.value.trim();
    if (!reason) {
      App.showToast('Please enter the reason for return!', 'warning');
      return;
    }

    const shouldPrintSlip = document.getElementById('return-modal-print-slip')?.checked ?? true;
    const jobId = this.selectedJobForReturn.id;

    try {
      await db.repairs.update(jobId, {
        status: 'Returns',
        returnReason: reason,
        returnDate: new Date().toISOString().split('T')[0],
        updatedAt: new Date().toISOString()
      });

      const updatedJob = await db.repairs.get(jobId);
      App.closeModal('modal-return-reason');
      App.showToast(`Job ${updatedJob.jobId} added to Returns!`, 'success');

      await this.loadRepairs();
      window.dispatchEvent(new CustomEvent('db-updated'));

      // 1. Automatically send Direct SMS with Return Reason
      if (updatedJob) {
        await this.triggerCustomerSms(updatedJob, 'Returns');
      }

      // 2. Open Return Note Receipt preview (if checked)
      if (shouldPrintSlip && updatedJob) {
        this.printJobClaimSlip(updatedJob.id);
      }
    } catch (err) {
      console.error('Error moving job to Returns:', err);
      App.showToast('Failed to move to Returns: ' + err.message, 'error');
    }
  },

  /**
   * Quick action buttons to move a repair job directly to Returns or Completed
   */
  async quickChangeStatus(id, newStatus) {
    if (newStatus === 'Returns') {
      return this.openReturnReasonModal(id);
    }
    try {
      const job = await db.repairs.get(id);
      if (!job) return;

      const updateData = { status: newStatus, updatedAt: new Date().toISOString() };
      if (newStatus === 'Completed') {
        if (!job.dateOut) updateData.dateOut = new Date().toISOString().split('T')[0];
        if (typeof job.paid === 'undefined') updateData.paid = false;
      }

      await db.repairs.update(id, updateData);
      const updatedJob = await db.repairs.get(id);

      if (newStatus === 'Completed' && updatedJob && updatedJob.paid !== true) {
        await this.syncRepairCreditLedger(updatedJob, false);
        if (window.CustomersModule?.loadData) await CustomersModule.loadData();
      }

      App.showToast(`Job ${job.jobId} moved to ${newStatus}!`, 'success');

      await this.loadRepairs();
      window.dispatchEvent(new CustomEvent('db-updated'));

      // Automatically send Direct SMS when moved to Returns or Completed
      if (updatedJob && (newStatus === 'Returns' || newStatus === 'Completed')) {
        await this.triggerCustomerSms(updatedJob, newStatus);
      }
    } catch (err) {
      console.error('Error changing repair status:', err);
      App.showToast('Failed to update status: ' + err.message, 'error');
    }
  },

  /**
   * Open Final Invoice & Completion Modal
   */
  async openFinalInvoiceModal(jobId) {
    const job = await db.repairs.get(jobId);
    if (!job) return;

    this.selectedJobForInvoice = job;

    document.getElementById('final-invoice-job-id').textContent = job.jobId;
    document.getElementById('final-invoice-device').textContent = `${job.deviceModel} (IMEI: ${job.imeiSerial || 'N/A'})`;
    document.getElementById('final-invoice-customer').textContent = `${job.customerName} - ${job.customerPhone || ''}`;

    const partsTotal = (job.partsUsed || []).reduce((sum, p) => sum + (p.cost * p.qty), 0);
    const laborInput = document.getElementById('final-invoice-labor');
    const advanceEl = document.getElementById('final-invoice-advance');

    if (laborInput) laborInput.value = job.laborCost != null ? job.laborCost : 0;
    if (advanceEl) advanceEl.textContent = `-${App.formatCurrency(job.advancePaid)}`;

    // Render parts breakdown
    const partsContainer = document.getElementById('final-invoice-parts');
    if (partsContainer) {
      if (job.partsUsed && job.partsUsed.length > 0) {
        partsContainer.innerHTML = job.partsUsed.map(p => `
          <div class="flex justify-between text-xs py-1">
            <span class="text-slate-300">${p.name} (x${p.qty})</span>
            <span class="font-mono text-white">${App.formatCurrency(p.cost * p.qty)}</span>
          </div>
        `).join('');
      } else {
        partsContainer.innerHTML = `<div class="text-xs text-slate-500 py-1">No parts used (Labor only)</div>`;
      }
    }

    this.calculateFinalInvoice();
    if (laborInput) {
      laborInput.oninput = () => this.calculateFinalInvoice();
    }

    App.openModal('modal-final-invoice');
  },

  calculateFinalInvoice() {
    if (!this.selectedJobForInvoice) return;
    const job = this.selectedJobForInvoice;

    const partsTotal = (job.partsUsed || []).reduce((sum, p) => sum + (p.cost * p.qty), 0);
    const labor = Number(document.getElementById('final-invoice-labor')?.value) || 0;
    const advance = job.advancePaid || 0;

    const totalRepairCost = partsTotal + labor;
    const balanceDue = Math.max(0, totalRepairCost - advance);

    const partsTotalEl = document.getElementById('final-invoice-parts-total');
    const totalCostEl = document.getElementById('final-invoice-total');
    const balanceEl = document.getElementById('final-invoice-balance');

    if (partsTotalEl) partsTotalEl.textContent = App.formatCurrency(partsTotal);
    if (totalCostEl) totalCostEl.textContent = App.formatCurrency(totalRepairCost);
    if (balanceEl) balanceEl.textContent = App.formatCurrency(balanceDue);
  },

  /**
   * Finalize Repair & Create Final Invoice / Deduct Parts
   */
  async confirmFinalRepairInvoice() {
    if (!this.selectedJobForInvoice) return;
    const job = this.selectedJobForInvoice;

    const labor = Number(document.getElementById('final-invoice-labor')?.value) || 0;
    const paymentMethod = document.getElementById('final-invoice-payment-method')?.value || 'Cash';
    const warrantyDays = Number(document.getElementById('final-invoice-warranty-days')?.value) || 90;

    const partsList = Array.isArray(job.partsUsed) ? job.partsUsed : [];
    const partsTotal = partsList.reduce((sum, p) => sum + ((Number(p.cost) || 0) * (Number(p.qty) || 1)), 0);
    const finalTotal = partsTotal + labor;
    const advance = Number(job.advancePaid) || 0;
    const balanceDue = Math.max(0, finalTotal - advance);

    const prefix = App.settings.invoicePrefix || 'INV-2026-';
    const invoiceNumber = `${prefix}REP-${job.jobId}`;

    try {
      const existingSale = await db.sales.where('invoiceNumber').equals(invoiceNumber).first();
      if (existingSale) {
        App.showToast(`Repair invoice ${invoiceNumber} has already been finalized!`, 'warning');
        return;
      }

      await db.transaction('rw', db.repairs, db.products, db.sales, async () => {
        const partItemsForSale = [];
        // 1. Deduct spare parts stock from inventory & collect buyPrice/itemCode for Reports
        for (const part of partsList) {
          const product = await db.products.get(part.productId);
          if (product) {
            const newQty = Math.max(0, product.stockQty - (Number(part.qty) || 1));
            await db.products.update(product.id, { stockQty: newQty });
          }
          partItemsForSale.push({
            productId: part.productId,
            itemCode: product?.itemCode || '',
            category: product?.category || 'Spare Part',
            name: `[Repair Part] ${part.name}`,
            qty: Number(part.qty) || 1,
            price: Number(part.cost) || 0,
            buyPrice: Number(product?.buyPrice) || 0,
            hasSerial: false,
            serialsSold: []
          });
        }

        // 2. Mark repair as Completed
        const nowIso = new Date().toISOString();
        await db.repairs.update(job.id, {
          status: 'Completed',
          laborCost: labor,
          finalTotal: finalTotal,
          dateOut: nowIso.split('T')[0],
          warrantyDays: warrantyDays,
          balancePaid: balanceDue,
          paymentMethod: paymentMethod,
          updatedAt: nowIso
        });

        // 3. Log into sales table for unified reporting
        await db.sales.add({
          invoiceNumber,
          customerId: job.customerId || null,
          customerName: job.customerName,
          customerPhone: job.customerPhone || '',
          items: [
            ...partItemsForSale,
            {
              productId: null,
              itemCode: job.jobId,
              category: 'Service',
              name: `[Repair Labor] ${job.deviceModel} Service Charge`,
              qty: 1,
              price: labor,
              buyPrice: 0,
              hasSerial: false,
              serialsSold: []
            }
          ],
          subtotal: finalTotal,
          discount: 0,
          tax: 0,
          grandTotal: finalTotal,
          paymentType: paymentMethod,
          amountPaid: finalTotal,
          balance: 0,
          date: new Date().toISOString().split('T')[0],
          createdAt: new Date().toISOString()
        });
      });

      App.closeModal('modal-final-invoice');
      App.showToast(`Job ${job.jobId} finalized and billed!`, 'success');

      await this.loadRepairs();
      window.dispatchEvent(new CustomEvent('db-updated'));

      // Automatically send Direct SMS for Completed Repair
      const completedJob = await db.repairs.get(job.id);
      if (completedJob) {
        await this.triggerCustomerSms(completedJob, 'Completed');
      }

      // Render Final Repair Bill
      this.printFinalRepairInvoice(job.id);
    } catch (err) {
      console.error('Error finalizing repair invoice:', err);
      App.showToast('Failed to finalize repair: ' + err.message, 'error');
    }
  },

  /**
   * Print Job Intake Claim Ticket or Return Note Receipt
   */
  async printJobClaimSlip(jobId) {
    const job = await db.repairs.get(jobId);
    if (!job) return;

    const settings = App.settings;
    const isReturn = job.status === 'Returns' || Boolean(job.returnReason);
    const slipTitle = isReturn ? 'REPAIR RETURN NOTE RECEIPT' : 'REPAIR NOTE';
    const claimPrefix = isReturn ? 'RETURN' : 'REPAIR';

    const thermalHtml = `
      <div class="thermal-receipt bg-white text-black p-4 font-mono text-xs max-w-[320px] mx-auto border border-slate-300">
        <div class="text-center">
          <h2 class="text-base font-bold">${settings.shopName}</h2>
          <p class="text-[10px] text-gray-600 font-bold">${slipTitle}</p>
          <p class="text-[10px] text-gray-600">Tel: ${settings.phone || '0761950161 / 0740701144'}</p>
        </div>

        <div class="divider"></div>

        <div class="flex justify-between font-bold text-sm">
          <span>${claimPrefix} #${job.jobId}</span>
          <span>${job.returnDate || job.dateIn}</span>
        </div>

        <div class="text-[11px] mt-1 space-y-0.5">
          <div><strong>Customer:</strong> ${job.customerName}</div>
          <div><strong>Phone:</strong> ${job.customerPhone || 'N/A'}</div>
          <div><strong>Device:</strong> ${job.deviceModel}</div>
          <div><strong>IMEI/SN:</strong> ${job.imeiSerial || 'N/A'}</div>
          <div><strong>Technician:</strong> ${job.technician || 'General'}</div>
          <div><strong>Status:</strong> ${job.status}</div>
        </div>

        <div class="divider"></div>

        <div class="text-[11px]">
          <strong>Reported Defects:</strong>
          <p class="mt-0.5 text-[10px] italic">${job.defects}</p>
        </div>

        ${job.returnReason ? `
          <div class="divider"></div>
          <div class="text-[11px]">
            <strong>Reason for Return:</strong>
            <p class="mt-0.5 text-[10px] font-bold">${job.returnReason}</p>
          </div>
        ` : ''}

        <div class="divider"></div>

        <div class="space-y-1 text-[11px]">
          <div class="flex justify-between">
            <span>Est. Cost:</span>
            <span>${App.formatCurrency(job.estimatedCost)}</span>
          </div>
          <div class="flex justify-between font-bold">
            <span>Advance Paid:</span>
            <span>${App.formatCurrency(job.advancePaid)}</span>
          </div>
        </div>

        <div class="double-divider"></div>

        <div class="text-center text-[9px] text-gray-700 leading-tight">
          Please present this ${isReturn ? 'return note' : 'repair note'} upon collecting your device.
        </div>
      </div>
    `;

    const a5Html = `
      <div class="a5-invoice bg-white text-slate-800 p-5 rounded-lg border border-slate-200 max-w-[148mm] mx-auto text-xs">
        <div class="flex justify-between items-start border-b border-slate-200 pb-3">
          <div>
            <h1 class="text-lg font-bold text-indigo-700">${settings.shopName}</h1>
            <p class="text-[10px] text-slate-500 mt-0.5">${settings.shopTagline || ''}</p>
            ${settings.address ? `<p class="text-[11px] text-slate-600 mt-1">${settings.address}</p>` : ''}
            <p class="text-[11px] text-slate-600 font-medium">Tel: ${settings.phone || '0761950161 / 0740701144'}</p>
          </div>
          <div class="text-right">
            <span class="inline-block px-2.5 py-0.5 ${isReturn ? 'bg-rose-100 text-rose-800' : 'bg-indigo-100 text-indigo-800'} font-bold text-xs rounded">
              ${slipTitle}
            </span>
            <div class="mt-1.5 text-xs font-bold text-slate-900">${claimPrefix} #${job.jobId}</div>
            <div class="text-[11px] text-slate-500">Date: ${job.returnDate || job.dateIn}</div>
            <div class="text-[11px] text-slate-500">Status: <span class="font-semibold text-indigo-600">${job.status}</span></div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 my-3 p-3 bg-slate-50 rounded-lg border border-slate-200 text-[11px]">
          <div>
            <h4 class="font-bold text-slate-400 uppercase text-[10px] mb-1">Customer Info</h4>
            <div class="font-bold text-slate-800 text-xs">${job.customerName}</div>
            <div class="text-slate-600 font-mono mt-0.5">${job.customerPhone || 'N/A'}</div>
          </div>
          <div>
            <h4 class="font-bold text-slate-400 uppercase text-[10px] mb-1">Device Details</h4>
            <div class="font-bold text-slate-800 text-xs">${job.deviceModel}</div>
            <div class="text-slate-600 font-mono mt-0.5">IMEI/SN: ${job.imeiSerial || 'N/A'}</div>
            <div class="text-slate-500 text-[10px] mt-0.5">Technician: ${job.technician || 'Service Team'}</div>
          </div>
        </div>

        <div class="p-3 bg-slate-50 rounded-lg border border-slate-200 mb-3">
          <h4 class="font-bold text-slate-500 uppercase text-[10px] mb-1">Reported Defects & Physical Condition Notes</h4>
          <p class="text-xs text-slate-800">${job.defects}</p>
          ${job.notes ? `<p class="text-[11px] text-slate-600 mt-1.5 pt-1.5 border-t border-slate-200"><strong>Condition / Notes:</strong> ${job.notes}</p>` : ''}
        </div>

        ${job.returnReason ? `
          <div class="p-3 bg-rose-50 rounded-lg border border-rose-200 mb-3">
            <h4 class="font-bold text-rose-700 uppercase text-[10px] mb-1">Reason for Return</h4>
            <p class="text-xs font-semibold text-rose-900">${job.returnReason}</p>
          </div>
        ` : ''}

        <div class="flex justify-end border-t border-slate-200 pt-3">
          <div class="w-56 space-y-1 text-xs">
            <div class="flex justify-between text-slate-600">
              <span>Estimated Cost:</span>
              <span class="font-mono font-semibold text-slate-900">${App.formatCurrency(job.estimatedCost)}</span>
            </div>
            <div class="flex justify-between font-bold text-sm border-t border-slate-200 pt-1.5 text-indigo-700">
              <span>Advance Paid:</span>
              <span class="font-mono">${App.formatCurrency(job.advancePaid)}</span>
            </div>
          </div>
        </div>

        <div class="mt-8 pt-3 border-t border-slate-200 flex justify-between items-end text-[10px] text-slate-500">
          <div>Please present this ${isReturn ? 'return note' : 'repair note'} upon collecting your device.</div>
          <div class="text-center">
            <div class="w-36 border-b border-slate-400 mb-1"></div>
            <span class="font-semibold text-slate-600">Authorized Signature</span>
          </div>
        </div>
      </div>
    `;

    if (window.PosModule?.showCustomReceiptModal) {
      window.PosModule.showCustomReceiptModal(thermalHtml, a5Html, 'a5');
    } else {
      App.printReceipt(a5Html, 'a5');
    }
  },

  /**
   * Print Final Completed Repair Invoice
   */
  async printFinalRepairInvoice(jobId) {
    const job = await db.repairs.get(jobId);
    if (!job) return;

    const settings = App.settings;
    const partsTotal = (job.partsUsed || []).reduce((sum, p) => sum + (p.cost * p.qty), 0);
    const balance = Math.max(0, job.finalTotal - job.advancePaid);

    const thermalHtml = `
      <div class="thermal-receipt bg-white text-black p-4 font-mono text-xs max-w-[320px] mx-auto border border-slate-300">
        <div class="text-center">
          <h2 class="text-base font-bold">${settings.shopName}</h2>
          <p class="text-[10px] text-gray-600">REPAIR SERVICE & WARRANTY RECEIPT</p>
          <p class="text-[10px] text-gray-600">Tel: ${settings.phone || ''}</p>
        </div>

        <div class="divider"></div>

        <div class="flex justify-between font-bold text-xs">
          <span>JOB #${job.jobId}</span>
          <span>${job.dateOut || job.dateIn}</span>
        </div>
        <div class="text-[11px] mt-1 space-y-0.5">
          <div><strong>Customer:</strong> ${job.customerName} (${job.customerPhone || 'N/A'})</div>
          <div><strong>Device:</strong> ${job.deviceModel}</div>
          <div><strong>IMEI/SN:</strong> ${job.imeiSerial || 'N/A'}</div>
          <div><strong>Warranty:</strong> ${job.warrantyDays || 90} Days</div>
        </div>

        <div class="divider"></div>

        <div class="space-y-1 text-[11px]">
          ${(job.partsUsed || []).map(p => `
            <div class="flex justify-between">
              <span>${p.name} (x${p.qty})</span>
              <span>${App.formatCurrency(p.qty * p.cost)}</span>
            </div>
          `).join('')}
          <div class="flex justify-between">
            <span>Repair & Diagnostic Labor</span>
            <span>${App.formatCurrency(job.laborCost || 0)}</span>
          </div>
        </div>

        <div class="divider"></div>

        <div class="space-y-1 text-[11px]">
          <div class="flex justify-between">
            <span>Total Repair Cost:</span>
            <span>${App.formatCurrency(job.finalTotal)}</span>
          </div>
          <div class="flex justify-between">
            <span>Advance Paid:</span>
            <span>-${App.formatCurrency(job.advancePaid)}</span>
          </div>
          <div class="flex justify-between font-bold text-sm border-t border-black pt-1">
            <span>Balance Paid (${job.paymentMethod || 'Cash'}):</span>
            <span>${App.formatCurrency(balance)}</span>
          </div>
        </div>

        <div class="double-divider"></div>

        <div class="text-center text-[9px] text-gray-700 leading-tight">
          Covered by a ${job.warrantyDays || 90}-day limited service warranty.<br/>
          Thank you for choosing ${settings.shopName}!
        </div>
      </div>
    `;

    const a5Html = `
      <div class="a5-invoice bg-white text-slate-800 p-5 rounded-lg border border-slate-200 max-w-[148mm] mx-auto text-xs">
        <div class="flex justify-between items-start border-b pb-3">
          <div>
            <h1 class="text-lg font-bold text-indigo-700">${settings.shopName}</h1>
            <p class="text-[10px] text-slate-500">REPAIR SERVICE & WARRANTY INVOICE (A5)</p>
            <p class="text-[11px] text-slate-600 mt-1">${settings.address || ''}</p>
            <p class="text-[11px] text-slate-600">Phone: ${settings.phone || ''}</p>
          </div>
          <div class="text-right">
            <span class="inline-block px-2.5 py-0.5 bg-emerald-100 text-emerald-800 font-bold text-xs rounded">COMPLETED</span>
            <div class="mt-1.5 text-xs font-bold text-slate-900">Job: ${job.jobId}</div>
            <div class="text-[11px] text-slate-500">Date Out: ${job.dateOut || job.dateIn}</div>
            <div class="text-[11px] text-indigo-600 font-bold mt-0.5">${job.warrantyDays || 90} Days Service Warranty</div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 my-3 p-2.5 bg-slate-50 rounded-lg border border-slate-100 text-[11px]">
          <div>
            <h4 class="font-bold text-slate-400 uppercase text-[10px] mb-0.5">Customer Info</h4>
            <div class="font-bold text-slate-800 text-xs">${job.customerName}</div>
            <div class="text-slate-600">${job.customerPhone || 'N/A'}</div>
          </div>
          <div>
            <h4 class="font-bold text-slate-400 uppercase text-[10px] mb-0.5">Device Serviced</h4>
            <div class="font-bold text-slate-800 text-xs">${job.deviceModel}</div>
            <div class="text-slate-600 font-mono">IMEI: ${job.imeiSerial || 'N/A'}</div>
          </div>
        </div>

        <table class="w-full text-left text-xs mb-4">
          <thead>
            <tr class="border-b-2 border-slate-200 text-slate-500 text-[10px] uppercase">
              <th class="py-1.5">Service & Spare Parts</th>
              <th class="py-1.5 text-center">Qty</th>
              <th class="py-1.5 text-right">Cost</th>
              <th class="py-1.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${(job.partsUsed || []).map(p => `
              <tr>
                <td class="py-2 font-medium text-slate-900">${p.name}</td>
                <td class="py-2 text-center">${p.qty}</td>
                <td class="py-2 text-right">${App.formatCurrency(p.cost)}</td>
                <td class="py-2 text-right font-medium">${App.formatCurrency(p.qty * p.cost)}</td>
              </tr>
            `).join('')}
            <tr>
              <td class="py-2 font-medium text-slate-900">Expert Repair & Diagnostic Labor</td>
              <td class="py-2 text-center">1</td>
              <td class="py-2 text-right">${App.formatCurrency(job.laborCost || 0)}</td>
              <td class="py-2 text-right font-medium">${App.formatCurrency(job.laborCost || 0)}</td>
            </tr>
          </tbody>
        </table>

        <div class="flex justify-end border-t pt-3">
          <div class="w-56 space-y-1 text-xs">
            <div class="flex justify-between text-slate-600">
              <span>Total Repair Cost:</span>
              <span>${App.formatCurrency(job.finalTotal)}</span>
            </div>
            <div class="flex justify-between text-emerald-600">
              <span>Advance Paid:</span>
              <span>-${App.formatCurrency(job.advancePaid)}</span>
            </div>
            <div class="flex justify-between font-bold text-sm border-t pt-1.5 text-slate-900">
              <span>Balance Paid (${job.paymentMethod || 'Cash'}):</span>
              <span>${App.formatCurrency(balance)}</span>
            </div>
          </div>
        </div>

        <div class="mt-4 pt-3 border-t text-[10px] text-slate-500 leading-snug">
          <h5 class="font-bold text-slate-700 mb-0.5">Repair Warranty Terms:</h5>
          <p>This repair is covered by a <strong>${job.warrantyDays || 90}-day limited warranty</strong> on the specific parts and labor listed above. Warranty is void if the device suffers physical drop damage, cracked glass, or liquid ingress after collection.</p>
        </div>
      </div>
    `;

    if (window.PosModule?.showCustomReceiptModal) {
      window.PosModule.showCustomReceiptModal(thermalHtml, a5Html, 'a5');
    } else {
      App.printReceipt(a5Html, 'a5');
    }
  },

  viewCompletedInvoice(jobId) {
    this.printFinalRepairInvoice(jobId);
  },

  /**
   * Toggle Completed repair Collected / Not Collected status and send Collected SMS
   */
  async toggleCollectedStatus(id) {
    try {
      const job = await db.repairs.get(id);
      if (!job) return;

      const markingCollected = !job.collected;
      if (!markingCollected && !confirm(`Mark Job ${job.jobId} back to "Not Collected"?`)) {
        return;
      }

      const nowIso = new Date().toISOString();
      await db.repairs.update(id, {
        collected: markingCollected,
        collectedDate: markingCollected ? nowIso.split('T')[0] : null,
        updatedAt: nowIso
      });

      const updatedJob = await db.repairs.get(id);
      await this.loadRepairs();
      window.dispatchEvent(new CustomEvent('db-updated'));

      if (markingCollected) {
        App.showToast(`Job ${job.jobId} marked as Collected!`, 'success');
        if (updatedJob) {
          await this.triggerCustomerSms(updatedJob, 'Collected', true);
        }
      } else {
        App.showToast(`Job ${job.jobId} marked as Not Collected.`, 'info');
      }
    } catch (err) {
      console.error('Error toggling collected status:', err);
      App.showToast('Failed to update collected status: ' + err.message, 'error');
    }
  },

  /**
   * Sync a completed repair's unpaid balance with the Creditors / Credit List
   * - When paid === true: remove the repair entry from db.creditLedger
   * - When paid === false: create/update the repair entry in db.creditLedger
   */
  async syncRepairCreditLedger(job, isPaid) {
    if (!job || !job.jobId) return;
    const nowIso = new Date().toISOString();

    if (isPaid) {
      const existing = await db.creditLedger.where('invoiceId').equals(job.jobId).toArray();
      for (const entry of existing) {
        await db.creditLedger.delete(entry.id);
      }
      return;
    }

    const totalAmount = Number(job.finalTotal) || Number(job.estimatedCost) || 0;
    const advancePaid = Number(job.advancePaid) || 0;
    const balanceDue = Math.max(0, Math.round((totalAmount - advancePaid) * 100) / 100);
    if (balanceDue <= 0) return;

    const existing = await db.creditLedger.where('invoiceId').equals(job.jobId).first();
    const record = {
      invoiceId: job.jobId,
      repairId: job.id,
      source: 'repair',
      customerId: job.customerId || null,
      customerName: job.customerName || 'Customer',
      customerPhone: job.customerPhone || '',
      totalAmount,
      paidAmount: advancePaid,
      balanceDue,
      dueDate: job.dateOut || nowIso.split('T')[0],
      status: advancePaid > 0 ? 'Partial' : 'Pending',
      updatedAt: nowIso
    };

    if (existing) {
      await db.creditLedger.update(existing.id, record);
    } else {
      await db.creditLedger.add(record);
    }
  },

  /**
   * Toggle Completed repair Paid (Green) / Not Paid (Red) status
   * - Red (Not Paid): keeps customer in Credit List with Send Message option
   * - Green (Paid): removes customer from Credit List
   */
  async togglePaidStatus(id) {
    try {
      const job = await db.repairs.get(id);
      if (!job) return;

      const markingPaid = !job.paid;
      if (!markingPaid && !confirm(`Mark Job ${job.jobId} back to "Not Paid" and add to Credit List?`)) {
        return;
      }

      const nowIso = new Date().toISOString();
      await db.repairs.update(id, {
        paid: markingPaid,
        paidAt: markingPaid ? nowIso : null,
        updatedAt: nowIso
      });

      const updatedJob = await db.repairs.get(id);
      await this.syncRepairCreditLedger(updatedJob, markingPaid);

      await this.loadRepairs();
      if (window.CustomersModule?.loadData) {
        await CustomersModule.loadData();
      }
      window.dispatchEvent(new CustomEvent('db-updated'));

      if (markingPaid) {
        App.showToast(`Job ${job.jobId} marked as Paid & removed from Credit List!`, 'success');
      } else {
        App.showToast(`Job ${job.jobId} marked as Not Paid & added to Credit List.`, 'info');
      }
    } catch (err) {
      console.error('Error toggling paid status:', err);
      App.showToast('Failed to update paid status: ' + err.message, 'error');
    }
  },

  /**
   * Build formatted SMS message from store templates & job placeholders
   */
  buildSmsMessage(job, eventType = 'Intake') {
    const settings = App.settings || {};
    let template = settings.smsTemplateIntake || DEFAULT_SETTINGS.smsTemplateIntake;

    if (eventType === 'Returns') {
      template = settings.smsTemplateReturns || DEFAULT_SETTINGS.smsTemplateReturns;
    } else if (eventType === 'Completed') {
      template = settings.smsTemplateCompleted || DEFAULT_SETTINGS.smsTemplateCompleted;
    } else if (eventType === 'Collected') {
      template = settings.smsTemplateCollected || DEFAULT_SETTINGS.smsTemplateCollected;
    }

    const totalCost = job.status === 'Completed' ? (job.finalTotal || job.estimatedCost || 0) : (job.estimatedCost || 0);
    const advance = job.advancePaid || 0;
    const balance = Math.max(0, totalCost - advance);
    const returnReason = job.returnReason || job.defects || 'Re-check / service return';

    let msg = template
      .replace(/\{customer_name\}/g, job.customerName || 'Customer')
      .replace(/\{customer_phone\}/g, job.customerPhone || '')
      .replace(/\{job_id\}/g, job.jobId || '')
      .replace(/\{device\}/g, job.deviceModel || '')
      .replace(/\{defects\}/g, job.defects || '')
      .replace(/\{return_reason\}/g, returnReason)
      .replace(/\{status\}/g, job.status || eventType)
      .replace(/\{cost\}/g, App.formatCurrency(totalCost))
      .replace(/\{advance\}/g, App.formatCurrency(advance))
      .replace(/\{balance\}/g, App.formatCurrency(balance))
      .replace(/\{shop_name\}/g, settings.shopName || 'Our Store')
      .replace(/\{shop_phone\}/g, settings.phone || '');

    // If it's a Return SMS and the user's saved template didn't include {return_reason}, append the reason automatically
    if (eventType === 'Returns' && job.returnReason && !template.includes('{return_reason}')) {
      msg += ` Return Reason: ${job.returnReason}.`;
    }

    return msg;
  },

  /**
   * Trigger Direct SMS to customer (supports Direct SIM sms: URI, Android Phone SMS Gateway App, and Custom HTTP Webhook)
   */
  async triggerCustomerSms(job, eventType = 'Intake', forceSend = false) {
    const settings = App.settings || {};
    if (!forceSend && settings.smsAutoSend === false) {
      return;
    }

    const rawPhone = (job.customerPhone || '').trim();
    if (!rawPhone) {
      if (forceSend) App.showToast('Customer does not have a mobile number!', 'warning');
      return;
    }

    const message = this.buildSmsMessage(job, eventType);
    const mode = settings.smsMode || 'device_sms';

    try {
      if (mode === 'android_gateway' || mode === 'custom_api') {
        const gatewayUrl = (settings.smsGatewayUrl || '').trim();
        const token = (settings.smsGatewayToken || '').trim();

        if (!gatewayUrl) {
          App.showToast('SMS Gateway URL is not configured in Store Settings. Falling back to Direct SIM SMS app.', 'warning');
          this.openNativeSmsLink(rawPhone, message);
          return;
        }

        const headers = { 'Content-Type': 'application/json' };
        if (token) {
          headers['Authorization'] = token;
        }

        const payload = mode === 'android_gateway'
          ? { to: rawPhone, message: message }
          : { to: rawPhone, phone: rawPhone, message: message, text: message, token: token };

        const response = await fetch(gatewayUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });

        if (response.ok) {
          App.showToast(`Direct SMS sent to ${rawPhone} (${eventType})!`, 'success');
        } else {
          throw new Error(`Gateway returned HTTP ${response.status}`);
        }
      } else {
        // Direct SIM / Default SMS App (sms: URI protocol - works with Mobile SIM, Windows Phone Link, macOS Messages)
        this.openNativeSmsLink(rawPhone, message);
        App.showToast(`Direct SMS prepared for ${rawPhone} (${eventType})`, 'info');
      }
    } catch (err) {
      console.error('Direct SMS error:', err);
      App.showToast(`Gateway unreachable (${err.message}). Opening Direct SIM SMS app instead...`, 'warning');
      this.openNativeSmsLink(rawPhone, message);
    }
  },

  openNativeSmsLink(phone, message) {
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const separator = isIOS ? '&' : '?';
    const smsUri = `sms:${cleanPhone}${separator}body=${encodeURIComponent(message)}`;

    const link = document.createElement('a');
    link.href = smsUri;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => link.remove(), 200);
  },

  /**
   * Manual one-click Direct SMS button on any repair row
   */
  async sendManualSms(jobId) {
    const job = await db.repairs.get(jobId);
    if (!job) return;

    const eventType = job.status === 'Returns'
      ? 'Returns'
      : (job.status === 'Completed' ? 'Completed' : 'Intake');

    await this.triggerCustomerSms(job, eventType, true);
  }
};

window.RepairsModule = RepairsModule;

