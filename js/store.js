// MAXPort™ Production Data Layer — Powered by Supabase (Auth + Postgres + Private Storage + Edge Functions)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = 'https://fluoyqxjtlhtoksgapps.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_SjfdYxbxOjf_lweGwj-qOg_zb1fx9RK';
const ADMIN_ALERT_EMAIL = 'maxcellence.port@gmail.com';
const LANG_KEY = 'maxport_lang_v1';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    lock: async (_name, _acquireTimeout, fn) => await fn()
  }
});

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

export function getLang() {
  return localStorage.getItem(LANG_KEY) || 'en';
}

export function setLang(lang) {
  localStorage.setItem(LANG_KEY, lang);
}

// Row mappers (DB snake_case <-> UI camelCase)
function mapProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    role: row.role,
    email: row.email,
    entityType: row.entity_type,
    vendorName: row.vendor_name,
    taxIdType: row.tax_id_type,
    taxId: row.tax_id,
    picName: row.pic_name,
    phone: row.phone,
    address: row.address,
    bankName: row.bank_name,
    accountNo: row.account_no,
    accountHolder: row.account_holder
  };
}

function mapInvoice(row) {
  return {
    id: row.id,
    supplierId: row.supplier_id,
    entityType: row.entity_type,
    vendorName: row.vendor_name,
    taxIdType: row.tax_id_type,
    taxId: row.tax_id,
    picName: row.pic_name,
    phone: row.phone,
    address: row.address,
    invoiceNo: row.invoice_no,
    currency: row.currency || 'IDR',
    poRef: row.po_ref,
    invoiceDate: row.invoice_date,
    dueDate: row.due_date,
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal),
    ppnRate: Number(row.ppn_rate),
    ppnAmount: Number(row.ppn_amount),
    fakturPajak: row.faktur_pajak,
    pphType: row.pph_type,
    pphRate: Number(row.pph_rate),
    pphAmount: Number(row.pph_amount),
    netPayable: Number(row.net_payable),
    paymentMethod: row.payment_method,
    bankName: row.bank_name,
    accountNo: row.account_no,
    accountHolder: row.account_holder,
    notes: row.notes,
    paperFilePath: row.paper_file_path,
    paperFileName: row.paper_file_name,
    paperFileType: row.paper_file_type,
    paymentProofPath: row.payment_proof_path || null,
    paymentProofName: row.payment_proof_name || null,
    paymentProofType: row.payment_proof_type || null,
    status: row.status,
    reviewNote: row.review_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapNotification(row) {
  return {
    id: row.id,
    targetRole: row.target_role,
    targetUserId: row.target_user_id,
    invoiceId: row.invoice_id,
    titleEn: row.title_en,
    titleId: row.title_id,
    bodyEn: row.body_en,
    bodyId: row.body_id,
    emailTo: row.email_to,
    emailSubject: row.email_subject,
    emailSent: Boolean(row.email_sent),
    read: Boolean(row.read),
    createdAt: row.created_at
  };
}

// ==================== AUTH & PROFILES ====================
export async function getSessionUser() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .single();
  if (error || !data) return null;
  return mapProfile(data);
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  });
  if (error || !data.user) {
    return { error: error?.message || 'INVALID_CREDENTIALS' };
  }
  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .single();
  if (profErr || !profile) {
    return { error: 'Profile could not be loaded.' };
  }
  return { user: mapProfile(profile) };
}

export async function registerSupplier(payload) {
  const { data, error } = await supabase.auth.signUp({
    email: payload.email.trim(),
    password: payload.password,
    options: {
      data: {
        entity_type: payload.entityType,
        vendor_name: payload.vendorName.trim(),
        tax_id_type: payload.taxIdType,
        tax_id: payload.taxId.trim(),
        pic_name: payload.picName.trim(),
        phone: payload.phone.trim()
      }
    }
  });

  if (error) {
    if (/already registered/i.test(error.message)) {
      return { error: 'EMAIL_EXISTS' };
    }
    return { error: error.message };
  }

  // If email confirmation is enabled, session will be null until confirmed
  if (!data.session) {
    return { needsConfirmation: true };
  }

  const profile = await getSessionUser();
  return { user: profile };
}

export async function signOut() {
  await supabase.auth.signOut();
}

