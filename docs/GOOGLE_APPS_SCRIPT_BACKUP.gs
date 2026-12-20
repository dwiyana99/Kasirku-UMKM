/**
 * ============================================================================
 * KASIRAKUN UMKM — GOOGLE APPS SCRIPT AUTO-BACKUP & SHEETS IMPORTER
 * ============================================================================
 * Fungsi:
 * 1. Membaca file backup JSON terbaru KasirAkun UMKM dari folder Google Drive
 *    ("KasirAkun-Backups") lalu otomatis mengisi 5 tab Google Sheets:
 *    - Ringkasan_Omzet
 *    - Transaksi_POS
 *    - Stok_Produk
 *    - Jurnal_Akuntansi
 *    - Pajak_PP20_2026
 * 2. Menjadwalkan impor otomatis setiap malam pukul 00:30 WITA (30 menit setelah
 *    backup harian KasirAkun 00:00 WITA).
 * 3. Opsional: Menerima kiriman JSON langsung via Web App Webhook (doPost)
 *    yang dilindungi SHARED_SECRET, menyimpan file ke Drive, lalu memperbarui Sheets.
 *
 * Cara Pasang:
 * 1. Buka Google Sheets baru -> menu Extensions -> Apps Script.
 * 2. Tempel seluruh kode ini -> Save.
 * 3. Ubah SHARED_SECRET di bawah dengan kunci acak pilihan Anda (jika memakai Webhook).
 * 4. Pilih fungsi "pasangTriggerHarian0030Wita" -> klik Run -> izinkan akses Drive & Sheets.
 * 5. Simpan file ekspor Backup JSON KasirAkun ke folder Google Drive "KasirAkun-Backups".
 * ============================================================================
 */

var CONFIG = {
  DRIVE_FOLDER_NAME: 'KasirAkun-Backups',
  TIMEZONE: 'Asia/Makassar', // WITA (UTC+8)
  SHARED_SECRET: 'GANTI_DENGAN_KUNCI_RAHASIA_MINIMAL_24_KARAKTER',
  PP20_2026_THRESHOLD_RP: 500000000, // Ambang batas bebas PPh Final WP OP UMKM Rp500 juta/tahun
};

/**
 * Menu kustom di Google Sheets agar pemilik usaha bisa menjalankan impor 1 klik.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('KasirAkun UMKM')
    .addItem('Impor Backup JSON Terbaru dari Drive', 'imporBackupTerbaruDariDrive')
    .addItem('Aktifkan Jadwal Otomatis 00:30 WITA', 'pasangTriggerHarian0030Wita')
    .addToUi();
}

/**
 * Menjadwalkan sinkronisasi otomatis setiap hari pukul 00:30 WITA (Asia/Makassar).
 * Jalankan fungsi ini 1 kali dari editor Apps Script.
 */
function pasangTriggerHarian0030Wita() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'imporBackupTerbaruDariDrive') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('imporBackupTerbaruDariDrive')
    .timeBased()
    .everyDays(1)
    .atHour(0)
    .nearMinute(30)
    .inTimezone(CONFIG.TIMEZONE)
    .create();
  Logger.log('Trigger harian 00:30 WITA (Asia/Makassar) berhasil dipasang.');
}

/**
 * Mencari atau membuat folder backup di Google Drive.
 */
