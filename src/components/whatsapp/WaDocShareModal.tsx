import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  X,
} from 'lucide-react';
import {
  buildWaMeDirectUrl,
  createShareablePublicDoc,
  type PublicShareDocumentPayload,
} from '../../lib/whatsapp/shareable-wa-doc';

interface WaDocShareModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  recipientLabel?: string;
  defaultPhoneWa?: string;
  payload: PublicShareDocumentPayload | null;
  buildMessage: (shareUrl?: string) => string;
  authToken?: string | null;
}

export function WaDocShareModal({
  open,
  onClose,
  title = 'Kirim Pesan & Link Dokumen via WhatsApp',
  recipientLabel = 'Nomor WhatsApp Tujuan (Opsional)',
  defaultPhoneWa = '',
  payload,
  buildMessage,
  authToken,
}: WaDocShareModalProps) {
  const [phoneWa, setPhoneWa] = useState(defaultPhoneWa);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [creatingLink, setCreatingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !payload) return;
    setPhoneWa(defaultPhoneWa || payload.recipientPhoneWa || '');
    setShareUrl(null);
    setLinkError(null);
    setCopied(false);

    let active = true;
    setCreatingLink(true);
    createShareablePublicDoc(payload, authToken)
      .then((res) => {
        if (!active) return;
        if (res.ok && res.shareUrl) {
          setShareUrl(res.shareUrl);
        } else {
          setLinkError(res.error || 'Tautan online sedang tidak tersedia; pesan teks tetap dapat dikirim.');
        }
      })
      .finally(() => {
        if (active) setCreatingLink(false);
      });

    return () => {
      active = false;
    };
  }, [open, payload, defaultPhoneWa, authToken]);

  if (!open || !payload) return null;

  const message = buildMessage(shareUrl || undefined);
  const waUrl = buildWaMeDirectUrl({ phoneWa, message });

  const handleCopyAll = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="wa-doc-share-modal"
      className="fixed inset-0 z-50 bg-stone-950/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-stone-200 rounded-xl w-full max-w-lg overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-stone-900">{title}</h2>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Gratis tanpa langganan WA API · Langsung buka WhatsApp / WA Business Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela"
            className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Generated Share Link Status */}
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-stone-800">
                <Link2 className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Tautan Rincian + Unduh PDF &amp; Excel</span>
              </span>
              {creatingLink && (
                <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                  <Loader2 className="w-3 h-3 animate-spin" /> Menyiapkan tautan...
                </span>
              )}
            </div>
            {shareUrl ? (
              <div className="flex items-center justify-between gap-2 bg-white border border-stone-200 rounded-md px-2.5 py-1.5">
                <span
                  data-testid="wa-doc-share-url"
                  className="text-[11px] font-mono text-emerald-800 truncate"
                >
                  {shareUrl}
                </span>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="wa-doc-preview-link"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
                >
                  <span>Buka</span>
                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                </a>
              </div>
            ) : linkError ? (
              <p className="text-[11px] text-amber-700">{linkError}</p>
            ) : null}
          </div>

          {/* Recipient Phone Input */}
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              {recipientLabel}
            </label>
            <input
              type="tel"
              value={phoneWa}
              onChange={(e) => setPhoneWa(e.target.value)}
              placeholder="Contoh: 081234567890 (kosongkan untuk pilih kontak di WA)"
              data-testid="wa-doc-phone-input"
              className="w-full px-3 py-2 text-xs font-mono border border-stone-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          {/* Message Preview */}
          <div>
            <p className="text-xs font-semibold text-stone-700 mb-1">Pratinjau Pesan WhatsApp</p>
            <pre
              data-testid="wa-doc-message-preview"
              className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-[11px] text-stone-700 whitespace-pre-wrap font-sans max-h-44 overflow-y-auto leading-relaxed"
            >
              {message}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCopyAll}
            data-testid="wa-doc-copy-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Salin Pesan &amp; Link</span>
              </>
            )}
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="wa-doc-open-wa-link"
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg ${
              creatingLink
                ? 'bg-emerald-400 pointer-events-none'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Kirim via WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  );
}
