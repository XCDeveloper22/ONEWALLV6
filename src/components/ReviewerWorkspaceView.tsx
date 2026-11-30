import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  extractStudyFileContent,
  formatStudyFileSize,
  MAX_STUDY_FILES_COUNT,
  MAX_STUDY_SESSION_TOTAL_BYTES,
  REVIEWER_FILE_ACCEPT,
} from '../lib/documentExtractor';
import {
  AiReviewerFunctionError,
  analyzeStudySources,
  deleteSavedStudyMaterial,
  fetchSavedStudyMaterials,
  formatStudyMaterialAsMarkdown,
  generateStudyMaterialFromSources,
  removeUploadedStudySource,
  ReviewerSetupError,
  type ReviewerSetupReason,
  saveStudyMaterialToSupabase,
  updateSavedMaterialQuizProgress,
  uploadStudyFileWithProgress,
} from '../services/reviewerService';
import {
  DEFAULT_REVIEWER_CONFIG,
  type DetectedTopic,
  type DifficultyLevel,
  type FlashcardsOutput,
  type GeneratedStudyMaterial,
  type PracticeExamOutput,
  type QuizAttemptProgress,
  type QuizOutput,
  type QuizQuestionType,
  type ReviewerConfig,
  type ReviewerOutput,
  type ReviewerProgressStage,
  type SavedStudyMaterialRecord,
  type StudyMaterialType,
  type SummaryOutput,
  type SummaryStyle,
  type UploadedStudyFile,
} from '../types/reviewer';
import { FlashcardsDeck } from './reviewer/FlashcardsDeck';
import { QuizRunner } from './reviewer/QuizRunner';
import { ReviewerDocumentView } from './reviewer/ReviewerDocumentView';
import { EdgeFunctionDeployCard, ReviewerSetupCard } from './ReviewerSetupCard';
import { useToast } from './ToastProvider';

interface ReviewerWorkspaceViewProps {
  user: User;
}

type WorkspaceSubTab = 'builder' | 'study' | 'saved';

const MATERIAL_MODE_OPTIONS: ReadonlyArray<{
  id: StudyMaterialType;
  label: string;
  description: string;
  icon: typeof BookOpen;
}> = [
  {
    id: 'reviewer',
    label: 'Reviewer',
    description: 'Structured guide with concepts, definitions, tables & recaps',
    icon: BookOpen,
  },
  {
    id: 'quiz',
    label: 'Quiz',
    description: 'Interactive questions with instant or graded feedback',
    icon: ClipboardCheck,
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    description: 'Active-recall front & back cards with mastery tracking',
    icon: Layers,
  },
  {
    id: 'practice-exam',
    label: 'Practice Exam',
    description: 'Timed exam simulation with question grid & mistake review',
    icon: GraduationCap,
  },
  {
    id: 'summary',
    label: 'Summary',
    description: 'Concise overview, bullet notes, or key terms glossary',
    icon: FileText,
  },
];

const QUIZ_FORMAT_OPTIONS: ReadonlyArray<{ id: QuizQuestionType; label: string }> = [
  { id: 'multiple-choice', label: 'Multiple Choice' },
  { id: 'true-false', label: 'True / False' },
  { id: 'identification', label: 'Identification' },
  { id: 'fill-in-blank', label: 'Fill in the Blanks' },
  { id: 'matching', label: 'Matching Type' },
  { id: 'multiple-select', label: 'Multiple Select' },
  { id: 'mixed', label: 'Mixed Format' },
];

const SUMMARY_STYLE_OPTIONS: ReadonlyArray<{ id: SummaryStyle; label: string }> = [
  { id: 'topic-by-topic', label: 'Topic-by-topic' },
  { id: 'short', label: 'Short summary' },
  { id: 'detailed', label: 'Detailed summary' },
  { id: 'bullet-point', label: 'Bullet-point notes' },
  { id: 'key-terms', label: 'Key terms & definitions' },
  { id: 'important-facts', label: 'Important facts & concepts' },
];

const DIFFICULTY_OPTIONS: ReadonlyArray<{ id: DifficultyLevel; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
  { id: 'mixed', label: 'Mixed' },
];

const STAGE_LABELS: Record<ReviewerProgressStage, string> = {
  idle: '',
  uploading: 'Uploading materials to your private study vault...',
  reading: 'Reading document structure, slides, and text...',
  'analyzing-topics': 'Analyzing topics & concepts from your files...',
  'preparing-questions': 'Preparing grounded questions & explanations...',
  'generating-reviewer': 'Generating structured study material...',
  finalizing: 'Finalizing workspace...',
};

function renderStudyFileIcon(fileType: UploadedStudyFile['fileType']) {
  if (fileType === 'image') {
    return <FileImage className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />;
  }
  if (fileType === 'ppt' || fileType === 'pptx') {
    return <FileSpreadsheet className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />;
  }
  return <FileText className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />;
}

