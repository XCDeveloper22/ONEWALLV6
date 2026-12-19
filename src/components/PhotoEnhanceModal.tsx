import {
  Check,
  Download,
  Eye,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface Adjustments {
  brightness: number; // -50 .. +50
  contrast: number; // -50 .. +50
  saturation: number; // -100 .. +100
  warmth: number; // -50 .. +50
  sharpness: number; // 0 .. 100
  vignette: number; // 0 .. 100
  grayscale: boolean;
  docBoost: boolean;
  rotation: number; // 0, 90, 180, 270
}

const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  sharpness: 0,
  vignette: 0,
  grayscale: false,
  docBoost: false,
  rotation: 0,
};

const PRESETS: Array<{ id: string; label: string; values: Partial<Adjustments> }> = [
  { id: 'original', label: 'Original', values: { ...DEFAULT_ADJUSTMENTS } },
  {
    id: 'auto',
    label: 'Auto Enhance',
    values: { brightness: 6, contrast: 14, saturation: 14, warmth: 4, sharpness: 28, vignette: 0, grayscale: false, docBoost: false },
  },
  {
    id: 'vivid',
    label: 'Vivid',
    values: { brightness: 4, contrast: 20, saturation: 36, warmth: 6, sharpness: 30, vignette: 8, grayscale: false, docBoost: false },
  },
  {
    id: 'doc',
    label: 'Document Scan',
    values: { brightness: 18, contrast: 38, saturation: -100, warmth: 0, sharpness: 55, vignette: 0, grayscale: true, docBoost: true },
  },
  {
    id: 'portrait',
    label: 'Portrait Soft',
    values: { brightness: 8, contrast: 6, saturation: 8, warmth: 12, sharpness: 12, vignette: 18, grayscale: false, docBoost: false },
  },
  {
    id: 'warm',
    label: 'Warm Film',
    values: { brightness: 4, contrast: 10, saturation: 12, warmth: 24, sharpness: 16, vignette: 22, grayscale: false, docBoost: false },
  },
  {
    id: 'bw',
    label: 'Black & White',
    values: { brightness: 4, contrast: 22, saturation: -100, warmth: 0, sharpness: 24, vignette: 14, grayscale: true, docBoost: false },
  },
];

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function applyPixelAdjustments(
  imageData: ImageData,
  adj: Adjustments,
): void {
  const { data, width, height } = imageData;
  const brightOffset = (adj.brightness / 50) * 65;
  const cVal = (adj.contrast / 50) * 85;
  const contrastFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const satFactor = 1 + adj.saturation / 100;
  const warmthShift = (adj.warmth / 50) * 28;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // Brightness
    r += brightOffset;
    g += brightOffset;
    b += brightOffset;

    // Contrast
    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;

    // Warmth (temperature)
    if (warmthShift !== 0) {
      r += warmthShift;
      g += warmthShift * 0.2;
      b -= warmthShift;
    }

    // Saturation / Grayscale
    if (adj.grayscale) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = luma;
      g = luma;
      b = luma;
    } else if (adj.saturation !== 0) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = luma + (r - luma) * satFactor;
      g = luma + (g - luma) * satFactor;
      b = luma + (b - luma) * satFactor;
    }

    // Clean document scan lift (brightens light paper grays to pure white, deepens ink)
    if (adj.docBoost) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (luma > 165) {
        r = g = b = 255;
      } else if (luma < 90) {
        const dark = Math.max(0, luma * 0.65);
        r = g = b = dark;
      }
    }

    data[i] = clamp255(r);
    data[i + 1] = clamp255(g);
    data[i + 2] = clamp255(b);
  }

  // Real 3x3 unsharp-mask convolution kernel
  if (adj.sharpness > 0 && width > 2 && height > 2) {
    const amount = (adj.sharpness / 100) * 1.15;
    const copy = new Uint8ClampedArray(data);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const idx = (y * width + x) * 4;
        const up = ((y - 1) * width + x) * 4;
        const down = ((y + 1) * width + x) * 4;
        const left = (y * width + (x - 1)) * 4;
        const right = (y * width + (x + 1)) * 4;
        for (let ch = 0; ch < 3; ch += 1) {
          const orig = copy[idx + ch];
          const avg = (copy[up + ch] + copy[down + ch] + copy[left + ch] + copy[right + ch]) * 0.25;
          data[idx + ch] = clamp255(orig + (orig - avg) * amount * 1.8);
        }
      }
    }
  }

  // Subtle radial vignette
  if (adj.vignette > 0) {
    const strength = (adj.vignette / 100) * 0.68;
    const cx = width / 2;
    const cy = height / 2;
    const maxDist = Math.hypot(cx, cy);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const distNorm = Math.hypot(x - cx, y - cy) / maxDist;
        const falloff = Math.max(0, 1 - Math.pow(distNorm, 2.2) * strength);
        const idx = (y * width + x) * 4;
        data[idx] = clamp255(data[idx] * falloff);
        data[idx + 1] = clamp255(data[idx + 1] * falloff);
        data[idx + 2] = clamp255(data[idx + 2] * falloff);
      }
    }
  }
}

