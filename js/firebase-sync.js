/* ==========================================================================
   Dark Apple Negombo POS - Firebase sign-in, startup and connection status
   ========================================================================== */

// A Firebase web config is public by design; access is controlled by firestore.rules
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBO9ONsDS0XJdb6BR6ENybKU_VTeavHtok",
  authDomain: "pos-system-47e0c.firebaseapp.com",
  projectId: "pos-system-47e0c",
  storageBucket: "pos-system-47e0c.firebasestorage.app",
  messagingSenderId: "325117366765",
  appId: "1:325117366765:web:62845720a23dfb316497e4",
  measurementId: "G-3VD00TTJ2E"
};

const FirebaseSyncModule = {
  auth: null,
  currentUser: null,
  refreshTimer: null,

  start() {
    if (typeof firebase === 'undefined') {
      this.showGate('Could not load Firebase. Check your internet connection and reload the page.');
      return;
    }
    firebase.initializeApp(FIREBASE_CONFIG);
    this.auth = firebase.auth();

    // A save that fails must never go unnoticed
    window.addEventListener('unhandledrejection', (e) => {
      App.showToast('Not saved: ' + this.formatFirebaseError(e.reason), 'error');
    });
    window.addEventListener('offline', () => this.updateBadge());
    window.addEventListener('online', () => this.updateBadge());

    this.auth.onAuthStateChanged(async (user) => {
      if (this.currentUser) {
        // Signed out, or switched shop: start again with empty memory
        if (user?.uid !== this.currentUser.uid) window.location.reload();
        return;
      }
      if (!user) {
        this.showGate();
        return;
      }
      this.currentUser = user;
      await this.openShop(user);
    });
  },

  async openShop(user) {
    this.showLoading('Loading shop data from Firebase...');
    const slow = setTimeout(() => this.showLoading('Still waiting for Firebase. Check your internet connection...'), 12000);
    try {
      db.onRemoteChange = () => this.scheduleRefresh();
      db.onListenerError = (err) => {
        console.error('Firestore listener error:', err);
        this.updateBadge('error');
        App.showToast('Live updates stopped: ' + this.formatFirebaseError(err) + ' Please reload the page.', 'error');
      };
      await db.open(firebase.firestore(), user.uid);
      await App.init();
      const emailEl = document.getElementById('firebase-user-email');
      if (emailEl) emailEl.textContent = user.email;
      this.updateBadge();
      document.getElementById('firebase-gate')?.classList.add('hidden');
    } catch (err) {
      console.error('Could not open shop data:', err);
      this.showLoading('Could not load shop data: ' + this.formatFirebaseError(err), true);
    } finally {
      clearTimeout(slow);
    }
  },

  /** Another device changed something */
  scheduleRefresh() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(async () => {
      await App.refreshAllViews();
      window.dispatchEvent(new CustomEvent('db-updated', { detail: { source: 'cloud_pull' } }));
    }, 300);
  },

  showGate(message = '') {
    document.getElementById('firebase-gate')?.classList.remove('hidden');
    document.getElementById('firebase-gate-form')?.classList.remove('hidden');
    document.getElementById('firebase-gate-loading')?.classList.add('hidden');
    this.showGateMessage(message);
  },

  showGateMessage(message, ok = false) {
    const el = document.getElementById('firebase-gate-msg');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('hidden', !message);
    el.classList.toggle('text-rose-300', !ok);
    el.classList.toggle('text-emerald-300', ok);
  },

  showLoading(message, failed = false) {
    document.getElementById('firebase-gate')?.classList.remove('hidden');
    document.getElementById('firebase-gate-form')?.classList.add('hidden');
    document.getElementById('firebase-gate-loading')?.classList.remove('hidden');
    this.showGateMessage('');
    const textEl = document.getElementById('firebase-gate-loading-text');
    if (textEl) textEl.textContent = message;
    document.getElementById('firebase-gate-retry')?.classList.toggle('hidden', !failed);
  },

  readGateForm() {
    return {
      email: document.getElementById('firebase-gate-email')?.value.trim() || '',
      password: document.getElementById('firebase-gate-password')?.value || ''
    };
  },

  async signIn(e) {
    if (e) e.preventDefault();
    if (!this.auth) return;
    const { email, password } = this.readGateForm();
    this.showGateMessage('');
    try {
      await this.auth.signInWithEmailAndPassword(email, password);
    } catch (err) {
      this.showGateMessage(this.formatFirebaseError(err));
    }
  },

  async createAccount() {
    if (!this.auth) return;
    const { email, password } = this.readGateForm();
    if (!email || password.length < 6) {
      this.showGateMessage('Enter an email and a password of at least 6 characters, then press this again.');
      return;
    }
    if (!confirm(`Create a NEW, EMPTY shop for ${email}?\n\nIf your shop already has an account, press Cancel and sign in with that account instead.`)) return;
    try {
      await this.auth.createUserWithEmailAndPassword(email, password);
    } catch (err) {
      this.showGateMessage(this.formatFirebaseError(err));
    }
  },

  async resetPassword() {
    if (!this.auth) return;
    const { email } = this.readGateForm();
    if (!email) {
      this.showGateMessage('Enter the shop email first.');
      return;
    }
    try {
      await this.auth.sendPasswordResetEmail(email);
      this.showGateMessage('If that account exists, a password reset email has been sent.', true);
    } catch (err) {
      this.showGateMessage(this.formatFirebaseError(err));
    }
  },

  async signOut() {
    if (!confirm('Sign this device out of the shop account? You will need the shop email and password to sign in again.')) return;
    sessionStorage.removeItem(AuthModule.SESSION_KEY);
    await this.auth.signOut();
  },

  formatFirebaseError(err) {
    const code = err?.code || '';
    const msg = err?.message || 'Unknown Firebase error';
    if (code === 'auth/operation-not-allowed') return 'Email/Password sign-in is disabled in Firebase Console -> Authentication -> Sign-in method.';
    if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'].includes(code)) return 'Invalid email or password.';
    if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Use Sign In instead.';
    if (code === 'permission-denied') return 'Firebase refused access. Publish the latest firestore.rules file in Firebase Console -> Firestore Database -> Rules.';
    if (code === 'not-found') return 'Firestore database not found. Create it in Firebase Console -> Firestore Database.';
    if (code === 'resource-exhausted') return 'The free Firebase daily limit has been reached.';
    if (code === 'auth/network-request-failed' || code === 'unavailable') return 'Cannot reach Firebase. Check your internet connection.';
    return msg;
  },

  updateBadge(state) {
    const badge = document.getElementById('cloud-sync-badge');
    const textEl = document.getElementById('cloud-sync-text');
    const dotEl = document.getElementById('cloud-sync-dot');
    if (!badge || !textEl || !dotEl) return;

    const ok = state !== 'error' && navigator.onLine;
    textEl.textContent = state === 'error' ? 'Firebase Error' : ok ? 'Firebase Connected' : 'Offline - cannot save';
    badge.className = 'inline-flex items-center gap-1 text-[10px] sm:text-[11px] px-2 sm:px-2.5 py-0.5 rounded-full font-medium border truncate transition-all hover:brightness-110 '
      + (ok ? 'text-emerald-400 bg-emerald-950/70 border-emerald-800/60' : 'text-rose-300 bg-rose-950/80 border-rose-700/70');
    dotEl.className = 'w-1.5 h-1.5 rounded-full shrink-0 ' + (ok ? 'bg-emerald-400' : 'bg-rose-400');
  }
};

window.FirebaseSyncModule = FirebaseSyncModule;

document.addEventListener('DOMContentLoaded', () => FirebaseSyncModule.start());
