/* ==========================================================================
   PhoneMaster POS - Reports, Analytics & Invoice History Module
   ========================================================================== */

const ReportsModule = {
  dateFilter: 'month', // today, yesterday, week, month, all, custom
  startDate: null,
  endDate: null,
  searchQuery: '',
  salesChartInstance: null,
  categoryChartInstance: null,

  async init() {
    this.setupEventListeners();
    this.setDatePreset('month');
    await this.loadReports();
  },

  setupEventListeners() {
    // Preset buttons
    document.querySelectorAll('[data-report-preset]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const preset = btn.getAttribute('data-report-preset');
        this.setDatePreset(preset);
      });
    });

    // Custom date inputs
    const startInput = document.getElementById('report-start-date');
    const endInput = document.getElementById('report-end-date');

    const handleCustomDateChange = () => {
      this.dateFilter = 'custom';
      this.startDate = startInput?.value || null;
      this.endDate = endInput?.value || null;
      this.updatePresetButtonsUI('custom');
      this.loadReports();
    };

    startInput?.addEventListener('change', handleCustomDateChange);
    endInput?.addEventListener('change', handleCustomDateChange);

    // Search input in Invoices History table
    const searchInput = document.getElementById('reports-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        this.renderInvoicesTable();
      });
    }

    // Payment method filter in Invoices History
    const paymentFilter = document.getElementById('reports-payment-filter');
    if (paymentFilter) {
      paymentFilter.addEventListener('change', () => {
        this.renderInvoicesTable();
      });
    }
  },

  setDatePreset(preset) {
    this.dateFilter = preset;
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    const startInput = document.getElementById('report-start-date');
    const endInput = document.getElementById('report-end-date');

    if (preset === 'today') {
      this.startDate = todayStr;
      this.endDate = todayStr;
    } else if (preset === 'yesterday') {
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      const yestStr = yesterday.toISOString().split('T')[0];
      this.startDate = yestStr;
      this.endDate = yestStr;
    } else if (preset === 'week') {
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - 7);
      this.startDate = startOfWeek.toISOString().split('T')[0];
      this.endDate = todayStr;
    } else if (preset === 'month') {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      this.startDate = startOfMonth.toISOString().split('T')[0];
      this.endDate = todayStr;
    } else if (preset === 'all') {
      this.startDate = '2020-01-01';
      this.endDate = '2030-12-31';
    }

    if (startInput) startInput.value = this.startDate;
    if (endInput) endInput.value = this.endDate;

    this.updatePresetButtonsUI(preset);
    this.loadReports();
  },

  updatePresetButtonsUI(activePreset) {
    document.querySelectorAll('[data-report-preset]').forEach(btn => {
      const p = btn.getAttribute('data-report-preset');
      if (p === activePreset) {
        btn.classList.add('bg-indigo-600', 'text-white');
        btn.classList.remove('bg-slate-800', 'text-slate-300');
      } else {
        btn.classList.remove('bg-indigo-600', 'text-white');
        btn.classList.add('bg-slate-800', 'text-slate-300');
      }
    });
  },

  isRepairSale(sale) {
    if (!sale) return false;
    if (String(sale.invoiceNumber || '').includes('-REP-')) return true;
    return Array.isArray(sale.items) && sale.items.length > 0 &&
      sale.items.every(i => i.category === 'Service' || String(i.name || '').startsWith('[Repair'));
  },

  setReportTab(tab) {
    this.activeReportTab = tab === 'repairs' ? 'repairs' : 'sales';
    const btnSales = document.getElementById('report-tab-sales');
    const btnRepairs = document.getElementById('report-tab-repairs');
    const secSales = document.getElementById('report-section-sales');
    const secRepairs = document.getElementById('report-section-repairs');
    const trendTitle = document.getElementById('reports-trend-title');

    if (this.activeReportTab === 'sales') {
      if (btnSales) btnSales.className = 'px-4 py-2 border-b-2 border-indigo-500 font-bold text-xs sm:text-sm text-indigo-400 flex items-center gap-1.5 shrink-0';
      if (btnRepairs) btnRepairs.className = 'px-4 py-2 border-b-2 border-transparent font-medium text-xs sm:text-sm text-slate-400 hover:text-slate-200 flex items-center gap-1.5 shrink-0';
      secSales?.classList.remove('hidden');
      secRepairs?.classList.add('hidden');
      if (trendTitle) trendTitle.textContent = 'Sales Revenue & Profit Trend (Products Only)';
    } else {
      if (btnRepairs) btnRepairs.className = 'px-4 py-2 border-b-2 border-sky-500 font-bold text-xs sm:text-sm text-sky-400 flex items-center gap-1.5 shrink-0';
      if (btnSales) btnSales.className = 'px-4 py-2 border-b-2 border-transparent font-medium text-xs sm:text-sm text-slate-400 hover:text-slate-200 flex items-center gap-1.5 shrink-0';
      secRepairs?.classList.remove('hidden');
      secSales?.classList.add('hidden');
      if (trendTitle) trendTitle.textContent = 'Repairs Revenue & Profit Trend (Service Only)';
    }

    this.renderCharts();
    this.renderInvoicesTable();
    this.renderRepairsTable();
  },

  async loadReports() {
    const allSales = await db.sales.toArray();
    const allRepairs = await db.repairs.toArray();
    const allCredits = await db.creditLedger.toArray();
    const allProducts = await db.products.toArray();

    this.productCategoryMap = {};
    for (const p of allProducts) {
      this.productCategoryMap[p.id] = p.category;
    }

    // Filter sales by date range and strictly separate Product Sales vs Repair Bills
    const dateFilteredSales = allSales.filter(s => {
      if (!s.date) return false;
      if (this.startDate && s.date < this.startDate) return false;
      if (this.endDate && s.date > this.endDate) return false;
      return true;
    });

    this.filteredProductSales = dateFilteredSales.filter(s => !this.isRepairSale(s));
    this.filteredRepairSales = dateFilteredSales.filter(s => this.isRepairSale(s));
    // Keep filteredSales strictly as Product Sales (never mixes repairs into sales)
    this.filteredSales = this.filteredProductSales;
    this.allFilteredSalesForChart = dateFilteredSales;

    this.filteredRepairs = allRepairs.filter(r => {
      const date = r.dateOut || r.dateIn;
      if (!date) return false;
      if (this.startDate && date < this.startDate) return false;
      if (this.endDate && date > this.endDate) return false;
      return true;
    });

    this.creditList = allCredits;
    if (!this.activeReportTab) this.activeReportTab = 'sales';

    this.calculateKPIs();
    this.renderCharts();
    this.renderInvoicesTable();
    this.renderRepairsTable();
  },

  /**
   * Calculate SEPARATE Financial KPIs for Product Sales and Repair Center
   */
  calculateKPIs() {
    const calcRevenueAndProfit = (salesArr) => {
      let revenue = 0;
      let profit = 0;
      let discount = 0;
      let activeCount = 0;
      let voidedCount = 0;
      for (const sale of salesArr) {
        if (sale.voided) {
          voidedCount++;
          continue;
        }
        activeCount++;
        revenue += (Number(sale.grandTotal) || 0);
        discount += (Number(sale.discount) || 0);
        let cost = 0;
        if (Array.isArray(sale.items)) {
          for (const item of sale.items) {
            cost += ((Number(item.buyPrice) || 0) * (Number(item.qty) || 1));
          }
        }
        profit += Math.max(0, (Number(sale.grandTotal) || 0) - cost);
      }
      return { revenue, profit, discount, activeCount, voidedCount };
    };

    const salesStats = calcRevenueAndProfit(this.filteredProductSales || []);
    const repairsStats = calcRevenueAndProfit(this.filteredRepairSales || []);

    const completedRepairs = (this.filteredRepairs || []).filter(r => r.status === 'Completed');
    const collectedCount = completedRepairs.filter(r => r.collected === true).length;
    const pendingCollectCount = completedRepairs.length - collectedCount;

    const totalOutstandingCredit = (this.creditList || [])
      .filter(c => c.status !== 'Paid' && c.status !== 'Voided')
      .reduce((sum, c) => sum + (c.balanceDue || 0), 0);

    // Sales Summary Card
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('kpi-total-revenue', App.formatCurrency(salesStats.revenue));
    set('kpi-gross-profit', App.formatCurrency(salesStats.profit));
    set('kpi-sales-discount', App.formatCurrency(salesStats.discount));
    set('kpi-invoices-count', salesStats.voidedCount > 0
      ? `${salesStats.activeCount} Active (${salesStats.voidedCount} Voided)`
      : `${salesStats.activeCount} Sales Invoices`);
    set('kpi-outstanding-credit', App.formatCurrency(totalOutstandingCredit));

    // Repairs Summary Card
    set('kpi-repairs-revenue', App.formatCurrency(repairsStats.revenue));
    set('kpi-repairs-profit', App.formatCurrency(repairsStats.profit));
    set('kpi-repairs-bills-count', repairsStats.voidedCount > 0
      ? `${repairsStats.activeCount} Active (${repairsStats.voidedCount} Voided)`
      : `${repairsStats.activeCount} Repair Bills`);
    set('kpi-total-repairs', completedRepairs.length);
    set('kpi-repairs-collected', `${collectedCount} / ${pendingCollectCount}`);
  },

  /**
   * Render Chart.js Visual Graphs
   */
  renderCharts() {
    if (typeof Chart === 'undefined') return;

    // 1. Trend by Date for active tab ONLY (Sales ONLY or Repairs ONLY)
    const activeDataset = this.activeReportTab === 'repairs'
      ? (this.filteredRepairSales || [])
      : (this.filteredProductSales || []);

    const dateMap = {};
    for (const sale of activeDataset) {
      if (sale.voided) continue;
      const d = sale.date;
      if (!dateMap[d]) dateMap[d] = { revenue: 0, profit: 0 };
      dateMap[d].revenue += (sale.grandTotal || 0);

      let itemCost = 0;
      if (Array.isArray(sale.items)) {
        for (const item of sale.items) {
          itemCost += ((item.buyPrice || 0) * (item.qty || 1));
        }
      }
      dateMap[d].profit += Math.max(0, (sale.grandTotal || 0) - itemCost);
    }

    const sortedDates = Object.keys(dateMap).sort();
    const revenueData = sortedDates.map(d => dateMap[d].revenue);
    const profitData = sortedDates.map(d => dateMap[d].profit);

    const salesChartCanvas = document.getElementById('chart-sales-trend');
    if (salesChartCanvas) {
      if (this.salesChartInstance) this.salesChartInstance.destroy();

      this.salesChartInstance = new Chart(salesChartCanvas, {
        type: 'bar',
        data: {
          labels: sortedDates.map(d => App.formatDate(d)),
          datasets: [
            {
              label: 'Revenue',
              data: revenueData,
              backgroundColor: 'rgba(99, 102, 241, 0.8)',
              borderColor: 'rgb(99, 102, 241)',
              borderRadius: 6
            },
            {
              label: 'Gross Profit',
              data: profitData,
              backgroundColor: 'rgba(16, 185, 129, 0.8)',
              borderColor: 'rgb(16, 185, 129)',
              borderRadius: 6
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              labels: { color: '#94a3b8' }
            }
          },
          scales: {
            x: {
              ticks: { color: '#64748b' },
              grid: { color: 'rgba(51, 65, 85, 0.2)' }
            },
            y: {
              ticks: { color: '#64748b' },
              grid: { color: 'rgba(51, 65, 85, 0.2)' }
            }
          }
        }
      });
    }

    // 2. Category Share Breakdown (real figures across Sales & Repairs, excluding voided)
    const catMap = { Phone: 0, Accessory: 0, 'Spare Part': 0, Service: 0 };
    for (const sale of (this.allFilteredSalesForChart || this.filteredSales || [])) {
      if (sale.voided) continue;
      if (Array.isArray(sale.items)) {
        for (const item of sale.items) {
          const total = (Number(item.price) || 0) * (Number(item.qty) || 1);
          const resolvedCategory = item.category || this.productCategoryMap?.[item.productId] || '';
          if (item.name?.includes('[Repair Labor]') || resolvedCategory === 'Service') {
            catMap.Service += total;
          } else if (item.name?.includes('[Repair Part]') || resolvedCategory === 'Spare Part') {
            catMap['Spare Part'] += total;
          } else if (resolvedCategory === 'Phone') {
            catMap.Phone += total;
          } else {
            catMap.Accessory += total;
          }
        }
      }
    }

    const categoryChartCanvas = document.getElementById('chart-category-share');
    if (categoryChartCanvas) {
      if (this.categoryChartInstance) this.categoryChartInstance.destroy();

      this.categoryChartInstance = new Chart(categoryChartCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Phones', 'Accessories', 'Spare Parts', 'Repair Service'],
          datasets: [{
            data: [
              catMap.Phone,
              catMap.Accessory,
              catMap['Spare Part'],
              catMap.Service
            ],
            backgroundColor: [
              '#38bdf8', // Sky
              '#a855f7', // Purple
              '#f59e0b', // Amber
              '#10b981'  // Emerald
            ],
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: '#94a3b8', font: { size: 11 } }
            }
          }
        }
      });
    }
  },

  /**
   * Render Invoices History Table
   */
  renderInvoicesTable() {
    const tbody = document.getElementById('reports-invoices-table-body');
    if (!tbody || !this.filteredSales) return;

    const paymentFilter = document.getElementById('reports-payment-filter')?.value || 'all';

    let items = this.filteredSales;

    if (paymentFilter !== 'all') {
      items = items.filter(s => s.paymentType === paymentFilter);
    }

    if (this.searchQuery) {
      items = items.filter(s => 
        s.invoiceNumber?.toLowerCase().includes(this.searchQuery) ||
        s.customerName?.toLowerCase().includes(this.searchQuery) ||
        s.customerPhone?.toLowerCase().includes(this.searchQuery) ||
        (Array.isArray(s.items) && s.items.some(i => i.name.toLowerCase().includes(this.searchQuery)))
      );
    }

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="py-12 text-center text-slate-500">
            <i class="fa-solid fa-receipt text-3xl mb-2 block opacity-40"></i>
            No product sales invoices found for selected range and filters.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = items.map(sale => {
      const isVoided = sale.voided === true;
      const safeReason = (sale.voidReason || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `
      <tr class="border-b border-slate-750/70 transition-colors ${isVoided ? 'bg-rose-950/15 opacity-75 hover:bg-rose-950/25' : 'hover:bg-slate-800/50'}">
        <td class="py-3 px-4 font-mono font-bold text-xs ${isVoided ? 'text-rose-400 line-through' : 'text-indigo-400'}">
          ${sale.invoiceNumber}
          ${isVoided ? `<span class="block no-underline mt-1 w-fit text-[9px] px-1.5 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700 font-sans font-bold tracking-wider">VOIDED</span>` : ''}
        </td>
        <td class="py-3 px-4 text-xs text-slate-300">
          ${App.formatDate(sale.date)}
        </td>
        <td class="py-3 px-4">
          <div class="font-medium ${isVoided ? 'text-slate-300 line-through' : 'text-white'} text-sm">${sale.customerName}</div>
          <div class="text-[11px] text-slate-400 font-mono">${sale.customerPhone || 'Walk-in'}</div>
          ${isVoided && safeReason ? `<div class="text-[10px] text-rose-300 mt-1"><i class="fa-solid fa-circle-info mr-1"></i>Reason: ${safeReason}</div>` : ''}
        </td>
        <td class="py-3 px-4 text-xs text-slate-300">
          ${sale.items?.length || 0} line(s) (${sale.items?.reduce((s, i) => s + (i.qty || 0), 0) || 0} pcs)
        </td>
        <td class="py-3 px-4 font-mono text-xs ${isVoided ? 'text-slate-500 line-through' : (sale.discount > 0 ? 'text-amber-400 font-semibold' : 'text-slate-500')}">
          ${sale.discount > 0 ? `-${App.formatCurrency(sale.discount)}` : '—'}
        </td>
        <td class="py-3 px-4">
          <span class="text-xs px-2 py-0.5 rounded font-semibold ${
            isVoided ? 'bg-rose-950 text-rose-300 border border-rose-800' :
            sale.paymentType === 'Cash' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
            sale.paymentType === 'Card' ? 'bg-indigo-950 text-indigo-400 border border-indigo-800' :
            sale.paymentType === 'Credit' ? 'bg-rose-950 text-rose-400 border border-rose-800' :
            'bg-purple-950 text-purple-400 border border-purple-800'
          }">
            ${isVoided ? 'Voided' : sale.paymentType}
          </span>
        </td>
        <td class="py-3 px-4 font-mono font-bold text-xs ${isVoided ? 'text-slate-400 line-through' : 'text-white'}">
          ${App.formatCurrency(sale.grandTotal)}
        </td>
        <td class="py-3 px-4 text-right space-x-1 whitespace-nowrap">
          <button 
            type="button" 
            onclick="PosModule.showReceiptModal('${sale.invoiceNumber}')"
            class="px-2.5 py-1 bg-slate-800 hover:bg-slate-750 text-indigo-300 border border-slate-700 rounded text-xs transition-colors"
            title="View & Reprint Receipt"
          >
            <i class="fa-solid fa-receipt mr-1"></i> View / Print
          </button>
          ${!isVoided ? `
            <button
              type="button"
              onclick="PosModule.openVoidModal('${sale.invoiceNumber}')"
              class="px-2.5 py-1 bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800 rounded text-xs transition-colors"
              title="Void this invoice bill with reason"
            >
              <i class="fa-solid fa-ban mr-1"></i> Void
            </button>
          ` : ''}
        </td>
      </tr>
    `;
    }).join('');
  },

  /**
   * Render Repairs Summary Table (Repair Center Only)
   */
  renderRepairsTable() {
    const tbody = document.getElementById('reports-repairs-table-body');
    if (!tbody || !this.filteredRepairs) return;

    const statusFilter = document.getElementById('reports-repair-status-filter')?.value || 'all';
    let items = this.filteredRepairs;
    if (statusFilter !== 'all') {
      items = items.filter(r => r.status === statusFilter);
    }

    if (items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="py-12 text-center text-slate-500">
            <i class="fa-solid fa-screwdriver-wrench text-3xl mb-2 block opacity-40"></i>
            No repair jobs found for selected range and filter.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = items.map(r => {
      const dateStr = r.dateOut || r.dateIn;
      const total = r.status === 'Completed' ? (r.finalTotal || r.estimatedCost || 0) : (r.estimatedCost || 0);
      const collectionBadge = r.status === 'Completed'
        ? (r.collected
            ? '<span class="text-[11px] px-2 py-0.5 rounded-full font-bold bg-emerald-950 text-emerald-400 border border-emerald-700">Collected</span>'
            : '<span class="text-[11px] px-2 py-0.5 rounded-full font-bold bg-rose-950 text-rose-400 border border-rose-700">Not Collected</span>')
        : '<span class="text-[11px] text-slate-500">—</span>';
      return `
        <tr class="border-b border-slate-750/70 hover:bg-slate-800/50 transition-colors">
          <td class="py-3 px-4 font-mono font-bold text-xs text-sky-400">${r.jobId}</td>
          <td class="py-3 px-4 text-xs text-slate-300">${App.formatDate(dateStr)}</td>
          <td class="py-3 px-4">
            <div class="font-medium text-white text-sm">${r.customerName}</div>
            <div class="text-[11px] text-slate-400 font-mono">${r.customerPhone || '—'}</div>
          </td>
          <td class="py-3 px-4 text-xs text-slate-300">${r.deviceModel || '—'}</td>
          <td class="py-3 px-4">
            <span class="text-[11px] px-2 py-0.5 rounded-full font-semibold ${
              r.status === 'Completed' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
              r.status === 'Returns' ? 'bg-rose-950 text-rose-400 border border-rose-800' :
              'bg-sky-950 text-sky-400 border border-sky-800'
            }">${r.status}</span>
          </td>
          <td class="py-3 px-4">${collectionBadge}</td>
          <td class="py-3 px-4 font-mono font-bold text-white text-xs">${App.formatCurrency(total)}</td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <button type="button"
              onclick="${r.status === 'Completed' ? `RepairsModule.viewCompletedInvoice(${r.id})` : `RepairsModule.printJobClaimSlip(${r.id})`}"
              class="px-2.5 py-1 bg-slate-800 hover:bg-slate-750 text-sky-300 border border-slate-700 rounded text-xs transition-colors">
              <i class="fa-solid fa-print mr-1"></i> View / Print
            </button>
          </td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Export active report tab CSV, plus dedicated Sales / Repairs CSV exporters
   */
  exportToCSV() {
    if (this.activeReportTab === 'repairs') {
      return this.exportRepairsCSV();
    }
    return this.exportSalesCSV();
  },

  exportSalesCSV() {
    const rowsData = this.filteredProductSales || [];
    if (rowsData.length === 0) {
      App.showToast('No product sales invoices to export!', 'warning');
      return;
    }

    const headers = ['Invoice #', 'Date', 'Status', 'Void Reason', 'Customer Name', 'Customer Phone', 'Payment Type', 'Total (Selling)', 'Total Discount', 'Tax', 'Net Grand Total', 'Amount Paid', 'Balance'];
    const rows = rowsData.map(s => [
      s.invoiceNumber,
      s.date,
      s.voided ? 'Voided' : 'Active',
      `"${(s.voidReason || '').replace(/"/g, '""')}"`,
      `"${(s.customerName || '').replace(/"/g, '""')}"`,
      `"${s.customerPhone || ''}"`,
      s.paymentType,
      (s.subtotal || 0).toFixed(2),
      (s.discount || 0).toFixed(2),
      (s.tax || 0).toFixed(2),
      (s.grandTotal || 0).toFixed(2),
      (s.amountPaid || 0).toFixed(2),
      (s.balance || 0).toFixed(2)
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Sales_Summary_${this.startDate}_to_${this.endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    App.showToast('Sales Summary Report exported to CSV!', 'success');
  },

  exportRepairsCSV() {
    const rowsData = this.filteredRepairs || [];
    if (rowsData.length === 0) {
      App.showToast('No repair records to export!', 'warning');
      return;
    }

    const headers = ['Job #', 'Date In', 'Date Out', 'Customer Name', 'Customer Phone', 'Device', 'Status', 'Collected', 'Estimated Cost', 'Final Total', 'Advance Paid'];
    const rows = rowsData.map(r => [
      r.jobId,
      r.dateIn || '',
      r.dateOut || '',
      `"${(r.customerName || '').replace(/"/g, '""')}"`,
      `"${r.customerPhone || ''}"`,
      `"${(r.deviceModel || '').replace(/"/g, '""')}"`,
      r.status,
      r.status === 'Completed' ? (r.collected ? 'Collected' : 'Not Collected') : '',
      (r.estimatedCost || 0).toFixed(2),
      (r.finalTotal || 0).toFixed(2),
      (r.advancePaid || 0).toFixed(2)
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Repairs_Summary_${this.startDate}_to_${this.endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    App.showToast('Repairs Summary Report exported to CSV!', 'success');
  }
};

window.ReportsModule = ReportsModule;