function renderToCanvas(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  adj: Adjustments,
  maxDim: number,
): void {
  const rotated = adj.rotation === 90 || adj.rotation === 270;
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const targetSrcW = rotated ? srcH : srcW;
  const targetSrcH = rotated ? srcW : srcH;
  const scale = Math.min(1, maxDim / Math.max(targetSrcW, targetSrcH));
  const outW = Math.max(1, Math.round(targetSrcW * scale));
  const outH = Math.max(1, Math.round(targetSrcH * scale));

  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((adj.rotation * Math.PI) / 180);
  const drawW = rotated ? outH : outW;
  const drawH = rotated ? outW : outH;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const imageData = ctx.getImageData(0, 0, outW, outH);
  applyPixelAdjustments(imageData, adj);
  ctx.putImageData(imageData, 0, 0);
}

interface PhotoEnhanceModalProps {
  imageName: string;
  imageUrl: string;
  onClose: () => void;
  onApply: (result: { name: string; dataUrl: string; base64: string; sizeBytes: number }) => void;
}

export function PhotoEnhanceModal({
  imageName,
  imageUrl,
  onClose,
  onApply,
}: PhotoEnhanceModalProps) {
  const [adj, setAdj] = useState<Adjustments>({ ...DEFAULT_ADJUSTMENTS, ...PRESETS[1].values });
  const [activePreset, setActivePreset] = useState('auto');
  const [showOriginal, setShowOriginal] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      setIsLoaded(true);
    };
    img.src = imageUrl;
    return () => {
      imgRef.current = null;
    };
  }, [imageUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!isLoaded || !imgRef.current || !previewCanvasRef.current) return;
    const effective = showOriginal
      ? { ...DEFAULT_ADJUSTMENTS, rotation: adj.rotation }
      : adj;
    renderToCanvas(imgRef.current, previewCanvasRef.current, effective, 960);
  }, [isLoaded, adj, showOriginal]);

  function selectPreset(presetId: string) {
    const found = PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePreset(presetId);
    setAdj((prev) => ({
      ...DEFAULT_ADJUSTMENTS,
      ...found.values,
      rotation: prev.rotation,
    }));
  }

  function updateSlider<K extends keyof Adjustments>(key: K, value: Adjustments[K]) {
    setActivePreset('custom');
    setAdj((prev) => ({ ...prev, [key]: value }));
  }

  function buildOutput(): { name: string; dataUrl: string; base64: string; sizeBytes: number } | null {
    if (!imgRef.current) return null;
    const offscreen = document.createElement('canvas');
    renderToCanvas(imgRef.current, offscreen, adj, 1800);
    const dataUrl = offscreen.toDataURL('image/png');
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    if (!base64) return null;
    const stem = imageName.replace(/\.[^.]+$/, '') || 'photo';
    const safeName = stem.endsWith('-enhanced') ? `${stem}.png` : `${stem}-enhanced.png`;
    const sizeBytes = Math.round((base64.length * 3) / 4);
    return { name: safeName, dataUrl, base64, sizeBytes };
  }

  function handleDownload() {
    setIsExporting(true);
    window.setTimeout(() => {
      const out = buildOutput();
      setIsExporting(false);
      if (!out) return;
      const a = document.createElement('a');
      a.href = out.dataUrl;
      a.download = out.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }, 10);
  }

  function handleApplyToChat() {
    setIsExporting(true);
    window.setTimeout(() => {
      const out = buildOutput();
      setIsExporting(false);
      if (!out) return;
      onApply(out);
    }, 10);
  }

  const sliderConfigs: Array<{
    key: 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'sharpness' | 'vignette';
    label: string;
    min: number;
    max: number;
  }> = [
    { key: 'brightness', label: 'Brightness', min: -50, max: 50 },
    { key: 'contrast', label: 'Contrast', min: -50, max: 50 },
    { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
    { key: 'warmth', label: 'Warmth', min: -50, max: 50 },
    { key: 'sharpness', label: 'Sharpness', min: 0, max: 100 },
    { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Photo Enhance Studio"
    >
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl border border-black/[0.10] dark:border-white/[0.12] bg-white dark:bg-[#14161D] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <header className="shrink-0 h-14 px-4 sm:px-5 border-b border-black/[0.08] dark:border-white/[0.10] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-[#181014] dark:text-zinc-50 truncate">
              Enhance Photo
            </h2>
            <span className="hidden sm:inline text-[12.5px] text-[#6B5058] dark:text-zinc-400 truncate max-w-[240px]">
              · {imageName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onMouseDown={() => setShowOriginal(true)}
              onMouseUp={() => setShowOriginal(false)}
              onMouseLeave={() => setShowOriginal(false)}
              onTouchStart={() => setShowOriginal(true)}
              onTouchEnd={() => setShowOriginal(false)}
              onClick={() => setShowOriginal((v) => !v)}
              className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-[12.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                showOriginal
                  ? 'border-[#881337]/40 bg-[#881337]/10 text-[#881337] dark:text-rose-300'
                  : 'border-black/[0.09] dark:border-white/[0.12] text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
              title="Toggle original preview"
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showOriginal ? 'Original' : 'Compare'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo enhancer"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1fr_290px]">
          {/* Preview Canvas */}
          <div className="min-h-[260px] sm:min-h-[380px] bg-zinc-950/95 flex items-center justify-center p-4 relative overflow-hidden">
            {showOriginal && (
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 text-white text-[11.5px] font-medium">
                Original
              </span>
            )}
            <canvas
              ref={previewCanvasRef}
              className="max-w-full max-h-[56vh] rounded-xl object-contain shadow-lg"
            />
          </div>

          {/* Controls */}
          <div className="border-t lg:border-t-0 lg:border-l border-black/[0.08] dark:border-white/[0.10] p-4 space-y-5 overflow-y-auto bg-[#FAFAFB] dark:bg-[#171922]">
            {/* Presets */}
            <div className="space-y-2">
              <p className="text-[12px] font-semibold text-[#5C434B] dark:text-zinc-400">
                Presets
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((preset) => {
                  const active = activePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => selectPreset(preset.id)}
                      className={`h-8 px-2.5 rounded-lg text-[12px] font-medium text-left truncate transition-colors border cursor-pointer ${
                        active
                          ? 'bg-[#881337] text-white border-[#881337]'
                          : 'bg-white dark:bg-[#1F222C] text-[#22171B] dark:text-zinc-200 border-black/[0.08] dark:border-white/[0.10] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#5C434B] dark:text-zinc-400">
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  Adjustments
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setAdj((prev) => ({ ...prev, rotation: (prev.rotation + 90) % 360 }))
                    }
                    title="Rotate 90 degrees"
                    aria-label="Rotate 90 degrees"
                    className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPreset('original')}
                    title="Reset adjustments"
                    aria-label="Reset adjustments"
                    className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {sliderConfigs.map((cfg) => (
                <label key={cfg.key} className="block space-y-1">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[#2A1C21] dark:text-zinc-200">{cfg.label}</span>
                    <span className="font-mono tabular-nums text-[#6B5058] dark:text-zinc-400">
                      {adj[cfg.key] > 0 && cfg.min < 0 ? `+${adj[cfg.key]}` : adj[cfg.key]}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={cfg.min}
                    max={cfg.max}
                    value={adj[cfg.key]}
                    onChange={(e) => updateSlider(cfg.key, Number(e.target.value))}
                    className="w-full accent-[#881337] cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="shrink-0 px-4 sm:px-5 py-3 border-t border-black/[0.08] dark:border-white/[0.10] flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#14161D]">
          <p className="text-[11.5px] text-[#6B5058] dark:text-zinc-400">
            Enhanced privately in your browser.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!isLoaded || isExporting}
              onClick={handleDownload}
              className="h-9 px-3.5 rounded-xl border border-black/[0.10] dark:border-white/[0.12] text-[13px] font-medium text-[#22171B] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download</span>
            </button>
            <button
              type="button"
              disabled={!isLoaded || isExporting}
              onClick={handleApplyToChat}
              className="h-9 px-4 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Use in chat</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
