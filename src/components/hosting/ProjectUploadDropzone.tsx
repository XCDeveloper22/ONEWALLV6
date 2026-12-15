import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  FolderOpen,
  Loader2,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  collectFilesFromDataTransfer,
  formatBytes,
  inspectArchiveUpload,
  prepareDroppedItemsForUpload,
} from '../../services/hostingService';
import type { ArchiveInspectionResult, QueuedUploadFile } from '../../types/hosting';

export interface PreparedUploadBundle {
  mode: 'zip' | 'files';
  label: string;
  zipBase64?: string;
  files?: QueuedUploadFile[];
  inspection: ArchiveInspectionResult;
}

interface ProjectUploadDropzoneProps {
  maxUploadSizeMb: number;
  disabled?: boolean;
  preparedBundle: PreparedUploadBundle | null;
  onPrepared: (bundle: PreparedUploadBundle | null) => void;
}

export function ProjectUploadDropzone({
  maxUploadSizeMb,
  disabled = false,
  preparedBundle,
  onPrepared,
}: ProjectUploadDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function processFiles(rawFiles: File[]) {
    if (disabled || rawFiles.length === 0) return;

    setErrorMessage(null);
    setIsUploading(true);
    setUploadProgress(5);
    setStatusLabel('Validating files locally...');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const prepared = await prepareDroppedItemsForUpload(rawFiles, maxUploadSizeMb);
      setStatusLabel(
        prepared.mode === 'zip'
          ? `Uploading & scanning ${prepared.zipName || 'archive.zip'}...`
          : `Uploading & scanning ${prepared.files?.length ?? 0} project files...`,
      );

      const inspection = await inspectArchiveUpload(
        {
          zipBase64: prepared.zipBase64,
          files: prepared.files,
        },
        {
          signal: controller.signal,
          onProgress: (pct) => setUploadProgress(pct),
        },
      );

      const label =
        prepared.mode === 'zip'
          ? `${prepared.zipName || 'project.zip'} (${formatBytes(prepared.zipSize || inspection.totalBytes)})`
          : `${inspection.fileCount} files (${formatBytes(inspection.totalBytes)})`;

      onPrepared({
        mode: prepared.mode,
        label,
        zipBase64: prepared.zipBase64,
        files: prepared.files,
        inspection,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload inspection failed.';
      setErrorMessage(msg);
      onPrepared(null);
    } finally {
      abortControllerRef.current = null;
      setIsUploading(false);
      setUploadProgress(0);
      setStatusLabel('');
    }
  }

  function handleCancelUpload() {
    abortControllerRef.current?.abort();
  }

  return (
    <div className="space-y-3">
      {/* Hidden File & Folder Pickers */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".zip,.html,.htm,.css,.js,.mjs,.cjs,.ts,.tsx,.jsx,.json,.svg,.png,.jpg,.jpeg,.webp,.gif,.ico,.woff,.woff2,.ttf,.otf,.txt,.md,.xml,.webmanifest,.vue,.svelte,.astro"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          void processFiles(picked);
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        // @ts-expect-error non-standard folder upload attribute supported in Chromium/Firefox/Safari
        webkitdirectory=""
        directory=""
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          void processFiles(picked);
        }}
      />

      {/* Drag and Drop Area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !isUploading) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (disabled || isUploading) return;
          void collectFilesFromDataTransfer(e.dataTransfer).then((files) => processFiles(files));
        }}
        className={`rounded-2xl border-2 border-dashed p-5 sm:p-6 transition-colors ${
          isDragging
            ? 'border-[#881337] bg-[#881337]/8 dark:border-rose-400 dark:bg-rose-500/12'
            : 'border-[#DEC7CE] dark:border-zinc-700 glass-subtle hover:border-[#881337]/50 dark:hover:border-rose-400/50'
        }`}
      >
        {isUploading ? (
          <div className="space-y-3 text-center">
            <div className="flex items-center justify-center gap-2 text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
              <Loader2 className="w-4 h-4 animate-spin text-[#881337] dark:text-rose-400" aria-hidden="true" />
              <span>{statusLabel || 'Scanning upload...'}</span>
            </div>
            <div className="w-full max-w-md mx-auto h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#881337] dark:bg-rose-500 transition-all duration-200"
                style={{ width: `${Math.max(8, uploadProgress)}%` }}
              />
            </div>
            <div className="flex items-center justify-center gap-3 text-xs text-[#6B5058] dark:text-zinc-400">
              <span className="tabular-nums font-semibold">{uploadProgress}%</span>
              <button
                type="button"
                onClick={handleCancelUpload}
                className="px-2.5 py-1 rounded-lg bg-red-500/12 text-red-700 dark:text-red-300 font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-red-500/20"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel Upload</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#881337]/12 dark:bg-rose-500/15 flex items-center justify-center text-[#881337] dark:text-rose-300">
              <UploadCloud className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                Drag and drop a ZIP archive, project folder, or website files
              </p>
              <p className="text-xs text-[#6B5058] dark:text-zinc-400 max-w-lg">
                Supports HTML/CSS/JS, React, Vite, Vue, Svelte, Astro, Next.js static export, images &amp; fonts. Max upload size <span className="tabular-nums font-semibold">{maxUploadSizeMb} MB</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-all disabled:opacity-50"
              >
                <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Choose ZIP or Files</span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => folderInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl glass-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50"
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Select Project Folder</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Upload Error Alert */}
      {errorMessage && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Upload rejected</p>
            <p className="mt-0.5">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Inspected Archive Preview */}
      {preparedBundle && (
        <div className="p-4 rounded-2xl glass-surface border border-[#E6D4D9] dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                  {preparedBundle.label}
                </p>
                <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                  Detected: <span className="font-semibold text-[#881337] dark:text-rose-300">{preparedBundle.inspection.recommendation.label}</span>
                  {' · '}
                  <span className="tabular-nums">{preparedBundle.inspection.fileCount}</span> files
                  {' · '}
                  <span className="tabular-nums">{formatBytes(preparedBundle.inspection.totalBytes)}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onPrepared(null)}
              className="px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold text-red-700 dark:text-red-300 inline-flex items-center gap-1 cursor-pointer hover:bg-red-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{preparedBundle.inspection.recommendation.reason}</span>
          </div>

          {preparedBundle.inspection.warnings.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300 space-y-0.5">
              {preparedBundle.inspection.warnings.map((w, idx) => (
                <p key={idx}>• {w}</p>
              ))}
            </div>
          )}

          {preparedBundle.inspection.blockedFiles.length > 0 && (
            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-[11px] text-red-700 dark:text-red-300 space-y-1">
              <p className="font-semibold">
                Blocked {preparedBundle.inspection.blockedFiles.length} restricted file(s) during security scan:
              </p>
              {preparedBundle.inspection.blockedFiles.slice(0, 6).map((b, idx) => (
                <p key={idx} className="font-mono truncate">
                  {b.path} — {b.reason}
                </p>
              ))}
            </div>
          )}

          {/* File Structure Tree Preview */}
          <div className="rounded-xl bg-black/[0.025] dark:bg-black/35 border border-black/[0.06] dark:border-white/[0.08] max-h-44 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.05]">
            {preparedBundle.inspection.files.slice(0, 120).map((f) => (
              <div
                key={f.path}
                className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
              >
                <span className="font-mono text-[#1C1014] dark:text-zinc-200 truncate">
                  {f.path}
                </span>
                <span className="text-[#6B5058] dark:text-zinc-400 font-mono tabular-nums shrink-0">
                  {formatBytes(f.size)}
                </span>
              </div>
            ))}
            {preparedBundle.inspection.files.length > 120 && (
              <div className="px-3 py-1.5 text-[11px] text-[#6B5058] dark:text-zinc-400">
                +{preparedBundle.inspection.files.length - 120} more files
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
