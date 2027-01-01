import { createTranslator } from './i18n.js?v=20270101d';
import {
  supabase,
  getLang,
  setLang,
  getSessionUser,
  getSuppliers,
  signIn,
  registerSupplier,
  updateUserProfile,
  signOut,
  requestPasswordReset,
  updatePassword,
  getInvoices,
  createInvoice,
  updateInvoiceStatus,
  getInternalNote,
  saveInternalNote,
  getPaperFileSignedUrl,
  downloadPaperFile,
  getNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  calculateInvoiceTotals,
  formatCurrency,
  formatMultiCurrencyTotals,
  CURRENCIES,
  PPH_OPTIONS
} from './store.js?v=20270101d';

const PRESET_BANKS = ['BCA', 'Bank Mandiri', 'BNI', 'BRI', 'CIMB Niaga', 'Permata Bank', 'OCBC NISP'];

const state = {
  lang: getLang(),
  user: null,
  view: 'invoices', // supplier: 'invoices' | 'submit' | 'profile'; admin: 'invoices' | 'suppliers'
  statusFilter: 'all',
  searchQuery: '',
  invoices: [],
  suppliers: [],
  notifications: [],
  pendingPaperFile: null, // { name, type, file, previewUrl }
  lineItems: [{ desc: '', qty: 1, unit: 'pcs', unitPrice: '' }],
  activeObjectUrls: [],
  realtimeChannel: null
};

let t = createTranslator(state.lang);

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  const live = document.getElementById('live-status');
  if (live) live.textContent = message;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

function formatDateDisplay(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
    return new Intl.DateTimeFormat(state.lang === 'id' ? 'id-ID' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(d);
  } catch {
    return iso;
  }
}

function formatDateTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(state.lang === 'id' ? 'id-ID' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysISO(baseIso, days) {
  const d = new Date((baseIso || todayISO()) + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// Modern Web Guidance: closedby="any" light-dismiss fallback for browsers without native closedBy
function setupDialogFallbacks() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    }
  }

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = document.getElementById(btn.dataset.closeModal);
      if (dlg) dlg.close();
    });
  });

  document.querySelectorAll('dialog').forEach((dlg) => {
    dlg.addEventListener('close', () => {
      dlg.returnValue = '';
    });
  });
}

function applyStaticI18n() {
  document.documentElement.lang = state.lang;
  t = createTranslator(state.lang);
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.lang === state.lang);
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === state.lang));
  });
}

// ==================== AUTH HANDLING ====================
function initAuthHandlers() {
  const tabSignIn = document.getElementById('tab-signin');
  const tabRegister = document.getElementById('tab-register');
  const signInForm = document.getElementById('signin-form');
  const registerForm = document.getElementById('register-form');

  function switchAuthTab(mode) {
    const isSignIn = mode === 'signin';
    tabSignIn.classList.toggle('is-active', isSignIn);
    tabSignIn.setAttribute('aria-selected', String(isSignIn));
    tabRegister.classList.toggle('is-active', !isSignIn);
    tabRegister.setAttribute('aria-selected', String(!isSignIn));
    signInForm.hidden = !isSignIn;
    registerForm.hidden = isSignIn;
  }

  tabSignIn.addEventListener('click', () => switchAuthTab('signin'));
  tabRegister.addEventListener('click', () => switchAuthTab('register'));

  document.querySelectorAll('.toggle-pw-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(isHidden));
      btn.textContent = isHidden ? t('auth.hide') : t('auth.show');
    });
  });

  signInForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('signin-error');
    const infoBox = document.getElementById('signin-info');
    errBox.hidden = true;
    infoBox.hidden = true;
    const emailInput = document.getElementById('signin-email');
    emailInput.value = emailInput.value.trim();
    if (!signInForm.checkValidity()) {
      signInForm.reportValidity();
      return;
    }
    const submitBtn = document.getElementById('signin-submit-btn');
    const origBtnText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = state.lang === 'id' ? 'Memproses...' : 'Signing in...';
    try {
      const email = emailInput.value;
      const password = document.getElementById('signin-password').value;
      const res = await signIn(email, password);
      if (res.error || !res.user) {
        errBox.textContent = res.error === 'Invalid login credentials' ? t('auth.invalidCreds') : (res.error || t('auth.invalidCreds'));
        errBox.hidden = false;
        return;
      }
      await enterApp(res.user);
    } catch (err) {
      errBox.textContent = err?.message || 'Unable to sign in. Please try again.';
      errBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origBtnText;
    }
  });

  const forgotBtn = document.getElementById('forgot-pw-btn');
  if (forgotBtn) {
    forgotBtn.addEventListener('click', async () => {
      const emailInput = document.getElementById('signin-email');
      const errBox = document.getElementById('signin-error');
      const infoBox = document.getElementById('signin-info');
      errBox.hidden = true;
      infoBox.hidden = true;
      const email = emailInput.value.trim();
      if (!email || !emailInput.checkValidity()) {
        errBox.textContent = t('auth.forgotEnterEmail');
        errBox.hidden = false;
        emailInput.focus();
        return;
      }
      forgotBtn.disabled = true;
      try {
        const res = await requestPasswordReset(email);
        if (res.error) {
          errBox.textContent = res.error;
          errBox.hidden = false;
        } else {
          infoBox.textContent = t('auth.forgotSent');
          infoBox.hidden = false;
        }
      } finally {
        forgotBtn.disabled = false;
      }
    });
  }

  const resetForm = document.getElementById('reset-pw-form');
  if (resetForm) {
    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('reset-pw-error');
      errEl.hidden = true;
      const pw1 = document.getElementById('new-password').value;
      const pw2 = document.getElementById('confirm-password').value;
      if (pw1.length < 6) {
        resetForm.reportValidity();
        return;
      }
      if (pw1 !== pw2) {
        errEl.textContent = t('auth.passwordMismatch');
        errEl.hidden = false;
        return;
      }
      const btn = document.getElementById('reset-pw-submit-btn');
      btn.disabled = true;
      try {
        const res = await updatePassword(pw1);
        if (res.error) {
          errEl.textContent = res.error;
          errEl.hidden = false;
          return;
        }
        document.getElementById('reset-pw-modal').close();
        resetForm.reset();
        showToast(t('auth.passwordUpdated'));
        const user = await getSessionUser();
        if (user) await enterApp(user);
      } finally {
        btn.disabled = false;
      }
    });
  }

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('register-error');
    errBox.hidden = true;
    if (!registerForm.checkValidity()) {
      registerForm.reportValidity();
      return;
    }
    const submitBtn = document.getElementById('register-submit-btn');
    submitBtn.disabled = true;
    try {
      const fd = new FormData(registerForm);
      const res = await registerSupplier(Object.fromEntries(fd.entries()));
      if (res.error) {
        errBox.textContent = res.error === 'EMAIL_EXISTS' ? t('auth.emailExists') : res.error;
        errBox.hidden = false;
        return;
      }
      if (res.needsConfirmation) {
        registerForm.reset();
        switchAuthTab('signin');
        const infoBox = document.getElementById('signin-info');
        infoBox.textContent = t('auth.confirmEmailNotice');
        infoBox.hidden = false;
        return;
      }
      showToast(t('auth.accountCreated'));
      await enterApp(res.user);
    } catch (err) {
      errBox.textContent = err?.message || 'Registration failed. Please try again.';
      errBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function subscribeRealtime() {
  try {
    if (state.realtimeChannel) {
      supabase.removeChannel(state.realtimeChannel);
      state.realtimeChannel = null;
    }
    if (!state.user) return;
    state.realtimeChannel = supabase
      .channel('maxport-live-notifs')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        async () => {
          await refreshData();
          updateNotificationBadge();
          if (state.view === 'invoices') renderWorkspace();
        }
      )
      .subscribe();
  } catch {
    // Non-blocking: realtime alerts should never prevent sign-in
  }
}

async function refreshData() {
  if (!state.user) return;
  const tasks = [getInvoices(), getNotificationsForUser()];
  if (state.user.role === 'admin') tasks.push(getSuppliers());
  const [invoices, notifications, suppliers] = await Promise.all(tasks);
  state.invoices = invoices || [];
  state.notifications = notifications || [];
  if (suppliers) state.suppliers = suppliers;
}

async function enterApp(user) {
  state.user = user;
  state.view = 'invoices';
  state.statusFilter = user.role === 'owner' ? 'approved' : 'all';
  state.searchQuery = '';
  document.getElementById('auth-view').hidden = true;
  document.getElementById('app-shell').hidden = false;
  document.getElementById('main-content').innerHTML = `<div class="loading-state">Loading MAXPort™ workspace...</div>`;
  renderSidebar();
  await refreshData();
  subscribeRealtime();
  renderWorkspace();
}

