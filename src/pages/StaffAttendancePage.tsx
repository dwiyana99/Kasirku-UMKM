import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  FileDown,
  Fingerprint,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  ScanFace,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ModalShell } from '../components/ui/ModalShell';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { useApp } from '../context/AppContext';
import { useUrlSyncedTab } from '../lib/navigation/url-tab-sync';
import {
  detectAttendanceBiometricCapabilities,
  extractFaceDescriptorFromSource,
  extractFaceFromImageFile,
  registerStaffDeviceFingerprint,
  verifyStaffDeviceFingerprint,
  type BiometricHardwareCapabilities,
} from '../lib/hr/biometric-capture';
import {
  averageFaceDescriptors,
  computeFaceDescriptorSimilarityPct,
  DEFAULT_HR_SETTINGS,
  formatCurrentPeriodYm,
  formatLocalDateYmd,
} from '../lib/hr/payroll-attendance-engine';
import { downloadExcelWorkbook } from '../lib/export/excel-spreadsheet';
import type {
  AttendanceStatus,
  AttendanceVerificationMethod,
  StaffAccount,
} from '../types/domain';

type AttendanceTab = 'CLOCK' | 'HISTORY' | 'BIOMETRICS';

const METHOD_LABELS: Record<AttendanceVerificationMethod, string> = {
  FACE_RECOGNITION: 'Wajah (Kamera)',
  FINGERPRINT_LOGIN: 'Sidik Jari Login',
  FINGERPRINT_APP: 'Sidik Jari Perangkat',
  APP_MANUAL: 'Aplikasi / Manual',
};

const STATUS_LABELS: Record<AttendanceStatus, string> = {
  HADIR: 'Hadir',
  TERLAMBAT: 'Terlambat',
  LEMBUR: 'Lembur',
  IZIN: 'Izin',
  SAKIT: 'Sakit',
  ALPA: 'Alpa',
};

