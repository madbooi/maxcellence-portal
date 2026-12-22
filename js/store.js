// MAXPort™ Data & File Store (localStorage + IndexedDB for real paper invoice files)
// Structured cleanly so Phase 2 can swap these async methods directly to Supabase Auth / Postgres / Storage.

const STORAGE_KEYS = {
  users: 'maxport_users_v1',
  session: 'maxport_session_v1',
  invoices: 'maxport_invoices_v1',
  notifications: 'maxport_notifications_v1',
  lang: 'maxport_lang_v1'
};

const IDB_NAME = 'maxport_paper_invoices_db';
const IDB_STORE = 'files';

function openFileDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePaperFile(fileId, fileRecord) {
  const db = await openFileDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put({ id: fileId, ...fileRecord });
    tx.oncomplete = () => resolve(fileId);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPaperFile(fileId) {
  const db = await openFileDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(fileId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

// Generate a realistic paper-invoice SVG data URL for pre-seeded demo invoices & "Attach Sample Scan"
export function generateSamplePaperScanDataUrl({ invoiceNo, vendorName, taxIdType, taxId, invoiceDate, dueDate, totalLabel, itemsSummary }) {
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="980" viewBox="0 0 760 980">
  <rect width="760" height="980" fill="#FBF9F4"/>
  <rect x="34" y="34" width="692" height="912" fill="#FFFFFF" stroke="#D8D2C5" stroke-width="2"/>
  <rect x="34" y="34" width="692" height="12" fill="#16233A"/>
  <text x="68" y="96" font-family="Georgia, serif" font-size="26" font-weight="bold" fill="#16233A">${esc(vendorName)}</text>
  <text x="68" y="122" font-family="Arial, sans-serif" font-size="13" fill="#5A6270">${esc(taxIdType)}: ${esc(taxId)}</text>
  <text x="68" y="142" font-family="Arial, sans-serif" font-size="13" fill="#5A6270">Bali / Jakarta · Indonesia</text>
  <text x="692" y="94" text-anchor="end" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#9B1C2E">ORIGINAL INVOICE</text>
  <text x="692" y="120" text-anchor="end" font-family="Arial, sans-serif" font-size="13" fill="#333C4A">No: ${esc(invoiceNo)}</text>
  <text x="692" y="140" text-anchor="end" font-family="Arial, sans-serif" font-size="13" fill="#5A6270">Date: ${esc(invoiceDate)} · Due: ${esc(dueDate)}</text>
  <line x1="68" y1="168" x2="692" y2="168" stroke="#E1DDD4" stroke-width="1.5"/>
  <text x="68" y="200" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#8A6A2F">BILL TO</text>
  <text x="68" y="222" font-family="Georgia, serif" font-size="17" font-weight="bold" fill="#16233A">MAXcellence Indonesia — Client Operations</text>
  <text x="68" y="242" font-family="Arial, sans-serif" font-size="13" fill="#5A6270">Managed via MAXPort™ Finance Verification Desk</text>
  <rect x="68" y="276" width="624" height="36" fill="#EFEBE2"/>
  <text x="84" y="299" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#16233A">DESCRIPTION OF GOODS / SERVICES</text>
  <text x="676" y="299" text-anchor="end" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#16233A">AMOUNT</text>
  <text x="84" y="346" font-family="Arial, sans-serif" font-size="14" fill="#16233A">${esc(itemsSummary)}</text>
  <text x="676" y="346" text-anchor="end" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#16233A">${esc(totalLabel)}</text>
  <line x1="68" y1="372" x2="692" y2="372" stroke="#E1DDD4" stroke-width="1"/>
  <rect x="380" y="408" width="312" height="72" fill="#FAF8F4" stroke="#E1DDD4"/>
  <text x="400" y="438" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#8A6A2F">TOTAL NET PAYABLE (INCL. TAX)</text>
  <text x="400" y="466" font-family="Georgia, serif" font-size="22" font-weight="bold" fill="#16233A">${esc(totalLabel)}</text>
  <g transform="translate(470, 620) rotate(-11)">
    <rect x="0" y="0" width="185" height="76" rx="8" fill="none" stroke="#9B1C2E" stroke-width="3" opacity="0.72"/>
    <text x="92" y="34" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#9B1C2E" opacity="0.82">ORIGINAL SIGNED</text>
    <text x="92" y="56" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#9B1C2E" opacity="0.82">MATERAI Rp 10.000</text>
  </g>
  <text x="68" y="760" font-family="Arial, sans-serif" font-size="12" fill="#646D7A">Authorized Signature &amp; Company Stamp</text>
  <line x1="68" y1="840" x2="260" y2="840" stroke="#16233A" stroke-width="1.2"/>
  <text x="68" y="862" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#16233A">${esc(vendorName)}</text>
  <text x="68" y="916" font-family="Arial, sans-serif" font-size="11" fill="#8A6A2F">Scanned paper copy uploaded via MAXPort™ · MAXcellence</text>
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Supported invoice currencies
export const CURRENCIES = [
  { code: 'IDR', label: 'IDR — Indonesian Rupiah (Rp)', locale: 'id-ID', decimals: 0 },
  { code: 'USD', label: 'USD — US Dollar ($)', locale: 'en-US', decimals: 2 },
  { code: 'SGD', label: 'SGD — Singapore Dollar (S$)', locale: 'en-SG', decimals: 2 },
  { code: 'EUR', label: 'EUR — Euro (€)', locale: 'en-IE', decimals: 2 },
  { code: 'AUD', label: 'AUD — Australian Dollar (A$)', locale: 'en-AU', decimals: 2 },
  { code: 'GBP', label: 'GBP — British Pound (£)', locale: 'en-GB', decimals: 2 },
  { code: 'MYR', label: 'MYR — Malaysian Ringgit (RM)', locale: 'ms-MY', decimals: 2 }
];

// Indonesian tax calculation helper
export const PPH_OPTIONS = [
  { id: 'none', labelEn: 'No PPh Withholding (0%)', labelId: 'Tanpa Potongan PPh (0%)', rate: 0 },
  { id: 'pph23_2', labelEn: 'PPh 23 — Services (2%)', labelId: 'PPh 23 — Jasa (2%)', rate: 0.02 },
  { id: 'pph21_25', labelEn: 'PPh 21 — Individual / Freelancer (2.5%)', labelId: 'PPh 21 — Perorangan (2,5%)', rate: 0.025 },
  { id: 'pph4_2_konstruksi', labelEn: 'PPh 4(2) — Construction Small (1.75%)', labelId: 'PPh 4(2) — Jasa Konstruksi Kecil (1,75%)', rate: 0.0175 },
  { id: 'pph4_2_sewa', labelEn: 'PPh 4(2) — Land / Building Lease (10%)', labelId: 'PPh 4(2) — Sewa Tanah / Bangunan (10%)', rate: 0.10 }
];

export function calculateInvoiceTotals(items, ppnRatePercent, pphTypeId, currency = 'IDR') {
  const curMeta = CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0];
  const factor = curMeta.decimals === 0 ? 1 : 100;
  const roundAmt = (val) => Math.round(val * factor) / factor;

  const subtotal = roundAmt(items.reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.unitPrice) || 0), 0));
  const ppnRate = Number(ppnRatePercent) || 0;
  const ppnAmount = roundAmt(subtotal * (ppnRate / 100));
  const pphObj = PPH_OPTIONS.find((p) => p.id === pphTypeId) || PPH_OPTIONS[0];
  const pphAmount = roundAmt(subtotal * pphObj.rate);
  const netPayable = roundAmt(subtotal + ppnAmount - pphAmount);
  return { subtotal, ppnRate, ppnAmount, pphType: pphObj.id, pphRate: pphObj.rate, pphAmount, netPayable };
}