// ==================== SIDEBAR & SHELL ====================
function initShellHandlers() {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');

  const closeSidebar = () => {
    sidebar.classList.remove('is-open');
    backdrop.hidden = true;
  };

  document.getElementById('open-sidebar-btn').addEventListener('click', () => {
    sidebar.classList.add('is-open');
    backdrop.hidden = false;
  });
  document.getElementById('close-sidebar-btn').addEventListener('click', closeSidebar);
  backdrop.addEventListener('click', closeSidebar);

  document.getElementById('signout-btn').addEventListener('click', async () => {
    if (state.realtimeChannel) {
      supabase.removeChannel(state.realtimeChannel);
      state.realtimeChannel = null;
    }
    await signOut();
    state.user = null;
    state.invoices = [];
    state.notifications = [];
    closeSidebar();
    renderApp();
  });

  document.getElementById('topbar-new-invoice-btn').addEventListener('click', () => {
    state.view = 'submit';
    renderWorkspace();
  });

  document.getElementById('notif-bell-btn').addEventListener('click', openNotificationsModal);
  document.getElementById('mark-all-read-btn').addEventListener('click', async () => {
    await markAllNotificationsRead(state.user);
    state.notifications = await getNotificationsForUser();
    updateNotificationBadge();
    renderNotificationsBody();
  });

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.lang;
      setLang(state.lang);
      applyStaticI18n();
      if (state.user) renderWorkspace();
    });
  });
}

function renderSidebar() {
  const user = state.user;
  if (!user) return;
  const isAdmin = user.role === 'admin';
  const isOwner = user.role === 'owner';
  const pendingAdminCount = state.invoices.filter((i) => i.status === 'submitted' || i.status === 'approved_to_pay').length;
  const pendingOwnerCount = state.invoices.filter((i) => i.status === 'approved').length;
  const myInvoicesCount = state.invoices.length;

  document.getElementById('sidebar-role-label').textContent = isAdmin
    ? t('nav.companyAdmin')
    : isOwner
      ? t('nav.ownerPortal')
      : t('nav.supplierPortal');

  const initials = (user.vendorName || 'MX')
    .replace(/^(PT|CV|UD)\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  document.getElementById('sidebar-avatar').textContent = initials;
  document.getElementById('sidebar-user-name').textContent = user.vendorName;
  document.getElementById('sidebar-user-email').textContent = user.email;

  const cta = document.getElementById('topbar-new-invoice-btn');
  cta.hidden = isAdmin || isOwner || state.view === 'submit';

  const navItems = isAdmin
    ? [
        { id: 'invoices', label: t('nav.incomingInvoices'), count: pendingAdminCount || null },
        { id: 'suppliers', label: t('nav.suppliersDir'), count: state.suppliers.length || null }
      ]
    : isOwner
      ? [
          { id: 'invoices', label: t('nav.ownerQueue'), count: pendingOwnerCount || null }
        ]
      : [
          { id: 'invoices', label: t('nav.myInvoices'), count: myInvoicesCount || null },
          { id: 'submit', label: t('nav.submitInvoice'), count: null },
          { id: 'profile', label: t('nav.vendorProfile'), count: null }
        ];

  const nav = document.getElementById('sidebar-nav');
  nav.innerHTML = navItems
    .map(
      (item) => `
      <button type="button" class="nav-item ${state.view === item.id ? 'is-active' : ''}" data-nav="${item.id}" ${state.view === item.id ? 'aria-current="page"' : ''}>
        <span class="nav-item-main">${esc(item.label)}</span>
        ${item.count ? `<span class="nav-count tnum">${item.count}</span>` : ''}
      </button>`
    )
    .join('');

  nav.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.nav;
      document.getElementById('sidebar').classList.remove('is-open');
      document.getElementById('sidebar-backdrop').hidden = true;
      renderWorkspace();
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  });
}

function updateNotificationBadge() {
  if (!state.user) return;
  const unread = state.notifications.filter((n) => !n.read).length;
  const badge = document.getElementById('notif-badge');
  badge.hidden = unread === 0;
  badge.textContent = unread > 9 ? '9+' : String(unread);
}

// ==================== WORKSPACE ROUTER ====================
function renderApp() {
  applyStaticI18n();
  const authView = document.getElementById('auth-view');
  const appShell = document.getElementById('app-shell');

  if (!state.user) {
    authView.hidden = false;
    appShell.hidden = true;
    return;
  }

  authView.hidden = true;
  appShell.hidden = false;
  renderWorkspace();
}

function renderWorkspace() {
  renderSidebar();
  updateNotificationBadge();
  const main = document.getElementById('main-content');
  const titleEl = document.getElementById('page-title');
  const subEl = document.getElementById('page-subtitle');

  if (state.user.role === 'admin') {
    if (state.view === 'suppliers') {
      titleEl.textContent = t('suppliers.pageTitle');
      subEl.textContent = `${t('brand.forClient')} · ${t('suppliers.pageSub')}`;
      renderSuppliersView(main);
    } else {
      titleEl.textContent = t('invoice.pageTitleAdmin');
      subEl.textContent = `${t('brand.forClient')} · ${t('invoice.pageSubAdmin')}`;
      renderInvoicesDashboard(main, 'admin');
    }
  } else if (state.user.role === 'owner') {
    titleEl.textContent = t('invoice.pageTitleOwner');
    subEl.textContent = `${t('brand.forClient')} · ${t('invoice.pageSubOwner')}`;
    renderInvoicesDashboard(main, 'owner');
  } else {
    if (state.view === 'submit') {
      titleEl.textContent = t('invoice.pageTitleSubmit');
      subEl.textContent = `${t('brand.forClient')} · ${t('invoice.pageSubSubmit')}`;
      renderSubmitInvoiceView(main);
    } else if (state.view === 'profile') {
      titleEl.textContent = t('nav.vendorProfile');
      subEl.textContent = state.user.vendorName;
      renderProfileView(main);
    } else {
      titleEl.textContent = t('invoice.pageTitleMine');
      subEl.textContent = `${t('brand.forClient')} · ${t('invoice.pageSubMine')}`;
      renderInvoicesDashboard(main, 'supplier');
    }
  }
}

