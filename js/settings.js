/* ==========================================================================
   PhoneMaster POS - Settings & Database Backup/Restore Module
   ========================================================================== */

const SettingsModule = {
  async init() {
    this.setupEventListeners();
    await this.loadSettingsForm();
  },

  setupEventListeners() {
    const backupBtn = document.getElementById('btn-export-backup');
    backupBtn?.addEventListener('click', () => this.exportBackupJSON());

    const restoreInput = document.getElementById('file-restore-backup');
    restoreInput?.addEventListener('change', (e) => this.handleRestoreFile(e));

    const resetDemoBtn = document.getElementById('btn-reset-demo-data');
    resetDemoBtn?.addEventListener('click', () => this.resetToCleanDatabase());

    const clearAllBtn = document.getElementById('btn-clear-all-data');
    clearAllBtn?.addEventListener('click', () => this.clearAllDatabase());
  },

  async loadSettingsForm() {
    const settings = await getAllSettings();
    App.settings = settings;

    document.getElementById('setting-shop-name').value = settings.shopName || '';
    document.getElementById('setting-shop-tagline').value = settings.shopTagline || '';
    document.getElementById('setting-shop-phone').value = settings.phone || '';
    document.getElementById('setting-shop-email').value = settings.email || '';
    document.getElementById('setting-shop-address').value = settings.address || '';
    document.getElementById('setting-currency-symbol').value = settings.currencySymbol || 'LKR ';
    document.getElementById('setting-tax-rate').value = settings.taxRate || 0;
    document.getElementById('setting-thermal-footer').value = settings.thermalFooterNote || '';
    document.getElementById('setting-warranty-terms').value = settings.warrantyTerms || '';

    // Load SMS Notification Settings
    const smsAutoEl = document.getElementById('setting-sms-auto');
    if (smsAutoEl) smsAutoEl.checked = settings.smsAutoSend !== false;

    const smsModeEl = document.getElementById('setting-sms-mode');
    if (smsModeEl) smsModeEl.value = settings.smsMode || 'device_sms';

    const smsUrlEl = document.getElementById('setting-sms-gateway-url');
    if (smsUrlEl) smsUrlEl.value = settings.smsGatewayUrl || '';

    const smsTokenEl = document.getElementById('setting-sms-gateway-token');
    if (smsTokenEl) smsTokenEl.value = settings.smsGatewayToken || '';

    const tplIntake = document.getElementById('setting-sms-template-intake');
    if (tplIntake) tplIntake.value = settings.smsTemplateIntake || DEFAULT_SETTINGS.smsTemplateIntake;

    const tplReturns = document.getElementById('setting-sms-template-returns');
    if (tplReturns) tplReturns.value = settings.smsTemplateReturns || DEFAULT_SETTINGS.smsTemplateReturns;

    const tplCompleted = document.getElementById('setting-sms-template-completed');
    if (tplCompleted) tplCompleted.value = settings.smsTemplateCompleted || DEFAULT_SETTINGS.smsTemplateCompleted;

    this.toggleSmsModeFields();
  },

  toggleSmsModeFields() {
    const mode = document.getElementById('setting-sms-mode')?.value || 'device_sms';
    const urlBox = document.getElementById('sms-gateway-url-box');
    const tokenBox = document.getElementById('sms-gateway-token-box');
    const helpBox = document.getElementById('sms-mode-help');

    if (mode === 'device_sms') {
      urlBox?.classList.add('hidden');
      tokenBox?.classList.add('hidden');
      if (helpBox) {
        helpBox.innerHTML = `<strong class="text-indigo-400">Direct SIM / Default SMS App:</strong> Opens your device's native SMS app (or Windows Phone Link / macOS Messages linked to your phone) pre-filled with the customer's number and message so it sends directly from your personal SIM card.`;
      }
    } else if (mode === 'android_gateway') {
      urlBox?.classList.remove('hidden');
      tokenBox?.classList.remove('hidden');
      if (helpBox) {
        helpBox.innerHTML = `<strong class="text-emerald-400">Android Phone SMS Gateway App (100% Automatic Background SMS):</strong> Install a free gateway app like <em>Traccar SMS Gateway</em> or <em>SMS Gateway API</em> on your Android phone. Enter the Local IP URL shown on your phone (e.g. <code>http://192.168.1.50:8082</code>) and Token. Your phone will automatically send the SMS in the background using your SIM card whenever a job is created or updated!`;
      }
    } else {
      urlBox?.classList.remove('hidden');
      tokenBox?.classList.remove('hidden');
      if (helpBox) {
        helpBox.innerHTML = `<strong class="text-sky-400">Custom SMS Gateway Webhook / HTTP API:</strong> Sends a background POST/GET request to your SMS provider endpoint with JSON <code>{ "to": "+123...", "message": "...", "token": "..." }</code>.`;
      }
    }
  },

  async saveSmsSettings(e) {
    e.preventDefault();

    const smsSettings = {
      smsAutoSend: document.getElementById('setting-sms-auto')?.checked ?? true,
      smsMode: document.getElementById('setting-sms-mode')?.value || 'device_sms',
      smsGatewayUrl: document.getElementById('setting-sms-gateway-url')?.value.trim() || '',
      smsGatewayToken: document.getElementById('setting-sms-gateway-token')?.value.trim() || '',
      smsTemplateIntake: document.getElementById('setting-sms-template-intake')?.value.trim() || DEFAULT_SETTINGS.smsTemplateIntake,
      smsTemplateReturns: document.getElementById('setting-sms-template-returns')?.value.trim() || DEFAULT_SETTINGS.smsTemplateReturns,
      smsTemplateCompleted: document.getElementById('setting-sms-template-completed')?.value.trim() || DEFAULT_SETTINGS.smsTemplateCompleted
    };

    try {
      for (const [key, value] of Object.entries(smsSettings)) {
        await saveSetting(key, value);
      }

      App.settings = await getAllSettings();
      App.showToast('Direct SMS notification settings saved!', 'success');
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Error saving SMS settings:', err);
      App.showToast('Failed to save SMS settings: ' + err.message, 'error');
    }
  },

  async sendTestSms() {
    const defaultNum = App.normalizeMobile((App.settings.phone || '').split('/')[0]) || '0761950161';
    const rawPhone = prompt('Enter a 10-digit mobile number to receive a test SMS:', defaultNum);
    if (!rawPhone) return;

    const cleanPhone = rawPhone.replace(/\D/g, '');
    if (!App.isValidMobile(cleanPhone)) {
      App.showToast('Test SMS Mobile Number must be exactly 10 digits (e.g. 0761950161)!', 'error');
      return;
    }

    const sampleJob = {
      jobId: 'JOB-1001',
      customerName: 'Test Customer',
      customerPhone: cleanPhone,
      deviceModel: 'iPhone 15 Pro',
      defects: 'Display Replacement',
      status: 'Ongoing',
      estimatedCost: 12000,
      advancePaid: 2000,
      finalTotal: 12000
    };

    if (window.RepairsModule?.triggerCustomerSms) {
      await window.RepairsModule.triggerCustomerSms(sampleJob, 'Intake', true);
    }
  },

  async saveShopSettings(e) {
    e.preventDefault();

    const rawShopPhone = document.getElementById('setting-shop-phone').value.trim();
    if (rawShopPhone) {
      const phoneParts = rawShopPhone.split(/[/,|]+/).map(s => s.trim()).filter(Boolean);
      const allTenDigits = phoneParts.length > 0 && phoneParts.every(part => /^\d{10}$/.test(part.replace(/\s+/g, '')));
      if (!allTenDigits) {
        App.showToast('Each Contact Phone number must be exactly 10 digits (e.g. 0761950161 or 0761950161 / 0740701144)!', 'error');
        return;
      }
    }

    const newSettings = {
      shopName: document.getElementById('setting-shop-name').value.trim() || 'My Phone Shop',
      shopTagline: document.getElementById('setting-shop-tagline').value.trim(),
      phone: rawShopPhone,
      email: document.getElementById('setting-shop-email').value.trim(),
      address: document.getElementById('setting-shop-address').value.trim(),
      currencySymbol: document.getElementById('setting-currency-symbol').value.trim() || 'LKR ',
      taxRate: Number(document.getElementById('setting-tax-rate').value) || 0,
      thermalFooterNote: document.getElementById('setting-thermal-footer').value.trim(),
      warrantyTerms: document.getElementById('setting-warranty-terms').value.trim()
    };

    try {
      for (const [key, value] of Object.entries(newSettings)) {
        await saveSetting(key, value);
      }

      App.settings = await getAllSettings();
      App.showToast('Shop Settings updated successfully!', 'success');
      window.dispatchEvent(new CustomEvent('db-updated'));
    } catch (err) {
      console.error('Error saving settings:', err);
      App.showToast('Failed to save settings: ' + err.message, 'error');
    }
  },

  /**
   * One-click Export Entire Database to JSON
   */
  async exportBackupJSON() {
    try {
      const backupData = {
        version: 3,
        exportedAt: new Date().toISOString(),
        customers: await db.customers.toArray(),
        products: await db.products.toArray(),
        sales: await db.sales.toArray(),
        creditLedger: await db.creditLedger.toArray(),
        purchases: await db.purchases.toArray(),
        suppliers: db.suppliers ? await db.suppliers.toArray() : [],
        repairs: await db.repairs.toArray(),
        users: db.users ? await db.users.toArray() : [],
        settings: await db.settings.toArray()
      };

      const jsonStr = JSON.stringify(backupData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PhoneMaster_Backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      App.showToast('Database exported successfully as JSON backup!', 'success');
    } catch (err) {
      console.error('Export error:', err);
      App.showToast('Export failed: ' + err.message, 'error');
    }
  },

  /**
   * Restore Database from uploaded JSON file
   */
  async handleRestoreFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!confirm('Restoring will replace current database tables with the backup file data. Continue?')) {
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const backup = JSON.parse(event.target.result);
        if (!backup.products || !backup.sales) {
          throw new Error('Invalid backup file format.');
        }

        App.showToast('Restoring to Firebase. Please keep this page open...', 'info');
        await db.replaceAll(backup);

        App.showToast('Database restored successfully!', 'success');
        e.target.value = '';
        setTimeout(() => window.location.reload(), 1000);
      } catch (err) {
        console.error('Restore error:', err);
        App.showToast('Restore failed: ' + err.message, 'error');
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  },

  /**
   * Reset to completely fresh, empty system
   */
  async resetToCleanDatabase() {
    const msg = 'This will delete all records from Firebase, for every device (store settings and users kept). Continue?';
    if (confirm(msg)) {
      try {
        await clearAllSampleData();
        App.showToast('System reset to clean empty state.', 'success');
        setTimeout(() => window.location.reload(), 800);
      } catch (err) {
        console.error('Reset error:', err);
        App.showToast('Reset failed: ' + err.message, 'error');
      }
    }
  },

  /**
   * Clear All Database Tables
   */
  async clearAllDatabase() {
    const msg = 'DANGER: This will delete ALL products, sales, customers and repair records from Firebase, for every device! Continue?';
    if (confirm(msg)) {
      if (confirm('Please confirm one more time: Do you want to completely erase all POS data?')) {
        try {
          await clearAllSampleData();

          App.showToast('All database records cleared.', 'info');
          setTimeout(() => window.location.reload(), 800);
        } catch (err) {
          console.error('Clear error:', err);
          App.showToast('Clear failed: ' + err.message, 'error');
        }
      }
    }
  }
};

window.SettingsModule = SettingsModule;

