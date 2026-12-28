/* ==========================================================================
   PhoneMaster POS - Purchases & Supplier Stock-In Module
   ========================================================================== */

const PurchasesModule = {
  purchaseItems: [],

  async init() {
    this.setupEventListeners();
    await this.loadPurchasesHistory();
  },

  setupEventListeners() {
    const searchInput = document.getElementById('purchases-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.renderPurchasesTable(e.target.value.trim().toLowerCase());
      });
    }

    // Bind strict 10-digit telephone input in New Supplier modal
    const supPhone = document.getElementById('sup-form-phone');
    if (supPhone) App.bindMobileInput(supPhone);

    // Supplier dropdown "+ Add New Supplier" quick trigger
    const supSelect = document.getElementById('po-supplier-select');
    if (supSelect) {
      supSelect.addEventListener('change', (e) => {
        if (e.target.value === '__new__') {
          e.target.value = '';
          this.openNewSupplierModal();
        }
      });
    }

    // GRN item code / description live search
    const grnItemSearch = document.getElementById('po-item-search-input');
    if (grnItemSearch) {
      grnItemSearch.addEventListener('input', (e) => {
        this.renderGrnItemSearchDropdown(e.target.value.trim().toLowerCase());
      });
      grnItemSearch.addEventListener('focus', (e) => {
        this.renderGrnItemSearchDropdown(e.target.value.trim().toLowerCase());
      });
      grnItemSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.hideGrnItemSearchDropdown();
      });
    }

    document.addEventListener('click', (e) => {
      const dropdown = document.getElementById('po-item-search-dropdown');
      const input = document.getElementById('po-item-search-input');
      if (dropdown && !dropdown.contains(e.target) && e.target !== input) {
        this.hideGrnItemSearchDropdown();
      }
    });
  },

  hideGrnItemSearchDropdown() {
    const dropdown = document.getElementById('po-item-search-dropdown');
    if (dropdown) dropdown.classList.add('hidden');
  },

  async renderGrnItemSearchDropdown(query = '') {
    const dropdown = document.getElementById('po-item-search-dropdown');
    if (!dropdown) return;

    const products = this.availableProducts?.length ? this.availableProducts : await db.products.toArray();
    const matches = query
      ? products.filter(p =>
          (p.itemCode || '').toLowerCase().includes(query) ||
          (p.name || '').toLowerCase().includes(query) ||
          (p.category || '').toLowerCase().includes(query)
        )
      : products.slice(0, 15);

    dropdown.classList.remove('hidden');

    if (matches.length === 0) {
      dropdown.innerHTML = `
        <div class="p-3 text-xs text-slate-400 text-center">
          No matching item found${query ? ` for "${query}"` : ''}. Create it under Inventory &rarr; Add New Item first.
        </div>
      `;
      return;
    }

    dropdown.innerHTML = matches.map(p => {
      const code = p.itemCode || `ITM-${1000 + p.id}`;
      return `
        <button type="button"
          onclick="PurchasesModule.selectGrnItem(${p.id})"
          class="w-full text-left px-3 py-2 hover:bg-slate-800 flex items-center justify-between gap-2 transition-colors">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-white flex items-center gap-1.5">
              <span class="font-mono text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-1.5 py-0.5 rounded shrink-0">${code}</span>
              <span class="truncate">${p.name}</span>
            </div>
            <div class="text-[10px] text-slate-400 mt-0.5">${p.category}${p.hasSerial ? ' · IMEI Tracked' : ''}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-[11px] font-mono text-emerald-400">${App.formatCurrency(p.buyPrice)}</div>
            <div class="text-[10px] text-slate-400">Stock: ${p.stockQty}</div>
          </div>
        </button>
      `;
    }).join('');
  },

  selectGrnItem(productId) {
    const select = document.getElementById('po-item-product-select');
    const searchInput = document.getElementById('po-item-search-input');
    if (select) {
      select.value = String(productId);
      select.dispatchEvent(new Event('change'));
    }
    const product = (this.availableProducts || []).find(p => p.id === productId);
    if (searchInput && product) {
      const code = product.itemCode || `ITM-${1000 + product.id}`;
      searchInput.value = `[${code}] ${product.name}`;
    }
    this.hideGrnItemSearchDropdown();
  },

  async loadPurchasesHistory() {
    this.purchasesList = await db.purchases.reverse().toArray();
    this.renderPurchasesTable();
  },

  async loadSupplierDropdown(selectedId = null) {
    const select = document.getElementById('po-supplier-select');
    if (!select) return;
    const suppliers = db.suppliers ? await db.suppliers.toArray() : [];
    this.suppliersList = suppliers;
    select.innerHTML = `
      <option value="">-- Select Supplier --</option>
      <option value="__new__" class="font-bold text-indigo-400">+ Add New Supplier</option>
      ${suppliers.map(s => `
        <option value="${s.id}" ${selectedId && Number(selectedId) === s.id ? 'selected' : ''}>
          ${s.name}${s.phone ? ` (${s.phone})` : ''}
        </option>
      `).join('')}
    `;
  },

  openNewSupplierModal() {
    const form = document.getElementById('new-supplier-form');
    if (form) form.reset();
    App.openModal('modal-new-supplier');
    setTimeout(() => document.getElementById('sup-form-name')?.focus(), 80);
  },

  async saveNewSupplier(e) {
    e.preventDefault();
    const name = document.getElementById('sup-form-name')?.value.trim();
    const phone = App.normalizeMobile(document.getElementById('sup-form-phone')?.value);
    const address = document.getElementById('sup-form-address')?.value.trim() || '';

    if (!name || !phone) {
      App.showToast('Supplier Name and Telephone Number are required!', 'error');
      return;
    }

    if (!App.isValidMobile(phone)) {
      App.showToast('Supplier Telephone Number must be exactly 10 digits (e.g. 0771234567)!', 'error');
      return;
    }

    try {
      const existing = (await db.suppliers.toArray()).find(s => s.phone === phone);
      if (existing) {
        App.closeModal('modal-new-supplier');
        await this.loadSupplierDropdown(existing.id);
        App.showToast(`Selected existing supplier "${existing.name}"!`, 'info');
        return;
      }

      const nowIso = new Date().toISOString();
      const newId = await db.suppliers.add({
        name,
        phone,
        address,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      App.closeModal('modal-new-supplier');
      await this.loadSupplierDropdown(newId);
      App.showToast(`Supplier "${name}" added and selected for GRN!`, 'success');
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Error saving supplier:', err);
      App.showToast('Failed to save supplier: ' + err.message, 'error');
    }
  },

  renderPurchasesTable(filter = '') {
    const tbody = document.getElementById('purchases-table-body');
    if (!tbody || !this.purchasesList) return;

    let items = this.purchasesList;
    if (filter) {
      items = items.filter(p =>
        p.purchaseId?.toLowerCase().includes(filter) ||
        p.supplierName?.toLowerCase().includes(filter) ||
        p.supplierPhone?.toLowerCase().includes(filter) ||
        p.supplierInvoiceNo?.toLowerCase().includes(filter) ||
        (Array.isArray(p.items) && p.items.some(i =>
          (i.itemCode || '').toLowerCase().includes(filter) ||
          (i.name || '').toLowerCase().includes(filter)
        ))
      );
    }

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-12 text-center text-slate-500">
            <i class="fa-solid fa-truck-ramp-box text-3xl mb-2 block opacity-40"></i>
            No GRN stock-in records found. Click "+ New GRN" to add stock.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = items.map(po => `
      <tr class="border-b border-slate-750/70 hover:bg-slate-800/50 transition-colors">
        <td class="py-3 px-4 font-mono font-bold text-indigo-400 text-xs">
          ${po.purchaseId}
        </td>
        <td class="py-3 px-4 text-xs text-slate-300">
          ${App.formatDate(po.date)}
        </td>
        <td class="py-3 px-4">
          <div class="font-medium text-white text-sm">${po.supplierName}</div>
          <div class="text-[11px] text-slate-400">Invoice: ${po.supplierInvoiceNo || 'N/A'}${po.supplierPhone ? ` · ${po.supplierPhone}` : ''}</div>
        </td>
        <td class="py-3 px-4 text-xs text-slate-300">
          ${po.items?.length || 0} item line(s) (${po.items?.reduce((s, i) => s + (i.qty || 0), 0) || 0} units)
        </td>
        <td class="py-3 px-4 text-xs font-mono font-bold text-white">
          ${App.formatCurrency(po.totalCost)}
        </td>
        <td class="py-3 px-4 text-right">
          <button 
            type="button" 
            onclick="PurchasesModule.viewPurchaseDetails(${po.id})"
            class="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 rounded text-xs font-medium transition-colors"
          >
            View Details
          </button>
        </td>
      </tr>
    `).join('');
  },

  /**
   * Open New Supplier Purchase Modal
   */
  async openNewPurchaseModal() {
    this.purchaseItems = [];
    const form = document.getElementById('new-purchase-form');
    if (form) form.reset();

    // Auto unique sequential GRN ID
    const poId = await App.generateNextSeqId(db.purchases, 'purchaseId', 'GRN-2026-', 1, 3);
    const poInput = document.getElementById('po-id-input');
    if (poInput) poInput.value = poId;

    const searchInput = document.getElementById('po-item-search-input');
    if (searchInput) searchInput.value = '';
    this.hideGrnItemSearchDropdown();

    const qtyInput = document.getElementById('po-item-qty');
    if (qtyInput) {
      qtyInput.removeAttribute('readonly');
      qtyInput.classList.remove('opacity-75', 'cursor-not-allowed');
      qtyInput.value = '1';
    }
    document.getElementById('po-item-serials-container')?.classList.add('hidden');

    const dateInput = document.getElementById('po-date-input');
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];

    await this.loadSupplierDropdown();
    await this.loadProductDropdownForPurchase();
    this.renderPurchaseItemsTable();

    App.openModal('modal-new-purchase');
  },

  async loadProductDropdownForPurchase() {
    const select = document.getElementById('po-item-product-select');
    if (!select) return;

    const products = await db.products.toArray();
    this.availableProducts = products;
    select.innerHTML = `
      <option value="">-- Choose Item --</option>
      ${products.map(p => `
        <option value="${p.id}" data-has-serial="${p.hasSerial}" data-buy="${p.buyPrice}" data-sell="${p.sellPrice}">
          [${p.itemCode || `ITM-${1000 + p.id}`}] ${p.name} (${p.category}) [Stock: ${p.stockQty}]
        </option>
      `).join('')}
    `;

    // Listen to selection to prefill cost and toggle serials
    select.onchange = (e) => {
      const selectedOption = select.options[select.selectedIndex];
      if (!selectedOption || !selectedOption.value) return;

      const hasSerial = selectedOption.getAttribute('data-has-serial') === 'true';
      const buyPrice = selectedOption.getAttribute('data-buy') || 0;
      const sellPrice = selectedOption.getAttribute('data-sell') || 0;

      const costInput = document.getElementById('po-item-cost');
      const sellInput = document.getElementById('po-item-sell');
      const qtyInput = document.getElementById('po-item-qty');
      const serialContainer = document.getElementById('po-item-serials-container');
      const serialsTextarea = document.getElementById('po-item-serials');

      if (costInput) costInput.value = buyPrice;
      if (sellInput) sellInput.value = sellPrice;

      if (hasSerial) {
        serialContainer?.classList.remove('hidden');
        if (qtyInput) {
          qtyInput.setAttribute('readonly', 'true');
          qtyInput.classList.add('opacity-75', 'cursor-not-allowed');
          const count = (serialsTextarea?.value || '').split(/[\n,]+/).map(s => s.trim()).filter(Boolean).length;
          qtyInput.value = count || 1;
        }
        if (serialsTextarea) {
          serialsTextarea.oninput = () => {
            const count = serialsTextarea.value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean).length;
            if (qtyInput) qtyInput.value = count;
          };
        }
      } else {
        serialContainer?.classList.add('hidden');
        if (qtyInput) {
          qtyInput.removeAttribute('readonly');
          qtyInput.classList.remove('opacity-75', 'cursor-not-allowed');
        }
      }
    };
  },

  /**
   * Add Item line to pending purchase
   */
  async addItemToPurchase() {
    const select = document.getElementById('po-item-product-select');
    const costInput = document.getElementById('po-item-cost');
    const sellInput = document.getElementById('po-item-sell');
    const qtyInput = document.getElementById('po-item-qty');
    const serialsTextarea = document.getElementById('po-item-serials');

    if (!select || !select.value) {
      App.showToast('Please select a product!', 'warning');
      return;
    }

    const productId = Number(select.value);
    const product = await db.products.get(productId);
    if (!product) return;

    let qty = Math.max(1, Math.floor(Number(qtyInput?.value) || 1));
    const cost = Math.max(0, Number(costInput?.value) || 0);
    const sell = Math.max(0, Number(sellInput?.value) || 0);

    let serialsAdded = [];
    if (product.hasSerial) {
      const rawSerials = serialsTextarea?.value || '';
      const existingSerials = new Set(product.serials || []);
      const pendingSerials = new Set(
        this.purchaseItems
          .filter(i => i.productId === productId)
          .flatMap(i => i.serialsAdded || [])
      );
      const parsed = [...new Set(rawSerials.split(/[\n,]+/).map(s => s.trim()).filter(Boolean))];
      const duplicates = parsed.filter(s => existingSerials.has(s) || pendingSerials.has(s));
      serialsAdded = parsed.filter(s => !existingSerials.has(s) && !pendingSerials.has(s));

      if (duplicates.length > 0) {
        App.showToast(`Skipped ${duplicates.length} duplicate IMEI(s) already in stock or PO!`, 'warning');
      }
      if (serialsAdded.length === 0) {
        App.showToast('Please enter at least one new unique serial number / IMEI!', 'error');
        return;
      }

      qty = serialsAdded.length;
    }

    this.purchaseItems.push({
      productId,
      itemCode: product.itemCode || `ITM-${1000 + product.id}`,
      name: product.name,
      category: product.category,
      hasSerial: product.hasSerial,
      qty,
      buyPrice: cost,
      sellPrice: sell,
      serialsAdded
    });

    // Reset line inputs & restore editable quantity state
    select.value = '';
    const searchInput = document.getElementById('po-item-search-input');
    if (searchInput) searchInput.value = '';
    this.hideGrnItemSearchDropdown();
    if (costInput) costInput.value = '';
    if (sellInput) sellInput.value = '';
    if (qtyInput) {
      qtyInput.value = '1';
      qtyInput.removeAttribute('readonly');
      qtyInput.classList.remove('opacity-75', 'cursor-not-allowed');
    }
    if (serialsTextarea) serialsTextarea.value = '';
    document.getElementById('po-item-serials-container')?.classList.add('hidden');

    this.renderPurchaseItemsTable();
  },

  removePurchaseItem(idx) {
    this.purchaseItems.splice(idx, 1);
    this.renderPurchaseItemsTable();
  },

  renderPurchaseItemsTable() {
    const tbody = document.getElementById('po-items-table-body');
    const totalEl = document.getElementById('po-total-cost-display');
    if (!tbody) return;

    const totalCost = this.purchaseItems.reduce((acc, i) => acc + (i.buyPrice * i.qty), 0);
    if (totalEl) totalEl.textContent = App.formatCurrency(totalCost);

    if (this.purchaseItems.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="text-center py-4 text-xs text-slate-500">
            No items added yet. Search by item code or description above and click "+ Add Item Line".
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = this.purchaseItems.map((item, idx) => `
      <tr class="border-b border-slate-700/60 text-xs">
        <td class="py-2.5 px-3">
          <div class="font-medium text-slate-200">${item.itemCode ? `<span class="font-mono text-[10px] text-indigo-400 mr-1">[${item.itemCode}]</span>` : ''}${item.name}</div>
          ${item.serialsAdded.length > 0 ? `
            <div class="text-[10px] text-indigo-400 font-mono mt-0.5">
              ${item.serialsAdded.length} IMEI(s): ${item.serialsAdded.join(', ')}
            </div>
          ` : ''}
        </td>
        <td class="py-2.5 px-3 text-center font-bold text-white">${item.qty}</td>
        <td class="py-2.5 px-3 text-right font-mono text-slate-300">${App.formatCurrency(item.buyPrice)}</td>
        <td class="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">${App.formatCurrency(item.buyPrice * item.qty)}</td>
        <td class="py-2.5 px-3 text-right">
          <button type="button" onclick="PurchasesModule.removePurchaseItem(${idx})" class="text-slate-500 hover:text-rose-400">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </td>
      </tr>
    `).join('');
  },

  /**
   * Save Purchase & Auto-Update Inventory Quantities & Serials
   */
  async savePurchase(e) {
    e.preventDefault();

    const purchaseId = document.getElementById('po-id-input').value;
    const supplierSelectVal = document.getElementById('po-supplier-select')?.value;
    const supplierInvoiceNo = document.getElementById('po-supplier-bill').value.trim();
    const date = document.getElementById('po-date-input').value;

    if (!supplierSelectVal || supplierSelectVal === '__new__') {
      App.showToast('Please select or add a Supplier!', 'error');
      return;
    }

    const supplier = db.suppliers ? await db.suppliers.get(Number(supplierSelectVal)) : null;
    if (!supplier) {
      App.showToast('Selected supplier not found. Please add/select a supplier!', 'error');
      return;
    }

    if (!date) {
      App.showToast('GRN Date is required!', 'error');
      return;
    }

    if (this.purchaseItems.length === 0) {
      App.showToast('Please add at least one item to this GRN!', 'warning');
      return;
    }

    const totalCost = this.purchaseItems.reduce((acc, i) => acc + (i.buyPrice * i.qty), 0);

    try {
      await db.transaction('rw', db.purchases, db.products, async () => {
        // 1. Save GRN
        await db.purchases.add({
          purchaseId,
          supplierId: supplier.id,
          supplierName: supplier.name,
          supplierPhone: supplier.phone || '',
          supplierAddress: supplier.address || '',
          supplierInvoiceNo,
          items: this.purchaseItems,
          totalCost,
          date,
          createdAt: new Date().toISOString()
        });

        // 2. Increment stock quantities & append new serials in products table
        for (const item of this.purchaseItems) {
          const product = await db.products.get(item.productId);
          if (!product) continue;

          const updatedStock = product.stockQty + item.qty;
          let updatedSerials = product.serials || [];

          if (item.hasSerial && item.serialsAdded.length > 0) {
            updatedSerials = [...updatedSerials, ...item.serialsAdded];
          }

          await db.products.update(item.productId, {
            stockQty: updatedStock,
            serials: updatedSerials,
            buyPrice: item.buyPrice || product.buyPrice,
            sellPrice: item.sellPrice || product.sellPrice,
            updatedAt: new Date().toISOString()
          });
        }
      });

      App.closeModal('modal-new-purchase');
      App.showToast(`GRN ${purchaseId} saved and stock updated!`, 'success');

      await this.loadPurchasesHistory();
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      if (err.code === 'duplicate-id') {
        const freshId = await App.generateNextSeqId(db.purchases, 'purchaseId', 'GRN-2026-', 1, 3);
        document.getElementById('po-id-input').value = freshId;
        App.showToast(`${purchaseId} was just used on another device. The number is now ${freshId}; please press save again.`, 'warning');
        return;
      }
      console.error('Error saving GRN:', err);
      App.showToast('Failed to save GRN: ' + err.message, 'error');
    }
  },

  /**
   * View details of an existing GRN
   */
  async viewPurchaseDetails(id) {
    const po = await db.purchases.get(id);
    if (!po) return;

    const modalTitle = document.getElementById('view-purchase-title');
    const modalContent = document.getElementById('view-purchase-content');
    if (!modalTitle || !modalContent) return;

    modalTitle.textContent = `GRN Details: ${po.purchaseId}`;
    modalContent.innerHTML = `
      <div class="space-y-4 text-xs">
        <div class="grid grid-cols-2 gap-3 p-3 bg-slate-800 rounded-lg">
          <div>
            <div class="text-slate-400">Supplier:</div>
            <div class="font-bold text-white text-sm">${po.supplierName}</div>
            ${po.supplierPhone ? `<div class="text-slate-300 font-mono text-[11px]">Tel: ${po.supplierPhone}</div>` : ''}
            ${po.supplierAddress ? `<div class="text-slate-400 text-[11px]">${po.supplierAddress}</div>` : ''}
            <div class="text-slate-400 text-[11px]">Invoice #: ${po.supplierInvoiceNo || 'N/A'}</div>
          </div>
          <div class="text-right">
            <div class="text-slate-400">GRN Date:</div>
            <div class="font-bold text-white text-sm">${po.date}</div>
            <div class="text-emerald-400 font-bold font-mono text-sm mt-1">Total: ${App.formatCurrency(po.totalCost)}</div>
          </div>
        </div>

        <div>
          <h5 class="font-bold text-slate-300 uppercase tracking-wider text-[11px] mb-2">Items Received</h5>
          <table class="w-full text-left">
            <thead>
              <tr class="border-b border-slate-700 text-slate-400">
                <th class="py-2">Item</th>
                <th class="py-2 text-center">Qty</th>
                <th class="py-2 text-right">Cost</th>
                <th class="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-800">
              ${(po.items || []).map(i => `
                <tr>
                  <td class="py-2 font-medium text-slate-200">
                    ${i.itemCode ? `<span class="font-mono text-[10px] text-indigo-400 mr-1">[${i.itemCode}]</span>` : ''}${i.name}
                    ${i.serialsAdded?.length > 0 ? `
                      <div class="text-[10px] text-indigo-400 font-mono mt-0.5">
                        IMEIs: ${i.serialsAdded.join(', ')}
                      </div>
                    ` : ''}
                  </td>
                  <td class="py-2 text-center">${i.qty}</td>
                  <td class="py-2 text-right">${App.formatCurrency(i.buyPrice)}</td>
                  <td class="py-2 text-right font-bold text-white">${App.formatCurrency(i.buyPrice * i.qty)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    App.openModal('modal-view-purchase');
  }
};

window.PurchasesModule = PurchasesModule;