export function formatCurrency(amount, currency = 'IDR') {
  const curMeta = CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0];
  return new Intl.NumberFormat(curMeta.locale, {
    style: 'currency',
    currency: curMeta.code,
    minimumFractionDigits: curMeta.decimals,
    maximumFractionDigits: curMeta.decimals
  }).format(Number(amount) || 0);
}

export function formatMultiCurrencyTotals(invoices) {
  if (!invoices.length) return formatCurrency(0, 'IDR');
  const buckets = new Map();
  for (const inv of invoices) {
    const code = inv.currency || 'IDR';
    buckets.set(code, (buckets.get(code) || 0) + (Number(inv.netPayable) || 0));
  }
  return Array.from(buckets.entries())
    .map(([code, sum]) => formatCurrency(sum, code))
    .join(' + ');
}

export function formatIDR(amount) {
  return formatCurrency(amount, 'IDR');
}

// Seed realistic Indonesian demo accounts & invoices
const SEED_USERS = [
  {
    id: 'usr-admin-1',
    role: 'admin',
    email: 'finance@maxcellence.com.sg',
    password: 'password123',
    vendorName: 'MAXcellence Finance Team',
    entityType: 'PT',
    picName: 'Mayple Tan',
    phone: '+65 83 282 282',
    taxIdType: 'NPWP',
    taxId: '09.812.445.1-904.000',
    address: 'Jl. Sunset Road No. 88, Seminyak, Bali',
    bankName: 'Bank Mandiri',
    accountNo: '145-00-9823412-0',
    accountHolder: 'PT Maxcellence Advisory Indonesia'
  },
  {
    id: 'usr-sup-1',
    role: 'supplier',
    email: 'billing@karyamandiri.co.id',
    password: 'password123',
    vendorName: 'PT Karya Mandiri Konstruksi',
    entityType: 'PT',
    picName: 'Hendra Wijaya',
    phone: '+62 812 3901 4421',
    taxIdType: 'NPWP',
    taxId: '01.345.678.9-905.000',
    address: 'Jl. Bypass Ngurah Rai No. 214, Sanur, Denpasar, Bali',
    bankName: 'BCA',
    accountNo: '772-048-9912',
    accountHolder: 'PT Karya Mandiri Konstruksi'
  },
  {
    id: 'usr-sup-2',
    role: 'supplier',
    email: 'ar@baliprimasupply.id',
    password: 'password123',
    vendorName: 'CV Bali Prima Hospitality Supply',
    entityType: 'CV',
    picName: 'Ni Luh Putu Sari',
    phone: '+62 819 9920 1184',
    taxIdType: 'NPWP',
    taxId: '31.782.104.5-907.000',
    address: 'Jl. Raya Canggu No. 45, Badung, Bali',
    bankName: 'Bank Mandiri',
    accountNo: '145-00-1182934-5',
    accountHolder: 'CV Bali Prima Hospitality Supply'
  }
];

