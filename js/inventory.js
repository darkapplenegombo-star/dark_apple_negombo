/* ==========================================================================
   PhoneMaster POS - Inventory & Stock Management Module
   ========================================================================== */

const InventoryModule = {
  activeCategory: 'All',
  stockFilter: 'all', // all, low, out
  searchQuery: '',
  editingProductId: null,

  async init() {
    this.setupEventListeners();
    await this.loadProducts();
  },

  setupEventListeners() {
    const searchInput = document.getElementById('inv-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        this.renderTable();
      });
    }

    const catFilter = document.getElementById('inv-category-filter');
    if (catFilter) {
      catFilter.addEventListener('change', (e) => {
        this.activeCategory = e.target.value;
        this.renderTable();
      });
    }

    const stockFilter = document.getElementById('inv-stock-filter');
    if (stockFilter) {
      stockFilter.addEventListener('change', (e) => {
        this.stockFilter = e.target.value;
        this.renderTable();
      });
    }

    // Modal: hasSerial toggle behavior
    const hasSerialCheck = document.getElementById('prod-has-serial');
    const serialContainer = document.getElementById('prod-serials-container');
    const stockQtyInput = document.getElementById('prod-stock-qty');
    const serialsTextarea = document.getElementById('prod-serials-input');

    if (hasSerialCheck && serialContainer && stockQtyInput) {
      hasSerialCheck.addEventListener('change', (e) => {
        if (e.target.checked) {
          serialContainer.classList.remove('hidden');
          stockQtyInput.setAttribute('readonly', 'true');
          stockQtyInput.classList.add('bg-slate-800', 'cursor-not-allowed');
          this.updateSerialCountFromTextarea();
        } else {
          serialContainer.classList.add('hidden');
          stockQtyInput.removeAttribute('readonly');
          stockQtyInput.classList.remove('bg-slate-800', 'cursor-not-allowed');
        }
      });
    }

    if (serialsTextarea) {
      serialsTextarea.addEventListener('input', () => {
        this.updateSerialCountFromTextarea();
      });
    }
  },

  updateSerialCountFromTextarea() {
    const textarea = document.getElementById('prod-serials-input');
    const stockQtyInput = document.getElementById('prod-stock-qty');
    const serialCountBadge = document.getElementById('prod-serial-count-badge');
    if (!textarea || !stockQtyInput) return;

    const raw = textarea.value;
    const serials = raw.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
    stockQtyInput.value = serials.length;
    if (serialCountBadge) {
      serialCountBadge.textContent = `${serials.length} IMEI(s) detected`;
    }
  },

  async loadProducts() {
    this.productsList = await db.products.toArray();
    // Auto-backfill unique itemCode for any legacy product missing one
    for (const p of this.productsList) {
      if (!p.itemCode) {
        const autoCode = `ITM-${String(1000 + p.id)}`;
        p.itemCode = autoCode;
        await db.products.update(p.id, { itemCode: autoCode });
      }
    }
    this.renderTable();
    this.updateStockAlertsBanner();
  },

  updateStockAlertsBanner() {
    const banner = document.getElementById('inv-low-stock-banner');
    if (!banner || !this.productsList) return;

    const lowStock = this.productsList.filter(p => p.stockQty <= 3);
    if (lowStock.length > 0) {
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div class="flex items-center justify-between p-3.5 bg-amber-950/40 border border-amber-800/60 rounded-xl text-amber-200 text-xs">
          <div class="flex items-center gap-2.5">
            <i class="fa-solid fa-triangle-exclamation text-amber-400 text-base"></i>
            <span>
              <strong>${lowStock.length} product(s)</strong> are low or out of stock (${lowStock.map(p => p.name).slice(0, 3).join(', ')}${lowStock.length > 3 ? '...' : ''}).
            </span>
          </div>
          <button onclick="InventoryModule.filterLowStock()" class="underline text-amber-300 font-semibold hover:text-white">
            View Items
          </button>
        </div>
      `;
    } else {
      banner.classList.add('hidden');
    }
  },

  filterLowStock() {
    const filterEl = document.getElementById('inv-stock-filter');
    if (filterEl) {
      filterEl.value = 'low';
      this.stockFilter = 'low';
      this.renderTable();
    }
  },

  renderTable() {
    const tbody = document.getElementById('inv-products-table-body');
    if (!tbody || !this.productsList) return;

    let items = [...this.productsList];

    // Filter by Category
    if (this.activeCategory !== 'All') {
      items = items.filter(p => p.category === this.activeCategory);
    }

    // Filter by Stock Status
    if (this.stockFilter === 'low') {
      items = items.filter(p => p.stockQty > 0 && p.stockQty <= 3);
    } else if (this.stockFilter === 'out') {
      items = items.filter(p => p.stockQty <= 0);
    }

    // Filter by Search Query
    if (this.searchQuery) {
      items = items.filter(p => {
        const matchCode = (p.itemCode || '').toLowerCase().includes(this.searchQuery);
        const matchName = p.name.toLowerCase().includes(this.searchQuery);
        const matchCat = p.category.toLowerCase().includes(this.searchQuery);
        const matchSerial = p.hasSerial && Array.isArray(p.serials) && p.serials.some(s => s.toLowerCase().includes(this.searchQuery));
        return matchCode || matchName || matchCat || matchSerial;
      });
    }

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="py-12 text-center text-slate-500">
            <i class="fa-solid fa-box-archive text-3xl mb-2 block opacity-40"></i>
            No inventory items found matching your filters.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = items.map(product => {
      const isOutOfStock = product.stockQty <= 0;
      const isLowStock = product.stockQty > 0 && product.stockQty <= 3;
      const itemCode = product.itemCode || `ITM-${1000 + product.id}`;

      return `
        <tr class="border-b border-slate-750/70 hover:bg-slate-800/50 transition-colors">
          <td class="py-3 px-4">
            <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-950/70 border border-indigo-800/70 font-mono font-bold text-xs text-indigo-300">
              ${itemCode}
            </span>
          </td>
          <td class="py-3 px-4">
            <div class="font-medium text-white text-sm">${product.name}</div>
          </td>
          <td class="py-3 px-4">
            <span class="text-xs px-2.5 py-0.5 rounded-full font-medium ${
              product.category === 'Phone' ? 'bg-sky-950 text-sky-400 border border-sky-800' :
              product.category === 'Spare Part' ? 'bg-amber-950 text-amber-400 border border-amber-800' :
              'bg-purple-950 text-purple-400 border border-purple-800'
            }">
              ${product.category}
            </span>
          </td>
          <td class="py-3 px-4 text-xs font-mono text-slate-300">
            ${App.formatCurrency(product.buyPrice)}
          </td>
          <td class="py-3 px-4 text-xs font-mono font-bold text-white">
            ${App.formatCurrency(product.sellPrice)}
          </td>
          <td class="py-3 px-4">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
              isOutOfStock ? 'bg-rose-950/80 text-rose-400 border border-rose-800' :
              isLowStock ? 'bg-amber-950/80 text-amber-400 border border-amber-800' :
              'bg-slate-800 text-emerald-400 border border-slate-700'
            }">
              <span class="w-1.5 h-1.5 rounded-full ${isOutOfStock ? 'bg-rose-500' : isLowStock ? 'bg-amber-500' : 'bg-emerald-500'}"></span>
              ${product.stockQty} Units
            </span>
          </td>
          <td class="py-3 px-4">
            ${product.hasSerial ? `
              <button 
                type="button" 
                onclick="InventoryModule.viewSerials(${product.id})"
                class="inline-flex items-center gap-1.5 text-xs font-mono bg-indigo-950/60 hover:bg-indigo-900 border border-indigo-800/80 text-indigo-300 px-2.5 py-1 rounded-md transition-colors"
              >
                <i class="fa-solid fa-barcode text-indigo-400"></i>
                <span>${product.serials ? product.serials.length : 0} IMEIs</span>
              </button>
            ` : `
              <span class="text-xs text-slate-500">—</span>
            `}
          </td>
          <td class="py-3 px-4 text-right space-x-1">
            <button 
              type="button" 
              onclick="InventoryModule.openEditModal(${product.id})"
              class="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-750 rounded transition-colors"
              title="Edit Product"
            >
              <i class="fa-solid fa-pen-to-square"></i>
            </button>
            <button 
              type="button" 
              onclick="InventoryModule.deleteProduct(${product.id})"
              class="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-750 rounded transition-colors"
              title="Delete Product"
            >
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Modal to view product serials / IMEIs
   */
  async viewSerials(productId) {
    const product = await db.products.get(productId);
    if (!product) return;

    const modalTitle = document.getElementById('view-serials-title');
    const container = document.getElementById('view-serials-list');
    if (!modalTitle || !container) return;

    modalTitle.textContent = `${product.name} — IMEIs in Stock (${product.serials?.length || 0})`;

    const serials = product.serials || [];
    this._viewedSerials = serials;
    if (serials.length === 0) {
      container.innerHTML = `
        <div class="py-8 text-center text-slate-500 text-sm">
          No IMEIs currently registered in stock.
        </div>
      `;
    } else {
      container.innerHTML = `
        <div class="space-y-2 max-h-72 overflow-y-auto pr-1">
          ${serials.map((s, idx) => `
            <div class="flex items-center justify-between p-2.5 bg-slate-800 border border-slate-700 rounded-lg">
              <span class="font-mono text-xs text-slate-200">
                <span class="text-slate-500 mr-2">${idx + 1}.</span>${s}
              </span>
              <button 
                type="button" 
                onclick="InventoryModule.copySerial(${idx})"
                class="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
              >
                <i class="fa-solid fa-copy"></i> Copy
              </button>
            </div>
          `).join('')}
        </div>
      `;
    }

    App.openModal('modal-view-serials');
  },

  copySerial(idx) {
    const val = this._viewedSerials?.[idx];
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    App.showToast(`Copied IMEI: ${val}`, 'info');
  },

  /**
   * Generate next unique Item Code (e.g. ITM-1001)
   */
  async generateNextItemCode() {
    const products = await db.products.toArray();
    let maxNum = 1000;
    for (const p of products) {
      const match = String(p.itemCode || '').match(/(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      } else if (1000 + (p.id || 0) > maxNum) {
        maxNum = 1000 + (p.id || 0);
      }
    }
    return `ITM-${maxNum + 1}`;
  },

  /**
   * Open Modal to Add Product
   */
  async openAddModal() {
    this.editingProductId = null;
    const form = document.getElementById('product-form');
    if (form) form.reset();

    const title = document.getElementById('product-modal-title');
    if (title) title.textContent = 'Add New Item';

    const codeInput = document.getElementById('prod-item-code');
    if (codeInput) {
      codeInput.value = await this.generateNextItemCode();
    }

    const hasSerialCheck = document.getElementById('prod-has-serial');
    if (hasSerialCheck) hasSerialCheck.checked = false;

    App.openModal('modal-product');
  },

  /**
   * Open Modal to Edit Item
   */
  async openEditModal(productId) {
    const product = await db.products.get(productId);
    if (!product) return;

    this.editingProductId = productId;

    const title = document.getElementById('product-modal-title');
    if (title) title.textContent = 'Edit Item';

    const codeInput = document.getElementById('prod-item-code');
    if (codeInput) codeInput.value = product.itemCode || `ITM-${1000 + product.id}`;

    document.getElementById('prod-name').value = product.name;
    document.getElementById('prod-category').value = product.category;
    document.getElementById('prod-buy-price').value = product.buyPrice;
    document.getElementById('prod-sell-price').value = product.sellPrice;

    const hasSerialCheck = document.getElementById('prod-has-serial');
    if (hasSerialCheck) hasSerialCheck.checked = Boolean(product.hasSerial);

    App.openModal('modal-product');
  },

  /**
   * Save (Create or Update) Item — Stock & IMEIs are added via GRN
   */
  async saveProduct(e) {
    e.preventDefault();

    const itemCode = (document.getElementById('prod-item-code')?.value || '').trim().toUpperCase();
    const name = document.getElementById('prod-name').value.trim();
    const category = document.getElementById('prod-category').value;
    const buyPrice = Math.max(0, Number(document.getElementById('prod-buy-price').value) || 0);
    const sellPrice = Math.max(0, Number(document.getElementById('prod-sell-price').value) || 0);
    const hasSerial = document.getElementById('prod-has-serial').checked;

    if (!itemCode || !name) {
      App.showToast('Item Code and Item Description are required!', 'error');
      return;
    }

    try {
      // Validate Item Code Uniqueness
      const allProducts = await db.products.toArray();
      const duplicateCode = allProducts.find(p =>
        (p.itemCode || '').toUpperCase() === itemCode &&
        p.id !== this.editingProductId
      );

      if (duplicateCode) {
        App.showToast(`Item Code "${itemCode}" is already used by "${duplicateCode.name}"! Please use a unique Item Code.`, 'error');
        return;
      }

      if (this.editingProductId) {
        // Preserve existing stock quantity and serials when editing item details
        await db.products.update(this.editingProductId, {
          itemCode,
          name,
          category,
          buyPrice,
          sellPrice,
          hasSerial,
          updatedAt: new Date().toISOString()
        });
        App.showToast(`Updated [${itemCode}] "${name}" successfully!`, 'success');
      } else {
        // New items always start with 0 stock — receive stock via GRN
        await db.products.add({
          itemCode,
          name,
          category,
          buyPrice,
          sellPrice,
          stockQty: 0,
          hasSerial,
          serials: [],
          updatedAt: new Date().toISOString()
        });
        App.showToast(`Added item [${itemCode}] "${name}"! Use GRN to add stock.`, 'success');
      }

      App.closeModal('modal-product');
      await this.loadProducts();
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Error saving product:', err);
      App.showToast('Failed to save product: ' + err.message, 'error');
    }
  },

  /**
   * Delete Product
   */
  async deleteProduct(productId) {
    const product = await db.products.get(productId);
    if (!product) return;

    if (confirm(`Are you sure you want to delete "${product.name}" from inventory?`)) {
      try {
        await db.products.delete(productId);
        App.showToast(`Deleted "${product.name}".`, 'info');
        await this.loadProducts();
        window.dispatchEvent(new CustomEvent('db-updated'));
      } catch (err) {
        console.error('Error deleting product:', err);
        App.showToast('Failed to delete product: ' + err.message, 'error');
      }
    }
  }
};

window.InventoryModule = InventoryModule;

