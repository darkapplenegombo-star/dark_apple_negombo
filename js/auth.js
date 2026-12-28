/* ==========================================================================
   PhoneMaster POS - Local Staff Auth & Role-Based Access Control (Admin/User)
   ========================================================================== */

const AuthModule = {
  SESSION_KEY: 'pos_mini_active_session_v1',
  currentUser: null,
  passwordResetUserId: null,
  editingPermissionsUserId: null,

  PERMISSION_DEFS: [
    { key: 'pos', label: 'Invoice (POS)' },
    { key: 'inventory', label: 'Inventory & Stock' },
    { key: 'repairs', label: 'Repair Center' },
    { key: 'purchases', label: 'GRN (Add Stock)' },
    { key: 'customers', label: 'Customers & Credit' },
    { key: 'reports', label: 'Sales & Reports' },
    { key: 'voidBills', label: 'Void Bills' },
    { key: 'settings', label: 'Settings & Users' }
  ],

  DEFAULT_USER_PERMISSIONS: {
    pos: true,
    inventory: true,
    repairs: true,
    purchases: true,
    customers: true,
    reports: false,
    voidBills: false,
    settings: false
  },

  ADMIN_PERMISSIONS: {
    pos: true,
    inventory: true,
    repairs: true,
    purchases: true,
    customers: true,
    reports: true,
    voidBills: true,
    settings: true
  },

  normalizePermissions(role, perms) {
    if (role === 'admin') return { ...this.ADMIN_PERMISSIONS };
    const out = { ...this.DEFAULT_USER_PERMISSIONS };
    if (perms && typeof perms === 'object') {
      for (const def of this.PERMISSION_DEFS) {
        if (typeof perms[def.key] === 'boolean') out[def.key] = perms[def.key];
      }
    }
    return out;
  },

  async init() {
    await ensureDefaultAdminUser();

    // Attempt to restore session from sessionStorage
    try {
      const saved = sessionStorage.getItem(this.SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.username) {
          const user = await db.users.where('username').equals(parsed.username.toLowerCase()).first();
          if (user && user.active !== false) {
            const role = user.role === 'admin' ? 'admin' : 'user';
            this.currentUser = {
              id: user.id,
              username: user.username,
              displayName: user.displayName || user.username,
              role,
              permissions: this.normalizePermissions(role, user.permissions)
            };
          } else {
            sessionStorage.removeItem(this.SESSION_KEY);
          }
        }
      }
    } catch {
      sessionStorage.removeItem(this.SESSION_KEY);
    }

    if (this.currentUser) {
      this.hideLoginOverlay();
      this.applyRoleUI(false);
    } else {
      this.showLoginOverlay();
    }

    this.onNewUserRoleChange();
    await this.renderUsersTable();
  },

  isAdmin() {
    return this.currentUser?.role === 'admin';
  },

  hasPermission(key) {
    if (!this.currentUser) return false;
    if (this.currentUser.role === 'admin') return true;
    const perms = this.normalizePermissions(this.currentUser.role, this.currentUser.permissions);
    return perms[key] === true;
  },

  canVoidBills() {
    return this.hasPermission('voidBills');
  },

  isAuthenticated() {
    return Boolean(this.currentUser);
  },

  canAccessTab(tabName) {
    if (!this.currentUser) return false;
    return this.hasPermission(tabName);
  },

  getFirstAllowedTab() {
    for (const tab of ['pos', 'inventory', 'repairs', 'purchases', 'customers', 'reports', 'settings']) {
      if (this.canAccessTab(tab)) return tab;
    }
    return 'pos';
  },

  showLoginOverlay() {
    const overlay = document.getElementById('auth-login-overlay');
    if (overlay) {
      overlay.classList.remove('hidden');
      overlay.classList.add('flex');
    }
    const errEl = document.getElementById('login-error-msg');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    const userInput = document.getElementById('login-username-input');
    const passInput = document.getElementById('login-password-input');
    if (passInput) passInput.value = '';
    setTimeout(() => userInput?.focus(), 60);
  },

  hideLoginOverlay() {
    const overlay = document.getElementById('auth-login-overlay');
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.classList.remove('flex');
    }
  },

  toggleLoginPasswordVisibility() {
    const input = document.getElementById('login-password-input');
    const icon = document.getElementById('login-password-eye');
    if (!input) return;
    if (input.type === 'password') {
      input.type = 'text';
      if (icon) { icon.classList.remove('fa-eye'); icon.classList.add('fa-eye-slash'); }
    } else {
      input.type = 'password';
      if (icon) { icon.classList.remove('fa-eye-slash'); icon.classList.add('fa-eye'); }
    }
  },

  async login(e) {
    if (e) e.preventDefault();
    const username = (document.getElementById('login-username-input')?.value || '').trim().toLowerCase();
    const password = document.getElementById('login-password-input')?.value || '';
    const errEl = document.getElementById('login-error-msg');

    const showErr = (msg) => {
      if (errEl) {
        errEl.textContent = msg;
        errEl.classList.remove('hidden');
      }
    };

    if (!username || !password) {
      showErr('Please enter both username and password.');
      return;
    }

    try {
      await ensureDefaultAdminUser();
      const user = await db.users.where('username').equals(username).first();
      if (!user) {
        showErr('Invalid username or password.');
        return;
      }
      if (user.active === false) {
        showErr('This account has been disabled by Admin.');
        return;
      }

      const enteredHash = await hashPassword(password);
      if (enteredHash !== user.passwordHash) {
        showErr('Invalid username or password.');
        return;
      }

      const role = user.role === 'admin' ? 'admin' : 'user';
      this.currentUser = {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        role,
        permissions: this.normalizePermissions(role, user.permissions)
      };
      sessionStorage.setItem(this.SESSION_KEY, JSON.stringify(this.currentUser));

      if (errEl) errEl.classList.add('hidden');
      this.hideLoginOverlay();
      this.applyRoleUI(false);

      const targetTab = this.canAccessTab(App.currentTab) ? App.currentTab : this.getFirstAllowedTab();
      await App.switchTab(targetTab);

      if (this.hasPermission('settings')) {
        await this.renderUsersTable();
      }
      App.showToast(`Welcome, ${this.currentUser.displayName} (${this.isAdmin() ? 'Admin' : 'User'})!`, 'success');
    } catch (err) {
      console.error('Login error:', err);
      showErr('Login failed: ' + err.message);
    }
  },

  async logout() {
    this.currentUser = null;
    sessionStorage.removeItem(this.SESSION_KEY);
    document.querySelectorAll('.app-modal').forEach(m => {
      m.classList.add('hidden');
      m.classList.remove('flex');
    });
    this.applyRoleUI(false);
    App.currentTab = 'pos';
    this.showLoginOverlay();
    App.showToast('Signed out successfully.', 'info');
  },

  /**
   * Show / hide navigation tabs, sales tickers, void controls, and settings based on user permissions
   */
  applyRoleUI(autoRedirect = true) {
    const isAdmin = this.isAdmin();

    // Header user badge
    const badgeName = document.getElementById('header-user-name');
    const badgeRole = document.getElementById('header-user-role');
    const badgeWrap = document.getElementById('header-user-badge');
    if (this.currentUser) {
      badgeWrap?.classList.remove('hidden');
      badgeWrap?.classList.add('flex');
      if (badgeName) badgeName.textContent = this.currentUser.displayName;
      if (badgeRole) {
        badgeRole.textContent = isAdmin ? 'ADMIN' : 'USER';
        badgeRole.className = isAdmin
          ? 'text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40'
          : 'text-[9px] px-1.5 py-0.5 rounded font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40';
      }
    } else {
      badgeWrap?.classList.add('hidden');
      badgeWrap?.classList.remove('flex');
    }

    // Apply per-tab visibility in both Desktop Sidebar and Mobile Bottom Nav
    const tabKeys = ['pos', 'inventory', 'repairs', 'purchases', 'customers', 'reports', 'settings'];
    for (const tabKey of tabKeys) {
      const allowed = this.hasPermission(tabKey);
      document.querySelectorAll(`[data-tab-target="${tabKey}"]`).forEach(btn => {
        if (allowed) {
          btn.classList.remove('hidden');
        } else {
          btn.classList.add('hidden');
        }
      });
    }

    // Today's Sales ticker in header (only users with Sales & Reports permission)
    const todaySalesBox = document.getElementById('header-today-sales-box');
    if (todaySalesBox) {
      if (this.hasPermission('reports')) {
        todaySalesBox.classList.remove('hidden');
      } else {
        todaySalesBox.classList.add('hidden');
      }
    }

    // Previous Bills button on POS page is available to anyone with POS permission
    const prevInvBtn = document.getElementById('pos-prev-invoices-btn');
    if (prevInvBtn) {
      if (this.hasPermission('pos')) {
        prevInvBtn.classList.remove('hidden');
      } else {
        prevInvBtn.classList.add('hidden');
      }
    }

    // Receipt Void button (only users with voidBills permission)
    const receiptVoidBtn = document.getElementById('receipt-void-btn');
    if (receiptVoidBtn && !this.canVoidBills()) {
      receiptVoidBtn.classList.add('hidden');
    }

    // Cloud Sync badge click opens settings only if user has settings permission
    const syncBadge = document.getElementById('cloud-sync-badge');
    if (syncBadge) {
      if (this.hasPermission('settings')) {
        syncBadge.onclick = () => App.switchTab('settings');
        syncBadge.classList.add('cursor-pointer');
        syncBadge.title = 'Open Cloud Sync Settings';
      } else {
        syncBadge.onclick = null;
        syncBadge.classList.remove('cursor-pointer');
        syncBadge.title = 'Cloud Sync Status';
      }
    }

    // If current user lost access to the current tab, redirect to first allowed tab
    if (autoRedirect && this.currentUser && !this.canAccessTab(App.currentTab)) {
      App.switchTab(this.getFirstAllowedTab());
    }
  },

  /**
   * Sync permission checkboxes when Role dropdown changes in Create User form
   */
  onNewUserRoleChange() {
    const role = document.getElementById('new-user-role')?.value === 'admin' ? 'admin' : 'user';
    const defaults = role === 'admin' ? this.ADMIN_PERMISSIONS : this.DEFAULT_USER_PERMISSIONS;
    for (const def of this.PERMISSION_DEFS) {
      const cb = document.getElementById(`new-perm-${def.key}`);
      if (cb) {
        cb.checked = defaults[def.key] === true;
        cb.disabled = role === 'admin';
      }
    }
  },

  readPermissionsFromPrefix(prefix) {
    const perms = {};
    for (const def of this.PERMISSION_DEFS) {
      const cb = document.getElementById(`${prefix}-${def.key}`);
      perms[def.key] = cb ? cb.checked === true : false;
    }
    return perms;
  },

  /**
   * Render Users table in Store Settings
   */
  async renderUsersTable() {
    const tbody = document.getElementById('users-management-table-body');
    if (!tbody || !db.users) return;

    const users = await db.users.toArray();
    if (users.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-500 text-xs">No users found.</td></tr>`;
      return;
    }

    tbody.innerHTML = users.map(u => {
      const isSelf = this.currentUser && this.currentUser.username === u.username;
      const isAdm = u.role === 'admin';
      const isActive = u.active !== false;
      const perms = this.normalizePermissions(u.role, u.permissions);
      const safeName = (u.displayName || u.username).replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeUser = (u.username || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      const permBadges = isAdm
        ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300 border border-amber-800/60 font-semibold">All Access</span>`
        : this.PERMISSION_DEFS
            .filter(d => perms[d.key])
            .map(d => `<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">${d.label}</span>`)
            .join(' ') || `<span class="text-[10px] text-rose-400">No access</span>`;

      return `
        <tr class="border-b border-slate-800 hover:bg-slate-800/40 transition-colors">
          <td class="py-2.5 px-3 text-xs font-semibold text-white">
            ${safeName} ${isSelf ? '<span class="ml-1 text-[9px] text-indigo-400">(You)</span>' : ''}
          </td>
          <td class="py-2.5 px-3 text-xs font-mono text-slate-300">${safeUser}</td>
          <td class="py-2.5 px-3">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
              isAdm
                ? 'bg-amber-950 text-amber-300 border border-amber-700'
                : 'bg-sky-950 text-sky-300 border border-sky-700'
            }">${isAdm ? 'Admin' : 'User'}</span>
          </td>
          <td class="py-2.5 px-3">
            <div class="flex flex-wrap gap-1 max-w-[260px]">${permBadges}</div>
          </td>
          <td class="py-2.5 px-3">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded ${
              isActive
                ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                : 'bg-rose-950 text-rose-400 border border-rose-800'
            }">${isActive ? 'Active' : 'Disabled'}</span>
          </td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
            ${!isAdm ? `
              <button type="button" onclick="AuthModule.openEditPermissionsModal(${u.id})"
                class="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 rounded text-[11px] font-medium"
                title="Edit User Priorities">
                <i class="fa-solid fa-sliders mr-1"></i> Priorities
              </button>
            ` : ''}
            <button type="button" onclick="AuthModule.openResetPasswordModal(${u.id})"
              class="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 rounded text-[11px] font-medium"
              title="Change Password">
              <i class="fa-solid fa-key mr-1"></i> Password
            </button>
            ${!isSelf ? `
              <button type="button" onclick="AuthModule.toggleUserActive(${u.id})"
                class="px-2 py-1 rounded text-[11px] font-medium border ${
                  isActive
                    ? 'bg-amber-950/70 hover:bg-amber-900 text-amber-300 border-amber-800'
                    : 'bg-emerald-950/70 hover:bg-emerald-900 text-emerald-300 border-emerald-800'
                }"
                title="${isActive ? 'Disable User' : 'Enable User'}">
                ${isActive ? 'Disable' : 'Enable'}
              </button>
              <button type="button" onclick="AuthModule.deleteUser(${u.id})"
                class="px-2 py-1 bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-800 rounded text-[11px] font-medium"
                title="Delete User">
                <i class="fa-solid fa-trash-can"></i>
              </button>
            ` : ''}
          </td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Create a new user or admin with selected priorities
   */
  async createUser(e) {
    if (e) e.preventDefault();
    if (!this.hasPermission('settings')) {
      App.showToast('You do not have permission to create users!', 'warning');
      return;
    }

    const displayName = (document.getElementById('new-user-display-name')?.value || '').trim();
    const username = (document.getElementById('new-user-username')?.value || '').trim().toLowerCase().replace(/\s+/g, '');
    const password = document.getElementById('new-user-password')?.value || '';
    const role = document.getElementById('new-user-role')?.value === 'admin' ? 'admin' : 'user';
    const permissions = role === 'admin'
      ? { ...this.ADMIN_PERMISSIONS }
      : this.readPermissionsFromPrefix('new-perm');

    if (!displayName || !username || !password) {
      App.showToast('Display Name, Username, and Password are required!', 'warning');
      return;
    }
    if (password.length < 4) {
      App.showToast('Password must be at least 4 characters.', 'warning');
      return;
    }

    if (role === 'user' && !Object.values(permissions).some(Boolean)) {
      App.showToast('Please select at least one priority for this user.', 'warning');
      return;
    }

    const existing = await db.users.where('username').equals(username).first();
    if (existing) {
      App.showToast(`Username "${username}" already exists!`, 'warning');
      return;
    }

    const nowIso = new Date().toISOString();
    const passwordHash = await hashPassword(password);
    await db.users.add({
      username,
      displayName,
      role,
      permissions,
      passwordHash,
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso
    });

    const form = document.getElementById('create-user-form');
    if (form) form.reset();
    this.onNewUserRoleChange();

    await this.renderUsersTable();
    window.dispatchEvent(new CustomEvent('db-updated'));
    App.showToast(`Created ${role === 'admin' ? 'Admin' : 'User'} "${displayName}" (@${username})!`, 'success');
  },

  /**
   * Edit existing user's priorities (permissions)
   */
  async openEditPermissionsModal(userId) {
    if (!this.hasPermission('settings')) {
      App.showToast('Permission required!', 'warning');
      return;
    }
    const user = await db.users.get(userId);
    if (!user) return;

    this.editingPermissionsUserId = userId;
    const infoEl = document.getElementById('edit-perm-user-info');
    if (infoEl) infoEl.textContent = `${user.displayName || user.username} (@${user.username})`;

    const perms = this.normalizePermissions(user.role, user.permissions);
    for (const def of this.PERMISSION_DEFS) {
      const cb = document.getElementById(`edit-perm-${def.key}`);
      if (cb) cb.checked = perms[def.key] === true;
    }

    App.openModal('modal-edit-user-permissions');
  },

  async confirmEditPermissions(e) {
    if (e) e.preventDefault();
    if (!this.hasPermission('settings') || !this.editingPermissionsUserId) return;

    const permissions = this.readPermissionsFromPrefix('edit-perm');
    if (!Object.values(permissions).some(Boolean)) {
      App.showToast('Select at least one priority.', 'warning');
      return;
    }

    const user = await db.users.get(this.editingPermissionsUserId);
    if (!user) return;

    await db.users.update(this.editingPermissionsUserId, {
      permissions,
      updatedAt: new Date().toISOString()
    });

    // Update live session if editing current user
    if (this.currentUser?.username === user.username) {
      this.currentUser.permissions = permissions;
      sessionStorage.setItem(this.SESSION_KEY, JSON.stringify(this.currentUser));
      this.applyRoleUI();
    }

    this.editingPermissionsUserId = null;
    App.closeModal('modal-edit-user-permissions');
    await this.renderUsersTable();
    window.dispatchEvent(new CustomEvent('db-updated'));
    App.showToast(`Updated priorities for "${user.displayName || user.username}"!`, 'success');
  },

  /**
   * Admin: Reset any user's or admin's password from Store Settings
   */
  async openResetPasswordModal(userId) {
    if (!this.hasPermission('settings')) {
      App.showToast('Only Admin can reset other users\' passwords!', 'warning');
      return;
    }
    const user = await db.users.get(userId);
    if (!user) return;

    this.passwordResetUserId = userId;
    const infoEl = document.getElementById('reset-pw-user-info');
    if (infoEl) infoEl.textContent = `${user.displayName || user.username} (@${user.username})`;

    const input = document.getElementById('reset-pw-new-input');
    if (input) input.value = '';

    App.openModal('modal-reset-password');
    setTimeout(() => input?.focus(), 60);
  },

  async confirmResetPassword(e) {
    if (e) e.preventDefault();
    if (!this.hasPermission('settings') || !this.passwordResetUserId) return;

    const newPw = document.getElementById('reset-pw-new-input')?.value || '';
    if (newPw.length < 4) {
      App.showToast('Password must be at least 4 characters.', 'warning');
      return;
    }

    const passwordHash = await hashPassword(newPw);
    await db.users.update(this.passwordResetUserId, {
      passwordHash,
      updatedAt: new Date().toISOString()
    });

    this.passwordResetUserId = null;
    App.closeModal('modal-reset-password');
    await this.renderUsersTable();
    window.dispatchEvent(new CustomEvent('db-updated'));
    App.showToast('Password updated successfully!', 'success');
  },

  /**
   * Self-service: Change own password (for both Admin & Staff Users from header)
   */
  openMyPasswordModal() {
    if (!this.currentUser) return;
    const infoEl = document.getElementById('my-pw-user-info');
    if (infoEl) infoEl.textContent = `${this.currentUser.displayName} (@${this.currentUser.username})`;
    const cur = document.getElementById('my-pw-current-input');
    const nw = document.getElementById('my-pw-new-input');
    const cf = document.getElementById('my-pw-confirm-input');
    if (cur) cur.value = '';
    if (nw) nw.value = '';
    if (cf) cf.value = '';
    App.openModal('modal-my-password');
    setTimeout(() => cur?.focus(), 60);
  },

  async confirmMyPassword(e) {
    if (e) e.preventDefault();
    if (!this.currentUser) return;

    const currentPw = document.getElementById('my-pw-current-input')?.value || '';
    const newPw = document.getElementById('my-pw-new-input')?.value || '';
    const confirmPw = document.getElementById('my-pw-confirm-input')?.value || '';

    if (newPw.length < 4) {
      App.showToast('New password must be at least 4 characters.', 'warning');
      return;
    }
    if (newPw !== confirmPw) {
      App.showToast('New password and confirm password do not match!', 'warning');
      return;
    }

    const user = await db.users.where('username').equals(this.currentUser.username).first();
    if (!user) return;

    const curHash = await hashPassword(currentPw);
    if (curHash !== user.passwordHash) {
      App.showToast('Current password is incorrect!', 'error');
      return;
    }

    const newHash = await hashPassword(newPw);
    await db.users.update(user.id, { passwordHash: newHash, updatedAt: new Date().toISOString() });
    App.closeModal('modal-my-password');
    window.dispatchEvent(new CustomEvent('db-updated'));
    App.showToast('Your password has been changed!', 'success');
  },

  async toggleUserActive(userId) {
    if (!this.hasPermission('settings')) return;
    const user = await db.users.get(userId);
    if (!user) return;

    if (this.currentUser?.username === user.username) {
      App.showToast('You cannot disable your own active account.', 'warning');
      return;
    }

    const allAdmins = (await db.users.toArray()).filter(u => u.role === 'admin' && u.active !== false);
    if (user.role === 'admin' && user.active !== false && allAdmins.length <= 1) {
      App.showToast('Cannot disable the last active Admin account.', 'warning');
      return;
    }

    const nextActive = user.active === false;
    await db.users.update(userId, { active: nextActive, updatedAt: new Date().toISOString() });
    await this.renderUsersTable();
    window.dispatchEvent(new CustomEvent('db-updated'));
    App.showToast(`User "${user.username}" ${nextActive ? 'enabled' : 'disabled'}.`, 'info');
  },

  async deleteUser(userId) {
    if (!this.hasPermission('settings')) return;
    const user = await db.users.get(userId);
    if (!user) return;

    if (this.currentUser?.username === user.username) {
      App.showToast('You cannot delete your own active account.', 'warning');
      return;
    }

    const allAdmins = (await db.users.toArray()).filter(u => u.role === 'admin' && u.active !== false);
    if (user.role === 'admin' && allAdmins.length <= 1) {
      App.showToast('Cannot delete the last Admin account.', 'warning');
      return;
    }

    if (!confirm(`Delete user "${user.displayName || user.username}" (@${user.username})?`)) return;

    await db.users.delete(userId);
    await this.renderUsersTable();
    window.dispatchEvent(new CustomEvent('db-updated'));
    App.showToast(`Deleted user "${user.username}".`, 'info');
  }
};

window.AuthModule = AuthModule;
