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

        // Auto-sync Customer ID with Mobile Number in quick customer modal
        const quickPhoneInput = document.getElementById('quick-cust-phone');
        const quickIdInput = document.getElementById('quick-cust-id');
        if (quickPhoneInput && quickIdInput) {
            quickPhoneInput.addEventListener('input', (e) => {
                quickIdInput.value = e.target.value.trim();
            });
        }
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
        class="px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${this.activeCategory === cat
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
          class="group relative bg-slate-850 hover:bg-slate-800 border ${isOutOfStock ? 'opacity-50 cursor-not-allowed border-slate-800' : 'cursor-pointer border-slate-750 hover:border-indigo-500'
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
              <span class="text-[11px] font-semibold px-2 py-0.5 rounded ${isOutOfStock ? 'bg-rose-950 text-rose-400 border border-rose-800' :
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
                price: product.sellPrice,
                buyPrice: product.buyPrice,
                qty: 1,
                hasSerial: false,
                serialsSold: [],
                availableSerials: []
            });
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
                price: product.sellPrice,
                buyPrice: product.buyPrice,
                qty: 0,
                hasSerial: true,
                serialsSold: [],
                availableSerials: [...(product.serials || [])]
            };
            this.cart.push(existing);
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

        container.innerHTML = this.cart.map((item, idx) => `
      <div class="p-3 bg-slate-800/80 rounded-xl border border-slate-700/80 hover:border-slate-600 transition-all">
        <div class="flex items-start justify-between gap-2">
          <div class="flex-1">
            <h5 class="text-xs font-semibold text-slate-200 leading-snug">
              ${item.itemCode ? `<span class="font-mono text-[10px] text-indigo-400 mr-1">[${item.itemCode}]</span>` : ''}${item.name}
            </h5>
            <div class="text-[11px] text-slate-400 mt-0.5">${App.formatCurrency(item.price)} each</div>
          </div>
          <button 
            type="button" 
            onclick="PosModule.removeFromCart(${idx})" 
            class="text-slate-500 hover:text-rose-400 p-1 text-xs transition-colors"
          >
            <i class="fa-solid fa-trash-can"></i>
          </button>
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

        <div class="mt-2 pt-2 border-t border-slate-700/50 flex items-center justify-between">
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

          <div class="text-right">
            <div class="text-sm font-bold text-white tracking-tight">
              ${App.formatCurrency(item.price * item.qty)}
            </div>
          </div>
        </div>
      </div>
    `).join('');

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
        const subtotal = this.cart.reduce((sum, item) => sum + (item.price * item.qty), 0);

        const discountVal = Number(document.getElementById('pos-discount-input')?.value) || 0;
        const discountAmount = Math.min(discountVal, subtotal);

        const taxRate = Number(App.settings?.taxRate) || 0;
        const taxableSubtotal = Math.max(0, subtotal - discountAmount);
        const taxAmount = (taxableSubtotal * taxRate) / 100;

        const grandTotal = Math.max(0, taxableSubtotal + taxAmount);

        return {
            subtotal,
            discountAmount,
            taxAmount,
            grandTotal
        };
    },

    renderCartTotals() {
        const totals = this.calculateTotals();

        const subtotalEl = document.getElementById('pos-subtotal');
        const discountEl = document.getElementById('pos-discount');
        const taxEl = document.getElementById('pos-tax');
        const grandTotalEl = document.getElementById('pos-grand-total');

        if (subtotalEl) subtotalEl.textContent = App.formatCurrency(totals.subtotal);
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

        if (modalTotal) modalTotal.textContent = App.formatCurrency(totals.grandTotal);
        if (amountPaidInput) {
            amountPaidInput.value = totals.grandTotal.toFixed(2);
        }
        if (changeDueEl) changeDueEl.textContent = App.formatCurrency(0);
        if (dueDateContainer) dueDateContainer.classList.add('hidden');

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
        const amountPaid = Number(document.getElementById('checkout-amount-paid')?.value) || 0;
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
            // 1. Generate unique invoice number
            const invoiceCount = await db.sales.count();
            const prefix = App.settings.invoicePrefix || 'INV-2026-';
            const invoiceNumber = `${prefix}${String(invoiceCount + 1).padStart(4, '0')}`;

            // 2. Perform Stock Deductions & Serial Removals in Dexie transaction
            await db.transaction('rw', db.products, db.sales, db.creditLedger, async () => {
                for (const item of this.cart) {
                    const product = await db.products.get(item.productId);
                    if (!product) continue;

                    let updatedSerials = product.serials || [];
                    if (item.hasSerial && item.serialsSold.length > 0) {
                        // Remove sold serials from active product stock
                        updatedSerials = updatedSerials.filter(s => !item.serialsSold.includes(s));
                    }

                    const newStockQty = Math.max(0, product.stockQty - item.qty);

                    await db.products.update(item.productId, {
                        stockQty: newStockQty,
                        serials: updatedSerials
                    });
                }

                // 3. Record Sale
                const saleRecord = {
                    invoiceNumber,
                    customerId: this.selectedCustomer?.id || null,
                    customerName: this.selectedCustomer?.name || 'Walk-in Customer',
                    customerPhone: this.selectedCustomer?.phone || '',
                    items: this.cart.map(c => ({
                        productId: c.productId,
                        name: c.name,
                        qty: c.qty,
                        price: c.price,
                        buyPrice: c.buyPrice,
                        hasSerial: c.hasSerial,
                        serialsSold: [...c.serialsSold]
                    })),
                    subtotal: totals.subtotal,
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

            // Dispatch event to refresh stats across the app
            window.dispatchEvent(new CustomEvent('db-updated'));

            // Render Receipt Preview Modal
            await this.showReceiptModal(invoiceNumber);

            // Reset POS Cart
            this.cart = [];
            const discountInput = document.getElementById('pos-discount-input');
            if (discountInput) discountInput.value = '';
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
        this.renderReceiptPreview('thermal');
        App.openModal('modal-receipt');
    },

    /**
     * Show Custom Receipt HTML inside the Receipt Preview Modal (e.g., for Repair Claim Slips & Invoices)
     */
    showCustomReceiptModal(thermalHtml, a4Html, defaultFormat = 'a4') {
        const receiptContentEl = document.getElementById('receipt-modal-content');
        if (!receiptContentEl) return;

        this.activeReceiptSale = null;
        this.activeReceiptCustomHtml = { thermal: thermalHtml, a4: a4Html };
        this.renderReceiptPreview(defaultFormat);
        App.openModal('modal-receipt');
    },

    renderReceiptPreview(format = 'thermal') {
        const receiptContentEl = document.getElementById('receipt-modal-content');
        if (!receiptContentEl) return;

        if (this.activeReceiptCustomHtml) {
            receiptContentEl.innerHTML = format === 'thermal'
                ? (this.activeReceiptCustomHtml.thermal || this.activeReceiptCustomHtml.a4)
                : (this.activeReceiptCustomHtml.a4 || this.activeReceiptCustomHtml.thermal);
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
            // Standard A4 Invoice
            receiptContentEl.innerHTML = `
        <div class="a4-invoice bg-white text-slate-800 p-8 rounded-lg shadow-sm border border-slate-200">
          <div class="flex justify-between items-start border-b pb-6">
            <div>
              <h1 class="text-2xl font-bold text-indigo-700">${settings.shopName}</h1>
              <p class="text-xs text-slate-500 mt-1">${settings.shopTagline || ''}</p>
              <p class="text-xs text-slate-600 mt-2">${settings.address || ''}</p>
              <p class="text-xs text-slate-600">Phone: ${settings.phone || ''} | Email: ${settings.email || ''}</p>
            </div>
            <div class="text-right">
              <span class="inline-block px-3 py-1 bg-indigo-100 text-indigo-800 font-bold text-sm rounded">INVOICE</span>
              <div class="mt-2 text-sm font-bold text-slate-900">${sale.invoiceNumber}</div>
              <div class="text-xs text-slate-500">Date: ${sale.date}</div>
              <div class="text-xs text-slate-500">Method: ${sale.paymentType}</div>
            </div>
          </div>

          <div class="my-6 p-4 bg-slate-50 rounded-lg border border-slate-100">
            <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Billed To</h4>
            <div class="font-bold text-sm text-slate-800">${sale.customerName}</div>
            <div class="text-xs text-slate-600">${sale.customerPhone || 'N/A'}</div>
          </div>

          <table class="w-full text-left text-sm mb-6">
            <thead>
              <tr class="border-b-2 border-slate-200 text-slate-500 text-xs uppercase">
                <th class="py-2.5">Item Description</th>
                <th class="py-2.5 text-center">Qty</th>
                <th class="py-2.5 text-right">Unit Price</th>
                <th class="py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${sale.items.map(item => `
                <tr>
                  <td class="py-3">
                    <div class="font-medium text-slate-900">${item.name}</div>
                    ${item.serialsSold && item.serialsSold.length > 0 ? `
                      <div class="text-xs text-indigo-600 font-mono mt-0.5">
                        <i class="fa-solid fa-barcode mr-1"></i>IMEI: ${item.serialsSold.join(', ')}
                      </div>
                    ` : ''}
                  </td>
                  <td class="py-3 text-center">${item.qty}</td>
                  <td class="py-3 text-right">${App.formatCurrency(item.price)}</td>
                  <td class="py-3 text-right font-medium">${App.formatCurrency(item.price * item.qty)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div class="flex justify-end border-t pt-4">
            <div class="w-64 space-y-2 text-sm">
              <div class="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span>${App.formatCurrency(sale.subtotal)}</span>
              </div>
              ${sale.discount > 0 ? `
                <div class="flex justify-between text-emerald-600">
                  <span>Discount:</span>
                  <span>-${App.formatCurrency(sale.discount)}</span>
                </div>
              ` : ''}
              ${sale.tax > 0 ? `
                <div class="flex justify-between text-slate-600">
                  <span>Tax:</span>
                  <span>${App.formatCurrency(sale.tax)}</span>
                </div>
              ` : ''}
              <div class="flex justify-between font-bold text-base border-t pt-2 text-slate-900">
                <span>Grand Total:</span>
                <span>${App.formatCurrency(sale.grandTotal)}</span>
              </div>
              <div class="flex justify-between text-xs text-slate-600">
                <span>Amount Paid:</span>
                <span>${App.formatCurrency(sale.amountPaid)}</span>
              </div>
              ${sale.balance > 0 ? `
                <div class="flex justify-between font-bold text-red-600 text-xs">
                  <span>Outstanding Balance:</span>
                  <span>${App.formatCurrency(sale.balance)}</span>
                </div>
              ` : ''}
            </div>
          </div>

          <div class="mt-8 pt-6 border-t text-xs text-slate-500 whitespace-pre-line">
            ${settings.warrantyTerms || ''}
          </div>
        </div>
      `;
        }
    },

    printActiveReceipt(format = 'thermal') {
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
        const phone = document.getElementById('quick-cust-phone')?.value.trim();
        const email = document.getElementById('quick-cust-email')?.value.trim();
        const address = document.getElementById('quick-cust-address')?.value.trim();

        if (!name || !phone) {
            App.showToast('Name and Mobile Number are required!', 'error');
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

