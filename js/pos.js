/* ==========================================================================
   PhoneMaster POS - Sales & Billing Terminal Module
   ========================================================================== */

const PosModule = {
  cart: [],
  selectedCustomer: null,
  activeCategory: 'All',
  searchQuery: '',
  serialSelectionModalItem: null,

  async init() {
    this.renderCategories();
    await this.loadCustomerSelector();
    await this.renderProductGrid();
    this.renderCart();
    this.setupEventListeners();
  },

  setupEventListeners() {
    // Search input
    const searchInput = document.getElementById('pos-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        this.renderSearchDropdown();
      });
      // Barcode / IMEI / Item Code scanner quick Enter
      searchInput.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          await this.handleBarcodeScan(this.searchQuery);
        } else if (e.key === 'Escape') {
          this.hideSearchDropdown();
        }
      });
    }

    // Close search dropdown when clicking outside
    document.addEventListener('click', (e) => {
      const dropdown = document.getElementById('pos-search-dropdown');
      const input = document.getElementById('pos-search-input');
      if (dropdown && !dropdown.contains(e.target) && e.target !== input) {
        this.hideSearchDropdown();
      }
    });

    // Customer search / select
    const custSelect = document.getElementById('pos-customer-select');
    if (custSelect) {
      custSelect.addEventListener('change', async (e) => {
        const val = e.target.value;
        if (val === 'new') {
          this.openNewCustomerModal();
        } else if (val) {
          this.selectedCustomer = await db.customers.get(Number(val));
          this.updateCustomerDisplay();
        } else {
          this.selectedCustomer = null;
          this.updateCustomerDisplay();
        }
      });
    }

    // Discount input
    const discountInput = document.getElementById('pos-discount-input');
    if (discountInput) {
      discountInput.addEventListener('input', () => {
        this.renderCartTotals();
      });
    }

    // Auto-sync Customer ID with strict 10-digit Mobile Number in quick customer modal
    const quickPhoneInput = document.getElementById('quick-cust-phone');
    const quickIdInput = document.getElementById('quick-cust-id');
    if (quickPhoneInput) {
      App.bindMobileInput(quickPhoneInput, (clean) => {
        if (quickIdInput) quickIdInput.value = clean;
      });
    }

    // Refresh grid & customer selector whenever database updates
    window.addEventListener('db-updated', () => {
      this.renderProductGrid();
      this.loadCustomerSelector();
    });
  },

  hideSearchDropdown() {
    const dropdown = document.getElementById('pos-search-dropdown');
    if (dropdown) dropdown.classList.add('hidden');
  },

  async renderSearchDropdown() {
    const dropdown = document.getElementById('pos-search-dropdown');
    if (!dropdown) return;

    if (!this.searchQuery) {
      dropdown.classList.add('hidden');
      dropdown.innerHTML = '';
      return;
    }

    const products = await db.products.toArray();
    const matches = products.filter(p => {
      const matchesCode = (p.itemCode || '').toLowerCase().includes(this.searchQuery);
      const matchesName = p.name.toLowerCase().includes(this.searchQuery);
      const matchesCategory = p.category.toLowerCase().includes(this.searchQuery);
      const matchesSerial = p.hasSerial && Array.isArray(p.serials) && p.serials.some(s => s.toLowerCase().includes(this.searchQuery));
      return matchesCode || matchesName || matchesCategory || matchesSerial;
    });

    dropdown.classList.remove('hidden');

    if (matches.length === 0) {
      dropdown.innerHTML = `
        <div class="p-3 text-xs text-slate-400 text-center">
          No matching item found for "${this.searchQuery}"
        </div>
      `;
      return;
    }

    dropdown.innerHTML = matches.map(p => {
      const code = p.itemCode || `ITM-${1000 + p.id}`;
      const isOut = p.stockQty <= 0;
      return `
        <button
          type="button"
          onclick="${isOut ? '' : `PosModule.selectProductFromDropdown(${p.id})`}"
          class="w-full text-left px-3.5 py-2.5 hover:bg-slate-800 flex items-center justify-between transition-colors ${isOut ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}"
        >
          <div>
            <div class="text-xs font-semibold text-white flex items-center gap-1.5">
              <span class="font-mono text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-1.5 py-0.5 rounded">${code}</span>
              <span>${p.name}</span>
            </div>
            <div class="text-[10px] text-slate-400 mt-0.5">${p.category} ${p.hasSerial ? '· IMEI Tracked' : ''}</div>
          </div>
          <div class="text-right">
            <div class="text-xs font-bold text-emerald-400 font-mono">${App.formatCurrency(p.sellPrice)}</div>
            <div class="text-[10px] ${isOut ? 'text-rose-400' : 'text-slate-400'}">${isOut ? 'Out of stock' : `${p.stockQty} in stock`}</div>
          </div>
        </button>
      `;
    }).join('');
  },

  async selectProductFromDropdown(productId) {
    const searchInput = document.getElementById('pos-search-input');
    if (searchInput) searchInput.value = '';
    this.searchQuery = '';
    this.hideSearchDropdown();
    await this.promptAddToCart(productId);
  },

  /**
   * Fast Barcode / IMEI direct scan handler
   */
  async handleBarcodeScan(code) {
    if (!code) return;
    const products = await db.products.toArray();

    // Check if the scanned string directly matches an available IMEI
    for (const p of products) {
      if (p.hasSerial && Array.isArray(p.serials) && p.serials.some(s => s.toLowerCase() === code.toLowerCase())) {
        const matchedSerial = p.serials.find(s => s.toLowerCase() === code.toLowerCase());
        this.addToCartWithSerial(p, matchedSerial);
        const searchInput = document.getElementById('pos-search-input');
        if (searchInput) searchInput.value = '';
        this.searchQuery = '';
        this.hideSearchDropdown();
        App.showToast(`Scanned IMEI matched phone: ${p.name}`, 'success');
        return;
      }
    }

    // Check if the scanned string directly matches an Item Code
    const exactCodeMatch = products.find(p => (p.itemCode || '').toLowerCase() === code.toLowerCase());
    if (exactCodeMatch) {
      this.promptAddToCart(exactCodeMatch);
      const searchInput = document.getElementById('pos-search-input');
      if (searchInput) searchInput.value = '';
      this.searchQuery = '';
      this.hideSearchDropdown();
      return;
    }

    // Otherwise check exact name / itemCode / single result match
    const matches = products.filter(p =>
      p.name.toLowerCase().includes(code) ||
      (p.itemCode || '').toLowerCase().includes(code)
    );
    if (matches.length === 1) {
      this.promptAddToCart(matches[0]);
      const searchInput = document.getElementById('pos-search-input');
      if (searchInput) searchInput.value = '';
      this.searchQuery = '';
      this.hideSearchDropdown();
    }
  },

  /**
   * Render Category Pills
   */
  renderCategories() {
    const categories = ['All', 'Phone', 'Accessory', 'Spare Part'];
    const container = document.getElementById('pos-categories-container');
    if (!container) return;

    container.innerHTML = categories.map(cat => `
      <button 
        type="button" 
        onclick="PosModule.setCategory('${cat}')"
        class="px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
          this.activeCategory === cat 
            ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400' 
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
        }"
      >
        ${cat}
      </button>
    `).join('');
  },

  setCategory(cat) {
    this.activeCategory = cat;
    this.renderCategories();
    this.renderProductGrid();
  },

  /**
   * Load Customers into dropdown
   */
  async loadCustomerSelector() {
    const select = document.getElementById('pos-customer-select');
    if (!select) return;

    const customers = await db.customers.toArray();
    if (this.selectedCustomer) {
      this.selectedCustomer = customers.find(c => c.id === this.selectedCustomer.id) || null;
    }
    select.innerHTML = `
      <option value="">-- Walk-in / Anonymous Customer --</option>
      <option value="new" class="font-bold text-indigo-600">+ Add New Customer</option>
      ${customers.map(c => `
        <option value="${c.id}" ${this.selectedCustomer?.id === c.id ? 'selected' : ''}>
          ${c.name} (${c.phone || c.customId})
        </option>
      `).join('')}
    `;
    this.updateCustomerDisplay();
  },

  updateCustomerDisplay() {
    const infoBox = document.getElementById('pos-customer-info');
    if (!infoBox) return;

    if (this.selectedCustomer) {
      infoBox.innerHTML = `
        <div class="flex items-center justify-between text-xs bg-indigo-950/40 border border-indigo-800/40 p-2.5 rounded-lg text-indigo-200">
          <div>
            <div class="font-semibold text-white flex items-center gap-1.5">
              <i class="fa-solid fa-user-check text-emerald-400"></i> ${this.selectedCustomer.name}
              <span class="text-[10px] bg-indigo-900 text-indigo-300 px-1.5 py-0.5 rounded">${this.selectedCustomer.customId || 'CUST'}</span>
            </div>
            <div class="text-slate-400 mt-0.5 text-[11px]"><i class="fa-solid fa-phone text-[10px] mr-1"></i>${this.selectedCustomer.phone || 'No phone'} · ${this.selectedCustomer.address || 'No address'}</div>
          </div>
          <button onclick="PosModule.clearCustomer()" class="text-slate-400 hover:text-rose-400 p-1">
            <i class="fa-solid fa-times"></i>
          </button>
        </div>
      `;
    } else {
      infoBox.innerHTML = `
        <div class="text-xs bg-slate-800/50 border border-slate-700/60 p-2 rounded-lg text-slate-400 flex items-center justify-between">
          <span><i class="fa-solid fa-user text-slate-500 mr-1.5"></i> Walk-in Customer (Default)</span>
          <button onclick="PosModule.openNewCustomerModal()" class="text-indigo-400 hover:text-indigo-300 font-medium">
            + New
          </button>
        </div>
      `;
    }
  },

  clearCustomer() {
    this.selectedCustomer = null;
    const select = document.getElementById('pos-customer-select');
    if (select) select.value = '';
    this.updateCustomerDisplay();
  },

  /**
   * Render Product Grid
   */
  async renderProductGrid() {
    const grid = document.getElementById('pos-products-grid');
    if (!grid) return;

    let products = await db.products.toArray();

    // Filter by Category
    if (this.activeCategory !== 'All') {
      products = products.filter(p => p.category === this.activeCategory);
    }

    // Filter by Search Query
    if (this.searchQuery) {
      products = products.filter(p => {
        const matchesCode = (p.itemCode || '').toLowerCase().includes(this.searchQuery);
        const matchesName = p.name.toLowerCase().includes(this.searchQuery);
        const matchesCategory = p.category.toLowerCase().includes(this.searchQuery);
        const matchesSerial = p.hasSerial && Array.isArray(p.serials) && p.serials.some(s => s.toLowerCase().includes(this.searchQuery));
        return matchesCode || matchesName || matchesCategory || matchesSerial;
      });
    }

    if (products.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full py-16 text-center text-slate-500">
          <i class="fa-solid fa-box-open text-4xl mb-3 text-slate-600 block"></i>
          <p class="text-sm font-medium">No products match your filter.</p>
          <p class="text-xs text-slate-600 mt-1">Try a different search term or check stock in Inventory tab.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = products.map(product => {
      const isOutOfStock = product.stockQty <= 0;
      const isLowStock = product.stockQty > 0 && product.stockQty <= 3;
      const categoryColor = 
        product.category === 'Phone' ? 'bg-sky-950 text-sky-400 border-sky-800' :
        product.category === 'Spare Part' ? 'bg-amber-950 text-amber-400 border-amber-800' :
        'bg-purple-950 text-purple-400 border-purple-800';

      return `
        <div 
          onclick="${isOutOfStock ? '' : `PosModule.promptAddToCart(${product.id})`}"
          class="group relative bg-slate-850 hover:bg-slate-800 border ${
            isOutOfStock ? 'opacity-50 cursor-not-allowed border-slate-800' : 'cursor-pointer border-slate-750 hover:border-indigo-500'
          } rounded-xl p-3.5 transition-all duration-150 flex flex-col justify-between shadow-sm hover:shadow-md"
        >
          <div>
            <div class="flex items-center justify-between gap-1.5 mb-2">
              <div class="flex items-center gap-1.5">
                <span class="text-[10px] font-mono font-bold text-indigo-300 bg-indigo-950/80 border border-indigo-800/80 px-1.5 py-0.5 rounded">
                  ${product.itemCode || `ITM-${1000 + product.id}`}
                </span>
                <span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${categoryColor}">
                  ${product.category}
                </span>
              </div>
              ${product.hasSerial ? `
                <span class="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800 px-1.5 py-0.5 rounded flex items-center gap-1">
                  <i class="fa-solid fa-barcode text-[9px]"></i> IMEI
                </span>
              ` : ''}
            </div>
            
            <h4 class="font-medium text-slate-200 text-sm line-clamp-2 leading-snug group-hover:text-indigo-300 transition-colors">
              ${product.name}
            </h4>
          </div>

          <div class="mt-3 pt-2.5 border-t border-slate-750/70 flex items-end justify-between">
            <div>
              <div class="text-[10px] uppercase font-bold text-slate-400">Price</div>
              <div class="text-base font-bold text-white tracking-tight">
                ${App.formatCurrency(product.sellPrice)}
              </div>
            </div>

            <div class="text-right">
              <span class="text-[11px] font-semibold px-2 py-0.5 rounded ${
                isOutOfStock ? 'bg-rose-950 text-rose-400 border border-rose-800' :
                isLowStock ? 'bg-amber-950 text-amber-400 border border-amber-800' :
                'bg-slate-800 text-slate-300'
              }">
                ${isOutOfStock ? 'Out of stock' : `${product.stockQty} in stock`}
              </span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  },

  /**
   * Add Product to Cart or prompt Serial Selector
   */
  async promptAddToCart(productIdOrObj) {
    const product = typeof productIdOrObj === 'object' ? productIdOrObj : await db.products.get(productIdOrObj);
    if (!product || product.stockQty <= 0) {
      App.showToast('Product is currently out of stock!', 'warning');
      return;
    }

    if (product.hasSerial) {
      // Must open Serial/IMEI picker modal
      this.openSerialPickerModal(product);
    } else {
      // Standard product without serials
      this.addToCartStandard(product);
    }
  },

  /**
   * Add standard non-serialized item to cart
   */
  addToCartStandard(product) {
    const existing = this.cart.find(item => item.productId === product.id);
    if (existing) {
      if (existing.qty + 1 > product.stockQty) {
        App.showToast(`Cannot add more. Only ${product.stockQty} available in stock!`, 'warning');
        return;
      }
      existing.qty += 1;
    } else {
      this.cart.push({
        productId: product.id,
        itemCode: product.itemCode || `ITM-${1000 + product.id}`,
        name: product.name,
        category: product.category,
        originalPrice: Number(product.sellPrice) || 0,
        price: Number(product.sellPrice) || 0,
        buyPrice: Number(product.buyPrice) || 0,
        qty: 1,
        hasSerial: false,
        serialsSold: [],
        availableSerials: []
      });
      if (Number(product.buyPrice) > 0 && Number(product.sellPrice) <= Number(product.buyPrice)) {
        App.showToast(`Warning: "${product.name}" selling price is at or below cost price (${App.formatCurrency(product.buyPrice)})!`, 'warning');
      }
    }
    this.renderCart();
  },

  /**
   * Add serialized phone with known IMEI directly
   */
  addToCartWithSerial(product, serial) {
    let existing = this.cart.find(item => item.productId === product.id);
    if (!existing) {
      existing = {
        productId: product.id,
        itemCode: product.itemCode || `ITM-${1000 + product.id}`,
        name: product.name,
        category: product.category,
        originalPrice: Number(product.sellPrice) || 0,
        price: Number(product.sellPrice) || 0,
        buyPrice: Number(product.buyPrice) || 0,
        qty: 0,
        hasSerial: true,
        serialsSold: [],
        availableSerials: [...(product.serials || [])]
      };
      this.cart.push(existing);
      if (Number(product.buyPrice) > 0 && Number(product.sellPrice) <= Number(product.buyPrice)) {
        App.showToast(`Warning: "${product.name}" selling price is at or below cost price (${App.formatCurrency(product.buyPrice)})!`, 'warning');
      }
    }

    if (existing.serialsSold.includes(serial)) {
      App.showToast(`IMEI ${serial} is already in the cart!`, 'info');
      return;
    }

    existing.serialsSold.push(serial);
    existing.qty = existing.serialsSold.length;
    this.renderCart();
  },

  /**
   * Open Serial / IMEI selection modal
   */
  openSerialPickerModal(product) {
    this.serialSelectionModalItem = product;
    const modal = document.getElementById('modal-serial-picker');
    const titleEl = document.getElementById('serial-picker-product-name');
    const container = document.getElementById('serial-picker-list');
    if (!modal || !container) return;

    titleEl.textContent = product.name;

    // Check which serials are already selected in cart
    const existingCartItem = this.cart.find(item => item.productId === product.id);
    const selectedSerials = existingCartItem ? existingCartItem.serialsSold : [];

    const availableSerials = product.serials || [];
    if (availableSerials.length === 0) {
      container.innerHTML = `
        <div class="p-6 text-center text-slate-400">
          <i class="fa-solid fa-triangle-exclamation text-amber-400 text-3xl mb-2"></i>
          <p>No available IMEI numbers found for this product.</p>
        </div>
      `;
    } else {
      container.innerHTML = availableSerials.map((s, idx) => {
        const isChecked = selectedSerials.includes(s);
        return `
          <label class="flex items-center justify-between p-3 rounded-lg border border-slate-700 bg-slate-800/80 hover:bg-slate-750 cursor-pointer transition-colors">
            <div class="flex items-center gap-3">
              <input 
                type="checkbox" 
                value="${s}" 
                ${isChecked ? 'checked' : ''}
                class="serial-checkbox w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 bg-slate-900 border-slate-600"
              />
              <span class="font-mono text-sm text-slate-200 tracking-wider">
                <i class="fa-solid fa-microchip text-slate-500 mr-1.5 text-xs"></i>${s}
              </span>
            </div>
            <span class="text-[11px] text-emerald-400 font-semibold bg-emerald-950/70 border border-emerald-800/50 px-2 py-0.5 rounded">
              In Stock
            </span>
          </label>
        `;
      }).join('');
    }

    App.openModal('modal-serial-picker');
  },

  /**
   * Save selected serials from modal to cart
   */
  confirmSerialSelection() {
    if (!this.serialSelectionModalItem) return;
    const product = this.serialSelectionModalItem;

    const checkboxes = document.querySelectorAll('.serial-checkbox:checked');
    const chosenSerials = Array.from(checkboxes).map(cb => cb.value);

    let existing = this.cart.find(item => item.productId === product.id);

    if (chosenSerials.length === 0) {
      // If none selected and was already in cart, remove it
      if (existing) {
        this.cart = this.cart.filter(item => item.productId !== product.id);
      }
    } else {
      if (existing) {
        existing.serialsSold = chosenSerials;
        existing.qty = chosenSerials.length;
      } else {
        this.cart.push({
          productId: product.id,
          itemCode: product.itemCode || `ITM-${1000 + product.id}`,
          name: product.name,
          category: product.category,
          price: product.sellPrice,
          buyPrice: product.buyPrice,
          qty: chosenSerials.length,
          hasSerial: true,
          serialsSold: chosenSerials,
          availableSerials: [...(product.serials || [])]
        });
      }
    }

    App.closeModal('modal-serial-picker');
    this.renderCart();
  },

  /**
   * Update Quantity for cart items
   */
  async updateCartQty(index, delta) {
    const item = this.cart[index];
    if (!item) return;

    if (item.hasSerial) {
      // Serialized items must use IMEI selector to change quantity
      const product = await db.products.get(item.productId);
      this.openSerialPickerModal(product);
      return;
    }

    const product = await db.products.get(item.productId);
    const newQty = item.qty + delta;

    if (newQty <= 0) {
      this.removeFromCart(index);
      return;
    }

    if (newQty > product.stockQty) {
      App.showToast(`Cannot exceed current stock (${product.stockQty})!`, 'warning');
      return;
    }

    item.qty = newQty;
    this.renderCart();
  },

  removeFromCart(index) {
    this.cart.splice(index, 1);
    this.renderCart();
  },

  clearCart() {
    if (this.cart.length === 0) return;
    if (confirm('Are you sure you want to clear all items in the cart?')) {
      this.cart = [];
      this.renderCart();
    }
  },

  /**
   * Render Cart List
   */
  renderCart() {
    const container = document.getElementById('pos-cart-items');
    const badgeCount = document.getElementById('pos-cart-item-count');
    if (!container) return;

    const totalItems = this.cart.reduce((sum, item) => sum + item.qty, 0);
    if (badgeCount) badgeCount.textContent = totalItems;

    if (this.cart.length === 0) {
      container.innerHTML = `
        <div class="h-64 flex flex-col items-center justify-center text-slate-500">
          <i class="fa-solid fa-cart-shopping text-4xl mb-3 opacity-30"></i>
          <p class="text-sm font-medium">Invoice Bill Cart is currently empty</p>
          <p class="text-xs text-slate-600 mt-1">Search by Item Code, Product Name, or scan Barcode / IMEI above to add items</p>
        </div>
      `;
      this.renderCartTotals();
      return;
    }

    container.innerHTML = this.cart.map((item, idx) => {
      const origPrice = Number(item.originalPrice ?? item.price) || 0;
      const sellAt = Number(item.price) || 0;
      const buyPrice = Number(item.buyPrice) || 0;
      const unitDiscount = Math.max(0, origPrice - sellAt);
      const isAtOrBelowCost = buyPrice > 0 && sellAt <= buyPrice;
      const lineNet = sellAt * item.qty;

      return `
      <div class="p-3 bg-slate-800/80 rounded-xl border ${isAtOrBelowCost ? 'border-amber-500/80' : 'border-slate-700/80'} hover:border-slate-600 transition-all">
        <div class="flex items-start justify-between gap-2">
          <div class="flex-1 min-w-0">
            <h5 class="text-xs font-semibold text-slate-200 leading-snug">
              ${item.itemCode ? `<span class="font-mono text-[10px] text-indigo-400 mr-1">[${item.itemCode}]</span>` : ''}${item.name}
            </h5>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400 mt-0.5">
              <span>Sell Price: <strong class="font-mono text-slate-200">${App.formatCurrency(origPrice)}</strong></span>
              <span id="cart-item-disc-${idx}" class="${unitDiscount > 0 ? 'text-emerald-400 font-semibold' : 'text-slate-500'}">
                Discount: <span class="font-mono">-${App.formatCurrency(unitDiscount)}</span>
              </span>
              ${buyPrice > 0 ? `<span class="text-slate-500 text-[10px]">Cost: <span class="font-mono">${App.formatCurrency(buyPrice)}</span></span>` : ''}
            </div>
          </div>
          <button 
            type="button" 
            onclick="PosModule.removeFromCart(${idx})" 
            class="text-slate-500 hover:text-rose-400 p-1 text-xs transition-colors"
          >
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>

        <div id="cart-cost-warn-${idx}" class="${isAtOrBelowCost ? '' : 'hidden'} mt-2 px-2.5 py-1.5 rounded-lg bg-amber-950/70 border border-amber-600/70 text-[11px] text-amber-300 font-semibold flex items-center gap-1.5">
          <i class="fa-solid fa-triangle-exclamation text-amber-400"></i>
          <span>Warning: Selling at or below cost price (${App.formatCurrency(buyPrice)})!</span>
        </div>

        ${item.hasSerial ? `
          <div class="mt-2 pt-2 border-t border-slate-700/50">
            <div class="flex items-center justify-between text-[11px] mb-1 text-slate-400">
              <span class="font-medium text-emerald-400 flex items-center gap-1">
                <i class="fa-solid fa-barcode"></i> Selected IMEIs (${item.serialsSold.length}):
              </span>
              <button 
                type="button" 
                onclick="PosModule.openSerialPickerModalById(${item.productId})" 
                class="text-indigo-400 hover:text-indigo-300 font-semibold text-[10px]"
              >
                Change IMEIs
              </button>
            </div>
            <div class="flex flex-wrap gap-1">
              ${item.serialsSold.map(s => `
                <span class="imei-badge text-[10px] bg-slate-900 border border-slate-700 px-1.5 py-0.5 rounded text-indigo-300">
                  ${s}
                </span>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="mt-2 pt-2 border-t border-slate-700/50 flex flex-wrap items-center justify-between gap-2">
          <!-- Quantity Controls -->
          <div class="flex items-center bg-slate-900 rounded-lg border border-slate-700 overflow-hidden">
            <button 
              type="button" 
              onclick="PosModule.updateCartQty(${idx}, -1)" 
              class="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-750 transition-colors"
            >
              <i class="fa-solid fa-minus text-[10px]"></i>
            </button>
            <span class="w-8 text-center text-xs font-bold text-white">
              ${item.qty}
            </span>
            <button 
              type="button" 
              onclick="PosModule.updateCartQty(${idx}, 1)" 
              class="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-750 transition-colors"
            >
              <i class="fa-solid fa-plus text-[10px]"></i>
            </button>
          </div>

          <!-- Editable Selling Price Input (deducts from original selling price to get discount) -->
          <div class="flex items-center gap-1.5 bg-slate-900 border border-slate-600 rounded-lg px-2 py-1">
            <span class="text-[10px] text-slate-400 font-medium whitespace-nowrap">Your Price:</span>
            <input type="number" step="0.01" min="0" value="${sellAt}"
              oninput="PosModule.updateCartSellPrice(${idx}, this.value, false)"
              onchange="PosModule.updateCartSellPrice(${idx}, this.value, true)"
              class="w-24 bg-transparent text-white font-mono font-bold text-xs text-right focus:outline-none" />
          </div>

          <div class="text-right ml-auto">
            <div class="text-[10px] text-slate-400">Net Price</div>
            <div id="cart-item-net-${idx}" class="text-sm font-bold text-white tracking-tight font-mono">
              ${App.formatCurrency(lineNet)}
            </div>
          </div>
        </div>
      </div>
    `;
    }).join('');

    this.renderCartTotals();
  },

  updateCartSellPrice(idx, rawValue, notify = false) {
    const item = this.cart[idx];
    if (!item) return;

    const origPrice = Number(item.originalPrice ?? item.price) || 0;
    const buyPrice = Number(item.buyPrice) || 0;
    const newPrice = Math.max(0, Number(rawValue) || 0);
    item.price = newPrice;

    const unitDiscount = Math.max(0, origPrice - newPrice);
    const isAtOrBelowCost = buyPrice > 0 && newPrice <= buyPrice;

    const discEl = document.getElementById(`cart-item-disc-${idx}`);
    if (discEl) {
      discEl.className = unitDiscount > 0 ? 'text-emerald-400 font-semibold' : 'text-slate-500';
      discEl.innerHTML = `Discount: <span class="font-mono">-${App.formatCurrency(unitDiscount)}</span>`;
    }
    const netEl = document.getElementById(`cart-item-net-${idx}`);
    if (netEl) netEl.textContent = App.formatCurrency(newPrice * item.qty);

    const warnEl = document.getElementById(`cart-cost-warn-${idx}`);
    if (warnEl) warnEl.classList.toggle('hidden', !isAtOrBelowCost);

    if (notify && isAtOrBelowCost) {
      App.showToast(`Warning: "${item.name}" is being sold at or below cost price (${App.formatCurrency(buyPrice)})!`, 'warning');
    }

    this.renderCartTotals();
  },

  async openSerialPickerModalById(productId) {
    const product = await db.products.get(productId);
    this.openSerialPickerModal(product);
  },

  /**
   * Calculate and render financial breakdown
   */
  calculateTotals() {
    const grossSubtotal = this.cart.reduce((sum, item) => {
      const orig = Number(item.originalPrice ?? item.price) || 0;
      return sum + (orig * item.qty);
    }, 0);

    const itemDiscountTotal = this.cart.reduce((sum, item) => {
      const orig = Number(item.originalPrice ?? item.price) || 0;
      const net = Number(item.price) || 0;
      return sum + (Math.max(0, orig - net) * item.qty);
    }, 0);

    const netSubtotal = this.cart.reduce((sum, item) => sum + ((Number(item.price) || 0) * item.qty), 0);

    const billDiscountVal = Math.max(0, Number(document.getElementById('pos-discount-input')?.value) || 0);
    const billDiscount = Math.min(billDiscountVal, netSubtotal);

    const discountAmount = itemDiscountTotal + billDiscount;

    const taxRate = Number(App.settings?.taxRate) || 0;
    const taxableSubtotal = Math.max(0, netSubtotal - billDiscount);
    const taxAmount = (taxableSubtotal * taxRate) / 100;

    const grandTotal = Math.max(0, taxableSubtotal + taxAmount);

    return {
      subtotal: grossSubtotal,
      netSubtotal,
      itemDiscountTotal,
      billDiscount,
      discountAmount,
      taxAmount,
      grandTotal
    };
  },

  renderCartTotals() {
    const totals = this.calculateTotals();

    const subtotalEl = document.getElementById('pos-subtotal');
    const itemDiscountEl = document.getElementById('pos-item-discount');
    const discountEl = document.getElementById('pos-discount');
    const taxEl = document.getElementById('pos-tax');
    const grandTotalEl = document.getElementById('pos-grand-total');

    if (subtotalEl) subtotalEl.textContent = App.formatCurrency(totals.subtotal);
    if (itemDiscountEl) itemDiscountEl.textContent = `-${App.formatCurrency(totals.itemDiscountTotal)}`;
    if (discountEl) discountEl.textContent = `-${App.formatCurrency(totals.discountAmount)}`;
    if (taxEl) taxEl.textContent = App.formatCurrency(totals.taxAmount);
    if (grandTotalEl) grandTotalEl.textContent = App.formatCurrency(totals.grandTotal);
  },

  /**
   * Proceed to Payment / Checkout Modal
   */
  proceedToCheckout() {
    if (this.cart.length === 0) {
      App.showToast('Please add items to the cart before checking out.', 'warning');
      return;
    }

    // Verify all serialized items have valid IMEIs selected
    for (const item of this.cart) {
      if (item.hasSerial && item.serialsSold.length !== item.qty) {
        App.showToast(`Please select exact serial numbers for ${item.name}!`, 'error');
        return;
      }
    }

    const totals = this.calculateTotals();

    const modalTotal = document.getElementById('checkout-modal-grand-total');
    const amountPaidInput = document.getElementById('checkout-amount-paid');
    const changeDueEl = document.getElementById('checkout-change-due');
    const dueDateContainer = document.getElementById('checkout-credit-due-container');
    const dueDateInput = document.getElementById('checkout-due-date');
    const cashRadio = document.querySelector('input[name="payment_method"][value="Cash"]');

    if (cashRadio) cashRadio.checked = true;
    if (modalTotal) modalTotal.textContent = App.formatCurrency(totals.grandTotal);
    if (amountPaidInput) {
      amountPaidInput.value = totals.grandTotal.toFixed(2);
    }
    if (changeDueEl) {
      changeDueEl.textContent = `Change Return: ${App.formatCurrency(0)}`;
      changeDueEl.className = 'font-bold text-emerald-400';
    }
    if (dueDateContainer) dueDateContainer.classList.add('hidden');
    if (dueDateInput) dueDateInput.value = '';

    this.setupPaymentMethodTabs(totals.grandTotal);
    App.openModal('modal-checkout');
  },

  setupPaymentMethodTabs(grandTotal) {
    const paymentMethods = document.querySelectorAll('input[name="payment_method"]');
    const dueDateContainer = document.getElementById('checkout-credit-due-container');
    const amountPaidInput = document.getElementById('checkout-amount-paid');
    const changeDueEl = document.getElementById('checkout-change-due');

    const updateCalculations = () => {
      const selected = document.querySelector('input[name="payment_method"]:checked')?.value || 'Cash';
      const paid = Number(amountPaidInput?.value) || 0;

      if (selected === 'Credit') {
        dueDateContainer?.classList.remove('hidden');
        const balance = Math.max(0, grandTotal - paid);
        if (changeDueEl) {
          changeDueEl.textContent = `Balance Due: ${App.formatCurrency(balance)}`;
          changeDueEl.className = 'font-bold text-amber-400';
        }
      } else {
        dueDateContainer?.classList.add('hidden');
        const change = Math.max(0, paid - grandTotal);
        if (changeDueEl) {
          changeDueEl.textContent = `Change Return: ${App.formatCurrency(change)}`;
          changeDueEl.className = 'font-bold text-emerald-400';
        }
      }
    };

    paymentMethods.forEach(radio => {
      radio.onchange = updateCalculations;
    });

    if (amountPaidInput) {
      amountPaidInput.oninput = updateCalculations;
    }

    updateCalculations();
  },

  setQuickCash(amount) {
    const input = document.getElementById('checkout-amount-paid');
    if (input) {
      input.value = Number(amount).toFixed(2);
      input.dispatchEvent(new Event('input'));
    }
  },

  setExactCash() {
    const totals = this.calculateTotals();
    const input = document.getElementById('checkout-amount-paid');
    if (input) {
      input.value = totals.grandTotal.toFixed(2);
      input.dispatchEvent(new Event('input'));
    }
  },

  /**
   * Final Checkout Confirmation & Stock Deduction
   */
  async confirmCheckout() {
    const totals = this.calculateTotals();
    const paymentMethod = document.querySelector('input[name="payment_method"]:checked')?.value || 'Cash';
    const amountPaid = paymentMethod === 'Credit' ? 0 : totals.grandTotal;
    const dueDate = document.getElementById('checkout-due-date')?.value || null;

    // Check customer for Credit sale
    if (paymentMethod === 'Credit' && !this.selectedCustomer) {
      App.showToast('Please select or register a customer for Credit sales!', 'error');
      return;
    }

    if (paymentMethod === 'Credit' && !dueDate) {
      App.showToast('Please specify a payment due date for this credit sale.', 'warning');
      return;
    }

    try {
      // 1. Generate unique sequential invoice number
      const prefix = App.settings.invoicePrefix || 'INV-2026-';
      const invoiceNumber = await App.generateNextSeqId(db.sales, 'invoiceNumber', prefix, 1, 4);

      // 2. Perform Stock Deductions & Serial Removals in one Firestore transaction
      await db.transaction('rw', db.products, db.sales, db.creditLedger, async () => {
        for (const item of this.cart) {
          const product = await db.products.get(item.productId);
          if (!product) continue;

          let updatedSerials = product.serials || [];
          if (item.hasSerial && item.serialsSold.length > 0) {
            const alreadySold = item.serialsSold.filter(s => !updatedSerials.includes(s));
            if (alreadySold.length) {
              throw new Error(`IMEI ${alreadySold.join(', ')} is no longer in stock. It may have been sold on another device.`);
            }
            // Remove sold serials from active product stock
            updatedSerials = updatedSerials.filter(s => !item.serialsSold.includes(s));
          }

          const newStockQty = Math.max(0, product.stockQty - item.qty);

          await db.products.update(item.productId, {
            stockQty: newStockQty,
            serials: updatedSerials,
            updatedAt: new Date().toISOString()
          });
        }

        // 3. Record Sale
        const saleRecord = {
          invoiceNumber,
          customerId: this.selectedCustomer?.id || null,
          customerName: this.selectedCustomer?.name || 'Walk-in Customer',
          customerPhone: this.selectedCustomer?.phone || '',
          items: this.cart.map(c => {
            const origPrice = Number(c.originalPrice ?? c.price) || 0;
            const netPrice = Number(c.price) || 0;
            return {
              productId: c.productId,
              itemCode: c.itemCode || '',
              category: c.category || '',
              name: c.name,
              qty: c.qty,
              originalPrice: origPrice,
              unitDiscount: Math.max(0, origPrice - netPrice),
              price: netPrice,
              buyPrice: c.buyPrice,
              hasSerial: c.hasSerial,
              serialsSold: [...(c.serialsSold || [])]
            };
          }),
          subtotal: totals.subtotal,
          itemDiscountTotal: totals.itemDiscountTotal,
          billDiscount: totals.billDiscount,
          discount: totals.discountAmount,
          tax: totals.taxAmount,
          grandTotal: totals.grandTotal,
          paymentType: paymentMethod,
          amountPaid: amountPaid,
          balance: paymentMethod === 'Credit' ? Math.max(0, totals.grandTotal - amountPaid) : 0,
          changeGiven: paymentMethod !== 'Credit' ? Math.max(0, amountPaid - totals.grandTotal) : 0,
          date: new Date().toISOString().split('T')[0],
          createdAt: new Date().toISOString()
        };

        const saleId = await db.sales.add(saleRecord);

        // 4. Record in Credit Ledger if credit sale
        if (paymentMethod === 'Credit') {
          const balanceDue = Math.max(0, totals.grandTotal - amountPaid);
          await db.creditLedger.add({
            invoiceId: invoiceNumber,
            saleId: saleId,
            customerId: this.selectedCustomer.id,
            customerName: this.selectedCustomer.name,
            customerPhone: this.selectedCustomer.phone,
            totalAmount: totals.grandTotal,
            paidAmount: amountPaid,
            balanceDue: balanceDue,
            status: balanceDue <= 0 ? 'Paid' : (amountPaid > 0 ? 'Partial' : 'Pending'),
            dueDate: dueDate,
            updatedAt: new Date().toISOString(),
            paymentsHistory: amountPaid > 0 ? [
              {
                amount: amountPaid,
                paymentMethod: 'Cash Deposit',
                date: new Date().toISOString(),
                note: 'Initial deposit at invoice creation'
              }
            ] : []
          });
        }
      });

      // Close checkout modal
      App.closeModal('modal-checkout');

      // Trigger Confetti Celebration!
      if (typeof confetti === 'function') {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 }
        });
      }

      App.showToast(`Invoice ${invoiceNumber} created successfully!`, 'success');

      // Dispatch event to refresh stats across the app & sync to cloud
      window.dispatchEvent(new CustomEvent('db-updated'));

      // Render Receipt Preview Modal
      await this.showReceiptModal(invoiceNumber);

      // Reset POS Cart & walk-in selection for next transaction
      this.cart = [];
      this.selectedCustomer = null;
      const discountInput = document.getElementById('pos-discount-input');
      if (discountInput) discountInput.value = '';
      await this.loadCustomerSelector();
      this.renderCart();
      await this.renderProductGrid();

    } catch (err) {
      console.error('Checkout error:', err);
      App.showToast('Checkout failed: ' + err.message, 'error');
    }
  },

  /**
   * Display Receipt Modal with print options
   */
  async showReceiptModal(invoiceNumber) {
    const sale = await db.sales.where('invoiceNumber').equals(invoiceNumber).first();
    if (!sale) return;

    const receiptContentEl = document.getElementById('receipt-modal-content');
    if (!receiptContentEl) return;

    this.activeReceiptSale = sale;
    this.activeReceiptCustomHtml = null;

    const voidBtn = document.getElementById('receipt-void-btn');
    if (voidBtn) {
      if (sale.voided || !window.AuthModule?.canVoidBills?.()) {
        voidBtn.classList.add('hidden');
      } else {
        voidBtn.classList.remove('hidden');
      }
    }

    this.renderReceiptPreview('a5');
    App.openModal('modal-receipt');
  },

  /**
   * Show Custom Receipt HTML inside the Receipt Preview Modal (e.g., for Repair Claim Slips & Invoices)
   */
  showCustomReceiptModal(thermalHtml, a5Html, defaultFormat = 'a5') {
    const receiptContentEl = document.getElementById('receipt-modal-content');
    if (!receiptContentEl) return;

    this.activeReceiptSale = null;
    this.activeReceiptCustomHtml = { thermal: thermalHtml, a5: a5Html };

    const voidBtn = document.getElementById('receipt-void-btn');
    if (voidBtn) voidBtn.classList.add('hidden');

    this.renderReceiptPreview(defaultFormat);
    App.openModal('modal-receipt');
  },

  /**
   * Open Void Invoice Reason Modal
   */
  async openVoidModal(invoiceNumber) {
    if (!window.AuthModule?.canVoidBills?.()) {
      App.showToast('You do not have permission to void bills!', 'warning');
      return;
    }
    if (!invoiceNumber) return;
    const sale = await db.sales.where('invoiceNumber').equals(invoiceNumber).first();
    if (!sale) {
      App.showToast('Invoice not found!', 'error');
      return;
    }
    if (sale.voided) {
      App.showToast('This invoice is already voided.', 'warning');
      return;
    }

    this.pendingVoidInvoiceNumber = invoiceNumber;

    const infoEl = document.getElementById('void-modal-invoice-info');
    if (infoEl) {
      infoEl.innerHTML = `
        <div class="flex justify-between"><span class="text-slate-400">Invoice #:</span><span class="font-mono font-bold text-indigo-400">${sale.invoiceNumber}</span></div>
        <div class="flex justify-between"><span class="text-slate-400">Date:</span><span>${App.formatDate(sale.date)}</span></div>
        <div class="flex justify-between"><span class="text-slate-400">Customer:</span><span class="text-white font-medium">${sale.customerName}</span></div>
        <div class="flex justify-between"><span class="text-slate-400">Total Amount:</span><span class="font-mono font-bold text-white">${App.formatCurrency(sale.grandTotal)}</span></div>
      `;
    }

    const reasonInput = document.getElementById('void-modal-reason-input');
    if (reasonInput) {
      reasonInput.value = '';
    }

    App.openModal('modal-void-invoice');
    setTimeout(() => reasonInput?.focus(), 60);
  },

  /**
   * Confirm Voiding an Invoice (with mandatory reason)
   */
  async confirmVoidInvoice(e) {
    if (e) e.preventDefault();
    if (!window.AuthModule?.canVoidBills?.()) {
      App.showToast('You do not have permission to void bills!', 'warning');
      return;
    }
    const invoiceNumber = this.pendingVoidInvoiceNumber;
    const reasonInput = document.getElementById('void-modal-reason-input');
    const reason = (reasonInput?.value || '').trim();

    if (!invoiceNumber) {
      App.showToast('No invoice selected to void.', 'warning');
      return;
    }
    if (!reason) {
      App.showToast('Please enter a reason for voiding this bill.', 'warning');
      reasonInput?.focus();
      return;
    }

    try {
      const nowIso = new Date().toISOString();
      let didVoid = false;

      await db.transaction('rw', db.sales, db.products, db.creditLedger, async () => {
        const sale = await db.sales.where('invoiceNumber').equals(invoiceNumber).first();
        if (!sale || sale.voided) return;

        await db.sales.update(sale.id, {
          voided: true,
          voidReason: reason,
          voidedAt: nowIso,
          updatedAt: nowIso
        });

        // Restore sold stock & IMEIs back to inventory
        if (Array.isArray(sale.items)) {
          for (const item of sale.items) {
            if (!item.productId) continue;
            if (String(item.name || '').includes('[Repair Labor]')) continue;
            const prod = await db.products.get(item.productId);
            if (!prod) continue;

            const updatedStock = (Number(prod.stockQty) || 0) + (Number(item.qty) || 0);
            let updatedSerials = Array.isArray(prod.serials) ? [...prod.serials] : [];
            if (Array.isArray(item.serialsSold) && item.serialsSold.length > 0) {
              for (const s of item.serialsSold) {
                if (s && !updatedSerials.includes(s)) updatedSerials.push(s);
              }
            }
            await db.products.update(prod.id, {
              stockQty: updatedStock,
              serials: updatedSerials,
              updatedAt: nowIso
            });
          }
        }

        // Void any linked credit ledger records
        const linkedCredits = await db.creditLedger.where('invoiceId').equals(invoiceNumber).toArray();
        for (const c of linkedCredits) {
          await db.creditLedger.update(c.id, {
            status: 'Voided',
            balanceDue: 0,
            voidReason: reason,
            updatedAt: nowIso
          });
        }

        didVoid = true;
      });

      if (!didVoid) {
        App.showToast('Invoice was already voided or not found.', 'warning');
        App.closeModal('modal-void-invoice');
        return;
      }

      this.pendingVoidInvoiceNumber = null;
      App.closeModal('modal-void-invoice');
      App.closeModal('modal-receipt');
      App.showToast(`Invoice ${invoiceNumber} voided & stock restored.`, 'success');

      await App.refreshAllViews();
      const prevModal = document.getElementById('modal-previous-bills');
      if (prevModal && !prevModal.classList.contains('hidden')) {
        await this.renderPreviousBillsList();
      }
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Void invoice error:', err);
      App.showToast('Failed to void invoice: ' + err.message, 'error');
    }
  },

  /**
   * Open Previous Bills modal directly on the POS Invoice page
   */
  async openPreviousBillsModal() {
    this.clearPreviousBillsFilters(false);
    await this.populatePreviousBillsCustomerList();
    await this.renderPreviousBillsList();
    App.openModal('modal-previous-bills');
    setTimeout(() => document.getElementById('prev-bills-search-input')?.focus(), 60);
  },

  async populatePreviousBillsCustomerList() {
    const dl = document.getElementById('prev-bills-customer-datalist');
    if (!dl) return;
    const customers = await db.customers.toArray();
    const seen = new Set();
    const options = [];
    for (const c of customers) {
      const idVal = (c.customId || c.phone || '').trim();
      if (!idVal || seen.has(idVal)) continue;
      seen.add(idVal);
      const label = (c.name || '').replace(/"/g, '&quot;');
      options.push(`<option value="${idVal}">${label}</option>`);
    }
    dl.innerHTML = options.join('');
  },

  clearPreviousBillsFilters(refresh = true) {
    const searchEl = document.getElementById('prev-bills-search-input');
    const custEl = document.getElementById('prev-bills-customer-id-input');
    const fromEl = document.getElementById('prev-bills-date-from');
    const toEl = document.getElementById('prev-bills-date-to');
    const filterEl = document.getElementById('prev-bills-status-filter');
    if (searchEl) searchEl.value = '';
    if (custEl) custEl.value = '';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';
    if (filterEl) filterEl.value = 'all';
    if (refresh) this.renderPreviousBillsList();
  },

  /**
   * Render Previous Bills list inside the on-page POS modal
   */
  async renderPreviousBillsList() {
    const tbody = document.getElementById('prev-bills-table-body');
    const countEl = document.getElementById('prev-bills-count');
    if (!tbody) return;

    const query = (document.getElementById('prev-bills-search-input')?.value || '').trim().toLowerCase();
    const custQuery = (document.getElementById('prev-bills-customer-id-input')?.value || '').trim().toLowerCase();
    const dateFrom = (document.getElementById('prev-bills-date-from')?.value || '').trim();
    const dateTo = (document.getElementById('prev-bills-date-to')?.value || '').trim();
    const statusFilter = document.getElementById('prev-bills-status-filter')?.value || 'all';
    const canVoid = Boolean(window.AuthModule?.canVoidBills?.());

    const customers = await db.customers.toArray();
    const custById = new Map(customers.map(c => [c.id, c]));

    let sales = await db.sales.toArray();
    // Newest first
    sales.sort((a, b) => {
      const ta = Date.parse(a.createdAt || a.date || '') || 0;
      const tb = Date.parse(b.createdAt || b.date || '') || 0;
      if (tb !== ta) return tb - ta;
      return (b.id || 0) - (a.id || 0);
    });

    if (statusFilter === 'active') {
      sales = sales.filter(s => !s.voided);
    } else if (statusFilter === 'voided') {
      sales = sales.filter(s => s.voided === true);
    }

    if (dateFrom) {
      sales = sales.filter(s => String(s.date || '') >= dateFrom);
    }
    if (dateTo) {
      sales = sales.filter(s => String(s.date || '') <= dateTo);
    }

    if (custQuery) {
      sales = sales.filter(s => {
        const cust = s.customerId ? custById.get(s.customerId) : null;
        const custCustomId = String(cust?.customId || '').toLowerCase();
        const custPhone = String(s.customerPhone || cust?.phone || '').toLowerCase();
        const numericId = s.customerId != null ? String(s.customerId) : '';
        return custCustomId.includes(custQuery) || custPhone.includes(custQuery) || numericId === custQuery;
      });
    }

    if (query) {
      sales = sales.filter(s => {
        const cust = s.customerId ? custById.get(s.customerId) : null;
        return (
          s.invoiceNumber?.toLowerCase().includes(query) ||
          s.customerName?.toLowerCase().includes(query) ||
          s.customerPhone?.toLowerCase().includes(query) ||
          cust?.customId?.toLowerCase().includes(query) ||
          (Array.isArray(s.items) && s.items.some(i => i.name?.toLowerCase().includes(query)))
        );
      });
    }

    if (countEl) {
      countEl.textContent = `${sales.length} bill(s)`;
    }

    if (sales.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-10 text-center text-slate-500 text-xs">
            <i class="fa-solid fa-receipt text-2xl mb-2 block opacity-40"></i>
            No previous bills found.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = sales.map(sale => {
      const isVoided = sale.voided === true;
      const safeReason = (sale.voidReason || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeName = (sale.customerName || 'Walk-in').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `
        <tr class="border-b border-slate-800/80 transition-colors ${isVoided ? 'bg-rose-950/15 opacity-75' : 'hover:bg-slate-800/50'}">
          <td class="py-2.5 px-3 font-mono font-bold text-xs ${isVoided ? 'text-rose-400 line-through' : 'text-indigo-400'}">
            ${sale.invoiceNumber}
            ${isVoided ? `<span class="block no-underline mt-1 w-fit text-[9px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700 font-sans font-bold tracking-wider">VOIDED</span>` : ''}
          </td>
          <td class="py-2.5 px-3 text-xs text-slate-300 whitespace-nowrap">${App.formatDate(sale.date)}</td>
          <td class="py-2.5 px-3">
            <div class="text-xs font-medium ${isVoided ? 'text-slate-300 line-through' : 'text-white'}">${safeName}</div>
            <div class="text-[10px] text-slate-400 font-mono">${sale.customerPhone || 'Walk-in'}</div>
            ${isVoided && safeReason ? `<div class="text-[10px] text-rose-300 mt-0.5"><i class="fa-solid fa-circle-info mr-1"></i>Reason: ${safeReason}</div>` : ''}
          </td>
          <td class="py-2.5 px-3">
            <span class="text-[10px] px-2 py-0.5 rounded font-semibold ${
              isVoided ? 'bg-rose-950 text-rose-300 border border-rose-800' :
              sale.paymentType === 'Cash' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
              sale.paymentType === 'Card' ? 'bg-indigo-950 text-indigo-400 border border-indigo-800' :
              sale.paymentType === 'Credit' ? 'bg-rose-950 text-rose-400 border border-rose-800' :
              'bg-purple-950 text-purple-400 border border-purple-800'
            }">${isVoided ? 'Voided' : sale.paymentType}</span>
          </td>
          <td class="py-2.5 px-3 text-right font-mono font-bold text-xs ${isVoided ? 'text-slate-400 line-through' : 'text-white'}">
            ${App.formatCurrency(sale.grandTotal)}
          </td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
            <button type="button" onclick="PosModule.showReceiptModal('${sale.invoiceNumber}')"
              class="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 rounded text-[11px] font-medium transition-colors"
              title="View & Print Receipt">
              <i class="fa-solid fa-receipt mr-1"></i> View / Print
            </button>
            ${!isVoided && canVoid ? `
              <button type="button" onclick="PosModule.openVoidModal('${sale.invoiceNumber}')"
                class="px-2.5 py-1 bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800 rounded text-[11px] font-medium transition-colors"
                title="Void Bill">
                <i class="fa-solid fa-ban mr-1"></i> Void
              </button>
            ` : ''}
          </td>
        </tr>
      `;
    }).join('');
  },

  renderReceiptPreview(format = 'a5') {
    const receiptContentEl = document.getElementById('receipt-modal-content');
    if (!receiptContentEl) return;

    if (this.activeReceiptCustomHtml) {
      receiptContentEl.innerHTML = format === 'thermal'
        ? (this.activeReceiptCustomHtml.thermal || this.activeReceiptCustomHtml.a5)
        : (this.activeReceiptCustomHtml.a5 || this.activeReceiptCustomHtml.thermal);
      return;
    }

    const sale = this.activeReceiptSale;
    if (!sale) return;

    const settings = App.settings;

    if (format === 'thermal') {
      receiptContentEl.innerHTML = `
        <div class="thermal-receipt bg-white text-black p-4 rounded shadow-inner text-xs font-mono max-w-[320px] mx-auto border border-slate-300">
          <div class="text-center">
            <h2 class="text-base font-bold">${settings.shopName || 'PHONE SHOP'}</h2>
            <p class="text-[10px] text-gray-600">${settings.address || ''}</p>
            <p class="text-[10px] text-gray-600">Tel: ${settings.phone || ''}</p>
          </div>

          <div class="divider"></div>
          ${sale.voided ? `
            <div class="border-2 border-red-600 bg-red-50 text-red-700 text-center p-1.5 mb-2">
              <div class="font-extrabold text-xs tracking-wider">*** VOIDED BILL ***</div>
              <div class="text-[9px] font-semibold mt-0.5">Reason: ${(sale.voidReason || 'Not specified').replace(/</g, '&lt;')}</div>
              ${sale.voidedAt ? `<div class="text-[8px]">${new Date(sale.voidedAt).toLocaleString()}</div>` : ''}
            </div>
          ` : ''}

          <div class="flex justify-between text-[11px]">
            <span>Inv: ${sale.invoiceNumber}</span>
            <span>${sale.date}</span>
          </div>
          <div class="text-[11px]">
            <span>Cust: ${sale.customerName}</span>
            ${sale.customerPhone ? `<span class="block text-gray-600">${sale.customerPhone}</span>` : ''}
          </div>

          <div class="divider"></div>

          <table class="w-full text-[11px] mb-2">
            <thead>
              <tr class="border-b border-black text-left">
                <th class="py-1">Item</th>
                <th class="py-1 text-center">Qty</th>
                <th class="py-1 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              ${sale.items.map(item => `
                <tr>
                  <td class="py-1 pr-1">
                    <div>${item.name}</div>
                    ${item.serialsSold && item.serialsSold.length > 0 ? `
                      <div class="text-[9px] text-gray-700 font-mono">
                        IMEI: ${item.serialsSold.join(', ')}
                      </div>
                    ` : ''}
                  </td>
                  <td class="py-1 text-center align-top">${item.qty}</td>
                  <td class="py-1 text-right align-top">${App.formatCurrency(item.price * item.qty)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="divider"></div>

          <div class="space-y-0.5 text-[11px]">
            <div class="flex justify-between">
              <span>Subtotal:</span>
              <span>${App.formatCurrency(sale.subtotal)}</span>
            </div>
            ${sale.discount > 0 ? `
              <div class="flex justify-between">
                <span>Discount:</span>
                <span>-${App.formatCurrency(sale.discount)}</span>
              </div>
            ` : ''}
            ${sale.tax > 0 ? `
              <div class="flex justify-between">
                <span>Tax:</span>
                <span>${App.formatCurrency(sale.tax)}</span>
              </div>
            ` : ''}
            <div class="flex justify-between font-bold text-sm border-t border-black pt-1 mt-1">
              <span>TOTAL:</span>
              <span>${App.formatCurrency(sale.grandTotal)}</span>
            </div>
            <div class="flex justify-between text-[10px] pt-1">
              <span>Payment (${sale.paymentType}):</span>
              <span>${App.formatCurrency(sale.amountPaid)}</span>
            </div>
            ${sale.balance > 0 ? `
              <div class="flex justify-between text-[10px] font-bold text-red-600">
                <span>Balance Due:</span>
                <span>${App.formatCurrency(sale.balance)}</span>
              </div>
            ` : `
              <div class="flex justify-between text-[10px]">
                <span>Change:</span>
                <span>${App.formatCurrency(sale.changeGiven || 0)}</span>
              </div>
            `}
          </div>

          <div class="double-divider"></div>

          <div class="text-center text-[9px] text-gray-700 leading-tight">
            ${settings.thermalFooterNote || 'Thank you for your business!'}
          </div>
        </div>
      `;
    } else {
      // Classic Minimalist Black & White Ink-Saving A5 Invoice (148mm x 210mm)
      receiptContentEl.innerHTML = `
        <div class="a5-invoice bg-white text-black p-5 border border-slate-300 max-w-[148mm] mx-auto text-xs font-sans">
          <!-- Centered Header -->
          <div class="text-center pb-2.5 border-b-2 border-black">
            <h1 class="text-xl font-extrabold uppercase tracking-wide text-black">${settings.shopName}</h1>
            ${settings.shopTagline ? `<p class="text-[10px] font-semibold text-gray-700 mt-0.5">${settings.shopTagline}</p>` : ''}
            ${settings.address ? `<p class="text-[10px] text-gray-700 mt-0.5">${settings.address}</p>` : ''}
            <p class="text-[11px] font-semibold text-black mt-0.5">Tel: ${settings.phone || '0761950161 / 0740701144'}${settings.email ? ` | ${settings.email}` : ''}</p>
          </div>

          <!-- Double Rule & Invoice Title Box -->
          <div class="flex items-center justify-between py-2 border-b-2 border-black mb-3">
            <div class="px-3 py-0.5 border-2 ${sale.voided ? 'border-red-700 text-red-700' : 'border-black text-black'} font-extrabold text-sm tracking-wider uppercase">
              ${sale.voided ? 'VOIDED INVOICE' : 'INVOICE'}
            </div>
            <div class="text-right text-[11px] leading-tight">
              <div><strong>Invoice #:</strong> <span class="font-mono">${sale.invoiceNumber}</span></div>
              <div><strong>Date:</strong> ${sale.date}</div>
            </div>
          </div>

          ${sale.voided ? `
            <div class="border-2 border-red-700 bg-red-50 text-red-800 px-3 py-2 mb-3 text-[11px]">
              <div class="font-extrabold uppercase tracking-wider text-xs">*** VOIDED BILL ***</div>
              <div class="mt-0.5"><strong>Reason:</strong> ${(sale.voidReason || 'Not specified').replace(/</g, '&lt;')}</div>
              ${sale.voidedAt ? `<div class="text-[10px] text-red-700 mt-0.5"><strong>Voided At:</strong> ${new Date(sale.voidedAt).toLocaleString()}</div>` : ''}
            </div>
          ` : ''}

          <!-- Bordered Billed To & Payment Method Row -->
          <div class="grid grid-cols-2 border border-black mb-3 text-[11px]">
            <div class="p-2 border-r border-black">
              <div class="text-[10px] font-bold uppercase text-gray-600">Billed To</div>
              <div class="font-bold text-black text-xs mt-0.5">${sale.customerName}</div>
              <div class="font-mono text-gray-800">${sale.customerPhone || 'Walk-in Customer'}</div>
            </div>
            <div class="p-2 flex flex-col justify-center">
              <div class="text-[10px] font-bold uppercase text-gray-600">Payment Details</div>
              <div class="mt-0.5"><strong>Method:</strong> ${sale.paymentType}</div>
              ${sale.balance > 0 ? `<div class="font-bold">Status: Credit / Balance Due</div>` : `<div>Status: Paid</div>`}
            </div>
          </div>

          <!-- Crisp Bordered Items Table -->
          <table class="w-full text-left text-[11px] border-collapse border border-black mb-3">
            <thead>
              <tr class="bg-gray-100 border-b border-black text-black text-[10px] uppercase font-bold">
                <th class="py-1.5 px-2 border-r border-black">Code</th>
                <th class="py-1.5 px-2 border-r border-black">Description & IMEI</th>
                <th class="py-1.5 px-1.5 text-center border-r border-black">Qty</th>
                <th class="py-1.5 px-2 text-right border-r border-black">Sell Price</th>
                <th class="py-1.5 px-2 text-right border-r border-black">Discount</th>
                <th class="py-1.5 px-2 text-right border-r border-black">Net Price</th>
                <th class="py-1.5 px-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              ${sale.items.map(item => {
                const orig = Number(item.originalPrice ?? item.price) || 0;
                const net = Number(item.price) || 0;
                const disc = Number(item.unitDiscount ?? Math.max(0, orig - net)) || 0;
                return `
                <tr class="border-b border-gray-300">
                  <td class="py-1.5 px-2 font-mono text-[10px] border-r border-black align-top">${item.itemCode || '—'}</td>
                  <td class="py-1.5 px-2 border-r border-black">
                    <div class="font-semibold text-black">${item.name}</div>
                    ${item.serialsSold && item.serialsSold.length > 0 ? `
                      <div class="text-[10px] text-gray-700 font-mono mt-0.5">
                        IMEI: ${item.serialsSold.join(', ')}
                      </div>
                    ` : ''}
                  </td>
                  <td class="py-1.5 px-1.5 text-center border-r border-black align-top">${item.qty}</td>
                  <td class="py-1.5 px-2 text-right font-mono border-r border-black align-top">${App.formatCurrency(orig)}</td>
                  <td class="py-1.5 px-2 text-right font-mono border-r border-black align-top">${disc > 0 ? `-${App.formatCurrency(disc)}` : '—'}</td>
                  <td class="py-1.5 px-2 text-right font-mono border-r border-black align-top">${App.formatCurrency(net)}</td>
                  <td class="py-1.5 px-2 text-right font-mono font-semibold align-top">${App.formatCurrency(net * item.qty)}</td>
                </tr>
              `;
              }).join('')}
            </tbody>
          </table>

          <!-- Right-Aligned Totals -->
          <div class="flex justify-end mb-4">
            <div class="w-64 border border-black text-[11px]">
              <div class="flex justify-between px-2.5 py-1 border-b border-gray-300">
                <span>Total (Selling Price):</span>
                <span class="font-mono">${App.formatCurrency(sale.subtotal)}</span>
              </div>
              ${sale.discount > 0 ? `
                <div class="flex justify-between px-2.5 py-1 border-b border-gray-300">
                  <span>Total Discount:</span>
                  <span class="font-mono">-${App.formatCurrency(sale.discount)}</span>
                </div>
              ` : ''}
              ${sale.tax > 0 ? `
                <div class="flex justify-between px-2.5 py-1 border-b border-gray-300">
                  <span>Tax:</span>
                  <span class="font-mono">${App.formatCurrency(sale.tax)}</span>
                </div>
              ` : ''}
              <div class="flex justify-between px-2.5 py-1.5 bg-gray-100 border-b border-black font-extrabold text-xs text-black">
                <span>Grand Total:</span>
                <span class="font-mono">${App.formatCurrency(sale.grandTotal)}</span>
              </div>
              <div class="flex justify-between px-2.5 py-1 ${sale.balance > 0 ? 'border-b border-gray-300' : ''}">
                <span>Amount Paid:</span>
                <span class="font-mono">${App.formatCurrency(sale.amountPaid)}</span>
              </div>
              ${sale.balance > 0 ? `
                <div class="flex justify-between px-2.5 py-1 font-bold text-black">
                  <span>Balance Due:</span>
                  <span class="font-mono">${App.formatCurrency(sale.balance)}</span>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Warranty Terms & Signatures -->
          ${settings.warrantyTerms ? `
            <div class="pt-2 border-t border-black text-[10px] text-gray-700 whitespace-pre-line leading-snug mb-5">
              <strong>Terms & Warranty:</strong><br/>${settings.warrantyTerms}
            </div>
          ` : ''}

          <div class="flex justify-between items-end pt-4 text-[10px] text-black">
            <div class="text-center">
              <div class="w-36 border-b border-black mb-1"></div>
              <span class="font-semibold">Customer Signature</span>
            </div>
            <div class="text-center">
              <div class="w-36 border-b border-black mb-1"></div>
              <span class="font-semibold">Authorized Signature</span>
            </div>
          </div>
        </div>
      `;
    }
  },

  printActiveReceipt(format = 'a5') {
    if (this.activeReceiptCustomHtml) {
      this.renderReceiptPreview(format);
    } else if (this.activeReceiptSale) {
      this.renderReceiptPreview(format);
    } else {
      return;
    }

    const receiptContentEl = document.getElementById('receipt-modal-content');
    if (receiptContentEl) {
      App.printReceipt(receiptContentEl.innerHTML, format);
    }
  },

  /**
   * Modal for adding new customer on the fly
   */
  openNewCustomerModal() {
    const customIdInput = document.getElementById('quick-cust-id');
    if (customIdInput) customIdInput.value = '';
    const form = document.getElementById('quick-customer-form');
    if (form) form.reset();
    App.openModal('modal-quick-customer');
  },

  async saveQuickCustomer(e) {
    e.preventDefault();
    const name = document.getElementById('quick-cust-name')?.value.trim();
    const phone = App.normalizeMobile(document.getElementById('quick-cust-phone')?.value);
    const email = document.getElementById('quick-cust-email')?.value.trim();
    const address = document.getElementById('quick-cust-address')?.value.trim();

    if (!name || !phone) {
      App.showToast('Name and Mobile Number are required!', 'error');
      return;
    }

    if (!App.isValidMobile(phone)) {
      App.showToast('Mobile Number must be exactly 10 digits (e.g. 0771234567)!', 'error');
      return;
    }

    try {
      // Check if customer with this mobile number already exists
      const existing = await db.customers.where('phone').equals(phone).first()
        || await db.customers.where('customId').equals(phone).first();

      if (existing) {
        this.selectedCustomer = existing;
        App.closeModal('modal-quick-customer');
        await this.loadCustomerSelector();
        App.showToast(`Selected existing customer "${existing.name}"!`, 'info');
        return;
      }

      // Customer Mobile Number is used as unique Customer ID
      const id = await db.customers.add({
        customId: phone,
        name,
        phone,
        email: email || '',
        address: address || '',
        createdAt: new Date().toISOString()
      });

      this.selectedCustomer = await db.customers.get(id);
      App.closeModal('modal-quick-customer');
      await this.loadCustomerSelector();
      App.showToast(`Customer "${name}" registered with ID ${phone}!`, 'success');
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Error saving customer:', err);
      App.showToast('Failed to save customer: ' + err.message, 'error');
    }
  }
};

window.PosModule = PosModule;

