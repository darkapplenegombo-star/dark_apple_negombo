/* ==========================================================================
   PhoneMaster POS - Settings defaults, first admin user and data helpers
   (the database itself is in firestore-db.js)
   ========================================================================== */

/**
 * Deterministic password hashing helper (SHA-256 via Web Crypto API with fallback)
 */
async function hashPassword(password) {
  const raw = String(password || '');
  try {
    if (window.crypto && window.crypto.subtle) {
      const enc = new TextEncoder().encode('posmini_v1:' + raw);
      const buf = await window.crypto.subtle.digest('SHA-256', enc);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  // Fallback deterministic hash if Web Crypto unavailable (e.g. non-secure context)
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'fb_' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/**
 * Ensure default Admin account exists so the system is never locked out
 */
async function ensureDefaultAdminUser() {
  if (!db.users) return;
  const count = await db.users.count();
  if (count === 0) {
    const nowIso = new Date().toISOString();
    const passwordHash = await hashPassword('admin123');
    try {
      await db.users.add({
        username: 'admin',
        displayName: 'Administrator',
        role: 'admin',
        passwordHash,
        active: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });
    } catch (err) {
      // Another device created it at the same moment
      if (err.code !== 'duplicate-id') throw err;
    }
  }
}

// Default App Settings
const DEFAULT_SETTINGS = {
  shopName: 'Dark Apple Negombo',
  shopTagline: 'Apple repair and service center negombo',
  phone: '0761950161 / 0740701144',
  email: '',
  address: 'No.63 B, Temple Road, Negombo',
  taxRate: 0, // In percentage, e.g., 0, 5, 8.5
  currencySymbol: 'LKR ',
  currencyCode: 'LKR',
  invoicePrefix: 'INV-2026-',
  jobPrefix: 'JOB-',
  custPrefix: 'CUST-',
  thermalFooterNote: 'Thank you for choosing Dark Apple Negombo! 30-day replacement warranty on parts & accessories with valid receipt. No refund on water damage repairs.',
  warrantyTerms: '1. Standard 90-day warranty applies to replaced screens and batteries.\n2. Physical damage, broken glass, or liquid ingress voids all warranty claims.\n3. Devices not collected within 60 days of repair notice may be recycled.',
  smsAutoSend: true,
  smsMode: 'device_sms', // 'device_sms' | 'android_gateway' | 'custom_api'
  smsGatewayUrl: '',
  smsGatewayToken: '',
  smsTemplateIntake: 'Hello {customer_name}, your device ({device}) has been received at {shop_name}. Job ID: {job_id}. Est Cost: {cost}. Advance: {advance}. Thank you!',
  smsTemplateReturns: 'Hello {customer_name}, your repair job {job_id} ({device}) has been logged under Returns at {shop_name}. Reason: {return_reason}. We will update you shortly.',
  smsTemplateCompleted: 'Hello {customer_name}, good news! Your device ({device}, Job ID: {job_id}) is now COMPLETED and ready for pickup at {shop_name}. Balance Due: {balance}. Tel: {shop_phone}',
  smsTemplateCollected: 'Hello {customer_name}, your device ({device}, Job ID: {job_id}) has been collected from {shop_name}. Thank you for choosing us! Tel: {shop_phone}',
  smsTemplatePaymentReminder: 'Hello {customer_name}, friendly reminder from {shop_name}: you have an outstanding balance of {balance} for {invoice_id}. Please arrange payment at your earliest convenience. Tel: {shop_phone}'
};

/**
 * Get setting value by key
 */
async function getSetting(key, fallback = null) {
  try {
    const entry = await db.settings.get(key);
    return entry ? entry.value : (DEFAULT_SETTINGS[key] ?? fallback);
  } catch (err) {
    console.error('Error fetching setting:', key, err);
    return DEFAULT_SETTINGS[key] ?? fallback;
  }
}

/**
 * Set setting value
 */
async function saveSetting(key, value) {
  return await db.settings.put({ key, value });
}

/**
 * Load all settings into an object
 */
async function getAllSettings() {
  const current = { ...DEFAULT_SETTINGS };
  try {
    const stored = await db.settings.toArray();
    stored.forEach(item => {
      current[item.key] = item.value;
    });
  } catch (err) {
    console.error('Error fetching all settings', err);
  }
  return current;
}

/**
 * Completely remove all data from database tables (keeps Store Settings intact)
 */
async function clearAllSampleData() {
  await db.customers.clear();
  await db.products.clear();
  await db.sales.clear();
  await db.creditLedger.clear();
  await db.purchases.clear();
  if (db.suppliers) await db.suppliers.clear();
  await db.repairs.clear();
  console.log('All database data cleared. Clean empty database ready.');
}

// Attach to window object for global availability
window.getSetting = getSetting;
window.saveSetting = saveSetting;
window.getAllSettings = getAllSettings;
window.clearAllSampleData = clearAllSampleData;