// ==================== CSV EXPORT (ADMIN) ====================
function exportInvoicesCSV(rows) {
  const headers = [
    'Invoice No', 'Status', 'Invoice Date', 'Due Date', 'Vendor Name', 'Entity Type',
    'Tax ID Type', 'NPWP / NIK', 'PO / Project Ref', 'Currency', 'Subtotal',
    'PPN Rate %', 'PPN Amount', 'No. Faktur Pajak', 'PPh Type', 'PPh Amount',
    'Net Payable', 'Payment Method', 'Bank Name', 'Account No', 'Account Holder', 'Finance Note'
  ];
  const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(csvEsc).join(','),
    ...rows.map((i) =>
      [
        i.invoiceNo, i.status, i.invoiceDate, i.dueDate, i.vendorName, i.entityType,
        i.taxIdType, i.taxId, i.poRef, i.currency, i.subtotal,
        i.ppnRate, i.ppnAmount, i.fakturPajak, i.pphType, i.pphAmount,
        i.netPayable, i.paymentMethod, i.bankName, i.accountNo, i.accountHolder, i.reviewNote
      ]
        .map(csvEsc)
        .join(',')
    )
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MAXPort-Amber-Lombok-Invoices-${todayISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ==================== INVOICES DASHBOARD (SUPPLIER, ADMIN & OWNER) ====================
function renderInvoicesDashboard(container, role) {
  const isAdmin = role === 'admin';
  const isOwner = role === 'owner';
  const scoped = isOwner
    ? state.invoices.filter((i) => i.status === 'approved' || i.status === 'approved_to_pay')
    : state.invoices;

  if (isOwner && state.statusFilter !== 'approved' && state.statusFilter !== 'approved_to_pay') {
    state.statusFilter = 'approved';
  }

  const filtered = scoped.filter((inv) => {
    const matchStatus = state.statusFilter === 'all' || inv.status === state.statusFilter;
    const q = state.searchQuery.trim().toLowerCase();
    const matchQuery = !q ||
      inv.invoiceNo.toLowerCase().includes(q) ||
      inv.vendorName.toLowerCase().includes(q) ||
      inv.taxId.toLowerCase().includes(q) ||
      (inv.poRef || '').toLowerCase().includes(q);
    return matchStatus && matchQuery;
  });

  const pending = state.invoices.filter((i) => i.status === 'submitted');
  const approved = state.invoices.filter((i) => i.status === 'approved');
  const approvedToPay = state.invoices.filter((i) => i.status === 'approved_to_pay');
  const paid = state.invoices.filter((i) => i.status === 'paid');
  const outstandingList = [...pending, ...approved, ...approvedToPay];

  const statuses = isOwner
    ? ['approved', 'approved_to_pay']
    : ['all', 'submitted', 'approved', 'approved_to_pay', 'paid', 'rejected'];

  const kpiHtml = isOwner
    ? `
      <section class="kpi-grid is-owner-grid" aria-label="Summary metrics">
        <div class="kpi-card is-accent">
          <span class="kpi-label">${esc(t('kpi.ownerPending'))}</span>
          <span class="kpi-value tnum">${approved.length}</span>
          <span class="kpi-meta tnum">${esc(formatMultiCurrencyTotals(approved))}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${esc(t('kpi.ownerReadyToPay'))}</span>
          <span class="kpi-value tnum">${approvedToPay.length}</span>
          <span class="kpi-meta tnum">${esc(formatMultiCurrencyTotals(approvedToPay))}</span>
        </div>
      </section>`
    : `
      <section class="kpi-grid" aria-label="Summary metrics">
        <div class="kpi-card is-accent">
          <span class="kpi-label">${esc(t('kpi.pendingReview'))}</span>
          <span class="kpi-value tnum">${pending.length}</span>
          <span class="kpi-meta tnum">${esc(formatMultiCurrencyTotals(pending))}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${esc(t('kpi.approvedUnpaid'))}</span>
          <span class="kpi-value tnum">${approved.length + approvedToPay.length}</span>
          <span class="kpi-meta tnum">${esc(formatMultiCurrencyTotals([...approved, ...approvedToPay]))}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${esc(t('kpi.paidSettled'))}</span>
          <span class="kpi-value tnum">${paid.length}</span>
          <span class="kpi-meta tnum">${esc(formatMultiCurrencyTotals(paid))}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${esc(t('kpi.outstanding'))}</span>
          <span class="kpi-value tnum" style="font-size:1.25rem;">${esc(formatMultiCurrencyTotals(outstandingList))}</span>
          <span class="kpi-meta">${scoped.length} ${esc(t('kpi.totalInvoices').toLowerCase())}</span>
        </div>
      </section>`;

  container.innerHTML = `
    ${kpiHtml}

    <section class="panel">
      <div class="panel-header">
        <div class="filter-pills" role="group" aria-label="Filter by status">
          ${statuses
            .map(
              (st) => `
              <button type="button" class="filter-pill ${state.statusFilter === st ? 'is-active' : ''}" data-status-filter="${st}">
                ${esc(st === 'all' ? t('invoice.allStatuses') : t('status.' + st))}
              </button>`
            )
            .join('')}
        </div>
        <search class="filter-bar">
          <input type="search" id="invoice-search" class="search-input" value="${esc(state.searchQuery)}" placeholder="${esc(t('invoice.searchPlaceholder'))}" aria-label="${esc(t('invoice.searchPlaceholder'))}">
          ${isAdmin && filtered.length > 0 ? `<button type="button" id="export-csv-btn" class="btn btn-secondary btn-sm">${esc(t('invoice.exportCsv'))}</button>` : ''}
          ${!isAdmin && !isOwner ? `<button type="button" id="dash-new-inv-btn" class="btn btn-primary btn-sm">+ ${esc(t('nav.submitInvoice'))}</button>` : ''}
        </search>
      </div>

      ${
        filtered.length === 0
          ? `<div class="empty-state">${esc(t('invoice.noInvoices'))}</div>`
          : `
        <div class="table-wrapper" tabindex="0" role="region" aria-label="Invoices table">
          <table class="data-table">
            <thead>
              <tr>
                <th>${esc(t('invoice.colInvoice'))}</th>
                <th>${esc(t('invoice.colVendor'))}</th>
                <th>${esc(t('invoice.colDates'))}</th>
                <th class="text-right">${esc(t('invoice.colAmount'))}</th>
                <th>${esc(t('invoice.colStatus'))}</th>
                <th class="text-right">${esc(t('invoice.colAction'))}</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (inv) => `
                <tr>
                  <th scope="row">
                    <span class="cell-primary tnum">${esc(inv.invoiceNo)}</span>
                    <span class="cell-sub">${esc(inv.poRef || inv.paymentMethod)}</span>
                  </th>
                  <td data-label="${esc(t('invoice.colVendor'))}">
                    <span class="cell-primary">${esc(inv.vendorName)}</span>
                    <span class="cell-sub tnum">${esc(inv.taxIdType)}: ${esc(inv.taxId)}</span>
                  </td>
                  <td data-label="${esc(t('invoice.colDates'))}">
                    <span class="cell-primary tnum">${esc(formatDateDisplay(inv.invoiceDate))}</span>
                    <span class="cell-sub tnum">Due: ${esc(formatDateDisplay(inv.dueDate))}</span>
                  </td>
                  <td class="text-right" data-label="${esc(t('invoice.colAmount'))}">
                    <span class="cell-primary tnum">${esc(formatCurrency(inv.netPayable, inv.currency || 'IDR'))}</span>
                    <span class="cell-sub tnum">${esc(inv.currency || 'IDR')} · PPN ${inv.ppnRate}%${inv.pphAmount > 0 ? ' · PPh -' + formatCurrency(inv.pphAmount, inv.currency || 'IDR') : ''}</span>
                  </td>
                  <td data-label="${esc(t('invoice.colStatus'))}">
                    <span class="status-pill status-${esc(inv.status)}">${esc(t('status.' + inv.status))}</span>
                  </td>
                  <td class="text-right" data-label="${esc(t('invoice.colAction'))}">
                    <div class="action-btn-group">
                      ${(isAdmin || isOwner) && inv.paperFilePath ? `<button type="button" class="btn btn-ghost btn-sm download-inv-btn" data-inv-id="${esc(inv.id)}">${esc(t('invoice.downloadShort'))}</button>` : ''}
                      <button type="button" class="btn btn-secondary btn-sm inspect-inv-btn" data-inv-id="${esc(inv.id)}">${esc(t('invoice.inspect'))}</button>
                    </div>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
      }
    </section>
  `;

  container.querySelectorAll('[data-status-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.statusFilter;
      renderInvoicesDashboard(container, role);
    });
  });

  const searchInput = document.getElementById('invoice-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderInvoicesDashboard(container, role);
      const nextInput = document.getElementById('invoice-search');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
      }
    });
  }

  const exportBtn = document.getElementById('export-csv-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => exportInvoicesCSV(filtered));
  }

  const dashNewBtn = document.getElementById('dash-new-inv-btn');
  if (dashNewBtn) {
    dashNewBtn.addEventListener('click', () => {
      state.view = 'submit';
      renderWorkspace();
    });
  }

  container.querySelectorAll('.inspect-inv-btn').forEach((btn) => {
    btn.addEventListener('click', () => openInvoiceModal(btn.dataset.invId));
  });

  container.querySelectorAll('.download-inv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inv = state.invoices.find((i) => i.id === btn.dataset.invId);
      if (inv) handleDownloadOriginal(inv, btn);
    });
  });
}