export async function requestPasswordReset(email) {
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function updatePassword(newPassword) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function updateUserProfile(userId, updates) {
  const { data, error } = await supabase
    .from('profiles')
    .update({
      entity_type: updates.entityType,
      vendor_name: updates.vendorName,
      tax_id_type: updates.taxIdType,
      tax_id: updates.taxId,
      pic_name: updates.picName,
      phone: updates.phone,
      address: updates.address || '',
      bank_name: updates.bankName || '',
      account_no: updates.accountNo || '',
      account_holder: updates.accountHolder || ''
    })
    .eq('id', userId)
    .select('*')
    .single();
  if (error) throw error;
  return mapProfile(data);
}

export async function getSuppliers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('role', 'supplier')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapProfile);
}

// ==================== INVOICES & PAPER STORAGE ====================
export async function getInvoices() {
  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapInvoice);
}

export async function getPaperFileSignedUrl(filePath) {
  if (!filePath) return null;
  const { data, error } = await supabase.storage
    .from('paper-invoices')
    .createSignedUrl(filePath, 600);
  if (error) return null;
  return data?.signedUrl || null;
}

export async function downloadPaperFile(filePath, downloadName = 'invoice.pdf') {
  if (!filePath) throw new Error('No paper invoice file attached.');
  const { data: blob, error } = await supabase.storage
    .from('paper-invoices')
    .download(filePath);
  if (error || !blob) throw error || new Error('Failed to download file.');

  const safeName = String(downloadName || 'invoice.pdf').replace(/[\\/:*?"<>|]+/g, '_');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function triggerEmailAlert(payload) {
  try {
    await supabase.functions.invoke('send-invoice-alert', { body: payload });
  } catch {
    // Non-blocking: in-app notification is already stored in Postgres
  }
}

async function compressImageIfNeeded(file, maxDimension = 1800, quality = 0.78) {
  if (!file || !/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '')) return file;
  if (file.size <= 250 * 1024) return file; // Already small (<= 250 KB)

  try {
    let imgSource = null;
    let width = 0;
    let height = 0;

    if (typeof createImageBitmap === 'function') {
      imgSource = await createImageBitmap(file);
      width = imgSource.width;
      height = imgSource.height;
    } else {
      imgSource = await new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
        img.src = url;
      });
      width = imgSource.naturalWidth || imgSource.width;
      height = imgSource.naturalHeight || imgSource.height;
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(imgSource, 0, 0, targetW, targetH);
    if (typeof imgSource.close === 'function') imgSource.close();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;

    const baseName = (file.name || 'invoice').replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file; // Fallback safely to original file if browser canvas fails
  }
}