export function ReviewerWorkspaceView({ user }: ReviewerWorkspaceViewProps) {
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<WorkspaceSubTab>('builder');
  const [setupReason, setSetupReason] = useState<ReviewerSetupReason | null>(null);

  const [files, setFiles] = useState<UploadedStudyFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<UploadedStudyFile | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [detectedTopics, setDetectedTopics] = useState<DetectedTopic[]>([]);
  const [analysisNote, setAnalysisNote] = useState<string>('');
  const [analysisWarnings, setAnalysisWarnings] = useState<string[]>([]);
  const [isAnalyzingTopics, setIsAnalyzingTopics] = useState(false);

  const [config, setConfig] = useState<ReviewerConfig>(DEFAULT_REVIEWER_CONFIG);
  const [progressStage, setProgressStage] = useState<ReviewerProgressStage>('idle');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isEdgeFunctionMissing, setIsEdgeFunctionMissing] = useState(false);
  const [isGeneratingMore, setIsGeneratingMore] = useState(false);

  const [activeMaterial, setActiveMaterial] = useState<GeneratedStudyMaterial | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [isSavingMaterial, setIsSavingMaterial] = useState(false);
  const [copiedMaterial, setCopiedMaterial] = useState(false);

  // Saved Study Materials library state
  const [savedMaterials, setSavedMaterials] = useState<SavedStudyMaterialRecord[]>([]);
  const [isLoadingSaved, setIsLoadingSaved] = useState(true);
  const [savedSearch, setSavedSearch] = useState('');
  const [savedTypeFilter, setSavedTypeFilter] = useState<'all' | StudyMaterialType>('all');
  const [deletingSavedId, setDeletingSavedId] = useState<string | null>(null);

  const readyFiles = useMemo(
    () => files.filter((f) => f.status === 'ready' || f.status === 'needs-ocr'),
    [files],
  );
  const isAnyFileBusy = useMemo(
    () => files.some((f) => f.status === 'reading' || f.status === 'uploading'),
    [files],
  );
  const isBusy = progressStage !== 'idle' || isAnalyzingTopics;

  const loadSavedMaterials = useCallback(async () => {
    setIsLoadingSaved(true);
    try {
      const list = await fetchSavedStudyMaterials(user.id);
      setSavedMaterials(list);
      setSetupReason(null);
    } catch (err) {
      if (err instanceof ReviewerSetupError) {
        setSetupReason(err.reason);
      }
    } finally {
      setIsLoadingSaved(false);
    }
  }, [user.id]);

  useEffect(() => {
    void loadSavedMaterials();
  }, [loadSavedMaterials]);

  // Revoke any object URLs on unmount
  useEffect(() => {
    return () => {
      for (const f of files) {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function processIncomingFileList(incomingList: FileList | File[]) {
    const incoming = Array.from(incomingList);
    if (incoming.length === 0) return;

    setUploadError(null);

    if (files.length + incoming.length > MAX_STUDY_FILES_COUNT) {
      setUploadError(`You can upload up to ${MAX_STUDY_FILES_COUNT} study files per session.`);
      return;
    }

    const currentTotalSize = files.reduce((acc, f) => acc + f.sizeBytes, 0);
    const incomingTotalSize = incoming.reduce((acc, f) => acc + f.size, 0);
    if (currentTotalSize + incomingTotalSize > MAX_STUDY_SESSION_TOTAL_BYTES) {
      setUploadError('Combined file size cannot exceed 45 MB per session.');
      return;
    }

    for (const rawFile of incoming) {
      const localId = `file-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const initialEntry: UploadedStudyFile = {
        localId,
        fileName: rawFile.name,
        fileType: 'txt',
        mimeType: rawFile.type || 'application/octet-stream',
        sizeBytes: rawFile.size,
        uploadProgress: 0,
        status: 'reading',
        extractedText: '',
        structureLabel: 'Reading file...',
        sections: [],
        needsVisionOcr: false,
        pageOrSlideCount: 1,
      };

      setFiles((prev) => [...prev, initialEntry]);

      try {
        const extracted = await extractStudyFileContent(rawFile, (pct) => {
          setFiles((prev) =>
            prev.map((item) =>
              item.localId === localId ? { ...item, uploadProgress: Math.round(pct * 0.35) } : item,
            ),
          );
        });

        setFiles((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  fileType: extracted.fileType,
                  mimeType: extracted.mimeType,
                  extractedText: extracted.extractedText,
                  sections: extracted.sections,
                  structureLabel: extracted.structureLabel,
                  needsVisionOcr: extracted.needsVisionOcr,
                  pageOrSlideCount: extracted.pageOrSlideCount,
                  previewUrl: extracted.previewUrl,
                  status: 'uploading',
                  uploadProgress: 38,
                }
              : item,
          ),
        );

        const uploaded = await uploadStudyFileWithProgress({
          userId: user.id,
          file: rawFile,
          fileType: extracted.fileType,
          mimeType: extracted.mimeType,
          structureLabel: extracted.structureLabel,
          pageOrSlideCount: extracted.pageOrSlideCount,
          needsVisionOcr: extracted.needsVisionOcr,
          onProgress: (pct) => {
            setFiles((prev) =>
              prev.map((item) =>
                item.localId === localId
                  ? { ...item, uploadProgress: 38 + Math.round(pct * 0.62) }
                  : item,
              ),
            );
          },
        });

        setFiles((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  sourceId: uploaded.sourceId,
                  storagePath: uploaded.storagePath,
                  uploadProgress: 100,
                  status: extracted.needsVisionOcr ? 'needs-ocr' : 'ready',
                }
              : item,
          ),
        );

        // Reset detected topics when source list changes
        setDetectedTopics([]);
        setAnalysisNote('');
        setAnalysisWarnings([]);
      } catch (err) {
        if (err instanceof ReviewerSetupError) {
          setSetupReason(err.reason);
        }
        const message =
          err instanceof Error ? err.message : `Could not process "${rawFile.name}".`;
        setFiles((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  status: 'error',
                  errorMessage: message,
                  structureLabel: 'Failed',
                }
              : item,
          ),
        );
        setUploadError(message);
      }
    }
  }

  async function handleRemoveFile(target: UploadedStudyFile) {
    if (target.previewUrl) {
      URL.revokeObjectURL(target.previewUrl);
    }
    setFiles((prev) => prev.filter((item) => item.localId !== target.localId));
    setDetectedTopics([]);
    if (target.storagePath || target.sourceId) {
      await removeUploadedStudySource({
        sourceId: target.sourceId,
        userId: user.id,
        storagePath: target.storagePath,
      });
    }
  }

  async function handleAnalyzeTopics() {
    if (readyFiles.length === 0 || isBusy) return;
    setGenerationError(null);
    setIsEdgeFunctionMissing(false);
    setIsAnalyzingTopics(true);
    try {
      const analysis = await analyzeStudySources(readyFiles);
      setDetectedTopics(analysis.topics);
      setAnalysisNote(analysis.combinedSummaryNote);
      setAnalysisWarnings(analysis.unreadableWarnings);
      if (analysis.topics.length > 0) {
        setConfig((prev) => ({
          ...prev,
          selectedTopics:
            prev.selectedTopics.length > 0
              ? prev.selectedTopics
              : analysis.topics.map((t) => t.title),
        }));
      }
      showToast({
        type: 'success',
        title: 'Topics detected',
        message: `Found ${analysis.topics.length} study topic${analysis.topics.length === 1 ? '' : 's'} in your materials.`,
      });
    } catch (err) {
      if (err instanceof AiReviewerFunctionError && err.notDeployed) {
        setIsEdgeFunctionMissing(true);
      }
      const msg =
        err instanceof AiReviewerFunctionError
          ? err.message
          : 'Could not analyze topics right now. Please try again.';
      setGenerationError(msg);
    } finally {
      setIsAnalyzingTopics(false);
    }
  }

  async function runGeneration(
    overrideConfig?: ReviewerConfig,
    existingPrompts?: string[],
    appendMode = false,
  ) {
    const activeConfig = overrideConfig ?? config;

    if (readyFiles.length === 0) {
      setGenerationError('Please upload at least one study file first.');
      return;
    }

    if (
      activeConfig.topicScope === 'selected' &&
      activeConfig.selectedTopics.length === 0
    ) {
      setGenerationError('Please select at least one topic, or switch scope to Whole Document.');
      return;
    }

    setGenerationError(null);
    setIsEdgeFunctionMissing(false);
    if (appendMode) {
      setIsGeneratingMore(true);
    } else {
      setActiveSavedId(null);
      setProgressStage('reading');
    }

    try {
      if (!appendMode) {
        setProgressStage(
          activeConfig.materialType === 'quiz' ||
            activeConfig.materialType === 'practice-exam' ||
            activeConfig.materialType === 'flashcards'
            ? 'preparing-questions'
            : 'generating-reviewer',
        );
      }

      const generated = await generateStudyMaterialFromSources({
        sources: readyFiles,
        config: activeConfig,
        existingQuestionPrompts: existingPrompts,
      });

      if (!appendMode) {
        setProgressStage('finalizing');
      }

      if (
        appendMode &&
        activeMaterial &&
        (activeMaterial.kind === 'quiz' || activeMaterial.kind === 'practice-exam') &&
        (generated.kind === 'quiz' || generated.kind === 'practice-exam')
      ) {
        const mergedQuestions = [
          ...activeMaterial.questions,
          ...generated.questions.map((q, idx) => ({
            ...q,
            id: `${q.id || 'extra'}-${Date.now()}-${idx}`,
          })),
        ];
        setActiveMaterial({
          ...activeMaterial,
          questions: mergedQuestions,
        });
        showToast({
          type: 'success',
          title: 'Questions added',
          message: `Added ${generated.questions.length} more grounded question${generated.questions.length === 1 ? '' : 's'}.`,
        });
      } else {
        setActiveMaterial(generated);
        setSubTab('study');
        showToast({
          type: 'success',
          title: 'Study Material Generated',
          message: 'AI has successfully created your study material and it is ready!',
        });
      }
    } catch (err) {
      if (err instanceof AiReviewerFunctionError && err.notDeployed) {
        setIsEdgeFunctionMissing(true);
      }
      const msg =
        err instanceof AiReviewerFunctionError
          ? err.message
          : 'AI Reviewer is temporarily unavailable. Please try again.';
      setGenerationError(msg);
      showToast({
        type: 'error',
        title: 'Generation interrupted',
        message: msg,
      });
    } finally {
      setProgressStage('idle');
      setIsGeneratingMore(false);
    }
  }

  async function handleSaveActiveMaterial() {
    if (!activeMaterial || isSavingMaterial) return;
    setIsSavingMaterial(true);
    try {
      const title =
        activeMaterial.title?.trim() ||
        `Study ${config.materialType} (${new Date().toLocaleDateString()})`;
      const saved = await saveStudyMaterialToSupabase({
        userId: user.id,
        title,
        config,
        generatedContent: activeMaterial,
        sources: readyFiles,
        detectedTopics,
      });
      setActiveSavedId(saved.id);
      setSavedMaterials((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      showToast({
        type: 'success',
        title: 'Saved to My Study Materials',
        message: 'You can reopen or retry this material anytime.',
      });
    } catch (err) {
      if (err instanceof ReviewerSetupError) {
        setSetupReason(err.reason);
      } else {
        showToast({
          type: 'error',
          title: 'Save failed',
          message: err instanceof Error ? err.message : 'Could not save study material.',
        });
      }
    } finally {
      setIsSavingMaterial(false);
    }
  }

  async function handleCopyActiveMaterial() {
    if (!activeMaterial) return;
    try {
      const markdown = formatStudyMaterialAsMarkdown(activeMaterial);
      await navigator.clipboard.writeText(markdown);
      setCopiedMaterial(true);
      window.setTimeout(() => setCopiedMaterial(false), 2000);
      showToast({ type: 'success', title: 'Copied study content' });
    } catch {
      showToast({ type: 'error', title: 'Could not copy to clipboard' });
    }
  }

  function handleDownloadActiveMaterial() {
    if (!activeMaterial) return;
    const markdown = formatStudyMaterialAsMarkdown(activeMaterial);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = (activeMaterial.title || 'onewall-study-material')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    link.href = url;
    link.download = `${slug || 'study-material'}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleOpenSavedMaterial(record: SavedStudyMaterialRecord) {
    setActiveMaterial(record.generated_content);
    setActiveSavedId(record.id);
    if (record.settings) {
      setConfig({ ...DEFAULT_REVIEWER_CONFIG, ...record.settings });
    }
    if (Array.isArray(record.detected_topics)) {
      setDetectedTopics(record.detected_topics);
    }
    // Restore text snippets as virtual ready files if current file tray is empty so switching modes works cleanly!
    if (files.length === 0 && Array.isArray(record.source_files) && record.source_files.length > 0) {
      const restoredFiles: UploadedStudyFile[] = record.source_files.map((src, idx) => ({
        localId: `restored-${idx}-${Date.now()}`,
        sourceId: src.sourceId,
        fileName: src.fileName,
        fileType: src.fileType,
        mimeType: src.mimeType,
        sizeBytes: src.sizeBytes,
        uploadProgress: 100,
        status: src.needsVisionOcr ? 'needs-ocr' : 'ready',
        storagePath: src.storagePath,
        extractedText: src.extractedTextSnippet || '',
        structureLabel: src.structureLabel || 'Saved source',
        sections: [],
        needsVisionOcr: Boolean(src.needsVisionOcr),
        pageOrSlideCount: 1,
      }));
      setFiles(restoredFiles);
    }
    setSubTab('study');
  }

  async function handleDeleteSavedMaterial(record: SavedStudyMaterialRecord, alsoDeleteSources: boolean) {
    setDeletingSavedId(record.id);
    try {
      await deleteSavedStudyMaterial({
        materialId: record.id,
        userId: user.id,
        deleteStorageFiles: alsoDeleteSources,
        sourceFiles: record.source_files,
      });
      setSavedMaterials((prev) => prev.filter((item) => item.id !== record.id));
      if (activeSavedId === record.id) {
        setActiveSavedId(null);
      }
      showToast({
        type: 'info',
        title: 'Study material deleted',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Could not delete item.',
      });
    } finally {
      setDeletingSavedId(null);
    }
  }

  async function handleQuizCompleted(progress: QuizAttemptProgress) {
    if (!activeSavedId) return;
    try {
      await updateSavedMaterialQuizProgress({
        materialId: activeSavedId,
        userId: user.id,
        progress,
      });
      setSavedMaterials((prev) =>
        prev.map((item) =>
          item.id === activeSavedId ? { ...item, quiz_progress: progress } : item,
        ),
      );
    } catch {
      // Non-blocking progress update
    }
  }

  const filteredSavedMaterials = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return savedMaterials.filter((item) => {
      if (savedTypeFilter !== 'all' && item.material_type !== savedTypeFilter) {
        return false;
      }
      if (!q) return true;
      const inTitle = item.title.toLowerCase().includes(q);
      const inFiles = (item.source_files ?? []).some((s) =>
        s.fileName.toLowerCase().includes(q),
      );
      return inTitle || inFiles;
    });
  }, [savedMaterials, savedSearch, savedTypeFilter]);

  if (setupReason) {
    return (
      <ReviewerSetupCard
        reason={setupReason}
        onRetry={() => {
          setSetupReason(null);
          void loadSavedMaterials();
        }}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100 print:overflow-visible print:bg-white">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-5 sm:py-7 space-y-5 print:max-w-none print:p-0">
        {/* Top Study Workspace Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <GraduationCap className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100 leading-tight">
                AI Reviewer
              </h1>
              <p className="text-xs sm:text-sm text-[#6F545D] dark:text-zinc-400 truncate">
                Upload PDFs, slides, docs, or photos to build grounded study tools
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="AI Reviewer views"
            className="inline-flex p-1 rounded-xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'builder'}
              onClick={() => setSubTab('builder')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                subTab === 'builder'
                  ? 'bg-emerald-600 text-white'
                  : 'text-[#5C434B] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              Upload &amp; Setup
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'study'}
              disabled={!activeMaterial}
              onClick={() => setSubTab('study')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                subTab === 'study'
                  ? 'bg-emerald-600 text-white'
                  : 'text-[#5C434B] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              Study Workspace
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'saved'}
              onClick={() => setSubTab('saved')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                subTab === 'saved'
                  ? 'bg-emerald-600 text-white'
                  : 'text-[#5C434B] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Saved ({savedMaterials.length})</span>
            </button>
          </div>
        </div>

        {/* Real Step-by-Step Progress Banner */}
        {progressStage !== 'idle' && (
          <div
            role="status"
            aria-live="polite"
            className="p-5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 dark:from-emerald-950/60 dark:via-teal-950/50 dark:to-emerald-950/60 border-2 border-emerald-300 dark:border-emerald-700 shadow-xl space-y-3 print:hidden"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-sm font-bold text-emerald-950 dark:text-emerald-100">
                <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-md shrink-0">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold">
                      AI Generating
                    </span>
                    <span className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">Please wait while we process...</span>
                  </div>
                  <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">{STAGE_LABELS[progressStage]}</p>
                </div>
              </div>
            </div>

            {/* Smooth Loading Progress Bar */}
            <div className="w-full bg-emerald-200/70 dark:bg-emerald-900/50 h-2 rounded-full overflow-hidden relative">
              <div
                className="absolute inset-y-0 left-0 bg-emerald-600 rounded-full transition-all duration-500 ease-out"
                style={{
                  width:
                    progressStage === 'reading'
                      ? '25%'
                      : progressStage === 'analyzing-topics'
                        ? '50%'
                        : progressStage === 'preparing-questions' ||
                            progressStage === 'generating-reviewer'
                          ? '75%'
                          : '95%',
                }}
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5 text-[11px] font-semibold">
              {(['reading', 'analyzing-topics', 'generating-reviewer', 'finalizing'] as const).map(
                (stage, idx) => {
                  const stageOrder =
                    progressStage === 'reading'
                      ? 0
                      : progressStage === 'analyzing-topics'
                        ? 1
                        : progressStage === 'preparing-questions' ||
                            progressStage === 'generating-reviewer'
                          ? 2
                          : 3;
                  const done = idx <= stageOrder;
                  const current = idx === stageOrder;
                  const label =
                    idx === 0
                      ? '1. Reading'
                      : idx === 1
                        ? '2. Analyzing'
                        : idx === 2
                          ? '3. Generating'
                          : '4. Finalizing';
                  return (
                    <div
                      key={stage}
                      className={`px-2 py-1.5 rounded-xl text-center transition-all ${
                        current
                          ? 'bg-emerald-600 text-white shadow-md ring-2 ring-emerald-400/50 scale-[1.02]'
                          : done
                            ? 'bg-emerald-700/80 text-white'
                            : 'bg-white/80 dark:bg-zinc-900 text-[#6F545D] dark:text-zinc-400'
                      }`}
                    >
                      {label}
                    </div>
                  );
                },
              )}
            </div>
          </div>
        )}

        {/* TAB 1: UPLOAD & CONFIGURE */}
        {subTab === 'builder' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: File Dropzone, Uploaded Material List & Topic Analysis */}
            <div className="lg:col-span-5 space-y-4">
              <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                    1. Upload Learning Materials
                  </h2>
                  <span className="text-[11px] text-[#6F545D] dark:text-zinc-400">
                    {files.length} / {MAX_STUDY_FILES_COUNT} files
                  </span>
                </div>

                {/* Drag & Drop Surface */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files?.length) {
                      void processIncomingFileList(e.dataTransfer.files);
                    }
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`p-5 rounded-2xl border-2 border-dashed text-center space-y-2.5 cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/35'
                      : 'border-[#DEC7CE] dark:border-zinc-700 hover:border-emerald-500/70 bg-[#FCF9FA] dark:bg-zinc-950/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={REVIEWER_FILE_ACCEPT}
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        void processIncomingFileList(e.target.files);
                        e.target.value = '';
                      }
                    }}
                    className="sr-only"
                    aria-label="Browse study files to upload"
                  />
                  <div className="w-11 h-11 mx-auto rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                    <Upload className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
                      Drag &amp; drop files here, or browse
                    </p>
                    <p className="text-xs text-[#6F545D] dark:text-zinc-400">
                      PDF, Word (.doc, .docx), PowerPoint (.ppt, .pptx), Text (.txt), or study photos (.png, .jpg, .webp) · Max 20 MB per file
                    </p>
                  </div>
                </div>

                {uploadError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{uploadError}</span>
                  </div>
                )}

                {/* Uploaded File Cards */}
                {files.length > 0 && (
                  <ul className="space-y-2.5">
                    {files.map((item) => (
                      <li
                        key={item.localId}
                        className="p-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/60 border border-[#E7D5DA] dark:border-zinc-800 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {item.previewUrl ? (
                              <img
                                src={item.previewUrl}
                                alt={item.fileName}
                                className="w-9 h-9 rounded-lg object-cover border border-[#E7D5DA] dark:border-zinc-700 shrink-0"
                              />
                            ) : (
                              renderStudyFileIcon(item.fileType)
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                                {item.fileName}
                              </p>
                              <p className="text-[11px] text-[#6F545D] dark:text-zinc-400 truncate">
                                {item.fileType.toUpperCase()} · {formatStudyFileSize(item.sizeBytes)} · {item.structureLabel}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {(item.extractedText || item.previewUrl) && (
                              <button
                                type="button"
                                onClick={() => setPreviewFile(item)}
                                title="Preview extracted content"
                                aria-label={`Preview ${item.fileName}`}
                                className="w-8 h-8 rounded-lg hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-[#5C434B] dark:text-zinc-300 flex items-center justify-center cursor-pointer"
                              >
                                <Eye className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleRemoveFile(item)}
                              title="Remove file"
                              aria-label={`Remove ${item.fileName}`}
                              className="w-8 h-8 rounded-lg hover:bg-red-100 dark:hover:bg-red-950/60 text-[#6F545D] hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {(item.status === 'reading' || item.status === 'uploading') && (
                          <div className="space-y-1">
                            <div className="h-1.5 rounded-full bg-[#EFE2E6] dark:bg-zinc-800 overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 transition-all duration-200"
                                style={{ width: `${item.uploadProgress}%` }}
                              />
                            </div>
                            <p className="text-[10px] font-medium text-[#6F545D] dark:text-zinc-400">
                              {item.status === 'reading'
                                ? 'Extracting content...'
                                : `Uploading (${item.uploadProgress}%)...`}
                            </p>
                          </div>
                        )}

                        {item.status === 'error' && item.errorMessage && (
                          <p className="text-[11px] text-red-700 dark:text-red-300">
                            {item.errorMessage}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {/* Detect Topics Action */}
                {readyFiles.length > 0 && (
                  <div className="pt-2 border-t border-[#EFE2E6] dark:border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                        Topics from Material
                      </span>
                      <button
                        type="button"
                        disabled={isBusy || isAnyFileBusy}
                        onClick={() => void handleAnalyzeTopics()}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isAnalyzingTopics && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>
                          {isAnalyzingTopics
                            ? 'Scanning...'
                            : detectedTopics.length > 0
                              ? 'Re-scan Topics'
                              : 'Detect Topics'}
                        </span>
                      </button>
                    </div>

                    {analysisNote && (
                      <p className="text-xs text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                        {analysisNote}
                      </p>
                    )}

                    {analysisWarnings.length > 0 && (
                      <p className="text-xs text-amber-800 dark:text-amber-300">
                        Note: {analysisWarnings.join(' ')}
                      </p>
                    )}

                    {detectedTopics.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({
                                ...prev,
                                topicScope: 'all',
                                selectedTopics: detectedTopics.map((t) => t.title),
                              }))
                            }
                            className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                              config.topicScope === 'all'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-[#5C434B] dark:text-zinc-300'
                            }`}
                          >
                            Whole document
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, topicScope: 'selected' }))
                            }
                            className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                              config.topicScope === 'selected'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-[#5C434B] dark:text-zinc-300'
                            }`}
                          >
                            Selected topics ({config.selectedTopics.length})
                          </button>
                        </div>

                        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                          {detectedTopics.map((topic) => {
                            const checked =
                              config.topicScope === 'all' ||
                              config.selectedTopics.includes(topic.title);
                            return (
                              <label
                                key={topic.id}
                                className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/60 border border-[#E7D5DA] dark:border-zinc-800 cursor-pointer text-xs"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={config.topicScope === 'all'}
                                  onChange={(e) => {
                                    const nextChecked = e.target.checked;
                                    setConfig((prev) => ({
                                      ...prev,
                                      topicScope: 'selected',
                                      selectedTopics: nextChecked
                                        ? [...prev.selectedTopics, topic.title]
                                        : prev.selectedTopics.filter((t) => t !== topic.title),
                                    }));
                                  }}
                                  className="mt-0.5 accent-emerald-600"
                                />
                                <div className="min-w-0">
                                  <p className="font-bold text-[#1C1014] dark:text-zinc-100">
                                    {topic.title}
                                  </p>
                                  <p className="text-[11px] text-[#6F545D] dark:text-zinc-400">
                                    {topic.summary}
                                    {topic.sourceHint ? ` (${topic.sourceHint})` : ''}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Right Column: Clean Configuration Panel */}
            <div className="lg:col-span-7 space-y-4">
              <section className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                    2. Choose What to Generate
                  </h2>
                  <p className="text-xs text-[#6F545D] dark:text-zinc-400 mt-0.5">
                    Pick a study format tailored to your goal.
                  </p>
                </div>

                {/* Mode Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MATERIAL_MODE_OPTIONS.map((mode) => {
                    const Icon = mode.icon;
                    const active = config.materialType === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            materialType: mode.id,
                            timedMode: mode.id === 'practice-exam' ? true : prev.timedMode,
                            feedbackMode:
                              mode.id === 'practice-exam' ? 'after-submit' : prev.feedbackMode,
                          }))
                        }
                        className={`p-3.5 rounded-xl border text-left flex items-start gap-3 cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-600 text-[#1C1014] dark:text-zinc-100'
                            : 'bg-[#FCF9FA] dark:bg-zinc-950/60 border-[#E7D5DA] dark:border-zinc-800 hover:border-emerald-500/50 text-[#1C1014] dark:text-zinc-200'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            active
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-700 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold leading-tight">{mode.label}</p>
                          <p className="text-xs text-[#6F545D] dark:text-zinc-400 mt-0.5 leading-snug">
                            {mode.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Contextual Format Options */}
                {(config.materialType === 'quiz' || config.materialType === 'practice-exam') && (
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                      Question Format
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {QUIZ_FORMAT_OPTIONS.map((fmt) => (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => setConfig((prev) => ({ ...prev, quizType: fmt.id }))}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors border ${
                            config.quizType === fmt.id
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-[#FCF9FA] dark:bg-zinc-950/60 border-[#E7D5DA] dark:border-zinc-800 text-[#5C434B] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {fmt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {config.materialType === 'summary' && (
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                      Summary Format
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {SUMMARY_STYLE_OPTIONS.map((style) => (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, summaryStyle: style.id }))
                          }
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors border ${
                            config.summaryStyle === style.id
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-[#FCF9FA] dark:bg-zinc-950/60 border-[#E7D5DA] dark:border-zinc-800 text-[#5C434B] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {style.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Question / Card Count + Difficulty */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(config.materialType === 'quiz' ||
                    config.materialType === 'practice-exam' ||
                    config.materialType === 'flashcards') && (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                        {config.materialType === 'flashcards' ? 'Flashcard Count' : 'Question Count'}
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[5, 10, 15, 20, 30].map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, questionCount: num }))
                            }
                            className={`min-w-[38px] min-h-[36px] px-2.5 rounded-lg text-xs font-semibold tabular-nums cursor-pointer transition-colors border ${
                              config.questionCount === num
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-[#FCF9FA] dark:bg-zinc-950/60 border-[#E7D5DA] dark:border-zinc-800 text-[#5C434B] dark:text-zinc-300'
                            }`}
                          >
                            {num}
                          </button>
                        ))}
                        <input
                          type="number"
                          min={3}
                          max={40}
                          value={config.questionCount}
                          onChange={(e) => {
                            const val = Math.min(40, Math.max(3, Number(e.target.value) || 5));
                            setConfig((prev) => ({ ...prev, questionCount: val }));
                          }}
                          aria-label="Custom count"
                          className="w-16 min-h-[36px] px-2 rounded-lg bg-[#FCF9FA] dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 text-xs font-semibold text-center tabular-nums"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                      Difficulty Level
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DIFFICULTY_OPTIONS.map((diff) => (
                        <button
                          key={diff.id}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, difficulty: diff.id }))
                          }
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors border ${
                            config.difficulty === diff.id
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-[#FCF9FA] dark:bg-zinc-950/60 border-[#E7D5DA] dark:border-zinc-800 text-[#5C434B] dark:text-zinc-300'
                          }`}
                        >
                          {diff.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Feedback Mode, Timer, Explanations, Language */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EFE2E6] dark:border-zinc-800">
                  {config.materialType === 'quiz' && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                        Answer Feedback
                      </label>
                      <select
                        value={config.feedbackMode}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            feedbackMode: e.target.value as ReviewerConfig['feedbackMode'],
                          }))
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 text-xs font-medium"
                      >
                        <option value="immediate">Immediate (check each question)</option>
                        <option value="after-submit">After full submission</option>
                      </select>
                    </div>
                  )}

                  {(config.materialType === 'quiz' ||
                    config.materialType === 'practice-exam') && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-100">
                        Exam Timer
                      </label>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={
                              config.materialType === 'practice-exam' ? true : config.timedMode
                            }
                            disabled={config.materialType === 'practice-exam'}
                            onChange={(e) =>
                              setConfig((prev) => ({ ...prev, timedMode: e.target.checked }))
                            }
                            className="accent-emerald-600"
                          />
                          <span>Timed</span>
                        </label>
                        {(config.timedMode || config.materialType === 'practice-exam') && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={2}
                              max={180}
                              value={config.timeLimitMinutes}
                              onChange={(e) =>
                                setConfig((prev) => ({
                                  ...prev,
                                  timeLimitMinutes: Math.min(
                                    180,
                                    Math.max(2, Number(e.target.value) || 15),
                                  ),
                                }))
                              }
                              className="w-16 min-h-[36px] px-2 rounded-lg bg-[#FCF9FA] dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 text-xs text-center tabular-nums"
                            />
                            <span className="text-xs text-[#6F545D] dark:text-zinc-400">
                              min
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reviewer-language-select"
                      className="block text-xs font-bold text-[#1C1014] dark:text-zinc-100"
                    >
                      Language
                    </label>
                    <select
                      id="reviewer-language-select"
                      value={config.language}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, language: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 text-xs font-medium"
                    >
                      <option value="English">English</option>
                      <option value="Auto (Match Material)">Match Material Language</option>
                      <option value="Filipino / Tagalog">Filipino / Tagalog</option>
                      <option value="Taglish">Taglish (Mixed)</option>
                      <option value="Spanish">Spanish</option>
                    </select>
                  </div>

                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1C1014] dark:text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.includeExplanations}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            includeExplanations: e.target.checked,
                          }))
                        }
                        className="accent-emerald-600"
                      />
                      <span>Include detailed source-backed explanations</span>
                    </label>
                  </div>
                </div>

                {isEdgeFunctionMissing ? (
                  <EdgeFunctionDeployCard
                    onRetry={() => {
                      setIsEdgeFunctionMissing(false);
                      setGenerationError(null);
                      void runGeneration();
                    }}
                    onDismiss={() => setIsEdgeFunctionMissing(false)}
                  />
                ) : (
                  generationError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      <div className="space-y-1">
                        <p className="font-semibold">{generationError}</p>
                      </div>
                    </div>
                  )
                )}

                {/* Primary Generate CTA */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#6F545D] dark:text-zinc-400">
                    {readyFiles.length === 0
                      ? 'Upload at least 1 study file on the left to begin.'
                      : `${readyFiles.length} source file${readyFiles.length === 1 ? '' : 's'} ready for grounded analysis.`}
                  </p>
                  <button
                    type="button"
                    disabled={readyFiles.length === 0 || isAnyFileBusy || isBusy}
                    onClick={() => void runGeneration()}
                    className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-colors shadow-xs"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Working...</span>
                      </>
                    ) : (
                      <span>
                        Generate{' '}
                        {MATERIAL_MODE_OPTIONS.find((m) => m.id === config.materialType)?.label}
                      </span>
                    )}
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: ACTIVE STUDY WORKSPACE */}
        {subTab === 'study' && activeMaterial && (
          <div className="space-y-5">
            {/* Workspace Actions Bar */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveActiveMaterial()}
                    disabled={isSavingMaterial || Boolean(activeSavedId)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-65 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {activeSavedId ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Saved</span>
                      </>
                    ) : isSavingMaterial ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save Material</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={readyFiles.length === 0 || isBusy}
                    onClick={() => void runGeneration()}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-45 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Regenerate</span>
                  </button>

                  {readyFiles.length > 0 && (
                    <select
                      aria-label="Change difficulty and regenerate"
                      disabled={isBusy}
                      value={config.difficulty}
                      onChange={(e) => {
                        const nextDiff = e.target.value as DifficultyLevel;
                        const nextConfig = { ...config, difficulty: nextDiff };
                        setConfig(nextConfig);
                        void runGeneration(nextConfig);
                      }}
                      className="min-h-[38px] px-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 border border-transparent focus:border-emerald-600"
                    >
                      <option value="easy">Difficulty: Easy</option>
                      <option value="medium">Difficulty: Medium</option>
                      <option value="hard">Difficulty: Hard</option>
                      <option value="mixed">Difficulty: Mixed</option>
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyActiveMaterial()}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedMaterial ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedMaterial ? 'Copied' : 'Copy'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Print / PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadActiveMaterial}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download</span>
                  </button>
                </div>
              </div>

              {/* Quick Convert / Generate from Same Material Strip */}
              {readyFiles.length > 0 && (
                <div className="pt-2.5 border-t border-[#EFE2E6] dark:border-zinc-800 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[#6F545D] dark:text-zinc-400">
                    From same source:
                  </span>
                  {(
                    [
                      { type: 'reviewer', label: 'Reviewer' },
                      { type: 'quiz', label: 'Quiz' },
                      { type: 'flashcards', label: 'Flashcards' },
                      { type: 'practice-exam', label: 'Practice Exam' },
                      { type: 'summary', label: 'Summary' },
                    ] as const
                  )
                    .filter((item) => item.type !== activeMaterial.kind)
                    .map((item) => (
                      <button
                        key={item.type}
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const nextConfig: ReviewerConfig = {
                            ...config,
                            materialType: item.type,
                            timedMode: item.type === 'practice-exam' ? true : config.timedMode,
                            feedbackMode:
                              item.type === 'practice-exam' ? 'after-submit' : config.feedbackMode,
                          };
                          setConfig(nextConfig);
                          void runGeneration(nextConfig);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FCF9FA] dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 border border-[#E7D5DA] dark:border-zinc-700 font-semibold text-[#1C1014] dark:text-zinc-200 cursor-pointer disabled:opacity-45 transition-colors"
                      >
                        Create {item.label}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Active Study Renderer */}
            {(activeMaterial.kind === 'reviewer' || activeMaterial.kind === 'summary') && (
              <ReviewerDocumentView material={activeMaterial as ReviewerOutput | SummaryOutput} />
            )}

            {activeMaterial.kind === 'flashcards' && (
              <FlashcardsDeck material={activeMaterial as FlashcardsOutput} />
            )}

            {(activeMaterial.kind === 'quiz' || activeMaterial.kind === 'practice-exam') && (
              <QuizRunner
                material={activeMaterial as QuizOutput | PracticeExamOutput}
                feedbackMode={config.feedbackMode}
                timedMode={config.timedMode}
                timeLimitMinutes={config.timeLimitMinutes}
                isGeneratingMore={isGeneratingMore}
                onGenerateMoreQuestions={
                  readyFiles.length > 0
                    ? (existingPrompts) => {
                        void runGeneration(
                          { ...config, questionCount: Math.min(10, config.questionCount) },
                          existingPrompts,
                          true,
                        );
                      }
                    : undefined
                }
                onCompleteAttempt={(prog) => void handleQuizCompleted(prog)}
              />
            )}
          </div>
        )}

        {/* TAB 3: SAVED STUDY MATERIALS */}
        {subTab === 'saved' && (
          <section className="space-y-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8B6F78] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={savedSearch}
                  onChange={(e) => setSavedSearch(e.target.value)}
                  placeholder="Search saved reviewers, quizzes, or file names..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter saved material type"
                  value={savedTypeFilter}
                  onChange={(e) =>
                    setSavedTypeFilter(e.target.value as 'all' | StudyMaterialType)
                  }
                  className="min-h-[40px] px-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 text-xs font-semibold"
                >
                  <option value="all">All Types</option>
                  <option value="reviewer">Reviewers</option>
                  <option value="quiz">Quizzes</option>
                  <option value="flashcards">Flashcards</option>
                  <option value="practice-exam">Practice Exams</option>
                  <option value="summary">Summaries</option>
                </select>
                <button
                  type="button"
                  onClick={() => void loadSavedMaterials()}
                  className="min-h-[40px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {isLoadingSaved ? (
              <div className="p-10 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 flex items-center justify-center gap-2 text-sm text-[#6F545D] dark:text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" aria-hidden="true" />
                <span>Loading saved study materials...</span>
              </div>
            ) : filteredSavedMaterials.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 text-center space-y-3">
                <FolderOpen className="w-10 h-10 mx-auto text-[#8B6F78] dark:text-zinc-500" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
                  {savedMaterials.length === 0
                    ? 'No saved study materials yet'
                    : 'No saved materials match your search'}
                </p>
                <p className="text-xs text-[#6F545D] dark:text-zinc-400">
                  Generate a reviewer, quiz, flashcards deck, or practice exam and click Save Material to store it here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredSavedMaterials.map((item) => (
                  <article
                    key={item.id}
                    className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          {item.material_type.replace(/-/g, ' ')}
                        </span>
                        <span className="text-[#6F545D] dark:text-zinc-400">
                          {new Date(item.created_at).toLocaleDateString()}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-[#1C1014] dark:text-zinc-100 leading-snug">
                        {item.title}
                      </h3>

                      {item.source_files?.length > 0 && (
                        <p className="text-xs text-[#6F545D] dark:text-zinc-400 truncate">
                          Sources: {item.source_files.map((s) => s.fileName).join(', ')}
                        </p>
                      )}

                      {item.quiz_progress?.lastScorePercent !== undefined && (
                        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          Last score: {item.quiz_progress.correctCount}/
                          {item.quiz_progress.totalQuestions} ({item.quiz_progress.lastScorePercent}%)
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFE2E6] dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => handleOpenSavedMaterial(item)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        {item.material_type === 'quiz' || item.material_type === 'practice-exam'
                          ? 'Open / Retry'
                          : 'Open Material'}
                      </button>

                      <button
                        type="button"
                        disabled={deletingSavedId === item.id}
                        onClick={() => void handleDeleteSavedMaterial(item, true)}
                        className="min-h-[38px] px-3 rounded-xl text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {deletingSavedId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Delete</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* File Content Preview Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewFile.fileName}`}
        >
          <button
            type="button"
            aria-label="Close preview"
            onClick={() => setPreviewFile(null)}
            className="absolute inset-0 cursor-default"
          />
          <div className="relative z-10 w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 shadow-2xl overflow-hidden">
            <header className="px-4 py-3 border-b border-[#EFE2E6] dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                  {previewFile.fileName}
                </p>
                <p className="text-xs text-[#6F545D] dark:text-zinc-400">
                  {previewFile.structureLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                aria-label="Close preview"
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {previewFile.previewUrl && (
                <img
                  src={previewFile.previewUrl}
                  alt={previewFile.fileName}
                  className="max-h-[60vh] mx-auto rounded-xl border border-[#E7D5DA] dark:border-zinc-800 object-contain"
                />
              )}
              {previewFile.extractedText ? (
                <pre className="text-xs sm:text-sm font-sans whitespace-pre-wrap leading-relaxed text-[#2D1D22] dark:text-zinc-200">
                  {previewFile.extractedText.slice(0, 20_000)}
                </pre>
              ) : !previewFile.previewUrl ? (
                <p className="text-xs text-[#6F545D] dark:text-zinc-400">
                  Visual/scanned PDF — pages will be read directly via AI Vision OCR when generating study materials.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