function getOrCreateBackupFolder_() {
  var folders = DriveApp.getFoldersByName(CONFIG.DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(CONFIG.DRIVE_FOLDER_NAME);
}

/**
 * Mengambil file backup .json paling baru di folder "KasirAkun-Backups"
 * dan menuliskannya ke 5 tab Google Sheets.
 */
function imporBackupTerbaruDariDrive() {
  var folder = getOrCreateBackupFolder_();
  var files = folder.getFiles();
  var latestFile = null;
  var latestTime = 0;

  while (files.hasNext()) {
    var file = files.next();
    if (file.getName().toLowerCase().indexOf('.json') === -1) continue;
    var updated = file.getLastUpdated().getTime();
    if (updated > latestTime) {
      latestTime = updated;
      latestFile = file;
    }
  }

  if (!latestFile) {
    Logger.log('Belum ada file .json di folder Drive: ' + CONFIG.DRIVE_FOLDER_NAME);
    return { ok: false, message: 'Folder kosong: ' + CONFIG.DRIVE_FOLDER_NAME };
  }

  var rawText = latestFile.getBlob().getDataAsString('UTF-8');
  var parsed = JSON.parse(rawText);
  var ws = parsed.workspace ? parsed.workspace : parsed;
  tulisWorkspaceKeSheets_(ws, latestFile.getName(), parsed.exportedAt || new Date().toISOString());

  return {
    ok: true,
    fileName: latestFile.getName(),
    tenantName: (ws.tenant && ws.tenant.name) || 'Tenant UMKM',
  };
}

/**
 * Webhook opsional (Deploy -> New deployment -> Web app -> Anyone).
 * Menerima POST JSON { secret, fileName, backup } lalu menyimpan ke Drive & Sheets.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Payload kosong.' });
    }
    var body = JSON.parse(e.postData.contents);
    if (!body.secret || body.secret !== CONFIG.SHARED_SECRET) {
      return jsonResponse_({ ok: false, error: 'Secret tidak valid.' });
    }

    var payload = body.backup || body;
    var ws = payload.workspace ? payload.workspace : payload;
    if (!ws || !ws.tenant || !Array.isArray(ws.orders)) {
      return jsonResponse_({ ok: false, error: 'Format backup KasirAkun tidak valid.' });
    }

    var safeSlug = String(ws.tenant.slug || ws.tenant.id || 'umkm').replace(/[^a-zA-Z0-9_-]/g, '');
    var stamp = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyyMMdd-HHmmss');
    var fileName = body.fileName || ('kasirakun-backup-' + safeSlug + '-' + stamp + '.json');

    var folder = getOrCreateBackupFolder_();
    folder.createFile(fileName, JSON.stringify(payload, null, 2), MimeType.PLAIN_TEXT);

    tulisWorkspaceKeSheets_(ws, fileName, payload.exportedAt || new Date().toISOString());

    return jsonResponse_({
      ok: true,
      savedFile: fileName,
      tenantName: ws.tenant.name,
      orderCount: (ws.orders || []).length,
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/**
 * Menulis seluruh data workspace KasirAkun UMKM ke 5 tab terstruktur.
 */
function tulisWorkspaceKeSheets_(ws, sourceFileName, exportedAt) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tenant = ws.tenant || {};
  var orders = Array.isArray(ws.orders) ? ws.orders : [];
  var products = Array.isArray(ws.products) ? ws.products : [];
  var journals = Array.isArray(ws.journalEntries) ? ws.journalEntries : [];
  var accounts = Array.isArray(ws.accounts) ? ws.accounts : [];

  var accountMap = {};
  for (var a = 0; a < accounts.length; a++) {
    accountMap[accounts[a].id] = accounts[a].code + ' - ' + accounts[a].name;
  }

  var totalOmzet = 0;
  var totalHpp = 0;
  var totalPajak = 0;
  var paidCount = 0;

  var orderRows = [
    ['No. Invoice', 'Tanggal', 'Mode', 'Pelanggan', 'Metode Bayar', 'Status', 'Subtotal (Rp)', 'Pajak (Rp)', 'Total (Rp)', 'HPP (Rp)'],
  ];

  for (var i = 0; i < orders.length; i++) {
    var o = orders[i];
    var grandTotal = Number(o.grandTotal || 0);
    var cogs = Number(o.totalCogs || 0);
    var tax = Number(o.taxAmount || 0);
    if (o.paymentStatus === 'PAID') {
      totalOmzet += grandTotal;
      totalHpp += cogs;
      totalPajak += tax;
      paidCount += 1;
    }
    orderRows.push([
      o.orderNumber || o.id,
      o.createdAt || '',
      o.mode || '-',
      o.customerName || 'Pelanggan Umum',
      o.paymentMethod || '-',
      o.paymentStatus || '-',
      Number(o.subtotal || 0),
      tax,
      grandTotal,
      cogs,
    ]);
  }

  var productRows = [
    ['SKU', 'Barcode', 'Nama Produk', 'Satuan', 'Harga Jual (Rp)', 'HPP (Rp)', 'Stok', 'Status Aktif'],
  ];
  for (var p = 0; p < products.length; p++) {
    var pr = products[p];
    productRows.push([
      pr.sku || '-',
      pr.barcode || '-',
      pr.name || '-',
      pr.unit || 'pcs',
      Number(pr.sellPrice || 0),
      Number(pr.costPrice || 0),
      Number(pr.stock || 0),
      pr.isActive === false ? 'Nonaktif' : 'Aktif',
    ]);
  }

  var journalRows = [
    ['Tanggal', 'Referensi', 'Keterangan', 'Akun', 'Debit (Rp)', 'Kredit (Rp)'],
  ];
  for (var j = 0; j < journals.length; j++) {
    var jr = journals[j];
    var lines = Array.isArray(jr.lines) ? jr.lines : [];
    for (var l = 0; l < lines.length; l++) {
      var ln = lines[l];
      journalRows.push([
        jr.entryDate || jr.createdAt || '',
        jr.reference || jr.id,
        jr.description || '-',
        accountMap[ln.accountId] || ln.accountId || '-',
        Number(ln.debit || 0),
        Number(ln.credit || 0),
      ]);
    }
  }

  var labaKotor = totalOmzet - totalHpp;
  var annualTurnover = Number(tenant.annualGrossTurnover || totalOmzet);
  var taxableExcess = Math.max(0, annualTurnover - CONFIG.PP20_2026_THRESHOLD_RP);
  var estimasiPphFinal = taxableExcess * 0.005;

  var summaryRows = [
    ['Parameter', 'Nilai'],
    ['Nama Usaha', tenant.name || '-'],
    ['Vertikal UMKM', tenant.vertical || '-'],
    ['Sumber File Backup', sourceFileName],
    ['Waktu Ekspor Backup', exportedAt],
    ['Terakhir Diperbarui di Sheets', Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss') + ' WITA'],
    ['Jumlah Transaksi Lunas', paidCount],
    ['Total Omzet Lunas (Rp)', totalOmzet],
    ['Total HPP / COGS (Rp)', totalHpp],
    ['Laba Kotor (Rp)', labaKotor],
    ['Total Pajak Dipungut (PB1/PPN) (Rp)', totalPajak],
    ['Jumlah Produk Aktif', products.length],
    ['Jumlah Entri Jurnal', journals.length],
  ];

  var taxRows = [
    ['Indikator Perpajakan DJP / Coretax 2026', 'Nilai'],
    ['Entitas Pajak', tenant.taxEntity || 'WP_OP'],
    ['Status PKP', tenant.isPkp ? 'PKP (PPN 11% Efektif DPP Nilai Lain 11/12)' : 'Non-PKP'],
    ['Akumulasi Omzet Tahunan Tercatat (Rp)', annualTurnover],
    ['Batas Bebas PPh Final WP OP PP 20/2026 (Rp)', CONFIG.PP20_2026_THRESHOLD_RP],
    ['Sisa Kuota Bebas Pajak (Rp)', Math.max(0, CONFIG.PP20_2026_THRESHOLD_RP - annualTurnover)],
    ['Omzet Kena PPh Final 0,5% (Rp)', taxableExcess],
    ['Estimasi PPh Final 0,5% Terutang (Rp)', estimasiPphFinal],
  ];

  replaceSheetData_(ss, 'Ringkasan_Omzet', summaryRows);
  replaceSheetData_(ss, 'Transaksi_POS', orderRows);
  replaceSheetData_(ss, 'Stok_Produk', productRows);
  replaceSheetData_(ss, 'Jurnal_Akuntansi', journalRows);
  replaceSheetData_(ss, 'Pajak_PP20_2026', taxRows);
}

function replaceSheetData_(ss, sheetName, rows) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  sheet.clearContents();
  if (rows.length > 0 && rows[0].length > 0) {
    sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
    sheet.getRange(1, 1, 1, rows[0].length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