function formatClockTime(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function formatDurationMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}j ${m}m` : `${m}m`;
}

export function StaffAttendancePage() {
  const {
    activeWorkspace,
    session,
    navigate,
    updateHrSettings,
    saveStaffBiometricProfile,
    recordStaffAttendanceCheckIn,
    recordStaffAttendanceCheckOut,
    upsertManualStaffAttendance,
  } = useApp();

  const isStaffUser = session.role === 'STAFF';
  const staffList = useMemo(
    () => activeWorkspace.staffAccounts ?? [],
    [activeWorkspace.staffAccounts]
  );
  const activeStaffList = useMemo(() => staffList.filter((s) => s.isActive), [staffList]);
  const biometricsList = useMemo(
    () => activeWorkspace.staffBiometrics ?? [],
    [activeWorkspace.staffBiometrics]
  );
  const attendances = useMemo(
    () => activeWorkspace.staffAttendances ?? [],
    [activeWorkspace.staffAttendances]
  );
  const hrSettings = useMemo(
    () => ({ ...DEFAULT_HR_SETTINGS, ...(activeWorkspace.hrSettings ?? {}) }),
    [activeWorkspace.hrSettings]
  );

  const [activeTab, setActiveTab] = useUrlSyncedTab<AttendanceTab>({
    allowedTabs: ['CLOCK', 'HISTORY', 'BIOMETRICS'],
    defaultTab: 'CLOCK',
    paramKey: 'tab',
  });
  const [selectedStaffId, setSelectedStaffId] = useState<string>(() => {
    if (session.role === 'STAFF' && session.staffId) return session.staffId;
    return activeStaffList[0]?.id ?? '';
  });
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [hwCap, setHwCap] = useState<BiometricHardwareCapabilities>({
    cameraSupported: false,
    fingerprintSupported: false,
  });

  // History filters
  const [periodMonth, setPeriodMonth] = useState<string>(() => formatCurrentPeriodYm());
  const [historyStaffFilter, setHistoryStaffFilter] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');

  // Face Camera Modal (used for both Enroll and Check-In / Check-Out verification)
  const [faceModalMode, setFaceModalMode] = useState<
    null | 'ENROLL' | 'CHECK_IN' | 'CHECK_OUT'
  >(null);
  const [faceTargetStaffId, setFaceTargetStaffId] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedSamples, setCapturedSamples] = useState<
    Array<{ descriptor: number[]; thumbnailDataUrl: string }>
  >([]);
  const [faceVerifyScore, setFaceVerifyScore] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileFallbackRef = useRef<HTMLInputElement | null>(null);

  // Manual Attendance / Overtime Modal (Owner)
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualStaffId, setManualStaffId] = useState('');
  const [manualDate, setManualDate] = useState(() => formatLocalDateYmd());
  const [manualStatus, setManualStatus] = useState<AttendanceStatus>('HADIR');
  const [manualOvertimeMin, setManualOvertimeMin] = useState('0');
  const [manualLateMin, setManualLateMin] = useState('0');
  const [manualApproved, setManualApproved] = useState(true);
  const [manualNotes, setManualNotes] = useState('');

  // HR Settings draft state
  const [workStartInput, setWorkStartInput] = useState(hrSettings.workStartTime);
  const [workEndInput, setWorkEndInput] = useState(hrSettings.workEndTime);
  const [toleranceInput, setToleranceInput] = useState(String(hrSettings.lateToleranceMinutes));
  const [thresholdInput, setThresholdInput] = useState(String(hrSettings.faceMatchThresholdPct));
  const [preferredMethod, setPreferredMethod] = useState(hrSettings.preferredAttendanceMethod);
  const [autoFpLogin, setAutoFpLogin] = useState(hrSettings.autoCheckInOnFingerprintLogin);
  const [allowFallback, setAllowFallback] = useState(hrSettings.allowAppFallbackWhenNoHardware);

  const [fingerprintBusy, setFingerprintBusy] = useState(false);

  const flashNotice = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 5500);
  }, []);

  useEffect(() => {
    void detectAttendanceBiometricCapabilities().then(setHwCap);
  }, []);

  useEffect(() => {
    if (isStaffUser && session.staffId) {
      setSelectedStaffId(session.staffId);
    } else if (!selectedStaffId && activeStaffList.length > 0) {
      setSelectedStaffId(activeStaffList[0].id);
    }
  }, [isStaffUser, session.staffId, selectedStaffId, activeStaffList]);

  useEffect(() => {
    setWorkStartInput(hrSettings.workStartTime);
    setWorkEndInput(hrSettings.workEndTime);
    setToleranceInput(String(hrSettings.lateToleranceMinutes));
    setThresholdInput(String(hrSettings.faceMatchThresholdPct));
    setPreferredMethod(hrSettings.preferredAttendanceMethod);
    setAutoFpLogin(hrSettings.autoCheckInOnFingerprintLogin);
    setAllowFallback(hrSettings.allowAppFallbackWhenNoHardware);
  }, [hrSettings]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Kamera tidak terdeteksi di perangkat ini. Anda tetap bisa mengunggah foto wajah langsung di bawah.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        'Izin kamera ditolak atau kamera sedang dipakai aplikasi lain. Gunakan unggah foto wajah sebagai alternatif.'
      );
    }
  }, []);

  const openFaceModal = (mode: 'ENROLL' | 'CHECK_IN' | 'CHECK_OUT', staffId: string) => {
    setFaceTargetStaffId(staffId);
    setFaceModalMode(mode);
    setCapturedSamples([]);
    setFaceVerifyScore(null);
    setCameraError(null);
    window.setTimeout(() => {
      void startCamera();
    }, 120);
  };

  const closeFaceModal = () => {
    stopCamera();
    setFaceModalMode(null);
    setCapturedSamples([]);
    setFaceVerifyScore(null);
    setCameraError(null);
  };

  const todayYmd = formatLocalDateYmd();
  const selectedStaff = useMemo(
    () => staffList.find((s) => s.id === selectedStaffId) ?? null,
    [staffList, selectedStaffId]
  );
  const selectedBiometric = useMemo(
    () => biometricsList.find((b) => b.staffId === selectedStaffId) ?? null,
    [biometricsList, selectedStaffId]
  );
  const todayRecord = useMemo(
    () => attendances.find((a) => a.staffId === selectedStaffId && a.workDate === todayYmd) ?? null,
    [attendances, selectedStaffId, todayYmd]
  );

  const staffOptions = useMemo(
    () =>
      activeStaffList.map((s) => ({
        value: s.id,
        label: s.fullName,
        sublabel: s.roleTitle,
      })),
    [activeStaffList]
  );

  const handleFaceFrameCaptured = (sample: {
    descriptor: number[];
    thumbnailDataUrl: string;
    brightnessOk: boolean;
  }) => {
    if (!sample.brightnessOk) {
      setCameraError(
        'Pencahayaan wajah terlalu gelap atau terlalu silau. Pastikan wajah terlihat jelas.'
      );
      return;
    }
    setCameraError(null);

    if (faceModalMode === 'ENROLL') {
      const nextSamples = [...capturedSamples, sample];
      setCapturedSamples(nextSamples);
      if (nextSamples.length >= 2) {
        const avgDescriptor = averageFaceDescriptors(nextSamples.map((s) => s.descriptor));
        saveStaffBiometricProfile(faceTargetStaffId, {
          faceEnrolled: true,
          faceDescriptor: avgDescriptor,
          faceThumbnailUrl: nextSamples[nextSamples.length - 1].thumbnailDataUrl,
          faceEnrolledAt: new Date().toISOString(),
        });
        const target = staffList.find((s) => s.id === faceTargetStaffId);
        closeFaceModal();
        flashNotice(
          'success',
          `Pendaftaran wajah "${target?.fullName ?? 'Pegawai'}" berhasil disimpan dan siap dipakai absensi.`
        );
      }
      return;
    }

    // Verification for CHECK_IN or CHECK_OUT
    const bio = biometricsList.find((b) => b.staffId === faceTargetStaffId);
    if (!bio?.faceEnrolled || !bio.faceDescriptor?.length) {
      setCameraError('Pegawai ini belum mendaftarkan wajah terlebih dahulu.');
      return;
    }

    const score = computeFaceDescriptorSimilarityPct(bio.faceDescriptor, sample.descriptor);
    setFaceVerifyScore(score);
    const minScore = hrSettings.faceMatchThresholdPct || 78;
    if (score < minScore) {
      setCameraError(
        `Kecocokan wajah ${score}% (minimal ${minScore}%). Posisikan wajah lurus di dalam bingkai dengan cahaya cukup lalu coba lagi.`
      );
      return;
    }

    const res =
      faceModalMode === 'CHECK_IN'
        ? recordStaffAttendanceCheckIn({
            staffId: faceTargetStaffId,
            method: 'FACE_RECOGNITION',
            faceMatchScorePct: score,
            photoUrl: sample.thumbnailDataUrl,
          })
        : recordStaffAttendanceCheckOut({
            staffId: faceTargetStaffId,
            method: 'FACE_RECOGNITION',
            faceMatchScorePct: score,
            photoUrl: sample.thumbnailDataUrl,
          });

    closeFaceModal();
    if (!res.ok) {
      flashNotice('error', res.error || 'Gagal mencatat absensi wajah.');
    } else {
      flashNotice(
        'success',
        `${faceModalMode === 'CHECK_IN' ? 'Check-In' : 'Check-Out'} Wajah berhasil diverifikasi (kecocokan ${score}%).`
      );
    }
  };

  const handleCaptureFromLiveVideo = () => {
    if (!videoRef.current) return;
    try {
      const sample = extractFaceDescriptorFromSource(videoRef.current);
      handleFaceFrameCaptured(sample);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal mengambil gambar wajah.');
    }
  };

  const handleFaceFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const sample = await extractFaceFromImageFile(file);
      handleFaceFrameCaptured(sample);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal membaca foto wajah.');
    }
  };

  const handleEnrollFingerprint = async (staff: StaffAccount) => {
    setFingerprintBusy(true);
    try {
      const res = await registerStaffDeviceFingerprint({
        staffId: staff.id,
        staffName: staff.fullName,
        staffEmail: staff.email,
      });
      if (!res.ok || !res.credentialId) {
        flashNotice('error', res.error || 'Gagal mendaftarkan sidik jari perangkat.');
        return;
      }
      saveStaffBiometricProfile(staff.id, {
        fingerprintEnrolled: true,
        fingerprintCredentialId: res.credentialId,
        fingerprintDeviceLabel: res.deviceLabel || 'Sensor Sidik Jari Perangkat',
        fingerprintEnrolledAt: new Date().toISOString(),
        autoCheckInOnFingerprintLogin: true,
      });
      flashNotice(
        'success',
        `Sidik jari perangkat untuk "${staff.fullName}" berhasil didaftarkan (${res.deviceLabel}).`
      );
    } finally {
      setFingerprintBusy(false);
    }
  };

  const handleFingerprintClock = async (mode: 'CHECK_IN' | 'CHECK_OUT') => {
    if (!selectedStaff) return;
    if (!selectedBiometric?.fingerprintEnrolled || !selectedBiometric.fingerprintCredentialId) {
      flashNotice(
        'error',
        `Sidik jari "${selectedStaff.fullName}" belum didaftarkan di perangkat ini. Daftar dulu pada tab Pendaftaran Wajah & Sidik Jari.`
      );
      return;
    }
    setFingerprintBusy(true);
    try {
      const verify = await verifyStaffDeviceFingerprint({
        credentialId: selectedBiometric.fingerprintCredentialId,
      });
      if (!verify.ok) {
        flashNotice('error', verify.error || 'Verifikasi sidik jari gagal.');
        return;
      }
      const res =
        mode === 'CHECK_IN'
          ? recordStaffAttendanceCheckIn({
              staffId: selectedStaff.id,
              method: 'FINGERPRINT_APP',
            })
          : recordStaffAttendanceCheckOut({
              staffId: selectedStaff.id,
              method: 'FINGERPRINT_APP',
            });
      if (!res.ok) {
        flashNotice('error', res.error || 'Gagal menyimpan absensi.');
      } else {
        flashNotice(
          'success',
          `${mode === 'CHECK_IN' ? 'Check-In' : 'Check-Out'} via Sidik Jari untuk "${selectedStaff.fullName}" berhasil dicatat.`
        );
      }
    } finally {
      setFingerprintBusy(false);
    }
  };

  const handleAppManualClock = (mode: 'CHECK_IN' | 'CHECK_OUT') => {
    if (!selectedStaff) return;
    const res =
      mode === 'CHECK_IN'
        ? recordStaffAttendanceCheckIn({
            staffId: selectedStaff.id,
            method: 'APP_MANUAL',
            notes: 'Absen aplikasi langsung',
          })
        : recordStaffAttendanceCheckOut({
            staffId: selectedStaff.id,
            method: 'APP_MANUAL',
          });
    if (!res.ok) {
      flashNotice('error', res.error || 'Gagal mencatat absensi.');
    } else {
      flashNotice(
        'success',
        `${mode === 'CHECK_IN' ? 'Check-In' : 'Check-Out'} aplikasi untuk "${selectedStaff.fullName}" berhasil dicatat.`
      );
    }
  };

  const filteredHistory = useMemo(() => {
    return attendances
      .filter((rec) => {
        if (isStaffUser && session.staffId && rec.staffId !== session.staffId) return false;
        if (periodMonth && !rec.workDate.startsWith(periodMonth)) return false;
        if (historyStaffFilter && rec.staffId !== historyStaffFilter) return false;
        if (historyStatusFilter !== 'ALL' && rec.status !== historyStatusFilter) return false;
        return true;
      })
      .sort((a, b) => b.workDate.localeCompare(a.workDate));
  }, [attendances, isStaffUser, session.staffId, periodMonth, historyStaffFilter, historyStatusFilter]);

  const monthSummary = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let lemburMenit = 0;
    let izinSakit = 0;
    for (const r of filteredHistory) {
      if (r.status === 'HADIR' || r.status === 'LEMBUR') hadir += 1;
      if (r.status === 'TERLAMBAT') {
        hadir += 1;
        terlambat += 1;
      }
      if (r.status === 'IZIN' || r.status === 'SAKIT') izinSakit += 1;
      if (r.overtimeMinutes > 0 && r.overtimeApproved) lemburMenit += r.overtimeMinutes;
    }
    return { hadir, terlambat, lemburJam: (lemburMenit / 60).toFixed(1), izinSakit };
  }, [filteredHistory]);

  const handleSaveHrSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateHrSettings({
      workStartTime: workStartInput || '08:00',
      workEndTime: workEndInput || '17:00',
      lateToleranceMinutes: Math.max(0, Math.min(180, Number(toleranceInput) || 15)),
      faceMatchThresholdPct: Math.max(60, Math.min(95, Number(thresholdInput) || 78)),
      preferredAttendanceMethod: preferredMethod,
      autoCheckInOnFingerprintLogin: autoFpLogin,
      allowAppFallbackWhenNoHardware: allowFallback,
    });
    flashNotice('success', 'Pengaturan jam kerja & metode absensi berhasil disimpan.');
  };

  const handleSaveManualAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = manualStaffId || activeStaffList[0]?.id;
    if (!targetId) return;
    const res = upsertManualStaffAttendance({
      staffId: targetId,
      workDate: manualDate,
      status: manualStatus,
      overtimeMinutes: Math.max(0, Number(manualOvertimeMin) || 0),
      lateMinutes: Math.max(0, Number(manualLateMin) || 0),
      overtimeApproved: manualApproved,
      notes: manualNotes,
    });
    if (!res.ok) {
      flashNotice('error', res.error || 'Gagal menyimpan catatan kehadiran.');
      return;
    }
    setManualModalOpen(false);
    flashNotice('success', 'Daftar hadir / lembur pegawai berhasil diperbarui.');
  };

  // Empty gate if owner visits directly without any staff yet
  if (staffList.length === 0) {
    return (
      <AppShell
        title="Absensi & Lembur Pegawai"
        subtitle="Check-In & Check-Out wajah atau sidik jari, daftar hadir, dan rekap lembur pegawai."
      >
        <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-xl p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <UserPlus className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-stone-900">Belum Ada Pegawai Terdaftar</h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              Modul pengelolaan pegawai, absensi wajah/sidik jari, dan penggajian otomatis aktif setelah Anda menambahkan minimal 1 akun pegawai.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/staff')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <UserPlus className="w-4 h-4" strokeWidth={1.75} />
            <span>Tambah Pegawai Sekarang</span>
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={isStaffUser ? 'Absensi & Lembur Saya' : 'Absensi, Daftar Hadir & Lembur Pegawai'}
      subtitle="Check-In dan Check-Out via Pengenalan Wajah atau Sidik Jari Perangkat (termasuk otomatis saat login sidik jari)."
      primaryAction={
        !isStaffUser ? (
          <button
            type="button"
            onClick={() => navigate('/hr/payroll')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 rounded-lg whitespace-nowrap"
          >
            <span>Buka Gaji &amp; Kitir Gaji</span>
          </button>
        ) : undefined
      }
    >
      <div data-testid="staff-attendance-page" className="space-y-6">
        {notice && (
          <div
            role="status"
            className={`flex items-center gap-2.5 px-4 py-3 text-xs sm:text-sm font-medium rounded-xl border ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
            ) : (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" strokeWidth={1.75} />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Clean Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Menu Absensi Pegawai"
          className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-stone-200 rounded-xl w-fit max-w-full"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'CLOCK'}
            data-testid="hr-tab-clock"
            onClick={() => setActiveTab('CLOCK')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
              activeTab === 'CLOCK'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
            }`}
          >
            <ScanFace className="w-4 h-4" strokeWidth={1.75} />
            <span>Check-In &amp; Check-Out</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'HISTORY'}
            data-testid="hr-tab-history"
            onClick={() => setActiveTab('HISTORY')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
              activeTab === 'HISTORY'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
            }`}
          >
            <Clock className="w-4 h-4" strokeWidth={1.75} />
            <span>Daftar Hadir &amp; Lembur ({attendances.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'BIOMETRICS'}
            data-testid="hr-tab-biometrics"
            onClick={() => setActiveTab('BIOMETRICS')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
              activeTab === 'BIOMETRICS'
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
            }`}
          >
            <Settings2 className="w-4 h-4" strokeWidth={1.75} />
            <span>Daftar Wajah, Sidik Jari &amp; Jam Kerja</span>
          </button>
        </div>

        {/* TAB 1: LIVE CHECK-IN & CHECK-OUT TERMINAL */}
        {activeTab === 'CLOCK' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
                <div>
                  <h2 className="text-base font-bold text-stone-900">Absensi Harian Pegawai</h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Tanggal {todayYmd} · Jam kerja standar {hrSettings.workStartTime} - {hrSettings.workEndTime} (toleransi {hrSettings.lateToleranceMinutes} menit)
                  </p>
                </div>
                {!isStaffUser && (
                  <div className="w-full sm:w-64">
                    <SearchableSelect
                      ariaLabel="Pilih pegawai"
                      value={selectedStaffId}
                      onChange={setSelectedStaffId}
                      options={staffOptions}
                      placeholder="Pilih pegawai..."
                      searchPlaceholder="Cari nama pegawai..."
                      allowClear={false}
                    />
                  </div>
                )}
              </div>

              {selectedStaff && (
                <>
                  {/* Today Status Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-stone-50 border border-stone-200 rounded-lg p-4">
                    <div>
                      <p className="text-xs text-stone-500">Pegawai</p>
                      <p className="text-sm font-bold text-stone-900 truncate mt-0.5">
                        {selectedStaff.fullName}
                      </p>
                      <p className="text-xs text-stone-500">{selectedStaff.roleTitle}</p>
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Jam Masuk</p>
                      <p className="text-base font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                        {formatClockTime(todayRecord?.checkInAt)}
                      </p>
                      <p className="text-xs text-stone-500">
                        {todayRecord?.checkInMethod ? METHOD_LABELS[todayRecord.checkInMethod] : 'Belum masuk'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Jam Pulang</p>
                      <p className="text-base font-bold font-mono tabular-nums text-stone-900 mt-0.5">
                        {formatClockTime(todayRecord?.checkOutAt)}
                      </p>
                      <p className="text-xs text-stone-500">
                        {todayRecord?.workMinutes ? formatDurationMinutes(todayRecord.workMinutes) : 'Belum pulang'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Status &amp; Lembur</p>
                      <p
                        className={`text-sm font-bold mt-0.5 ${
                          todayRecord?.status === 'TERLAMBAT'
                            ? 'text-amber-700'
                            : todayRecord?.status === 'LEMBUR' || todayRecord?.status === 'HADIR'
                              ? 'text-emerald-700'
                              : 'text-stone-700'
                        }`}
                      >
                        {todayRecord ? STATUS_LABELS[todayRecord.status] : 'Belum Absen'}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-stone-500">
                        {todayRecord?.overtimeMinutes
                          ? `Lembur ${formatDurationMinutes(todayRecord.overtimeMinutes)}`
                          : todayRecord?.lateMinutes
                            ? `Telat ${todayRecord.lateMinutes} mnt`
                            : 'Siap absen'}
                      </p>
                    </div>
                  </div>

                  {/* Verification Method 1: Face Recognition */}
                  <div className="border border-stone-200 rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                          <ScanFace className="w-5 h-5" strokeWidth={1.75} />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-stone-900">
                            1. Absensi Pengenalan Wajah (Face Recognition)
                          </h3>
                          <p className="text-xs text-stone-600 mt-0.5">
                            {selectedBiometric?.faceEnrolled
                              ? `Wajah sudah terdaftar · Minimal kecocokan ${hrSettings.faceMatchThresholdPct}%.`
                              : 'Pegawai wajib mendaftarkan wajah terlebih dahulu sebelum absen wajah.'}
                          </p>
                        </div>
                      </div>
                      {selectedBiometric?.faceThumbnailUrl && (
                        <img
                          src={selectedBiometric.faceThumbnailUrl}
                          alt={`Wajah terdaftar ${selectedStaff.fullName}`}
                          className="w-11 h-11 rounded-lg object-cover border border-stone-200 shrink-0"
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {!selectedBiometric?.faceEnrolled ? (
                        <button
                          type="button"
                          data-testid="enroll-face-btn"
                          onClick={() => openFaceModal('ENROLL', selectedStaff.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                        >
                          <Camera className="w-4 h-4" strokeWidth={1.75} />
                          <span>Daftar Wajah Sekarang</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(todayRecord?.checkInAt)}
                            data-testid="face-checkin-btn"
                            onClick={() => openFaceModal('CHECK_IN', selectedStaff.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg"
                          >
                            <LogIn className="w-4 h-4" strokeWidth={1.75} />
                            <span>Check-In Wajah</span>
                          </button>
                          <button
                            type="button"
                            disabled={!todayRecord?.checkInAt || Boolean(todayRecord?.checkOutAt)}
                            data-testid="face-checkout-btn"
                            onClick={() => openFaceModal('CHECK_OUT', selectedStaff.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-stone-900 bg-white hover:bg-stone-50 disabled:opacity-50 border border-stone-300 rounded-lg"
                          >
                            <LogOut className="w-4 h-4" strokeWidth={1.75} />
                            <span>Check-Out Wajah</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openFaceModal('ENROLL', selectedStaff.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg"
                          >
                            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Perbarui Foto Wajah</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Verification Method 2: Device Fingerprint / Passkey */}
                  <div className="border border-stone-200 rounded-xl p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-700 shrink-0">
                        <Fingerprint className="w-5 h-5" strokeWidth={1.75} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-stone-900">
                          2. Absensi Sidik Jari Perangkat &amp; Otomatis Saat Login
                        </h3>
                        <p className="text-xs text-stone-600 mt-0.5 leading-relaxed">
                          {hwCap.fingerprintSupported
                            ? selectedBiometric?.fingerprintEnrolled
                              ? `Terdaftar di ${selectedBiometric.fingerprintDeviceLabel || 'perangkat ini'}. ${hrSettings.autoCheckInOnFingerprintLogin ? 'Otomatis Check-In saat pegawai login pakai Sidik Jari / Passkey.' : ''}`
                              : 'Perangkat ini mendukung sensor sidik jari (Touch ID / Windows Hello / Biometrik HP). Daftarkan sekali untuk Check-In instan.'
                            : hwCap.fingerprintReason ||
                              'Perangkat ini tidak mendukung sensor sidik jari biometrik. Gunakan Pengenalan Wajah di atas.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {hwCap.fingerprintSupported ? (
                        selectedBiometric?.fingerprintEnrolled ? (
                          <>
                            <button
                              type="button"
                              disabled={fingerprintBusy || Boolean(todayRecord?.checkInAt)}
                              onClick={() => void handleFingerprintClock('CHECK_IN')}
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg"
                            >
                              <Fingerprint className="w-4 h-4" strokeWidth={1.75} />
                              <span>Check-In Sidik Jari</span>
                            </button>
                            <button
                              type="button"
                              disabled={
                                fingerprintBusy ||
                                !todayRecord?.checkInAt ||
                                Boolean(todayRecord?.checkOutAt)
                              }
                              onClick={() => void handleFingerprintClock('CHECK_OUT')}
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-stone-900 bg-white hover:bg-stone-50 disabled:opacity-50 border border-stone-300 rounded-lg"
                            >
                              <LogOut className="w-4 h-4" strokeWidth={1.75} />
                              <span>Check-Out Sidik Jari</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={fingerprintBusy}
                            onClick={() => void handleEnrollFingerprint(selectedStaff)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg"
                          >
                            <Fingerprint className="w-4 h-4" strokeWidth={1.75} />
                            <span>
                              {fingerprintBusy
                                ? 'Menunggu sensor sidik jari...'
                                : 'Daftar Sidik Jari di Perangkat Ini'}
                            </span>
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-stone-500">
                          Sensor sidik jari tidak aktif di browser/perangkat saat ini.
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Verification Method 3: Standard App Fallback */}
                  {hrSettings.allowAppFallbackWhenNoHardware && (
                    <div className="border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-50/70">
                      <div>
                        <p className="text-xs font-bold text-stone-800">
                          3. Absen Aplikasi Langsung (Cadangan)
                        </p>
                        <p className="text-xs text-stone-500 mt-0.5">
                          Dipakai jika perangkat kasir belum memiliki kamera atau sensor sidik jari.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(todayRecord?.checkInAt)}
                          data-testid="app-checkin-btn"
                          onClick={() => handleAppManualClock('CHECK_IN')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg whitespace-nowrap"
                        >
                          <LogIn className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Check-In Aplikasi</span>
                        </button>
                        <button
                          type="button"
                          disabled={!todayRecord?.checkInAt || Boolean(todayRecord?.checkOutAt)}
                          data-testid="app-checkout-btn"
                          onClick={() => handleAppManualClock('CHECK_OUT')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 disabled:opacity-50 border border-stone-300 rounded-lg whitespace-nowrap"
                        >
                          <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Check-Out Aplikasi</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Right Column: Today's Team Attendance Summary */}
            <aside className="lg:col-span-5 bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200">
                <h3 className="text-sm font-bold text-stone-900">
                  Kehadiran Hari Ini ({todayYmd})
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Pantau siapa yang sudah Check-In, terlambat, atau lembur hari ini.
                </p>
              </div>
              <div className="divide-y divide-stone-100">
                {(isStaffUser && selectedStaff ? [selectedStaff] : activeStaffList).map((stf) => {
                  const rec = attendances.find(
                    (a) => a.staffId === stf.id && a.workDate === todayYmd
                  );
                  const bio = biometricsList.find((b) => b.staffId === stf.id);
                  return (
                    <div
                      key={stf.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-stone-900 truncate">
                          {stf.fullName}
                        </p>
                        <p className="text-xs text-stone-500">
                          {stf.roleTitle} ·{' '}
                          {bio?.faceEnrolled ? 'Wajah Siap' : 'Wajah Belum Daftar'}
                          {bio?.fingerprintEnrolled ? ' · Sidik Jari Siap' : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`text-xs font-semibold ${
                            rec?.status === 'TERLAMBAT'
                              ? 'text-amber-700'
                              : rec
                                ? 'text-emerald-700'
                                : 'text-stone-400'
                          }`}
                        >
                          {rec ? STATUS_LABELS[rec.status] : 'Belum Masuk'}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-stone-600 mt-0.5">
                          {formatClockTime(rec?.checkInAt)} - {formatClockTime(rec?.checkOutAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>
          </div>
        )}

        {/* TAB 2: DAFTAR HADIR & LEMBUR */}
        {activeTab === 'HISTORY' && (
          <div className="space-y-4">
            {/* Monthly KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Total Kehadiran</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
                  {monthSummary.hadir}
                </p>
                <p className="text-xs text-stone-500 mt-0.5">Hari tercatat ({periodMonth})</p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Total Lembur Disetujui</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {monthSummary.lemburJam} jam
                </p>
                <p className="text-xs text-stone-500 mt-0.5">Otomatis masuk hitungan gaji</p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Keterlambatan</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                  {monthSummary.terlambat}x
                </p>
                <p className="text-xs text-stone-500 mt-0.5">Melebihi toleransi {hrSettings.lateToleranceMinutes} mnt</p>
              </div>
              <div className="bg-white border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-500">Izin / Sakit</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-stone-900 mt-1">
                  {monthSummary.izinSakit}
                </p>
                <p className="text-xs text-stone-500 mt-0.5">Hari tercatat</p>
              </div>
            </div>

            {/* Action Bar STRICTLY ABOVE Table */}
            <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    Daftar Hadir &amp; Lembur Pegawai
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Rekap absensi bulanan yang terhubung langsung ke perhitungan uang lembur &amp; kitir gaji.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="month"
                    aria-label="Pilih bulan absensi"
                    value={periodMonth}
                    onChange={(e) => setPeriodMonth(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg"
                  />
                  {!isStaffUser && (
                    <div className="w-48">
                      <SearchableSelect
                        ariaLabel="Filter pegawai"
                        value={historyStaffFilter}
                        onChange={setHistoryStaffFilter}
                        options={staffOptions}
                        placeholder="Semua Pegawai (Opsional)"
                        searchPlaceholder="Cari pegawai..."
                        allowClear
                        clearLabel="Semua Pegawai"
                      />
                    </div>
                  )}
                  <select
                    aria-label="Filter status kehadiran"
                    value={historyStatusFilter}
                    onChange={(e) => setHistoryStatusFilter(e.target.value)}
                    className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                  >
                    <option value="ALL">Semua Status</option>
                    {(Object.keys(STATUS_LABELS) as AttendanceStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  {!isStaffUser && (
                    <button
                      type="button"
                      data-testid="export-attendance-excel-btn"
                      disabled={filteredHistory.length === 0}
                      onClick={() => {
                        downloadExcelWorkbook(`Absensi-Lembur-${periodMonth}.xls`, [
                          {
                            name: 'Absensi & Lembur',
                            headers: [
                              'Tanggal',
                              'Nama Pegawai',
                              'Status',
                              'Jam Masuk',
                              'Jam Pulang',
                              'Terlambat (Menit)',
                              'Lembur (Menit)',
                              'Metode',
                              'Catatan',
                            ],
                            rows: filteredHistory.map((rec) => [
                              rec.workDate,
                              rec.staffName,
                              STATUS_LABELS[rec.status] ?? rec.status,
                              rec.checkInAt ? rec.checkInAt.slice(11, 16) : '-',
                              rec.checkOutAt ? rec.checkOutAt.slice(11, 16) : '-',
                              rec.lateMinutes ?? 0,
                              rec.overtimeMinutes ?? 0,
                              rec.checkInMethod ?? '-',
                              rec.notes ?? '',
                            ]),
                          },
                        ]);
                        flashNotice('success', `Rekap absensi & lembur (${periodMonth}) diunduh sebagai Excel.`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 disabled:opacity-40 border border-stone-200 rounded-lg whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                      <span>Ekspor Excel</span>
                    </button>
                  )}
                  {!isStaffUser && (
                    <button
                      type="button"
                      data-testid="open-manual-attendance-btn"
                      onClick={() => {
                        setManualStaffId(selectedStaffId || activeStaffList[0]?.id || '');
                        setManualDate(todayYmd);
                        setManualStatus('LEMBUR');
                        setManualOvertimeMin('120');
                        setManualLateMin('0');
                        setManualApproved(true);
                        setManualNotes('');
                        setManualModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Catat Hadir / Lembur / Izin</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/70 text-[11px] font-semibold text-stone-500">
                      <th className="px-4 py-3">Tanggal</th>
                      <th className="px-4 py-3">Pegawai</th>
                      <th className="px-4 py-3">Masuk &amp; Metode</th>
                      <th className="px-4 py-3">Pulang</th>
                      <th className="px-4 py-3 text-right">Durasi &amp; Lembur</th>
                      <th className="px-4 py-3">Status</th>
                      {!isStaffUser && <th className="px-4 py-3 text-right">Persetujuan Lembur</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs sm:text-sm">
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isStaffUser ? 6 : 7}
                          className="px-4 py-10 text-center text-stone-500"
                        >
                          Belum ada catatan absensi pada periode {periodMonth}. Lakukan Check-In di tab pertama atau catat hadir/lembur manual.
                        </td>
                      </tr>
                    ) : (
                      filteredHistory.map((rec) => (
                        <tr key={rec.id} className="hover:bg-stone-50/60">
                          <td className="px-4 py-3 font-mono tabular-nums text-stone-700 whitespace-nowrap">
                            {rec.workDate}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-stone-900">{rec.staffName}</p>
                            <p className="text-xs text-stone-500">{rec.roleTitle}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-mono tabular-nums font-medium text-stone-900">
                              {formatClockTime(rec.checkInAt)}
                            </p>
                            <p className="text-xs text-stone-500">
                              {rec.checkInMethod ? METHOD_LABELS[rec.checkInMethod] : 'Manual'}
                              {rec.faceMatchScorePct ? ` · ${rec.faceMatchScorePct}%` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-stone-800 whitespace-nowrap">
                            {formatClockTime(rec.checkOutAt)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <p className="text-stone-900">{formatDurationMinutes(rec.workMinutes)}</p>
                            {rec.overtimeMinutes > 0 && (
                              <p className="text-xs font-semibold text-emerald-700">
                                +{formatDurationMinutes(rec.overtimeMinutes)} lembur
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                rec.status === 'TERLAMBAT'
                                  ? 'text-amber-700'
                                  : rec.status === 'ALPA'
                                    ? 'text-rose-700'
                                    : rec.status === 'HADIR' || rec.status === 'LEMBUR'
                                      ? 'text-emerald-700'
                                      : 'text-stone-600'
                              }`}
                            >
                              {STATUS_LABELS[rec.status]}
                            </span>
                            {rec.lateMinutes > 0 && (
                              <p className="text-[11px] font-mono text-amber-700">
                                Telat {rec.lateMinutes} mnt
                              </p>
                            )}
                          </td>
                          {!isStaffUser && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {rec.overtimeMinutes > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    upsertManualStaffAttendance({
                                      staffId: rec.staffId,
                                      workDate: rec.workDate,
                                      status: rec.status,
                                      overtimeMinutes: rec.overtimeMinutes,
                                      overtimeApproved: !rec.overtimeApproved,
                                    });
                                    flashNotice(
                                      'success',
                                      `Lembur "${rec.staffName}" (${rec.workDate}) ${!rec.overtimeApproved ? 'disetujui untuk dibayar' : 'ditahan sementara'}.`
                                    );
                                  }}
                                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border ${
                                    rec.overtimeApproved
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                      : 'bg-amber-50 border-amber-200 text-amber-800'
                                  }`}
                                >
                                  {rec.overtimeApproved ? 'Lembur Disetujui' : 'Setujui Lembur'}
                                </button>
                              ) : (
                                <span className="text-xs text-stone-400">-</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: BIOMETRICS ENROLLMENT & WORK SHIFT SETTINGS */}
        {activeTab === 'BIOMETRICS' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Biometric Enrollment Table */}
            <section className="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200">
                <h2 className="text-sm font-bold text-stone-900">
                  Pendaftaran Wajah &amp; Sidik Jari Pegawai
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Daftarkan wajah pegawai terlebih dahulu agar absen kamera akurat, atau aktifkan sidik jari perangkat bila didukung HP/laptop.
                </p>
              </div>
              <div className="divide-y divide-stone-100">
                {(isStaffUser && selectedStaff ? [selectedStaff] : activeStaffList).map((stf) => {
                  const bio = biometricsList.find((b) => b.staffId === stf.id);
                  return (
                    <div
                      key={stf.id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {bio?.faceThumbnailUrl ? (
                          <img
                            src={bio.faceThumbnailUrl}
                            alt={stf.fullName}
                            className="w-11 h-11 rounded-lg object-cover border border-stone-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-500 shrink-0">
                            <UserCheck className="w-5 h-5" strokeWidth={1.75} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-900 truncate">
                            {stf.fullName}
                          </p>
                          <p className="text-xs text-stone-500">
                            {stf.roleTitle} ·{' '}
                            <span
                              className={
                                bio?.faceEnrolled
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-amber-700 font-medium'
                              }
                            >
                              {bio?.faceEnrolled ? 'Wajah Terdaftar' : 'Wajah Belum Terdaftar'}
                            </span>{' '}
                            ·{' '}
                            <span
                              className={
                                bio?.fingerprintEnrolled
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-stone-500'
                              }
                            >
                              {bio?.fingerprintEnrolled
                                ? 'Sidik Jari Aktif'
                                : 'Sidik Jari Belum Aktif'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openFaceModal('ENROLL', stf.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg whitespace-nowrap"
                        >
                          <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>{bio?.faceEnrolled ? 'Update Wajah' : 'Daftar Wajah'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!hwCap.fingerprintSupported || fingerprintBusy}
                          onClick={() => void handleEnrollFingerprint(stf)}
                          title={
                            hwCap.fingerprintSupported
                              ? 'Daftarkan sensor sidik jari perangkat ini'
                              : hwCap.fingerprintReason
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-50 disabled:opacity-50 border border-stone-300 rounded-lg whitespace-nowrap"
                        >
                          <Fingerprint className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>{bio?.fingerprintEnrolled ? 'Perbarui Sidik Jari' : 'Daftar Sidik Jari'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Work Shift & Method Policy (Owner Only) */}
            {!isStaffUser && (
              <section className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    Aturan Jam Kerja &amp; Metode Absensi
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Menentukan batas keterlambatan, lembur otomatis, dan auto-absen saat login sidik jari.
                  </p>
                </div>
                <form onSubmit={handleSaveHrSettings} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Jam Masuk Standar
                      </label>
                      <input
                        type="time"
                        value={workStartInput}
                        onChange={(e) => setWorkStartInput(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Jam Pulang Standar
                      </label>
                      <input
                        type="time"
                        value={workEndInput}
                        onChange={(e) => setWorkEndInput(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Toleransi Terlambat (menit)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={180}
                        value={toleranceInput}
                        onChange={(e) => setToleranceInput(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Ambang Cocok Wajah (%)
                      </label>
                      <input
                        type="number"
                        min={60}
                        max={95}
                        value={thresholdInput}
                        onChange={(e) => setThresholdInput(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Prioritas Metode Absensi
                    </label>
                    <select
                      value={preferredMethod}
                      onChange={(e) =>
                        setPreferredMethod(
                          e.target.value as 'AUTO' | 'FACE_RECOGNITION' | 'FINGERPRINT'
                        )
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-stone-200 rounded-lg"
                    >
                      <option value="AUTO">Otomatis (Sesuaikan Kemampuan Perangkat)</option>
                      <option value="FACE_RECOGNITION">Utamakan Pengenalan Wajah (Kamera)</option>
                      <option value="FINGERPRINT">Utamakan Sidik Jari Perangkat</option>
                    </select>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoFpLogin}
                      onChange={(e) => setAutoFpLogin(e.target.checked)}
                      className="mt-0.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>
                      <strong className="text-stone-900">Otomatis Check-In saat Login Sidik Jari / Passkey</strong>
                      <span className="block text-stone-500 mt-0.5">
                        Saat pegawai masuk aplikasi memakai sidik jari/Passkey perangkat, kehadiran hari itu otomatis tercatat.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowFallback}
                      onChange={(e) => setAllowFallback(e.target.checked)}
                      className="mt-0.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>
                      <strong className="text-stone-900">Izinkan Absen Aplikasi Cadangan</strong>
                      <span className="block text-stone-500 mt-0.5">
                        Memudahkan kasir tetap Check-In jika komputer toko belum dilengkapi webcam atau sensor sidik jari.
                      </span>
                    </span>
                  </label>

                  <button
                    type="submit"
                    className="w-full px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    Simpan Pengaturan Absensi
                  </button>
                </form>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Face Enrollment / Verification Camera Modal */}
      <ModalShell
        open={Boolean(faceModalMode)}
        onClose={closeFaceModal}
        headerId="face-modal-header"
        title={
          faceModalMode === 'ENROLL'
            ? 'Pendaftaran Wajah Pegawai'
            : faceModalMode === 'CHECK_IN'
              ? 'Verifikasi Wajah (Check-In)'
              : 'Verifikasi Wajah (Check-Out)'
        }
        subtitle={
          faceModalMode === 'ENROLL'
            ? `Ambil 2 pose wajah jelas (${capturedSamples.length}/2 selesai) untuk menyimpan profil wajah.`
            : 'Posisikan wajah di tengah bingkai kamera lalu tekan tombol verifikasi.'
        }
        maxWidthClass="max-w-lg"
      >
        <div className="p-5 space-y-4">
          {cameraError && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
              {cameraError}
            </div>
          )}

          {faceVerifyScore !== null && (
            <div className="flex items-center justify-between px-3.5 py-2 bg-stone-50 border border-stone-200 rounded-lg text-xs">
              <span className="text-stone-600">Skor Kecocokan Terakhir</span>
              <span className="font-mono font-bold tabular-nums text-stone-900">
                {faceVerifyScore}% (min. {hrSettings.faceMatchThresholdPct}%)
              </span>
            </div>
          )}

          <div className="relative bg-stone-900 rounded-xl overflow-hidden aspect-[4/3] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />
            {/* Clean Face Alignment Guide Oval */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="w-44 h-56 rounded-full border-2 border-dashed border-emerald-400/80" />
            </div>
            {!cameraActive && (
              <div className="absolute inset-0 bg-stone-900/85 flex flex-col items-center justify-center p-4 text-center text-stone-200 gap-2">
                <Camera className="w-8 h-8 text-stone-400" strokeWidth={1.75} />
                <p className="text-xs max-w-xs">
                  Kamera belum aktif. Izinkan akses kamera atau unggah foto wajah di bawah.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileFallbackRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="user"
              onChange={(e) => void handleFaceFileUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileFallbackRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Unggah Foto Wajah (Alternatif)</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeFaceModal}
                className="px-3.5 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!cameraActive}
                onClick={handleCaptureFromLiveVideo}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg"
              >
                <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                <span>
                  {faceModalMode === 'ENROLL'
                    ? `Ambil Sampel Wajah (${capturedSamples.length + 1}/2)`
                    : faceModalMode === 'CHECK_IN'
                      ? 'Cocokkan & Check-In'
                      : 'Cocokkan & Check-Out'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </ModalShell>

      {/* Manual Attendance / Overtime / Leave Modal (Owner) */}
      <ModalShell
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        headerId="manual-att-header"
        title="Catat Hadir, Lembur, Izin atau Sakit"
        subtitle="Gunakan untuk mencatat lembur manual, izin/sakit, atau koreksi kehadiran pegawai."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveManualAttendance} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Pilih Pegawai *
              </label>
              <SearchableSelect
                ariaLabel="Pilih pegawai"
                value={manualStaffId}
                onChange={setManualStaffId}
                options={staffOptions}
                placeholder="Pilih pegawai..."
                searchPlaceholder="Cari pegawai..."
                allowClear={false}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Tanggal *</label>
              <input
                type="date"
                required
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Status *</label>
              <select
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as AttendanceStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-stone-200 rounded-lg"
              >
                {(Object.keys(STATUS_LABELS) as AttendanceStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Durasi Lembur (menit)
              </label>
              <input
                type="number"
                min={0}
                max={720}
                value={manualOvertimeMin}
                onChange={(e) => setManualOvertimeMin(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Terlambat (menit)
              </label>
              <input
                type="number"
                min={0}
                max={480}
                value={manualLateMin}
                onChange={(e) => setManualLateMin(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={manualApproved}
              onChange={(e) => setManualApproved(e.target.checked)}
              className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-600"
            />
            <span>Setujui jam lembur ini agar otomatis dihitung dalam uang lembur bulanan</span>
          </label>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Mis. Lembur stok opname akhir bulan / Surat dokter"
              className="w-full px-3 py-2 text-sm border border-stone-200 rounded-lg"
            />
          </div>

          <div className="pt-3 border-t border-stone-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setManualModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              Simpan Daftar Hadir
            </button>
          </div>
        </form>
      </ModalShell>
    </AppShell>
  );
}