function buildSeedInvoices() {
  const inv1 = {
    id: 'inv-seed-1',
    supplierId: 'usr-sup-1',
    vendorName: 'PT Karya Mandiri Konstruksi',
    entityType: 'PT',
    taxIdType: 'NPWP',
    taxId: '01.345.678.9-905.000',
    picName: 'Hendra Wijaya',
    phone: '+62 812 3901 4421',
    address: 'Jl. Bypass Ngurah Rai No. 214, Sanur, Denpasar, Bali',
    invoiceNo: 'INV/KMK/2026/12-048',
    invoiceDate: '2026-12-18',
    dueDate: '2027-01-17',
    poRef: 'PO-ULUWATU-VILLA-09',
    items: [
      { desc: 'Structural concrete pouring & foundation phase 2 — Villa Block B', qty: 1, unit: 'Lot', unitPrice: 68500000 },
      { desc: 'Waterproofing membrane & drainage inspection', qty: 2, unit: 'Unit', unitPrice: 8250000 }
    ],
    ppnRate: 11,
    fakturPajak: '010.008-26.44918201',
    pphType: 'pph4_2_konstruksi',
    paymentMethod: 'Bank Transfer',
    bankName: 'BCA',
    accountNo: '772-048-9912',
    accountHolder: 'PT Karya Mandiri Konstruksi',
    notes: 'Progress termin 2 signed by site engineer.',
    status: 'submitted',
    reviewNote: '',
    createdAt: '2026-12-18T09:15:00+08:00',
    paperFileName: 'INV-KMK-2026-12-048-signed.svg',
    paperFileType: 'image/svg+xml'
  };
  Object.assign(inv1, calculateInvoiceTotals(inv1.items, inv1.ppnRate, inv1.pphType));
  inv1.paperDataUrl = generateSamplePaperScanDataUrl({
    invoiceNo: inv1.invoiceNo,
    vendorName: inv1.vendorName,
    taxIdType: inv1.taxIdType,
    taxId: inv1.taxId,
    invoiceDate: inv1.invoiceDate,
    dueDate: inv1.dueDate,
    totalLabel: formatIDR(inv1.netPayable),
    itemsSummary: inv1.items[0].desc
  });

  const inv2 = {
    id: 'inv-seed-2',
    supplierId: 'usr-sup-2',
    vendorName: 'CV Bali Prima Hospitality Supply',
    entityType: 'CV',
    taxIdType: 'NPWP',
    taxId: '31.782.104.5-907.000',
    picName: 'Ni Luh Putu Sari',
    phone: '+62 819 9920 1184',
    address: 'Jl. Raya Canggu No. 45, Badung, Bali',
    invoiceNo: 'BPS-2026-1219',
    invoiceDate: '2026-12-14',
    dueDate: '2026-12-28',
    poRef: 'PO-RESORT-OS-112',
    items: [
      { desc: '300TC Organic Cotton Linen Sets (King & Twin)', qty: 40, unit: 'Set', unitPrice: 620000 },
      { desc: 'Custom Teak Amenity Trays — Engraved', qty: 24, unit: 'Pcs', unitPrice: 185000 }
    ],
    ppnRate: 11,
    fakturPajak: '010.008-26.31029411',
    pphType: 'none',
    paymentMethod: 'Bank Transfer',
    bankName: 'Bank Mandiri',
    accountNo: '145-00-1182934-5',
    accountHolder: 'CV Bali Prima Hospitality Supply',
    notes: 'Delivered to Seminyak warehouse with signed DO #441.',
    status: 'approved',
    reviewNote: 'Matched with DO #441 and e-Faktur verified. Scheduled for Friday batch transfer.',
    createdAt: '2026-12-14T14:20:00+08:00',
    paperFileName: 'BPS-2026-1219-original.svg',
    paperFileType: 'image/svg+xml'
  };
  Object.assign(inv2, calculateInvoiceTotals(inv2.items, inv2.ppnRate, inv2.pphType));
  inv2.paperDataUrl = generateSamplePaperScanDataUrl({
    invoiceNo: inv2.invoiceNo,
    vendorName: inv2.vendorName,
    taxIdType: inv2.taxIdType,
    taxId: inv2.taxId,
    invoiceDate: inv2.invoiceDate,
    dueDate: inv2.dueDate,
    totalLabel: formatIDR(inv2.netPayable),
    itemsSummary: inv2.items[0].desc
  });

  const inv3 = {
    id: 'inv-seed-3',
    supplierId: 'usr-sup-1',
    vendorName: 'PT Karya Mandiri Konstruksi',
    entityType: 'PT',
    taxIdType: 'NPWP',
    taxId: '01.345.678.9-905.000',
    picName: 'Hendra Wijaya',
    phone: '+62 812 3901 4421',
    address: 'Jl. Bypass Ngurah Rai No. 214, Sanur, Denpasar, Bali',
    invoiceNo: 'INV/KMK/2026/11-031',
    invoiceDate: '2026-11-24',
    dueDate: '2026-12-09',
    poRef: 'PO-ULUWATU-VILLA-04',
    items: [
      { desc: 'Site clearing, soil compaction & survey staking', qty: 1, unit: 'Lot', unitPrice: 34000000 }
    ],
    ppnRate: 11,
    fakturPajak: '010.008-26.28810492',
    pphType: 'pph4_2_konstruksi',
    paymentMethod: 'Bank Transfer',
    bankName: 'BCA',
    accountNo: '772-048-9912',
    accountHolder: 'PT Karya Mandiri Konstruksi',
    notes: '',
    status: 'paid',
    reviewNote: 'Paid via BCA Corporate Transfer Ref #TRX-20261205-8821.',
    createdAt: '2026-11-24T11:00:00+08:00',
    paperFileName: 'INV-KMK-2026-11-031-signed.svg',
    paperFileType: 'image/svg+xml'
  };
  Object.assign(inv3, calculateInvoiceTotals(inv3.items, inv3.ppnRate, inv3.pphType));
  inv3.paperDataUrl = generateSamplePaperScanDataUrl({
    invoiceNo: inv3.invoiceNo,
    vendorName: inv3.vendorName,
    taxIdType: inv3.taxIdType,
    taxId: inv3.taxId,
    invoiceDate: inv3.invoiceDate,
    dueDate: inv3.dueDate,
    totalLabel: formatIDR(inv3.netPayable),
    itemsSummary: inv3.items[0].desc
  });

  return [inv1, inv2, inv3];
}

