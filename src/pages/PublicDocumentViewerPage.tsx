import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import {
  buildWaMeDirectUrl,
  type PublicShareDocType,
  type StoredPublicShareDocument,
} from '../lib/whatsapp/shareable-wa-doc';
import {
  downloadExcelWorkbook,
  type ExcelSheetDefinition,
} from '../lib/export/excel-spreadsheet';
import {
  buildStructuredReportPdfDoc,
  slugifyPdfFilenamePart,
} from '../lib/pdf/pdf-share-service';

const DOC_TYPE_LABEL: Record<PublicShareDocType, string> = {
  PURCHASE_ORDER: 'Purchase Order (PO) Supplier',
  SALES_RECEIPT: 'Nota Transaksi Pelanggan',
  KASBON_RECEIPT: 'Kuitansi Pembayaran Kasbon',
  SALES_RETURN: 'Bukti Retur Penjualan',
  FINANCIAL_REPORT: 'Laporan Keuangan & Pajak',
};

export function PublicDocumentViewerPage({ token }: { token: string }) {
  const [doc, setDoc] = useState<StoredPublicShareDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);

    fetch(`/api/public-docs/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          document?: StoredPublicShareDocument;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.document) {
          setErrorMsg(
            data.error ||
              'Dokumen tidak ditemukan atau masa berlaku tautan (30 hari) sudah berakhir.'
          );
          setDoc(null);
        } else {
          setDoc(data.document);
        }
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('Gagal memuat rincian dokumen. Periksa koneksi internet Anda lalu muat ulang.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, reloadTick]);

  const handleDownloadPdf = () => {
    if (!doc) return;
    const pdfDoc = buildStructuredReportPdfDoc({
      tenantName: doc.tenantName,
      reportTitle: `${doc.title} (${doc.documentNumber})`,
      periodLabel: doc.issuedAt,
      kpis: doc.kpis.map((k) => ({ label: k.label, value: k.value })),
      sections: doc.sections.map((sec) => ({
        title: sec.title,
        rows: sec.rows.map((r) => {
          const left = r.cols.slice(0, Math.max(1, r.cols.length - 1)).join(' · ');
          const right = r.cols.length > 1 ? String(r.cols[r.cols.length - 1]) : '';
          return {
            label: left,
            value: right,
            bold: r.bold,
          };
        }),
      })),
      footerNote:
        doc.footerNote ||
        `Dokumen resmi dari ${doc.tenantName}${doc.tenantAddress ? ` · ${doc.tenantAddress}` : ''}`,
    });
    const fileName = `${slugifyPdfFilenamePart(doc.documentNumber)}-${slugifyPdfFilenamePart(doc.tenantName)}.pdf`;
    pdfDoc.save(fileName);
    setDownloadNotice(`File PDF (${fileName}) berhasil diunduh.`);
  };

  const handleDownloadExcel = () => {
    if (!doc) return;
    const sheets: ExcelSheetDefinition[] = doc.sections.map((sec, i) => ({
      name: sec.title || `Rincian ${i + 1}`,
      headers: sec.headers,
      rows: sec.rows.map((r) =>
        r.cols.map((val) => ({
          value: val,
          type: typeof val === 'number' ? 'Number' : 'String',
          bold: r.bold,
        }))
      ),
    }));

    // Prepend Summary Sheet if KPIs exist
    if (doc.kpis.length > 0) {
      sheets.unshift({
        name: 'Ringkasan',
        headers: ['Keterangan', 'Nilai'],
        rows: [
          ['Nama Usaha', doc.tenantName],
          ['Jenis Dokumen', DOC_TYPE_LABEL[doc.docType]],
          ['Nomor Dokumen', doc.documentNumber],
          ['Tanggal', doc.issuedAt],
          ...(doc.recipientName ? [['Penerima / Tujuan', doc.recipientName]] : []),
          ...doc.kpis.map((k) => [{ value: k.label, bold: true }, { value: k.value, bold: true }]),
        ],
      });
    }

    const fileName = downloadExcelWorkbook(
      `${doc.documentNumber}-${doc.tenantName}`,
      sheets
    );
    setDownloadNotice(`File Excel (${fileName}) berhasil diunduh.`);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] dark:bg-stone-950 flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-5 py-4 text-xs font-semibold text-stone-700 dark:text-stone-200">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600" strokeWidth={1.75} />
          <span>Membuka rincian dokumen...</span>
        </div>
      </div>
    );
  }

  if (errorMsg || !doc) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] dark:bg-stone-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-7 text-center space-y-3.5">
          <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" strokeWidth={1.75} />
          <h1 className="text-base font-bold text-stone-900 dark:text-stone-100">
            Tautan Dokumen Tidak Tersedia
          </h1>
          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">{errorMsg}</p>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
            Jika nota dibuat sebelum pembaruan tautan permanen, minta kasir atau pemilik usaha untuk
            membagikan ulang nota dari menu Riwayat Transaksi.
          </p>
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            Muat Ulang Dokumen
          </button>
        </div>
      </div>
    );
  }

  const replyWaUrl = doc.tenantPhoneWa
    ? buildWaMeDirectUrl({
        phoneWa: doc.tenantPhoneWa,
        message: `Halo ${doc.tenantName}, saya sudah menerima dokumen ${doc.documentNumber} (${doc.title}).`,
      })
    : null;

  return (
    <div
      data-testid="public-document-viewer"
      className="min-h-screen bg-[#FAFAF9] text-stone-900 py-6 px-4 sm:px-6"
    >
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Top Action Bar */}
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              {DOC_TYPE_LABEL[doc.docType]}
            </p>
            <h1 className="text-lg sm:text-xl font-bold text-stone-900 tracking-tight break-words">
              {doc.title}
            </h1>
            <p className="text-xs text-stone-500">
              <strong className="text-stone-800">{doc.tenantName}</strong>
              {doc.tenantAddress ? ` · ${doc.tenantAddress}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            <button
              type="button"
              data-testid="public-doc-download-pdf-btn"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <FileDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Unduh PDF</span>
            </button>
            <button
              type="button"
              data-testid="public-doc-download-excel-btn"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-200 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
              <span>Unduh Excel</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg"
              aria-label="Cetak Halaman"
            >
              <Printer className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {downloadNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 print:hidden"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" strokeWidth={1.75} />
              <span>{downloadNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setDownloadNotice(null)}
              className="text-emerald-700 font-semibold hover:underline"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Document Metadata & KPI Strip */}
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                No. Dokumen:{' '}
                <strong className="font-mono text-stone-900">{doc.documentNumber}</strong>
              </span>
              <span>
                Tanggal: <strong className="text-stone-900">{doc.issuedAt}</strong>
              </span>
              {doc.recipientName && (
                <span>
                  Untuk: <strong className="text-stone-900">{doc.recipientName}</strong>
                </span>
              )}
            </div>
            {doc.statusLabel && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                {doc.statusLabel}
              </span>
            )}
          </div>

          {doc.kpis.length > 0 && (
            <div
              className={`grid grid-cols-2 ${
                doc.kpis.length >= 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              } divide-y sm:divide-y-0 sm:divide-x divide-stone-200`}
            >
              {doc.kpis.map((kpi, idx) => {
                const spanFullOnMobile =
                  doc.kpis.length % 2 === 1 && idx === doc.kpis.length - 1;
                return (
                  <div
                    key={idx}
                    className={`p-3.5 sm:p-4 ${spanFullOnMobile ? 'col-span-2 sm:col-span-1' : ''}`}
                  >
                    <p className="text-[11px] text-stone-500">{kpi.label}</p>
                    <p
                      className={`mt-1 text-sm sm:text-base font-bold font-mono tabular-nums ${
                        kpi.tone === 'positive'
                          ? 'text-emerald-700'
                          : kpi.tone === 'danger'
                          ? 'text-rose-700'
                          : kpi.tone === 'warning'
                          ? 'text-amber-700'
                          : 'text-stone-900'
                      }`}
                    >
                      {kpi.value}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {doc.summaryNote && (
            <div className="px-5 py-3 border-t border-stone-200 bg-stone-50/40 text-xs text-stone-600 leading-relaxed">
              {doc.summaryNote}
            </div>
          )}
        </div>

        {/* Structured Sections & Tables */}
        {doc.sections.map((section, sIdx) => (
          <section
            key={sIdx}
            className="bg-white border border-stone-200 rounded-xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-stone-200">
              <h2 className="text-sm font-bold text-stone-900">{section.title}</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                {section.headers.length > 0 && (
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[11px] font-semibold text-stone-500">
                      {section.headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className={`px-3 sm:px-4 py-2.5 whitespace-nowrap ${
                            hIdx === section.headers.length - 1 ? 'text-right' : 'text-left'
                          }`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody className="divide-y divide-stone-100">
                  {section.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={row.bold ? 'bg-stone-50/70 font-semibold text-stone-900' : 'text-stone-700'}
                    >
                      {row.cols.map((col, cIdx) => {
                        const isLast = cIdx === row.cols.length - 1;
                        return (
                          <td
                            key={cIdx}
                            className={`px-3 sm:px-4 py-2.5 ${
                              isLast
                                ? 'text-right font-mono tabular-nums whitespace-nowrap'
                                : cIdx > 0
                                ? 'whitespace-nowrap'
                                : ''
                            }`}
                          >
                            {col}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}

        {/* Footer & Direct Reply via WA */}
        <footer className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-stone-500">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="text-stone-700 font-medium">
                {doc.footerNote || `Dokumen digital resmi dari ${doc.tenantName}`}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-relaxed">
                Tautan ini bersifat baca-saja dan otomatis kedaluwarsa pada{' '}
                <strong className="text-stone-700">
                  {new Date(doc.expiresAt).toLocaleDateString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </strong>{' '}
                (masa berlaku 30 hari). Gunakan tombol <strong className="text-stone-700">Unduh PDF</strong> atau{' '}
                <strong className="text-stone-700">Unduh Excel</strong> di atas untuk menyimpan salinan permanen sebelum tautan berakhir.
              </p>
            </div>
          </div>

          {replyWaUrl && (
            <a
              href={replyWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap print:hidden"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Balas ke WhatsApp Toko</span>
            </a>
          )}
        </footer>
      </div>
    </div>
  );
}