// ==================== SUPPLIER SUBMIT INVOICE FORM ====================
function renderSubmitInvoiceView(container) {
  const u = state.user;
  const invDateDefault = todayISO();
  const dueDateDefault = addDaysISO(invDateDefault, 30);
  const isCustomBank = Boolean(u.bankName && !PRESET_BANKS.includes(u.bankName));
  state.pendingPaperFile = null;
  state.lineItems = [{ desc: '', qty: 1, unit: 'pcs', unitPrice: '' }];

  container.innerHTML = `
    <form id="submit-invoice-form" class="submit-layout" method="post" novalidate>
      <div>
        <div id="submit-form-error" class="form-alert is-error" hidden role="alert"></div>

        <!-- 1. Vendor & Tax Identity -->
        <fieldset class="form-section">
          <legend>${esc(t('invoice.secVendor'))}</legend>
          <div class="form-row-2">
            <div class="field">
              <label for="inv-entity-type">${esc(t('vendor.entityType'))} <span class="req">*</span></label>
              <select id="inv-entity-type" name="entityType" required>
                ${['PT', 'CV', 'UD', 'Perorangan']
                  .map((v) => `<option value="${v}" ${u.entityType === v ? 'selected' : ''}>${v}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label for="inv-vendor-name">${esc(t('vendor.legalName'))} <span class="req">*</span></label>
              <input type="text" id="inv-vendor-name" name="vendorName" value="${esc(u.vendorName)}" required>
            </div>
          </div>

          <div class="form-row-2">
            <div class="field">
              <label>${esc(t('vendor.taxIdType'))} <span class="req">*</span></label>
              <div class="radio-card-group">
                <label class="radio-card">
                  <input type="radio" name="taxIdType" value="NPWP" ${u.taxIdType !== 'NIK' ? 'checked' : ''}>
                  <span>NPWP (16-digit)</span>
                </label>
                <label class="radio-card">
                  <input type="radio" name="taxIdType" value="NIK" ${u.taxIdType === 'NIK' ? 'checked' : ''}>
                  <span>NIK / KTP</span>
                </label>
              </div>
            </div>
            <div class="field">
              <label for="inv-tax-id">${esc(t('vendor.taxIdNumber'))} <span class="req">*</span></label>
              <input type="text" id="inv-tax-id" name="taxId" inputmode="numeric" autocorrect="off" spellcheck="false" value="${esc(u.taxId)}" required minlength="15" maxlength="20" aria-describedby="tax-id-hint">
              <span id="tax-id-hint" class="field-hint">${esc(t('vendor.taxIdHint'))}</span>
            </div>
          </div>

          <div class="form-row-2">
            <div class="field">
              <label for="inv-pic">${esc(t('vendor.picName'))} <span class="req">*</span></label>
              <input type="text" id="inv-pic" name="picName" value="${esc(u.picName)}" required>
            </div>
            <div class="field">
              <label for="inv-phone">${esc(t('vendor.phone'))} <span class="req">*</span></label>
              <input type="tel" id="inv-phone" name="phone" value="${esc(u.phone)}" required>
            </div>
          </div>
        </fieldset>

        <!-- 2. Invoice Metadata & Dates -->
        <fieldset class="form-section">
          <legend>${esc(t('invoice.secMeta'))}</legend>
          <div class="form-row-3">
            <div class="field">
              <label for="inv-no">${esc(t('invoice.invoiceNo'))} <span class="req">*</span></label>
              <input type="text" id="inv-no" name="invoiceNo" autocorrect="off" spellcheck="false" required placeholder="INV/2026/12-001">
            </div>
            <div class="field">
              <label for="inv-currency">${esc(t('invoice.currency'))} <span class="req">*</span></label>
              <select id="inv-currency" name="currency" required>
                ${CURRENCIES.map((c) => `<option value="${c.code}">${esc(c.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="inv-po">${esc(t('invoice.poRef'))}</label>
              <input type="text" id="inv-po" name="poRef" autocorrect="off" spellcheck="false" placeholder="PO-2026-088">
            </div>
          </div>
          <div class="form-row-2">
            <div class="field">
              <label for="inv-date">${esc(t('invoice.invoiceDate'))} <span class="req">*</span></label>
              <input type="date" id="inv-date" name="invoiceDate" value="${invDateDefault}" required>
            </div>
            <div class="field">
              <label for="inv-due-date">${esc(t('invoice.dueDate'))} <span class="req">*</span></label>
              <input type="date" id="inv-due-date" name="dueDate" value="${dueDateDefault}" required>
              <div class="due-preset-row">
                <button type="button" class="preset-chip" data-due-days="14">Net 14</button>
                <button type="button" class="preset-chip" data-due-days="30">Net 30</button>
                <button type="button" class="preset-chip" data-due-days="45">Net 45</button>
              </div>
            </div>
          </div>
        </fieldset>

        <!-- 3. Line Items -->
        <fieldset class="form-section">
          <legend>${esc(t('invoice.secItems'))}</legend>
          <div id="line-items-container" class="line-items-wrap"></div>
          <div style="margin-top:0.85rem;">
            <button type="button" id="add-line-item-btn" class="btn btn-secondary btn-sm">${esc(t('invoice.addItem'))}</button>
          </div>
        </fieldset>

        <!-- 4. Indonesian Taxes -->
        <fieldset class="form-section">
          <legend>${esc(t('invoice.secTax'))}</legend>
          <div class="form-row-2">
            <div class="field">
              <label>${esc(t('invoice.ppnRate'))}</label>
              <div class="radio-card-group">
                <label class="radio-card"><input type="radio" name="ppnRate" value="0"><span>0% (Non-PKP)</span></label>
                <label class="radio-card"><input type="radio" name="ppnRate" value="11" checked><span>PPN 11%</span></label>
                <label class="radio-card"><input type="radio" name="ppnRate" value="12"><span>PPN 12%</span></label>
              </div>
            </div>
            <div class="field">
              <label for="inv-faktur">${esc(t('invoice.fakturPajak'))}</label>
              <input type="text" id="inv-faktur" name="fakturPajak" autocorrect="off" spellcheck="false" placeholder="010.008-26.00000001">
            </div>
          </div>
          <div class="field" style="margin-bottom:0;">
            <label for="inv-pph">${esc(t('invoice.pphType'))}</label>
            <select id="inv-pph" name="pphType">
              ${PPH_OPTIONS.map((opt) => `<option value="${opt.id}">${esc(state.lang === 'id' ? opt.labelId : opt.labelEn)}</option>`).join('')}
            </select>
          </div>
        </fieldset>

        <!-- 5. Payment Method & Bank Details -->
        <fieldset class="form-section">
          <legend>${esc(t('invoice.secPayment'))}</legend>
          <div class="field">
            <label>${esc(t('invoice.paymentMethod'))} <span class="req">*</span></label>
            <div class="radio-card-group">
              <label class="radio-card"><input type="radio" name="paymentMethod" value="Bank Transfer" checked><span>${esc(t('invoice.pmBank'))}</span></label>
              <label class="radio-card"><input type="radio" name="paymentMethod" value="Virtual Account"><span>${esc(t('invoice.pmVA'))}</span></label>
            </div>
          </div>
          <div class="form-row-3">
            <div class="field">
              <label for="inv-bank">${esc(t('vendor.bankName'))} <span class="req">*</span></label>
              <select id="inv-bank" name="bankName" required>
                ${PRESET_BANKS.map((b) => `<option value="${b}" ${!isCustomBank && u.bankName === b ? 'selected' : ''}>${b}</option>`).join('')}
                <option value="Other" ${isCustomBank ? 'selected' : ''}>${esc(t('vendor.bankOtherOption'))}</option>
              </select>
            </div>
            <div class="field">
              <label for="inv-acc-no">${esc(t('vendor.accountNo'))} <span class="req">*</span></label>
              <input type="text" id="inv-acc-no" name="accountNo" inputmode="numeric" value="${esc(u.accountNo)}" required placeholder="772-048-9912">
            </div>
            <div class="field">
              <label for="inv-acc-holder">${esc(t('vendor.accountHolder'))} <span class="req">*</span></label>
              <input type="text" id="inv-acc-holder" name="accountHolder" value="${esc(u.accountHolder || u.vendorName)}" required>
            </div>
          </div>
          <div id="inv-bank-other-wrap" class="field" ${isCustomBank ? '' : 'hidden'}>
            <label for="inv-bank-other">${esc(t('vendor.bankOtherLabel'))} <span class="req">*</span></label>
            <input type="text" id="inv-bank-other" name="bankNameOther" value="${esc(isCustomBank ? u.bankName : '')}" placeholder="${esc(t('vendor.bankOtherPlaceholder'))}" ${isCustomBank ? 'required' : 'disabled'}>
          </div>
          <div class="field" style="margin-bottom:0;">
            <label for="inv-notes">${esc(t('invoice.notes'))}</label>
            <textarea id="inv-notes" name="notes" rows="2"></textarea>
          </div>
        </fieldset>

        <!-- 6. Original Paper Invoice Upload -->
        <fieldset class="form-section">
          <legend>${esc(t('invoice.secPaper'))}</legend>
          <div id="paper-upload-zone" class="upload-zone">
            <p style="margin:0; font-weight:600; color:var(--navy);">${esc(t('invoice.paperDesc'))}</p>
            <input type="file" id="paper-file-input" class="visually-hidden" accept=".pdf,image/png,image/jpeg,image/webp">
            <div class="upload-zone-actions">
              <label for="paper-file-input" class="btn btn-navy">${esc(t('invoice.chooseFile'))}</label>
            </div>
            <div id="paper-preview-slot"></div>
          </div>
        </fieldset>
      </div>

      <!-- Sticky Reconciliation Summary -->
      <aside class="summary-sticky" aria-label="Invoice calculation summary">
        <p class="client-dedication" style="margin:0 0 0.45rem;">${esc(t('brand.forClient'))}</p>
        <h2>${esc(t('invoice.summaryTitle'))}</h2>
        <div class="calc-rows">
          <div class="calc-row">
            <span>${esc(t('invoice.subtotal'))}</span>
            <strong id="sum-subtotal" class="tnum">Rp 0</strong>
          </div>
          <div class="calc-row">
            <span id="sum-ppn-label">${esc(t('invoice.ppnLabel'))} (11%)</span>
            <strong id="sum-ppn" class="tnum">Rp 0</strong>
          </div>
          <div class="calc-row is-deduction">
            <span id="sum-pph-label">${esc(t('invoice.pphLabel'))}</span>
            <strong id="sum-pph" class="tnum">- Rp 0</strong>
          </div>
        </div>
        <div class="calc-total">
          <span id="sum-net-label">${esc(t('invoice.netPayable'))} (IDR)</span>
          <span id="sum-net" class="calc-total-amount tnum">Rp 0</span>
        </div>
        <button type="submit" id="submit-invoice-btn" class="btn btn-primary btn-full">${esc(t('invoice.submitBtn'))}</button>
      </aside>
    </form>
  `;

  renderLineItems();
  recalculateSummary();

  container.querySelectorAll('[data-due-days]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const base = document.getElementById('inv-date').value || todayISO();
      document.getElementById('inv-due-date').value = addDaysISO(base, Number(btn.dataset.dueDays));
    });
  });

  document.getElementById('add-line-item-btn').addEventListener('click', () => {
    state.lineItems.push({ desc: '', qty: 1, unit: 'pcs', unitPrice: '' });
    renderLineItems();
  });

  container.querySelectorAll('input[name="ppnRate"], #inv-pph').forEach((el) => {
    el.addEventListener('change', recalculateSummary);
  });

  document.getElementById('inv-currency').addEventListener('change', () => {
    renderLineItems();
    recalculateSummary();
  });

  const bankSelect = document.getElementById('inv-bank');
  const bankOtherWrap = document.getElementById('inv-bank-other-wrap');
  const bankOtherInput = document.getElementById('inv-bank-other');
  bankSelect.addEventListener('change', () => {
    const isOther = bankSelect.value === 'Other';
    bankOtherWrap.hidden = !isOther;
    bankOtherInput.disabled = !isOther;
    bankOtherInput.required = isOther;
    if (isOther) {
      bankOtherInput.focus();
    } else {
      bankOtherInput.value = '';
    }
  });

  const fileInput = document.getElementById('paper-file-input');
  const uploadZone = document.getElementById('paper-upload-zone');

  const handleSelectedFile = (file) => {
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    state.activeObjectUrls.push(previewUrl);
    state.pendingPaperFile = {
      name: file.name,
      type: file.type || 'application/pdf',
      file,
      previewUrl
    };
    renderPaperPreview();
  };

  fileInput.addEventListener('change', (e) => handleSelectedFile(e.target.files?.[0]));

  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('is-dragover');
  });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('is-dragover'));
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('is-dragover');
    handleSelectedFile(e.dataTransfer.files?.[0]);
  });

  const form = document.getElementById('submit-invoice-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('submit-form-error');
    errBox.hidden = true;

    if (!form.checkValidity()) {
      form.reportValidity();
      const firstInvalid = form.querySelector(':invalid');
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    if (!state.pendingPaperFile?.file) {
      errBox.textContent = t('invoice.paperRequired');
      errBox.hidden = false;
      uploadZone.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const submitBtn = document.getElementById('submit-invoice-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = t('invoice.submittingBtn');

    try {
      const fd = new FormData(form);
      const resolvedBankName = fd.get('bankName') === 'Other'
        ? String(fd.get('bankNameOther') || '').trim()
        : fd.get('bankName');
      const cleanItems = state.lineItems
        .filter((it) => it.desc.trim())
        .map((it) => ({
          desc: it.desc.trim(),
          qty: Number(it.qty) || 1,
          unit: it.unit.trim() || 'pcs',
          unitPrice: Number(it.unitPrice) || 0
        }));

      await createInvoice(
        {
          supplierId: u.id,
          entityType: fd.get('entityType'),
          vendorName: fd.get('vendorName'),
          taxIdType: fd.get('taxIdType'),
          taxId: fd.get('taxId'),
          picName: fd.get('picName'),
          phone: fd.get('phone'),
          address: u.address || '',
          invoiceNo: fd.get('invoiceNo'),
          currency: fd.get('currency') || 'IDR',
          poRef: fd.get('poRef'),
          invoiceDate: fd.get('invoiceDate'),
          dueDate: fd.get('dueDate'),
          items: cleanItems,
          ppnRate: Number(fd.get('ppnRate')),
          fakturPajak: fd.get('fakturPajak'),
          pphType: fd.get('pphType'),
          paymentMethod: fd.get('paymentMethod'),
          bankName: resolvedBankName,
          accountNo: fd.get('accountNo'),
          accountHolder: fd.get('accountHolder'),
          notes: fd.get('notes')
        },
        state.pendingPaperFile.file
      );

      await refreshData();
      showToast(t('invoice.submittedToast'));
      state.view = 'invoices';
      renderWorkspace();
    } catch (err) {
      errBox.textContent = err?.code === 'DUPLICATE_INVOICE' ? t('invoice.duplicateInvoice') : (err?.message || 'Submission failed.');
      errBox.hidden = false;
      errBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      submitBtn.disabled = false;
      submitBtn.textContent = t('invoice.submitBtn');
    }
  });
}

function getSelectedCurrency() {
  return document.getElementById('inv-currency')?.value || 'IDR';
}

function renderLineItems() {
  const wrap = document.getElementById('line-items-container');
  if (!wrap) return;
  const cur = getSelectedCurrency();
  const curMeta = CURRENCIES.find((c) => c.code === cur) || CURRENCIES[0];
  const pricePlaceholder = curMeta.decimals === 0 ? '5000000' : '1500.00';

  wrap.innerHTML = state.lineItems
    .map((item, idx) => {
      const rowTotal = (Number(item.qty) || 0) * (Number(item.unitPrice) || 0);
      return `
      <div class="line-item-row" data-row-idx="${idx}">
        <div class="field">
          <label for="li-desc-${idx}">${esc(t('invoice.itemDesc'))} <span class="req">*</span></label>
          <input type="text" id="li-desc-${idx}" data-field="desc" value="${esc(item.desc)}" required placeholder="e.g. Monthly maintenance / hospitality supply">
        </div>
        <div class="field">
          <label for="li-qty-${idx}">${esc(t('invoice.qty'))}</label>
          <input type="number" id="li-qty-${idx}" data-field="qty" min="0.01" step="any" value="${esc(item.qty)}" required>
        </div>
        <div class="field">
          <label for="li-unit-${idx}">${esc(t('invoice.unit'))}</label>
          <input type="text" id="li-unit-${idx}" data-field="unit" value="${esc(item.unit)}" placeholder="pcs">
        </div>
        <div class="field">
          <label for="li-price-${idx}">${esc(t('invoice.unitPrice'))} (${esc(cur)}) <span class="req">*</span></label>
          <input type="number" id="li-price-${idx}" data-field="unitPrice" min="0.01" step="any" value="${esc(item.unitPrice)}" required placeholder="${pricePlaceholder}">
        </div>
        <div class="line-item-total tnum" id="li-total-${idx}">${esc(formatCurrency(rowTotal, cur))}</div>
        <button type="button" class="icon-btn remove-li-btn" data-remove-idx="${idx}" aria-label="Remove item" ${state.lineItems.length === 1 ? 'disabled style="opacity:0.35;cursor:not-allowed;"' : ''}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>`;
    })
    .join('');

  wrap.querySelectorAll('.line-item-row').forEach((row) => {
    const idx = Number(row.dataset.rowIdx);
    row.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('input', () => {
        state.lineItems[idx][inp.dataset.field] = inp.value;
        const rowTotal = (Number(state.lineItems[idx].qty) || 0) * (Number(state.lineItems[idx].unitPrice) || 0);
        const totalEl = document.getElementById(`li-total-${idx}`);
        if (totalEl) totalEl.textContent = formatCurrency(rowTotal, getSelectedCurrency());
        recalculateSummary();
      });
    });
  });

  wrap.querySelectorAll('.remove-li-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.lineItems.length <= 1) return;
      state.lineItems.splice(Number(btn.dataset.removeIdx), 1);
      renderLineItems();
      recalculateSummary();
    });
  });
}