const SEED_NOTIFICATIONS = [
  {
    id: 'ntf-seed-1',
    targetRole: 'admin',
    targetUserId: null,
    invoiceId: 'inv-seed-1',
    titleEn: 'New Supplier Invoice: INV/KMK/2026/12-048',
    titleId: 'Invoice Supplier Baru: INV/KMK/2026/12-048',
    bodyEn: 'PT Karya Mandiri Konstruksi submitted an invoice for Rp 92.862.500 (Due 2027-01-17) with original paper scan attached.',
    bodyId: 'PT Karya Mandiri Konstruksi mengirim invoice senilai Rp 92.862.500 (Jatuh tempo 2027-01-17) lengkap dengan scan invoice asli.',
    emailTo: 'finance@maxcellence.com.sg',
    emailSubject: '[MAXPort™] New Invoice Received — PT Karya Mandiri Konstruksi (INV/KMK/2026/12-048)',
    read: false,
    createdAt: '2026-12-18T09:15:00+08:00'
  },
  {
    id: 'ntf-seed-2',
    targetRole: 'supplier',
    targetUserId: 'usr-sup-1',
    invoiceId: 'inv-seed-3',
    titleEn: 'Invoice Paid: INV/KMK/2026/11-031',
    titleId: 'Invoice Dibayar: INV/KMK/2026/11-031',
    bodyEn: 'MAXcellence Finance marked your invoice as Paid (Ref #TRX-20261205-8821).',
    bodyId: 'Tim Keuangan MAXcellence menandai invoice Anda Sudah Dibayar (Ref #TRX-20261205-8821).',
    emailTo: 'billing@karyamandiri.co.id',
    emailSubject: '[MAXPort™] Payment Settled — INV/KMK/2026/11-031',
    read: true,
    createdAt: '2026-12-05T16:40:00+08:00'
  }
];

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