export async function createInvoice(invoiceData, file) {
  const currency = invoiceData.currency || 'IDR';
  const totals = calculateInvoiceTotals(invoiceData.items, invoiceData.ppnRate, invoiceData.pphType, currency);

  // 1. Auto-compress large phone photos (PDFs stay untouched), then upload to private Supabase Storage
  const uploadFile = await compressImageIfNeeded(file);
  const safeName = (uploadFile.name || 'invoice').replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `${invoiceData.supplierId}/${Date.now()}-${safeName}`;
  const { error: uploadErr } = await supabase.storage
    .from('paper-invoices')
    .upload(filePath, uploadFile, {
      contentType: uploadFile.type || 'application/octet-stream',
      upsert: false
    });
  if (uploadErr) {
    throw new Error('Failed to upload original paper invoice: ' + uploadErr.message);
  }

  // 2. Insert structured invoice row
  const { data: inserted, error: insertErr } = await supabase
    .from('invoices')
    .insert({
      supplier_id: invoiceData.supplierId,
      entity_type: invoiceData.entityType,
      vendor_name: invoiceData.vendorName,
      tax_id_type: invoiceData.taxIdType,
      tax_id: invoiceData.taxId,
      pic_name: invoiceData.picName,
      phone: invoiceData.phone,
      address: invoiceData.address || '',
      invoice_no: invoiceData.invoiceNo.trim(),
      currency,
      po_ref: invoiceData.poRef || '',
      invoice_date: invoiceData.invoiceDate,
      due_date: invoiceData.dueDate,
      items: invoiceData.items,
      subtotal: totals.subtotal,
      ppn_rate: totals.ppnRate,
      ppn_amount: totals.ppnAmount,
      faktur_pajak: invoiceData.fakturPajak || '',
      pph_type: totals.pphType,
      pph_rate: totals.pphRate,
      pph_amount: totals.pphAmount,
      net_payable: totals.netPayable,
      payment_method: invoiceData.paymentMethod,
      bank_name: invoiceData.bankName,
      account_no: invoiceData.accountNo,
      account_holder: invoiceData.accountHolder,
      notes: invoiceData.notes || '',
      paper_file_path: filePath,
      paper_file_name: uploadFile.name,
      paper_file_type: uploadFile.type || 'application/pdf',
      status: 'submitted'
    })
    .select('*')
    .single();

  if (insertErr) {
    // Clean up orphaned storage file if DB insert failed (e.g. duplicate invoice no.)
    await supabase.storage.from('paper-invoices').remove([filePath]);
    if (insertErr.code === '23505') {
      const dupErr = new Error('DUPLICATE_INVOICE');
      dupErr.code = 'DUPLICATE_INVOICE';
      throw dupErr;
    }
    throw insertErr;
  }

  const record = mapInvoice(inserted);
  const amountLabel = formatCurrency(record.netPayable, currency);
  const titleEn = `New Supplier Invoice: ${record.invoiceNo}`;
  const titleId = `Invoice Supplier Baru: ${record.invoiceNo}`;
  const bodyEn = `${record.vendorName} (${record.taxIdType}: ${record.taxId}) submitted an invoice for Amber Lombok Beach Resort — ${amountLabel} due ${record.dueDate} with original paper scan attached.`;
  const bodyId = `${record.vendorName} (${record.taxIdType}: ${record.taxId}) mengirim invoice untuk Amber Lombok Beach Resort senilai ${amountLabel} (jatuh tempo ${record.dueDate}) lengkap dengan scan invoice asli.`;
  const emailSubject = `[MAXPort™ — Amber Lombok] New Invoice Received — ${record.vendorName} (${record.invoiceNo})`;

  // 3. Create in-app notification for MAXcellence Finance Admin
  const notifId = crypto.randomUUID();
  await supabase
    .from('notifications')
    .insert({
      id: notifId,
      target_role: 'admin',
      target_user_id: null,
      invoice_id: record.id,
      title_en: titleEn,
      title_id: titleId,
      body_en: bodyEn,
      body_id: bodyId,
      email_to: ADMIN_ALERT_EMAIL,
      email_subject: emailSubject
    });

  // 4. Fire Edge Function email alert
  await triggerEmailAlert({
    notificationId: notifId,
    to: ADMIN_ALERT_EMAIL,
    subject: emailSubject,
    title: titleEn,
    body: bodyEn,
    invoiceNo: record.invoiceNo,
    vendorName: record.vendorName,
    amountLabel,
    dueDate: record.dueDate
  });

  return record;
}

export async function getInternalNote(invoiceId) {
  if (!invoiceId) return '';
  const { data, error } = await supabase
    .from('invoice_internal_notes')
    .select('note')
    .eq('invoice_id', invoiceId)
    .maybeSingle();
  if (error || !data) return '';
  return data.note || '';
}

export async function saveInternalNote(invoiceId, note) {
  const { data: { session } } = await supabase.auth.getSession();
  const { error } = await supabase
    .from('invoice_internal_notes')
    .upsert({
      invoice_id: invoiceId,
      note: String(note || '').trim(),
      updated_by: session?.user?.id || null,
      updated_at: new Date().toISOString()
    }, { onConflict: 'invoice_id' });
  if (error) throw error;
}