function getCurrentFormTotals() {
  const ppnRate = Number(document.querySelector('input[name="ppnRate"]:checked')?.value || 0);
  const pphType = document.getElementById('inv-pph')?.value || 'none';
  return calculateInvoiceTotals(state.lineItems, ppnRate, pphType, getSelectedCurrency());
}

function recalculateSummary() {
  const cur = getSelectedCurrency();
  const totals = getCurrentFormTotals();
  const subEl = document.getElementById('sum-subtotal');
  if (!subEl) return;
  subEl.textContent = formatCurrency(totals.subtotal, cur);
  document.getElementById('sum-ppn-label').textContent = `${t('invoice.ppnLabel')} (${totals.ppnRate}%)`;
  document.getElementById('sum-ppn').textContent = formatCurrency(totals.ppnAmount, cur);
  document.getElementById('sum-pph').textContent = `- ${formatCurrency(totals.pphAmount, cur)}`;
  document.getElementById('sum-net-label').textContent = `${t('invoice.netPayable')} (${cur})`;
  document.getElementById('sum-net').textContent = formatCurrency(totals.netPayable, cur);
}

function renderPaperPreview() {
  const slot = document.getElementById('paper-preview-slot');
  if (!slot) return;
  const f = state.pendingPaperFile;
  if (!f) {
    slot.innerHTML = '';
    return;
  }
  const isPdf = f.type === 'application/pdf';
  slot.innerHTML = `
    <div class="upload-preview-card">
      <div class="upload-preview-bar">
        <strong>${esc(f.name)}</strong>
        <button type="button" id="remove-paper-btn" class="text-btn">${esc(t('invoice.removeFile'))}</button>
      </div>
      ${
        isPdf
          ? `<iframe src="${f.previewUrl}" class="upload-preview-frame" title="Uploaded PDF invoice preview"></iframe>`
          : `<img src="${f.previewUrl}" class="upload-preview-frame" alt="Uploaded original paper invoice preview">`
      }
    </div>
  `;
  document.getElementById('remove-paper-btn').addEventListener('click', () => {
    state.pendingPaperFile = null;
    const inp = document.getElementById('paper-file-input');
    if (inp) inp.value = '';
    renderPaperPreview();
  });
}