export function initStore() {
  if (!localStorage.getItem(STORAGE_KEYS.users)) {
    writeJSON(STORAGE_KEYS.users, SEED_USERS);
  }
  if (!localStorage.getItem(STORAGE_KEYS.invoices)) {
    writeJSON(STORAGE_KEYS.invoices, buildSeedInvoices());
  }
  if (!localStorage.getItem(STORAGE_KEYS.notifications)) {
    writeJSON(STORAGE_KEYS.notifications, SEED_NOTIFICATIONS);
  }
}

export function getLang() {
  return localStorage.getItem(STORAGE_KEYS.lang) || 'en';
}

export function setLang(lang) {
  localStorage.setItem(STORAGE_KEYS.lang, lang);
}

export function getUsers() {
  return readJSON(STORAGE_KEYS.users, SEED_USERS);
}

export function getSessionUser() {
  const userId = localStorage.getItem(STORAGE_KEYS.session);
  if (!userId) return null;
  return getUsers().find((u) => u.id === userId) || null;
}

export function signIn(email, password) {
  const users = getUsers();
  const found = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password);
  if (!found) return null;
  localStorage.setItem(STORAGE_KEYS.session, found.id);
  return found;
}

export function signInByEmailDemo(email) {
  const users = getUsers();
  const found = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!found) return null;
  localStorage.setItem(STORAGE_KEYS.session, found.id);
  return found;
}

