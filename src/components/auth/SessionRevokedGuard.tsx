/**
 * Global Single-Device Session Revocation Listener (Zero Neon DB Queries).
 *
 * Listens on the user's lightweight SSE channel (`user:<hash>`) + tab-focus check.
 * When the same account logs in on a new device and chooses "Pindah ke Perangkat Ini",
 * this previous tab is immediately logged out and shown a clear notice so two devices
 * never collide or overwrite each other's session.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ModalShell } from '../ui/ModalShell';
import { resolveMobileRealtimeUrl } from '../../lib/platform/mobile-fetch-bridge';

export function SessionRevokedGuard() {
  const { session, logoutSession, navigate } = useApp();
  const [revokedNotice, setRevokedNotice] = useState<{
    message: string;
    replacedByDevice?: string;
  } | null>(null);
  const handlingRevokeRef = useRef(false);

  const triggerRevokedLogout = useCallback(
    (message: string, replacedByDevice?: string) => {
      if (handlingRevokeRef.current) return;
      handlingRevokeRef.current = true;
      setRevokedNotice({ message, replacedByDevice });
      void logoutSession(null).finally(() => {
        handlingRevokeRef.current = false;
      });
    },
    [logoutSession],
  );

  // 1. Real-time SSE listener for instant cross-device revocation (0-query Neon)
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof EventSource === 'undefined' ||
      session.role === 'GUEST' ||
      !session.realtimeUserChannel ||
      !session.sessionId
    ) {
      return;
    }

    const url = resolveMobileRealtimeUrl(
      `/api/realtime/events?channel=${encodeURIComponent(session.realtimeUserChannel)}`,
    );
    let es: EventSource | null = null;
    try {
      es = new EventSource(url);
      es.addEventListener('SESSION_REVOKED', (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data || '{}')) as {
            payload?: {
              revokedSessionId?: string;
              replacedByDevice?: string;
              message?: string;
            };
          };
          const payload = parsed.payload;
          if (payload?.revokedSessionId && payload.revokedSessionId === session.sessionId) {
            triggerRevokedLogout(
              payload.message ||
                `Akun Anda baru saja masuk di ${payload.replacedByDevice || 'perangkat lain'}. Sesi di perangkat ini otomatis dinonaktifkan.`,
              payload.replacedByDevice,
            );
          }
        } catch {
          // ignore malformed SSE event
        }
      });
    } catch {
      es = null;
    }

    return () => {
      es?.close();
    };
  }, [session.role, session.realtimeUserChannel, session.sessionId, triggerRevokedLogout]);

  // 2. Fallback check when tab regains visibility (in case SSE reconnected while sleeping)
  useEffect(() => {
    if (
      typeof document === 'undefined' ||
      session.role === 'GUEST' ||
      !session.token ||
      !session.sessionId
    ) {
      return;
    }

    const checkStatus = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/auth/session/status', {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (res.status === 401) {
          const data = (await res.json().catch(() => ({}))) as {
            code?: string;
            replacedByDevice?: string;
            error?: string;
          };
          if (data.code === 'SESSION_TAKEN_OVER') {
            triggerRevokedLogout(
              data.error ||
                `Akun Anda telah dipindahkan ke ${data.replacedByDevice || 'perangkat lain'}. Sesi di perangkat ini dinonaktifkan otomatis.`,
              data.replacedByDevice,
            );
          }
        }
      } catch {
        // offline - ignore
      }
    };

    document.addEventListener('visibilitychange', checkStatus);
    return () => {
      document.removeEventListener('visibilitychange', checkStatus);
    };
  }, [session.role, session.token, session.sessionId, triggerRevokedLogout]);

  if (!revokedNotice) return null;

  return (
    <ModalShell
      open={Boolean(revokedNotice)}
      onClose={() => {
        setRevokedNotice(null);
        navigate('/login', { replace: true });
      }}
      headerId="session-revoked-modal-title"
      title="Sesi Dipindahkan ke Perangkat Lain"
      subtitle="Keamanan satu perangkat aktif untuk mencegah bentrok data transaksi."
      testId="session-revoked-modal"
      maxWidthClass="max-w-md"
    >
      <div className="p-6 space-y-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-950">
          <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" strokeWidth={1.75} />
          <p className="leading-relaxed">{revokedNotice.message}</p>
        </div>
        <button
          type="button"
          data-testid="session-revoked-login-btn"
          onClick={() => {
            setRevokedNotice(null);
            navigate('/login', { replace: true });
          }}
          className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
        >
          Kembali ke Halaman Masuk
        </button>
      </div>
    </ModalShell>
  );
}