// ==================== SUPPLIER PROFILE VIEW ====================
function renderProfileView(container) {
  const u = state.user;
  container.innerHTML = `
    <form id="profile-form" style="max-width:760px;" method="post">
      <fieldset class="form-section">
        <legend>${esc(t('invoice.secVendor'))}</legend>
        <div class="form-row-2">
          <div class="field">
            <label for="prof-entity">${esc(t('vendor.entityType'))}</label>
            <select id="prof-entity" name="entityType">
              ${['PT', 'CV', 'UD', 'Perorangan'].map((v) => `<option value="${v}" ${u.entityType === v ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="prof-name">${esc(t('vendor.legalName'))}</label>
            <input type="text" id="prof-name" name="vendorName" value="${esc(u.vendorName)}" required>
          </div>
        </div>
        <div class="form-row-2">
          <div class="field">
            <label for="prof-tax-type">${esc(t('vendor.taxIdType'))}</label>
            <select id="prof-tax-type" name="taxIdType">
              <option value="NPWP" ${u.taxIdType === 'NPWP' ? 'selected' : ''}>NPWP (16-digit)</option>
              <option value="NIK" ${u.taxIdType === 'NIK' ? 'selected' : ''}>NIK / KTP (16-digit)</option>
            </select>
          </div>
          <div class="field">
            <label for="prof-tax-id">${esc(t('vendor.taxIdNumber'))}</label>
            <input type="text" id="prof-tax-id" name="taxId" value="${esc(u.taxId)}" required>
          </div>
        </div>
        <div class="form-row-2">
          <div class="field">
            <label for="prof-pic">${esc(t('vendor.picName'))}</label>
            <input type="text" id="prof-pic" name="picName" value="${esc(u.picName)}" required>
          </div>
          <div class="field">
            <label for="prof-phone">${esc(t('vendor.phone'))}</label>
            <input type="tel" id="prof-phone" name="phone" value="${esc(u.phone)}" required>
          </div>
        </div>
        <div class="field">
          <label for="prof-addr">${esc(t('vendor.address'))}</label>
          <textarea id="prof-addr" name="address" rows="2">${esc(u.address || '')}</textarea>
        </div>
      </fieldset>

      <fieldset class="form-section">
        <legend>${esc(t('invoice.secPayment'))}</legend>
        <div class="form-row-3">
          <div class="field">
            <label for="prof-bank">${esc(t('vendor.bankName'))}</label>
            <input type="text" id="prof-bank" name="bankName" value="${esc(u.bankName || '')}">
          </div>
          <div class="field">
            <label for="prof-acc">${esc(t('vendor.accountNo'))}</label>
            <input type="text" id="prof-acc" name="accountNo" value="${esc(u.accountNo || '')}">
          </div>
          <div class="field">
            <label for="prof-holder">${esc(t('vendor.accountHolder'))}</label>
            <input type="text" id="prof-holder" name="accountHolder" value="${esc(u.accountHolder || '')}">
          </div>
        </div>
      </fieldset>

      <button type="submit" class="btn btn-primary">${esc(t('vendor.saveProfile'))}</button>
    </form>
  `;

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.user = await updateUserProfile(u.id, Object.fromEntries(fd.entries()));
    renderSidebar();
    showToast(t('vendor.profileSaved'));
  });
}

// ==================== ADMIN SUPPLIERS DIRECTORY ====================
function renderSuppliersView(container) {
  const suppliers = state.suppliers;
  const invoices = state.invoices;

  if (suppliers.length === 0) {
    container.innerHTML = `<section class="panel"><div class="empty-state">No suppliers registered yet.</div></section>`;
    return;
  }

  container.innerHTML = `
    <section class="panel">
      <div class="table-wrapper" tabindex="0" role="region" aria-label="Registered suppliers">
        <table class="data-table">
          <thead>
            <tr>
              <th>${esc(t('suppliers.colVendor'))}</th>
              <th>${esc(t('suppliers.colTaxId'))}</th>
              <th>${esc(t('suppliers.colContact'))}</th>
              <th>${esc(t('suppliers.colBank'))}</th>
              <th class="text-right">${esc(t('suppliers.colVolume'))}</th>
            </tr>
          </thead>
          <tbody>
            ${suppliers
              .map((s) => {
                const invs = invoices.filter((i) => i.supplierId === s.id);
                return `
                <tr>
                  <th scope="row">
                    <span class="cell-primary">${esc(s.vendorName)}</span>
                    <span class="cell-sub">${esc(s.entityType)} · ${esc(s.email)}</span>
                  </th>
                  <td data-label="${esc(t('suppliers.colTaxId'))}">
                    <span class="cell-primary tnum">${esc(s.taxId || '—')}</span>
                    <span class="cell-sub">${esc(s.taxIdType)}</span>
                  </td>
                  <td data-label="${esc(t('suppliers.colContact'))}">
                    <span class="cell-primary">${esc(s.picName || '—')}</span>
                    <span class="cell-sub">${esc(s.phone || '—')}</span>
                  </td>
                  <td data-label="${esc(t('suppliers.colBank'))}">
                    <span class="cell-primary">${esc(s.bankName || '—')}</span>
                    <span class="cell-sub tnum">${esc(s.accountNo || '—')}</span>
                  </td>
                  <td class="text-right" data-label="${esc(t('suppliers.colVolume'))}">
                    <span class="cell-primary tnum">${esc(formatMultiCurrencyTotals(invs))}</span>
                    <span class="cell-sub tnum">${invs.length} invoices</span>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

// ==================== ADMIN DOWNLOAD & PRINT HELPERS ====================
async function handleDownloadOriginal(inv, triggerBtn) {
  if (!inv?.paperFilePath) {
    showToast(t('invoice.downloadFailed'));
    return;
  }
  const origText = triggerBtn ? triggerBtn.textContent : '';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = t('invoice.downloading');
  }
  try {
    const ext = inv.paperFileName?.includes('.')
      ? inv.paperFileName.slice(inv.paperFileName.lastIndexOf('.'))
      : (inv.paperFileType || '').includes('pdf')
        ? '.pdf'
        : '.png';
    const fileName = `${inv.invoiceNo}_${inv.vendorName}${ext}`;
    await downloadPaperFile(inv.paperFilePath, fileName);
  } catch (err) {
    showToast(err?.message || t('invoice.downloadFailed'));
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = origText;
    }
  }
}

function printInvoiceSummary(inv) {
  const cur = inv.currency || 'IDR';
  const pphOpt = PPH_OPTIONS.find((p) => p.id === inv.pphType) || PPH_OPTIONS[0];
  const win = window.open('', '_blank', 'width=860,height=920');
  if (!win) return;

  const rowsHtml = (inv.items || [])
    .map(
      (it) => `
      <tr>
        <td>${esc(it.desc)}</td>
        <td style="text-align:right;font-family:monospace;">${it.qty} ${esc(it.unit)}</td>
        <td style="text-align:right;font-family:monospace;">${esc(formatCurrency(it.unitPrice, cur))}</td>
        <td style="text-align:right;font-family:monospace;">${esc(formatCurrency(it.qty * it.unitPrice, cur))}</td>
      </tr>`
    )
    .join('');

  win.document.write(`<!DOCTYPE html>
<html lang="${state.lang}">
<head>
  <meta charset="UTF-8">
  <title>${esc(inv.invoiceNo)} — MAXPort Invoice Summary</title>
  <style>
    body { font-family: "IBM Plex Sans", system-ui, sans-serif; color: #18191B; margin: 32px; line-height: 1.5; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #18191B; padding-bottom: 14px; margin-bottom: 20px; }
    .brand { font-size: 18px; font-weight: 600; }
    .sub { font-size: 12px; color: #8E622B; margin-top: 2px; }
    .meta { text-align: right; font-family: monospace; font-size: 12px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 24px; background: #F7F4EE; padding: 14px; border-radius: 6px; margin-bottom: 18px; font-size: 13px; }
    .lbl { font-size: 11px; color: #666; display: block; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #DDD; text-align: left; }
    th { background: #F2EEE6; font-weight: 600; font-size: 12px; }
    .totals { width: 320px; margin-left: auto; font-size: 13px; }
    .trow { display: flex; justify-content: space-between; padding: 5px 0; }
    .trow.net { border-top: 2px solid #18191B; margin-top: 6px; padding-top: 8px; font-weight: 600; font-size: 15px; }
    .note { margin-top: 16px; padding: 10px 12px; background: #F7F4EE; border-left: 3px solid #8E622B; font-size: 12px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <div class="brand">MAXcellence · MAXPort™</div>
      <div class="sub">${esc(t('brand.forClient'))}</div>
    </div>
    <div class="meta">
      <div><strong>${esc(inv.invoiceNo)}</strong></div>
      <div>Status: ${esc(t('status.' + inv.status))}</div>
    </div>
  </div>
  <div class="grid">
    <div><span class="lbl">${esc(t('vendor.legalName'))}</span><strong>${esc(inv.vendorName)} (${esc(inv.entityType)})</strong></div>
    <div><span class="lbl">${esc(inv.taxIdType)}</span><strong style="font-family:monospace;">${esc(inv.taxId)}</strong></div>
    <div><span class="lbl">${esc(t('invoice.invoiceDate'))}</span>${esc(formatDateDisplay(inv.invoiceDate))}</div>
    <div><span class="lbl">${esc(t('invoice.dueDate'))}</span>${esc(formatDateDisplay(inv.dueDate))}</div>
    <div><span class="lbl">${esc(t('invoice.paymentMethod'))}</span>${esc(inv.paymentMethod)} · ${esc(inv.bankName)}</div>
    <div><span class="lbl">${esc(t('vendor.accountNo'))}</span><span style="font-family:monospace;">${esc(inv.accountNo)}</span> (${esc(inv.accountHolder)})</div>
    ${inv.fakturPajak ? `<div><span class="lbl">No. Faktur Pajak</span><span style="font-family:monospace;">${esc(inv.fakturPajak)}</span></div>` : ''}
    ${inv.poRef ? `<div><span class="lbl">PO / Project Ref</span><span style="font-family:monospace;">${esc(inv.poRef)}</span></div>` : ''}
  </div>
  <table>
    <thead>
      <tr>
        <th>${esc(t('invoice.itemDesc'))}</th>
        <th style="text-align:right;">${esc(t('invoice.qty'))}</th>
        <th style="text-align:right;">${esc(t('invoice.unitPrice'))}</th>
        <th style="text-align:right;">${esc(t('invoice.lineTotal'))}</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div class="trow"><span>${esc(t('invoice.subtotal'))}</span><span style="font-family:monospace;">${esc(formatCurrency(inv.subtotal, cur))}</span></div>
    <div class="trow"><span>${esc(t('invoice.ppnLabel'))} (${inv.ppnRate}%)</span><span style="font-family:monospace;">${esc(formatCurrency(inv.ppnAmount, cur))}</span></div>
    <div class="trow"><span>${esc(state.lang === 'id' ? pphOpt.labelId : pphOpt.labelEn)}</span><span style="font-family:monospace;">- ${esc(formatCurrency(inv.pphAmount, cur))}</span></div>
    <div class="trow net"><span>${esc(t('invoice.netPayable'))} (${esc(cur)})</span><span style="font-family:monospace;">${esc(formatCurrency(inv.netPayable, cur))}</span></div>
  </div>
  ${inv.notes ? `<div class="note"><strong>Supplier note:</strong> ${esc(inv.notes)}</div>` : ''}
  ${inv.reviewNote ? `<div class="note"><strong>Finance note:</strong> ${esc(inv.reviewNote)}</div>` : ''}
  <script>window.onload = () => { window.print(); };<\/script>
</body>
</html>`);
  win.document.close();
}

// ==================== INVOICE INSPECTION & APPROVAL MODAL ====================
async function openInvoiceModal(invoiceId) {
  const inv = state.invoices.find((i) => i.id === invoiceId);
  if (!inv) return;

  const dialog = document.getElementById('invoice-modal');
  document.getElementById('invoice-modal-title').textContent = inv.invoiceNo;
  document.getElementById('invoice-modal-subtitle').textContent = `${inv.vendorName} · ${inv.taxIdType}: ${inv.taxId} · ${t('brand.forClient')}`;
  const pill = document.getElementById('invoice-modal-status');
  pill.className = `status-pill status-${inv.status}`;
  pill.textContent = t('status.' + inv.status);

  const isAdmin = state.user.role === 'admin';
  const isOwner = state.user.role === 'owner';
  const [paperSrc, proofSrc, internalNote] = await Promise.all([
    getPaperFileSignedUrl(inv.paperFilePath),
    inv.paymentProofPath ? getPaperFileSignedUrl(inv.paymentProofPath) : Promise.resolve(null),
    isAdmin || isOwner ? getInternalNote(inv.id) : Promise.resolve('')
  ]);
  const cur = inv.currency || 'IDR';
  const pphOpt = PPH_OPTIONS.find((p) => p.id === inv.pphType) || PPH_OPTIONS[0];
  const isPdf = (inv.paperFileType || '').includes('pdf');

  const body = document.getElementById('invoice-modal-body');
  body.innerHTML = `
    <div class="review-split">
      <div>
        <dl class="detail-grid">
          <div class="detail-item"><dt>${esc(t('vendor.legalName'))}</dt><dd>${esc(inv.vendorName)} (${esc(inv.entityType)})</dd></div>
          <div class="detail-item"><dt>${esc(inv.taxIdType)}</dt><dd class="tnum">${esc(inv.taxId)}</dd></div>
          <div class="detail-item"><dt>${esc(t('invoice.invoiceDate'))}</dt><dd class="tnum">${esc(formatDateDisplay(inv.invoiceDate))}</dd></div>
          <div class="detail-item"><dt>${esc(t('invoice.dueDate'))}</dt><dd class="tnum">${esc(formatDateDisplay(inv.dueDate))}</dd></div>
          <div class="detail-item"><dt>${esc(t('invoice.currency'))}</dt><dd class="tnum">${esc(cur)}</dd></div>
          <div class="detail-item"><dt>${esc(t('invoice.paymentMethod'))}</dt><dd>${esc(inv.paymentMethod)} · ${esc(inv.bankName)}</dd></div>
          <div class="detail-item"><dt>${esc(t('vendor.accountNo'))}</dt><dd class="tnum">${esc(inv.accountNo)} (${esc(inv.accountHolder)})</dd></div>
          ${inv.fakturPajak ? `<div class="detail-item"><dt>No. Faktur Pajak</dt><dd class="tnum">${esc(inv.fakturPajak)}</dd></div>` : ''}
          ${inv.poRef ? `<div class="detail-item"><dt>PO / Project Ref</dt><dd class="tnum">${esc(inv.poRef)}</dd></div>` : ''}
        </dl>

        <div class="panel" style="margin-bottom:1rem;">
          <table class="data-table">
            <thead>
              <tr>
                <th>${esc(t('invoice.itemDesc'))}</th>
                <th class="text-right">${esc(t('invoice.qty'))}</th>
                <th class="text-right">${esc(t('invoice.lineTotal'))}</th>
              </tr>
            </thead>
            <tbody>
              ${inv.items
                .map(
                  (it) => `
                <tr>
                  <td>${esc(it.desc)}</td>
                  <td class="text-right tnum">${it.qty} ${esc(it.unit)}</td>
                  <td class="text-right tnum">${esc(formatCurrency(it.qty * it.unitPrice, cur))}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>

        <div class="calc-rows" style="padding:0.9rem 1rem; background:var(--bg-canvas); border:1px solid var(--border-subtle); border-radius:var(--radius-md);">
          <div class="calc-row"><span>${esc(t('invoice.subtotal'))}</span><strong class="tnum">${esc(formatCurrency(inv.subtotal, cur))}</strong></div>
          <div class="calc-row"><span>${esc(t('invoice.ppnLabel'))} (${inv.ppnRate}%)</span><strong class="tnum">${esc(formatCurrency(inv.ppnAmount, cur))}</strong></div>
          <div class="calc-row is-deduction"><span>${esc(state.lang === 'id' ? pphOpt.labelId : pphOpt.labelEn)}</span><strong class="tnum">- ${esc(formatCurrency(inv.pphAmount, cur))}</strong></div>
          <div class="calc-row" style="padding-top:0.5rem; border-top:1px solid var(--border-subtle); font-size:1.05rem; color:var(--navy);">
            <strong>${esc(t('invoice.netPayable'))} (${esc(cur)})</strong>
            <strong class="tnum">${esc(formatCurrency(inv.netPayable, cur))}</strong>
          </div>
        </div>

        ${inv.notes ? `<p class="muted" style="font-size:0.86rem; margin-top:0.85rem;"><strong>Supplier note:</strong> ${esc(inv.notes)}</p>` : ''}
        ${inv.reviewNote ? `<p style="font-size:0.86rem; margin-top:0.65rem; padding:0.7rem 0.9rem; background:var(--bronze-soft); border-radius:var(--radius-sm);"><strong>Finance note:</strong> ${esc(inv.reviewNote)}</p>` : ''}
        ${
          (isOwner || isAdmin) && internalNote
            ? `<div class="internal-note-box">
                <div class="internal-note-head">
                  <strong>${esc(t('invoice.internalNoteFromAdmin'))}</strong>
                  <span class="private-tag">${esc(t('invoice.internalNoteBadge'))}</span>
                </div>
                <div>${esc(internalNote)}</div>
              </div>`
            : ''
        }
        ${
          inv.paymentProofPath
            ? `<div class="payment-proof-bar">
                <div>
                  <strong>${esc(t('invoice.paymentProofTitle'))}</strong>
                  <span class="cell-sub">${esc(inv.paymentProofName || 'transfer-receipt')}</span>
                </div>
                <div class="paper-viewer-actions">
                  ${proofSrc ? `<a href="${proofSrc}" target="_blank" rel="noopener" class="text-btn">${esc(t('invoice.openTab'))}</a>` : ''}
                  <button type="button" id="modal-download-proof-btn" class="btn btn-secondary btn-sm">${esc(t('invoice.downloadProof'))}</button>
                </div>
              </div>`
            : ''
        }
        ${!isAdmin && !isOwner && inv.status === 'rejected' ? `<p class="form-alert is-error" style="margin-top:0.75rem; margin-bottom:0;">${esc(t('invoice.rejectedHint'))}</p>` : ''}

        ${
          isOwner
            ? `
          <div class="admin-action-box">
            <div id="admin-action-err" class="form-alert is-error" hidden role="alert"></div>
            ${
              inv.status === 'approved'
                ? `
              <div class="field" style="margin-bottom:0.75rem;">
                <label for="admin-review-note">${esc(t('invoice.reviewNoteOwner'))}</label>
                <textarea id="admin-review-note" rows="2" placeholder="${esc(t('invoice.reviewNoteOwnerPlaceholder'))}">${esc(inv.reviewNote || '')}</textarea>
              </div>
              <div class="admin-action-buttons">
                <button type="button" class="btn btn-success btn-sm" data-set-status="approved_to_pay">${esc(t('invoice.approveBtn'))}</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-set-status="rejected">${esc(t('invoice.rejectShortBtn'))}</button>
              </div>`
                : `
              <p class="owner-wait-note" style="margin-bottom:0.65rem;">${esc(t('invoice.ownerApprovedNotice'))}</p>
              <div class="admin-action-buttons" style="margin-top:0;">
                <button type="button" id="modal-print-pdf-btn" class="btn btn-secondary btn-sm">${esc(t('invoice.printPdf'))}</button>
              </div>`
            }
          </div>`
            : isAdmin
              ? `
          <div class="admin-action-box">
            <div id="admin-action-err" class="form-alert is-error" hidden role="alert"></div>
            ${inv.status === 'approved' ? `<p class="owner-wait-note">${esc(t('invoice.awaitingOwnerNotice'))}</p>` : ''}
            ${
              inv.status === 'submitted' || inv.status === 'approved' || inv.status === 'approved_to_pay'
                ? `
              <div class="field" style="margin-bottom:0.75rem;">
                <label for="admin-review-note">${esc(t('invoice.reviewNote'))}</label>
                <textarea id="admin-review-note" rows="2" placeholder="${esc(t('invoice.reviewNotePlaceholder'))}">${esc(inv.reviewNote || '')}</textarea>
              </div>`
                : ''
            }
            ${
              inv.status === 'submitted' || inv.status === 'approved'
                ? `
              <div class="field" style="margin-bottom:0.75rem;">
                <div class="label-row">
                  <label for="admin-internal-note">${esc(t('invoice.internalNoteLabel'))}</label>
                  <span class="private-tag">${esc(t('invoice.internalNoteBadge'))}</span>
                </div>
                <textarea id="admin-internal-note" rows="2" placeholder="${esc(t('invoice.internalNotePlaceholder'))}">${esc(internalNote || '')}</textarea>
              </div>`
                : ''
            }
            ${
              inv.status === 'approved_to_pay'
                ? `
              <div class="field" style="margin-bottom:0;">
                <label for="admin-payment-proof">${esc(t('invoice.paymentProofLabel'))}</label>
                <input type="file" id="admin-payment-proof" accept=".pdf,image/png,image/jpeg,image/webp">
              </div>`
                : ''
            }
            <div class="admin-action-buttons">
              ${inv.status === 'submitted' ? `<button type="button" class="btn btn-navy btn-sm" data-set-status="approved">${esc(t('invoice.adminApproveBtn'))}</button>` : ''}
              ${inv.status === 'approved_to_pay' ? `<button type="button" class="btn btn-success btn-sm" data-set-status="paid">${esc(t('invoice.markPaidBtn'))}</button>` : ''}
              ${inv.status === 'submitted' || inv.status === 'approved' ? `<button type="button" class="btn btn-success btn-sm" disabled title="${esc(t('invoice.awaitingOwnerNotice'))}">${esc(t('invoice.markPaidBtn'))}</button>` : ''}
              ${inv.status === 'submitted' || inv.status === 'approved' ? `<button type="button" class="btn btn-danger-outline btn-sm" data-set-status="rejected">${esc(t('invoice.rejectBtn'))}</button>` : ''}
              ${inv.status === 'submitted' || inv.status === 'approved' ? `<button type="button" id="modal-save-internal-note-btn" class="btn btn-secondary btn-sm">${esc(t('invoice.saveInternalNoteBtn'))}</button>` : ''}
              <button type="button" id="modal-print-pdf-btn" class="btn btn-secondary btn-sm">${esc(t('invoice.printPdf'))}</button>
            </div>
          </div>`
              : ''
        }
      </div>

      <div class="paper-viewer-card">
        <div class="paper-viewer-header">
          <span>${esc(t('invoice.paperAttachment'))}</span>
          ${
            paperSrc
              ? `<div class="paper-viewer-actions">
                  <a href="${paperSrc}" target="_blank" rel="noopener" class="text-btn">${esc(t('invoice.openTab'))}</a>
                  <button type="button" id="modal-download-paper-btn" class="btn btn-secondary btn-sm">${esc(t('invoice.downloadPaper'))}</button>
                </div>`
              : ''
          }
        </div>
        <div class="paper-viewer-stage">
          ${
            paperSrc
              ? isPdf
                ? `<iframe src="${paperSrc}" title="Original paper invoice PDF"></iframe>`
                : `<img src="${paperSrc}" alt="Original paper invoice scan for ${esc(inv.invoiceNo)}">`
              : `<p class="muted">Could not load paper attachment.</p>`
          }
        </div>
      </div>
    </div>
  `;

  body.querySelectorAll('[data-set-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextStatus = btn.dataset.setStatus;
      const noteEl = document.getElementById('admin-review-note');
      const errEl = document.getElementById('admin-action-err');
      const note = noteEl?.value.trim() || '';
      if (errEl) errEl.hidden = true;

      if (nextStatus === 'rejected' && !note) {
        if (errEl) {
          errEl.textContent = t('invoice.rejectReasonRequired');
          errEl.hidden = false;
        }
        noteEl?.focus();
        return;
      }

      btn.disabled = true;
      try {
        const proofInput = document.getElementById('admin-payment-proof');
        const proofFile = proofInput?.files?.[0] || null;
        const internalNoteEl = document.getElementById('admin-internal-note');
        const internalNoteVal = internalNoteEl ? internalNoteEl.value : null;
        await updateInvoiceStatus(inv.id, nextStatus, note, proofFile, internalNoteVal);
        await refreshData();
        dialog.close();
        showToast(t('invoice.statusUpdated'));
        renderWorkspace();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err?.message || 'Update failed.';
          errEl.hidden = false;
        }
        btn.disabled = false;
      }
    });
  });

  const downloadPaperBtn = document.getElementById('modal-download-paper-btn');
  if (downloadPaperBtn) {
    downloadPaperBtn.addEventListener('click', () => handleDownloadOriginal(inv, downloadPaperBtn));
  }

  const downloadProofBtn = document.getElementById('modal-download-proof-btn');
  if (downloadProofBtn) {
    downloadProofBtn.addEventListener('click', async () => {
      const origText = downloadProofBtn.textContent;
      downloadProofBtn.disabled = true;
      downloadProofBtn.textContent = t('invoice.downloading');
      try {
        const ext = inv.paymentProofName?.includes('.')
          ? inv.paymentProofName.slice(inv.paymentProofName.lastIndexOf('.'))
          : '.pdf';
        await downloadPaperFile(inv.paymentProofPath, `${inv.invoiceNo}_PaymentProof${ext}`);
      } catch (err) {
        showToast(err?.message || t('invoice.downloadFailed'));
      } finally {
        downloadProofBtn.disabled = false;
        downloadProofBtn.textContent = origText;
      }
    });
  }

  const saveInternalBtn = document.getElementById('modal-save-internal-note-btn');
  if (saveInternalBtn) {
    saveInternalBtn.addEventListener('click', async () => {
      const noteEl = document.getElementById('admin-internal-note');
      const errEl = document.getElementById('admin-action-err');
      if (errEl) errEl.hidden = true;
      saveInternalBtn.disabled = true;
      try {
        await saveInternalNote(inv.id, noteEl?.value || '');
        showToast(t('invoice.internalNoteSaved'));
        openInvoiceModal(inv.id);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err?.message || 'Could not save private note.';
          errEl.hidden = false;
        }
        saveInternalBtn.disabled = false;
      }
    });
  }

  const printPdfBtn = document.getElementById('modal-print-pdf-btn');
  if (printPdfBtn) {
    printPdfBtn.addEventListener('click', () => printInvoiceSummary(inv));
  }

  dialog.showModal();
}

// ==================== NOTIFICATIONS & EMAIL PREVIEW MODAL ====================
function openNotificationsModal() {
  renderNotificationsBody();
  document.getElementById('notif-modal').showModal();
}

function renderNotificationsBody() {
  const notifs = state.notifications;
  const body = document.getElementById('notif-modal-body');

  if (notifs.length === 0) {
    body.innerHTML = `<div class="empty-state">${esc(t('notif.empty'))}</div>`;
    return;
  }

  body.innerHTML = `
    <div class="notif-list">
      ${notifs
        .map((n) => {
          const title = state.lang === 'id' ? n.titleId : n.titleEn;
          const desc = state.lang === 'id' ? n.bodyId : n.bodyEn;
          return `
          <article class="notif-card ${n.read ? '' : 'is-unread'}">
            <div class="notif-card-top">
              <span class="notif-card-title">${esc(title)}</span>
              <span class="notif-card-time tnum">${esc(formatDateTime(n.createdAt))}</span>
            </div>
            <p class="notif-card-body">${esc(desc)}</p>
            <div class="notif-card-actions">
              ${n.invoiceId ? `<button type="button" class="btn btn-secondary btn-sm notif-open-inv" data-inv-id="${esc(n.invoiceId)}" data-notif-id="${esc(n.id)}">${esc(t('notif.viewInvoice'))}</button>` : ''}
              <button type="button" class="btn btn-ghost btn-sm notif-toggle-email" data-email-box="email-${esc(n.id)}" aria-expanded="false">${esc(t('notif.toggleEmail'))}</button>
            </div>
            <div id="email-${esc(n.id)}" class="email-preview-box" hidden>
              <div class="email-meta">
                <div><strong>${esc(t('notif.emailTo'))}:</strong> ${esc(n.emailTo)}</div>
                <div><strong>${esc(t('notif.emailSubject'))}:</strong> ${esc(n.emailSubject)}</div>
              </div>
              <div>
                <p style="margin:0 0 0.4rem;"><strong>MAXPort™ Automated Alert</strong></p>
                <p style="margin:0;">${esc(desc)}</p>
              </div>
            </div>
          </article>`;
        })
        .join('')}
    </div>
  `;

  body.querySelectorAll('.notif-open-inv').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await markNotificationRead(btn.dataset.notifId);
      state.notifications = await getNotificationsForUser();
      updateNotificationBadge();
      document.getElementById('notif-modal').close();
      openInvoiceModal(btn.dataset.invId);
    });
  });

  body.querySelectorAll('.notif-toggle-email').forEach((btn) => {
    btn.addEventListener('click', () => {
      const box = document.getElementById(btn.dataset.emailBox);
      if (!box) return;
      box.hidden = !box.hidden;
      btn.setAttribute('aria-expanded', String(!box.hidden));
    });
  });
}

// ==================== BOOTSTRAP ====================
setupDialogFallbacks();
initAuthHandlers();
initShellHandlers();
applyStaticI18n();

supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    const dlg = document.getElementById('reset-pw-modal');
    if (dlg && !dlg.open) dlg.showModal();
  }
});

(async function bootstrap() {
  const user = await getSessionUser();
  if (user) {
    await enterApp(user);
  } else {
    renderApp();
  }
})();