export function registerSupplier(payload) {
  const users = getUsers();
  if (users.some((u) => u.email.toLowerCase() === payload.email.trim().toLowerCase())) {
    return { error: 'EMAIL_EXISTS' };
  }
  const newUser = {
    id: 'usr-sup-' + Date.now(),
    role: 'supplier',
    email: payload.email.trim(),
    password: payload.password,
    entityType: payload.entityType,
    vendorName: payload.vendorName.trim(),
    taxIdType: payload.taxIdType,
    taxId: payload.taxId.trim(),
    picName: payload.picName.trim(),
    phone: payload.phone.trim(),
    address: '',
    bankName: 'BCA',
    accountNo: '',
    accountHolder: payload.vendorName.trim()
  };
  users.push(newUser);
  writeJSON(STORAGE_KEYS.users, users);
  localStorage.setItem(STORAGE_KEYS.session, newUser.id);
  return { user: newUser };
}

export function updateUserProfile(userId, updates) {
  const users = getUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;
  users[idx] = { ...users[idx], ...updates };
  writeJSON(STORAGE_KEYS.users, users);
  return users[idx];
}

export function signOut() {
  localStorage.removeItem(STORAGE_KEYS.session);
}

export function getInvoices() {
  return readJSON(STORAGE_KEYS.invoices, []);
}

export async function createInvoice(invoiceData, paperFileObj) {
  const invoices = getInvoices();
  const id = 'inv-' + Date.now();
  const currency = invoiceData.currency || 'IDR';
  const totals = calculateInvoiceTotals(invoiceData.items, invoiceData.ppnRate, invoiceData.pphType, currency);

  let paperFileId = null;
  let paperDataUrl = invoiceData.paperDataUrl || null;

  if (paperFileObj && paperFileObj.blob) {
    paperFileId = 'file-' + id;
    await savePaperFile(paperFileId, {
      name: paperFileObj.name,
      type: paperFileObj.type,
      blob: paperFileObj.blob
    });
  }

  const record = {
    id,
    ...invoiceData,
    currency,
    ...totals,
    paperFileId,
    paperDataUrl,
    paperFileName: paperFileObj?.name || invoiceData.paperFileName || 'paper-invoice',
    paperFileType: paperFileObj?.type || invoiceData.paperFileType || 'image/svg+xml',
    status: 'submitted',
    reviewNote: '',
    createdAt: new Date().toISOString()
  };

  invoices.unshift(record);
  writeJSON(STORAGE_KEYS.invoices, invoices);

  // Trigger instant notification for MAXcellence Company Admin
  addNotification({
    targetRole: 'admin',
    targetUserId: null,
    invoiceId: id,
    titleEn: `New Supplier Invoice: ${record.invoiceNo}`,
    titleId: `Invoice Supplier Baru: ${record.invoiceNo}`,
    bodyEn: `${record.vendorName} (${record.taxIdType}: ${record.taxId}) submitted an invoice for ${formatCurrency(record.netPayable, currency)} due ${record.dueDate} with original paper scan attached.`,
    bodyId: `${record.vendorName} (${record.taxIdType}: ${record.taxId}) mengirim invoice senilai ${formatCurrency(record.netPayable, currency)} (jatuh tempo ${record.dueDate}) lengkap dengan scan invoice asli.`,
    emailTo: 'finance@maxcellence.com.sg',
    emailSubject: `[MAXPort™] New Invoice Received — ${record.vendorName} (${record.invoiceNo})`
  });

  return record;
}