export async function updateInvoiceStatus(invoiceId, status, reviewNote, paymentProofFile = null, internalNote = null) {
  const updatePayload = {
    status,
    review_note: reviewNote.trim(),
    updated_at: new Date().toISOString()
  };

  if (paymentProofFile) {
    const { data: existing, error: fetchErr } = await supabase
      .from('invoices')
      .select('supplier_id')
      .eq('id', invoiceId)
      .single();
    if (fetchErr || !existing) throw fetchErr || new Error('Invoice not found.');

    const uploadProof = await compressImageIfNeeded(paymentProofFile);
    const safeName = uploadProof.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const proofPath = `${existing.supplier_id}/payment-proofs/${Date.now()}_${safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from('paper-invoices')
      .upload(proofPath, uploadProof, {
        contentType: uploadProof.type || 'application/octet-stream',
        upsert: false
      });
    if (uploadErr) throw uploadErr;

    updatePayload.payment_proof_path = proofPath;
    updatePayload.payment_proof_name = uploadProof.name;
    updatePayload.payment_proof_type = uploadProof.type || 'application/pdf';
  }

  const { data: updated, error } = await supabase
    .from('invoices')
    .update(updatePayload)
    .eq('id', invoiceId)
    .select('*')
    .single();

  if (error) throw error;
  const inv = mapInvoice(updated);

  // Persist private Admin -> Owner note if provided (strictly hidden from supplier via RLS)
  const cleanInternalNote = typeof internalNote === 'string' ? internalNote.trim() : '';
  if (typeof internalNote === 'string' && cleanInternalNote.length > 0) {
    await saveInternalNote(invoiceId, cleanInternalNote);
  }

  const statusMapEn = {
    approved: 'Approved by Admin (Pending Owner)',
    approved_to_pay: 'Awaiting Payment',
    paid: 'Paid & Settled',
    rejected: 'Rejected'
  };
  const statusMapId = {
    approved: 'Disetujui Admin (Menunggu Owner)',
    approved_to_pay: 'Menunggu Pembayaran',
    paid: 'Sudah Dibayar',
    rejected: 'Ditolak'
  };

  const [{ data: supplier }, { data: owners }] = await Promise.all([
    supabase.from('profiles').select('email').eq('id', inv.supplierId).single(),
    supabase.from('profiles').select('email').eq('role', 'owner').limit(1)
  ]);

  const ownerEmail = owners?.[0]?.email || '';
  const amountLabel = formatCurrency(inv.netPayable, inv.currency);
  const titleEn = `${statusMapEn[status] || status}: ${inv.invoiceNo}`;
  const titleId = `${statusMapId[status] || status}: ${inv.invoiceNo}`;
  const bodyEn = reviewNote.trim()
    ? `MAXPort™ (Amber Lombok Beach Resort) updated ${inv.invoiceNo} to ${statusMapEn[status]}. Note: "${reviewNote.trim()}"`
    : `MAXPort™ (Amber Lombok Beach Resort) updated ${inv.invoiceNo} (${amountLabel}) to ${statusMapEn[status]}.`;
  const bodyId = reviewNote.trim()
    ? `MAXPort™ (Amber Lombok Beach Resort) memperbarui ${inv.invoiceNo} menjadi ${statusMapId[status]}. Catatan: "${reviewNote.trim()}"`
    : `MAXPort™ (Amber Lombok Beach Resort) memperbarui ${inv.invoiceNo} (${amountLabel}) menjadi ${statusMapId[status]}.`;
  const emailTo = supplier?.email || '';
  const emailSubject = `[MAXPort™ — Amber Lombok] ${statusMapEn[status]} — ${inv.invoiceNo}`;

  // Notify supplier
  const notifId = crypto.randomUUID();
  await supabase.from('notifications').insert({
    id: notifId,
    target_role: 'supplier',
    target_user_id: inv.supplierId,
    invoice_id: inv.id,
    title_en: titleEn,
    title_id: titleId,
    body_en: bodyEn,
    body_id: bodyId,
    email_to: emailTo,
    email_subject: emailSubject
  });

  if (emailTo) {
    await triggerEmailAlert({
      notificationId: notifId,
      to: emailTo,
      subject: emailSubject,
      title: titleEn,
      body: bodyEn,
      invoiceNo: inv.invoiceNo,
      vendorName: inv.vendorName,
      amountLabel,
      dueDate: inv.dueDate
    });
  }

  // Admin approved -> notify Owner (Theo) for payment authorization
  if (status === 'approved') {
    const ownerNotifId = crypto.randomUUID();
    const oTitleEn = `Awaiting Payment Approval: ${inv.invoiceNo}`;
    const oTitleId = `Menunggu Persetujuan Bayar: ${inv.invoiceNo}`;
    const oBodyEn = cleanInternalNote
      ? `Admin verified ${inv.invoiceNo} from ${inv.vendorName} (${amountLabel}, due ${inv.dueDate}). Private note from Admin: "${cleanInternalNote}"`
      : `Admin verified ${inv.invoiceNo} from ${inv.vendorName} (${amountLabel}, due ${inv.dueDate}). Ready for Owner payment approval.`;
    const oBodyId = cleanInternalNote
      ? `Admin telah memverifikasi ${inv.invoiceNo} dari ${inv.vendorName} (${amountLabel}, jatuh tempo ${inv.dueDate}). Catatan privat Admin: "${cleanInternalNote}"`
      : `Admin telah memverifikasi ${inv.invoiceNo} dari ${inv.vendorName} (${amountLabel}, jatuh tempo ${inv.dueDate}). Menunggu persetujuan pembayaran dari Owner.`;
    const oSubject = `[MAXPort™ — Owner Approval Needed] ${inv.vendorName} (${inv.invoiceNo})`;

    await supabase.from('notifications').insert({
      id: ownerNotifId,
      target_role: 'owner',
      target_user_id: null,
      invoice_id: inv.id,
      title_en: oTitleEn,
      title_id: oTitleId,
      body_en: oBodyEn,
      body_id: oBodyId,
      email_to: ownerEmail || ADMIN_ALERT_EMAIL,
      email_subject: oSubject
    });

    if (ownerEmail) {
      await triggerEmailAlert({
        notificationId: ownerNotifId,
        to: ownerEmail,
        subject: oSubject,
        title: oTitleEn,
        body: oBodyEn,
        invoiceNo: inv.invoiceNo,
        vendorName: inv.vendorName,
        amountLabel,
        dueDate: inv.dueDate
      });
    }
  }

  // Owner approved to pay or rejected -> notify Admin / Accounting
  if (status === 'approved_to_pay' || status === 'rejected') {
    const adminNotifId = crypto.randomUUID();
    const aTitleEn = status === 'approved_to_pay'
      ? `Awaiting Payment (Owner Approved): ${inv.invoiceNo}`
      : `Rejected: ${inv.invoiceNo}`;
    const aTitleId = status === 'approved_to_pay'
      ? `Disetujui Owner untuk Dibayar: ${inv.invoiceNo}`
      : `Ditolak: ${inv.invoiceNo}`;
    const aBodyEn = status === 'approved_to_pay'
      ? `Owner approved ${inv.invoiceNo} (${inv.vendorName} — ${amountLabel}) for payment. Finance can now execute the transfer and mark as Paid.`
      : `${inv.invoiceNo} (${inv.vendorName}) was rejected. Note: "${reviewNote.trim()}"`;
    const aBodyId = status === 'approved_to_pay'
      ? `Owner telah menyetujui ${inv.invoiceNo} (${inv.vendorName} — ${amountLabel}) untuk dibayar. Finance kini dapat melakukan transfer dan menandai Sudah Dibayar.`
      : `${inv.invoiceNo} (${inv.vendorName}) ditolak. Catatan: "${reviewNote.trim()}"`;
    const aSubject = `[MAXPort™ — Amber Lombok] ${aTitleEn}`;

    await supabase.from('notifications').insert({
      id: adminNotifId,
      target_role: 'admin',
      target_user_id: null,
      invoice_id: inv.id,
      title_en: aTitleEn,
      title_id: aTitleId,
      body_en: aBodyEn,
      body_id: aBodyId,
      email_to: ADMIN_ALERT_EMAIL,
      email_subject: aSubject
    });

    if (status === 'approved_to_pay') {
      await triggerEmailAlert({
        notificationId: adminNotifId,
        to: ADMIN_ALERT_EMAIL,
        subject: aSubject,
        title: aTitleEn,
        body: aBodyEn,
        invoiceNo: inv.invoiceNo,
        vendorName: inv.vendorName,
        amountLabel,
        dueDate: inv.dueDate
      });
    }
  }

  return inv;
}

// ==================== NOTIFICATIONS ====================
export async function getNotificationsForUser() {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data || []).map(mapNotification);
}

export async function markAllNotificationsRead(user) {
  const q = supabase.from('notifications').update({ read: true }).eq('read', false);
  if (user.role === 'admin') {
    await q.eq('target_role', 'admin');
  } else if (user.role === 'owner') {
    await q.eq('target_role', 'owner');
  } else {
    await q.eq('target_user_id', user.id);
  }
}

export async function markNotificationRead(notifId) {
  await supabase.from('notifications').update({ read: true }).eq('id', notifId);
}