export function updateInvoiceStatus(invoiceId, status, reviewNote) {
  const invoices = getInvoices();
  const idx = invoices.findIndex((inv) => inv.id === invoiceId);
  if (idx === -1) return null;

  const inv = { ...invoices[idx], status, reviewNote: reviewNote.trim(), updatedAt: new Date().toISOString() };
  invoices[idx] = inv;
  writeJSON(STORAGE_KEYS.invoices, invoices);

  const statusMapEn = { approved: 'Approved for Payment', paid: 'Paid & Settled', rejected: 'Rejected' };
  const statusMapId = { approved: 'Disetujui untuk Pembayaran', paid: 'Sudah Dibayar', rejected: 'Ditolak' };

  const supplier = getUsers().find((u) => u.id === inv.supplierId);
  addNotification({
    targetRole: 'supplier',
    targetUserId: inv.supplierId,
    invoiceId: inv.id,
    titleEn: `${statusMapEn[status] || status}: ${inv.invoiceNo}`,
    titleId: `${statusMapId[status] || status}: ${inv.invoiceNo}`,
    bodyEn: reviewNote.trim()
      ? `MAXcellence Finance updated ${inv.invoiceNo} to ${statusMapEn[status]}. Note: "${reviewNote.trim()}"`
      : `MAXcellence Finance updated ${inv.invoiceNo} (${formatCurrency(inv.netPayable, inv.currency || 'IDR')}) to ${statusMapEn[status]}.`,
    bodyId: reviewNote.trim()
      ? `Tim Keuangan MAXcellence memperbarui ${inv.invoiceNo} menjadi ${statusMapId[status]}. Catatan: "${reviewNote.trim()}"`
      : `Tim Keuangan MAXcellence memperbarui ${inv.invoiceNo} (${formatCurrency(inv.netPayable, inv.currency || 'IDR')}) menjadi ${statusMapId[status]}.`,
    emailTo: supplier?.email || 'supplier@vendor.co.id',
    emailSubject: `[MAXPort™] ${statusMapEn[status]} — ${inv.invoiceNo}`
  });

  return inv;
}

export function getNotificationsForUser(user) {
  const all = readJSON(STORAGE_KEYS.notifications, []);
  return all.filter((n) => {
    if (user.role === 'admin') return n.targetRole === 'admin';
    return n.targetRole === 'supplier' && n.targetUserId === user.id;
  });
}

export function addNotification(payload) {
  const all = readJSON(STORAGE_KEYS.notifications, []);
  all.unshift({
    id: 'ntf-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    read: false,
    createdAt: new Date().toISOString(),
    ...payload
  });
  writeJSON(STORAGE_KEYS.notifications, all);
}

export function markAllNotificationsRead(user) {
  const all = readJSON(STORAGE_KEYS.notifications, []);
  const updated = all.map((n) => {
    const match = user.role === 'admin'
      ? n.targetRole === 'admin'
      : n.targetRole === 'supplier' && n.targetUserId === user.id;
    return match ? { ...n, read: true } : n;
  });
  writeJSON(STORAGE_KEYS.notifications, updated);
}

export function markNotificationRead(notifId) {
  const all = readJSON(STORAGE_KEYS.notifications, []);
  const updated = all.map((n) => (n.id === notifId ? { ...n, read: true } : n));
  writeJSON(STORAGE_KEYS.notifications, updated);
}
