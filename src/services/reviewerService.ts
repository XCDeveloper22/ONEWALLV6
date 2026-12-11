import { SUPABASE_PUBLIC_KEY, SUPABASE_URL, supabase } from '../supabaseClient';
import type {
  DetectedTopic,
  FlashcardsOutput,
  GeneratedStudyMaterial,
  MaterialAnalysisResult,
  PracticeExamOutput,
  QuizAttemptProgress,
  QuizOutput,
  ReviewerConfig,
  ReviewerOutput,
  SavedSourceReference,
  SavedStudyMaterialRecord,
  SummaryOutput,
  UploadedStudyFile,
} from '../types/reviewer';

export const AI_REVIEWER_BUCKET = 'ai-reviewer-files';
export const AI_REVIEWER_HIGH_DEMAND_MESSAGE =
  'AI Reviewer is temporarily unavailable right now. Please try again in a moment.';

export type ReviewerSetupReason = 'missing_schema' | 'permission_denied';

export class ReviewerSetupError extends Error {
  reason: ReviewerSetupReason;

  constructor(reason: ReviewerSetupReason, message: string) {
    super(message);
    this.name = 'ReviewerSetupError';
    this.reason = reason;
  }
}

export class AiReviewerFunctionError extends Error {
  status: number;
  notDeployed: boolean;
  retryable: boolean;
  code?: string;

  constructor(
    message: string,
    status = 500,
    notDeployed = false,
    retryable = false,
    code?: string,
  ) {
    super(message);
    this.name = 'AiReviewerFunctionError';
    this.status = status;
    this.notDeployed = notDeployed;
    this.retryable = retryable;
    this.code = code;
  }
}

export const AI_REVIEWER_SETUP_SQL = `-- ONEWALL AI Reviewer: Study Sources, Saved Materials & Private Storage Bucket
create table if not exists public.ai_reviewer_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null,
  file_type text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  storage_path text not null default '',
  structure_label text not null default '',
  page_or_slide_count integer not null default 1,
  needs_vision_ocr boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_reviewer_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  material_type text not null,
  settings jsonb not null default '{}'::jsonb,
  generated_content jsonb not null default '{}'::jsonb,
  source_files jsonb not null default '[]'::jsonb,
  detected_topics jsonb not null default '[]'::jsonb,
  quiz_progress jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_reviewer_sources_user_id
  on public.ai_reviewer_sources (user_id, created_at desc);

create index if not exists idx_ai_reviewer_materials_user_id
  on public.ai_reviewer_materials (user_id, created_at desc);

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.ai_reviewer_sources to authenticated;
grant select, insert, update, delete on table public.ai_reviewer_materials to authenticated;

alter table public.ai_reviewer_sources enable row level security;
alter table public.ai_reviewer_materials enable row level security;

drop policy if exists "Users read own reviewer sources" on public.ai_reviewer_sources;
create policy "Users read own reviewer sources"
  on public.ai_reviewer_sources for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own reviewer sources" on public.ai_reviewer_sources;
create policy "Users insert own reviewer sources"
  on public.ai_reviewer_sources for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own reviewer sources" on public.ai_reviewer_sources;
create policy "Users delete own reviewer sources"
  on public.ai_reviewer_sources for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users read own saved materials" on public.ai_reviewer_materials;
create policy "Users read own saved materials"
  on public.ai_reviewer_materials for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own saved materials" on public.ai_reviewer_materials;
create policy "Users insert own saved materials"
  on public.ai_reviewer_materials for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own saved materials" on public.ai_reviewer_materials;
create policy "Users update own saved materials"
  on public.ai_reviewer_materials for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own saved materials" on public.ai_reviewer_materials;
create policy "Users delete own saved materials"
  on public.ai_reviewer_materials for delete
  to authenticated
  using (auth.uid() = user_id);

-- Private storage bucket for study uploads (20 MB per file limit)
insert into storage.buckets (id, name, public, file_size_limit)
values ('ai-reviewer-files', 'ai-reviewer-files', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

drop policy if exists "Users read own study files" on storage.objects;
create policy "Users read own study files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'ai-reviewer-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users upload own study files" on storage.objects;
create policy "Users upload own study files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'ai-reviewer-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own study files" on storage.objects;
create policy "Users delete own study files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'ai-reviewer-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );`;

function classifyReviewerDbError(err: unknown): Error {
  const rec = (err ?? {}) as { code?: string; message?: string; statusCode?: number };
  const code = (rec.code || '').toLowerCase();
  const msg = (rec.message || '').toLowerCase();

  if (
    code === '42p01' ||
    code === 'pgrst205' ||
    msg.includes('does not exist') ||
    msg.includes('not found') ||
    msg.includes('bucket not found')
  ) {
    return new ReviewerSetupError(
      'missing_schema',
      'AI Reviewer database tables and storage bucket are not initialized yet.',
    );
  }
  if (
    code === '42501' ||
    rec.statusCode === 403 ||
    msg.includes('row-level security') ||
    msg.includes('permission denied')
  ) {
    return new ReviewerSetupError(
      'permission_denied',
      'Supabase permissions need to be updated for AI Reviewer.',
    );
  }
  return new Error(rec.message || 'Could not complete the Supabase operation.');
}

function encodeStoragePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'material';
}

export async function uploadStudyFileWithProgress(params: {
  userId: string;
  file: File;
  fileType: string;
  mimeType: string;
  structureLabel: string;
  pageOrSlideCount: number;
  needsVisionOcr: boolean;
  onProgress: (percent: number) => void;
}): Promise<{ sourceId: string; storagePath: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error('Please sign in again before uploading study files.');
  }

  const safeName = sanitizeFilename(params.file.name);
  const storagePath = `${params.userId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}-${safeName}`;

  const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${AI_REVIEWER_BUCKET}/${encodeStoragePath(storagePath)}`;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    xhr.setRequestHeader('apikey', SUPABASE_PUBLIC_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('Content-Type', params.mimeType || 'application/octet-stream');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(96, Math.max(5, Math.round((ev.loaded / ev.total) * 100)));
        params.onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        params.onProgress(100);
        resolve();
        return;
      }
      let msg = '';
      try {
        const parsed = JSON.parse(xhr.responseText) as { message?: string; error?: string };
        msg = parsed.message || parsed.error || '';
      } catch {
        msg = xhr.statusText || '';
      }
      const lower = msg.toLowerCase();
      if (xhr.status === 404 || lower.includes('bucket') || lower.includes('not found')) {
        reject(
          new ReviewerSetupError(
            'missing_schema',
            'AI Reviewer private storage bucket has not been created yet.',
          ),
        );
        return;
      }
      if (xhr.status === 403 || lower.includes('row-level security') || lower.includes('policy')) {
        reject(
          new ReviewerSetupError(
            'permission_denied',
            'AI Reviewer storage permissions need to be configured in Supabase.',
          ),
        );
        return;
      }
      reject(new Error(msg || `Upload failed with HTTP ${xhr.status}.`));
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading study file.'));
    };

    xhr.send(params.file);
  });

  const { data: row, error: dbErr } = await supabase
    .from('ai_reviewer_sources')
    .insert({
      user_id: params.userId,
      file_name: params.file.name,
      file_type: params.fileType,
      mime_type: params.mimeType,
      size_bytes: params.file.size,
      storage_path: storagePath,
      structure_label: params.structureLabel,
      page_or_slide_count: params.pageOrSlideCount,
      needs_vision_ocr: params.needsVisionOcr,
    })
    .select('id')
    .single();

  if (dbErr) {
    // Clean up uploaded object if DB row insert failed
    await supabase.storage.from(AI_REVIEWER_BUCKET).remove([storagePath]).catch(() => undefined);
    throw classifyReviewerDbError(dbErr);
  }

  return {
    sourceId: row.id as string,
    storagePath,
  };
}

export async function removeUploadedStudySource(params: {
  sourceId?: string;
  userId: string;
  storagePath?: string;
}): Promise<void> {
  if (params.storagePath && params.storagePath.startsWith(`${params.userId}/`)) {
    await supabase.storage
      .from(AI_REVIEWER_BUCKET)
      .remove([params.storagePath])
      .catch(() => undefined);
  }
  if (params.sourceId) {
    await supabase
      .from('ai_reviewer_sources')
      .delete()
      .eq('id', params.sourceId)
      .eq('user_id', params.userId);
  }
}

const AI_REVIEWER_EDGE_URL = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/ai-reviewer`;

async function invokeAiReviewerEdge<T>(payload: {
  action: 'analyze' | 'generate';
  sources: UploadedStudyFile[];
  config?: ReviewerConfig;
  existingQuestionPrompts?: string[];
}): Promise<{ data: T; remainingRequests?: number }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new AiReviewerFunctionError(
      'Please sign in to use AI Reviewer.',
      401,
      false,
      false,
      'UNAUTHENTICATED',
    );
  }

  const mappedSources = payload.sources
    .filter((f) => f.status === 'ready' || f.status === 'needs-ocr')
    .map((f) => ({
      fileName: f.fileName,
      fileType: f.fileType,
      mimeType: f.mimeType,
      storagePath: f.storagePath,
      extractedText: f.extractedText,
      needsVisionOcr: f.needsVisionOcr,
      pageOrSlideCount: f.pageOrSlideCount,
    }));

  if (mappedSources.length === 0) {
    throw new AiReviewerFunctionError(
      'Please wait for your study files to finish uploading first.',
      400,
      false,
      false,
      'NO_SOURCES',
    );
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 95_000);

  let res: Response;
  try {
    res = await fetch(AI_REVIEWER_EDGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLIC_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        action: payload.action,
        sources: mappedSources,
        config: payload.config,
        existingQuestionPrompts: payload.existingQuestionPrompts,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AiReviewerFunctionError(
        'AI Reviewer took too long for this material size. Try selecting fewer pages or topics.',
        504,
        false,
        true,
        'CLIENT_TIMEOUT',
      );
    }
    throw new AiReviewerFunctionError(
      'Could not reach the AI Reviewer service. Check your connection and try again.',
      503,
      false,
      true,
      'NETWORK_ERROR',
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  const sbErrorCode = (res.headers.get('sb-error-code') || '').toUpperCase();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  let parsed: {
    data?: T;
    remainingRequests?: number;
    error?: unknown;
    message?: unknown;
    code?: unknown;
    retryable?: unknown;
  } | null = null;

  if (contentType.includes('application/json')) {
    try {
      parsed = (await res.json()) as {
        data?: T;
        remainingRequests?: number;
        error?: unknown;
        message?: unknown;
        code?: unknown;
        retryable?: unknown;
      };
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const backendMessage =
      typeof parsed?.error === 'string' && parsed.error.trim()
        ? parsed.error.trim()
        : typeof parsed?.message === 'string' && parsed.message.trim()
          ? parsed.message.trim()
          : '';
    const backendCode =
      typeof parsed?.code === 'string' && parsed.code.trim() ? parsed.code.trim() : undefined;
    const retryable = typeof parsed?.retryable === 'boolean' ? parsed.retryable : res.status >= 500 || res.status === 429;

    const isNotDeployed =
      res.status === 404 &&
      (sbErrorCode === 'NOT_FOUND' ||
        !backendMessage ||
        backendMessage.toLowerCase().includes('not found'));

    if (isNotDeployed) {
      throw new AiReviewerFunctionError(
        'The AI Reviewer Edge Function ("ai-reviewer") is not deployed yet in your Supabase Dashboard.',
        404,
        true,
        false,
        'NOT_DEPLOYED',
      );
    }

    if (res.status === 401) {
      throw new AiReviewerFunctionError(
        backendMessage || 'Your session expired. Please sign in again.',
        401,
        false,
        false,
        backendCode || 'UNAUTHENTICATED',
      );
    }

    if (res.status === 403 || res.status === 400) {
      throw new AiReviewerFunctionError(
        backendMessage || 'You do not have permission to use AI Reviewer right now.',
        res.status,
        false,
        false,
        backendCode,
      );
    }

    if (res.status === 429) {
      throw new AiReviewerFunctionError(
        backendMessage || 'Too many AI Reviewer requests. Please wait a moment and try again.',
        429,
        false,
        true,
        backendCode || 'RATE_LIMITED',
      );
    }

    throw new AiReviewerFunctionError(
      backendMessage || AI_REVIEWER_HIGH_DEMAND_MESSAGE,
      res.status || 503,
      false,
      retryable,
      backendCode || sbErrorCode || 'UPSTREAM_UNAVAILABLE',
    );
  }

  if (!parsed?.data) {
    const backendMsg =
      typeof parsed?.error === 'string' && parsed.error.trim()
        ? parsed.error.trim()
        : AI_REVIEWER_HIGH_DEMAND_MESSAGE;
    throw new AiReviewerFunctionError(
      backendMsg,
      502,
      false,
      true,
      typeof parsed?.code === 'string' ? parsed.code : 'INVALID_RESPONSE',
    );
  }

  return {
    data: parsed.data,
    remainingRequests: parsed.remainingRequests,
  };
}

export async function analyzeStudySources(
  sources: UploadedStudyFile[],
): Promise<MaterialAnalysisResult> {
  const res = await invokeAiReviewerEdge<MaterialAnalysisResult>({
    action: 'analyze',
    sources,
  });
  return {
    topics: Array.isArray(res.data.topics) ? res.data.topics : [],
    combinedSummaryNote: res.data.combinedSummaryNote || '',
    unreadableWarnings: Array.isArray(res.data.unreadableWarnings)
      ? res.data.unreadableWarnings
      : [],
    detectedLanguage: res.data.detectedLanguage || 'English',
  };
}

export async function generateStudyMaterialFromSources(params: {
  sources: UploadedStudyFile[];
  config: ReviewerConfig;
  existingQuestionPrompts?: string[];
}): Promise<GeneratedStudyMaterial> {
  const res = await invokeAiReviewerEdge<GeneratedStudyMaterial>({
    action: 'generate',
    sources: params.sources,
    config: params.config,
    existingQuestionPrompts: params.existingQuestionPrompts,
  });
  return res.data;
}

export async function fetchSavedStudyMaterials(
  userId: string,
): Promise<SavedStudyMaterialRecord[]> {
  const { data, error } = await supabase
    .from('ai_reviewer_materials')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw classifyReviewerDbError(error);
  }
  return (data ?? []) as SavedStudyMaterialRecord[];
}

export async function saveStudyMaterialToSupabase(params: {
  userId: string;
  title: string;
  config: ReviewerConfig;
  generatedContent: GeneratedStudyMaterial;
  sources: UploadedStudyFile[];
  detectedTopics: DetectedTopic[];
  quizProgress?: QuizAttemptProgress | null;
}): Promise<SavedStudyMaterialRecord> {
  const sourceRefs: SavedSourceReference[] = params.sources.map((s) => ({
    sourceId: s.sourceId,
    fileName: s.fileName,
    fileType: s.fileType,
    mimeType: s.mimeType,
    sizeBytes: s.sizeBytes,
    storagePath: s.storagePath,
    structureLabel: s.structureLabel,
    needsVisionOcr: s.needsVisionOcr,
    extractedTextSnippet: s.extractedText ? s.extractedText.slice(0, 12_000) : '',
  }));

  const { data, error } = await supabase
    .from('ai_reviewer_materials')
    .insert({
      user_id: params.userId,
      title: params.title,
      material_type: params.config.materialType,
      settings: params.config,
      generated_content: params.generatedContent,
      source_files: sourceRefs,
      detected_topics: params.detectedTopics,
      quiz_progress: params.quizProgress ?? null,
    })
    .select('*')
    .single();

  if (error) {
    throw classifyReviewerDbError(error);
  }
  return data as SavedStudyMaterialRecord;
}

export async function updateSavedMaterialQuizProgress(params: {
  materialId: string;
  userId: string;
  progress: QuizAttemptProgress;
}): Promise<void> {
  const { error } = await supabase
    .from('ai_reviewer_materials')
    .update({
      quiz_progress: params.progress,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.materialId)
    .eq('user_id', params.userId);

  if (error) {
    throw classifyReviewerDbError(error);
  }
}

export async function deleteSavedStudyMaterial(params: {
  materialId: string;
  userId: string;
  deleteStorageFiles?: boolean;
  sourceFiles?: SavedSourceReference[];
}): Promise<void> {
  const { error } = await supabase
    .from('ai_reviewer_materials')
    .delete()
    .eq('id', params.materialId)
    .eq('user_id', params.userId);

  if (error) {
    throw classifyReviewerDbError(error);
  }

  if (params.deleteStorageFiles && Array.isArray(params.sourceFiles)) {
    const ownedPaths = params.sourceFiles
      .map((s) => s.storagePath)
      .filter((p): p is string => Boolean(p && p.startsWith(`${params.userId}/`)));
    if (ownedPaths.length > 0) {
      await supabase.storage
        .from(AI_REVIEWER_BUCKET)
        .remove(ownedPaths)
        .catch(() => undefined);
    }
    const sourceIds = params.sourceFiles
      .map((s) => s.sourceId)
      .filter((id): id is string => Boolean(id));
    if (sourceIds.length > 0) {
      await supabase
        .from('ai_reviewer_sources')
        .delete()
        .in('id', sourceIds)
        .eq('user_id', params.userId);
    }
  }
}

export function formatStudyMaterialAsMarkdown(material: GeneratedStudyMaterial): string {
  if (material.kind === 'reviewer') {
    const m = material as ReviewerOutput;
    const lines: string[] = [
      `# ${m.title}`,
      '',
      m.introduction,
      '',
      `> Coverage: ${m.sourceCoverageNote}`,
      '',
    ];
    for (const topic of m.mainTopics) {
      lines.push(`## ${topic.topicTitle}`);
      if (topic.sourceReference) lines.push(`*Source: ${topic.sourceReference}*`);
      lines.push('', topic.detailedExplanation, '');
      if (topic.keyConcepts.length > 0) {
        lines.push('### Key Concepts', ...topic.keyConcepts.map((c) => `- ${c}`), '');
      }
      if (topic.definitions.length > 0) {
        lines.push(
          '### Definitions',
          ...topic.definitions.map((d) => `- **${d.term}**: ${d.definition}`),
          '',
        );
      }
      if (topic.classificationsOrLists.length > 0) {
        for (const listBlock of topic.classificationsOrLists) {
          lines.push(`### ${listBlock.title}`, ...listBlock.items.map((it) => `- ${it}`), '');
        }
      }
      if (topic.importantFacts.length > 0) {
        lines.push('### Important Facts', ...topic.importantFacts.map((f) => `- ${f}`), '');
      }
      if (topic.examplesFromMaterial.length > 0) {
        lines.push(
          '### Examples from Material',
          ...topic.examplesFromMaterial.map((ex) => `- ${ex}`),
          '',
        );
      }
      if (topic.tables.length > 0) {
        for (const tbl of topic.tables) {
          lines.push(`### ${tbl.title}`);
          lines.push(`| ${tbl.headers.join(' | ')} |`);
          lines.push(`| ${tbl.headers.map(() => '---').join(' | ')} |`);
          for (const row of tbl.rows) {
            lines.push(`| ${row.join(' | ')} |`);
          }
          lines.push('');
        }
      }
      if (topic.keyPointsToRemember.length > 0) {
        lines.push(
          '### Key Points to Remember',
          ...topic.keyPointsToRemember.map((k) => `- ${k}`),
          '',
        );
      }
      lines.push(`**Summary:** ${topic.shortSummary}`, '');
    }
    if (m.overallKeyTakeaways.length > 0) {
      lines.push('## Overall Key Takeaways', ...m.overallKeyTakeaways.map((t) => `- ${t}`));
    }
    return lines.join('\n');
  }

  if (material.kind === 'summary') {
    const s = material as SummaryOutput;
    const lines: string[] = [
      `# ${s.title}`,
      '',
      s.overview,
      '',
      ...s.sections.flatMap((sec) => [
        `## ${sec.heading}`,
        sec.sourceReference ? `*Source: ${sec.sourceReference}*` : '',
        sec.summary,
        ...sec.bullets.map((b) => `- ${b}`),
        '',
      ]),
    ];
    if (s.keyTermsGlossary.length > 0) {
      lines.push(
        '## Key Terms & Definitions',
        ...s.keyTermsGlossary.map((g) => `- **${g.term}**: ${g.definition}`),
        '',
      );
    }
    if (s.importantFacts.length > 0) {
      lines.push('## Important Facts', ...s.importantFacts.map((f) => `- ${f}`));
    }
    return lines.filter((l) => l !== undefined).join('\n');
  }

  if (material.kind === 'flashcards') {
    const f = material as FlashcardsOutput;
    return [
      `# ${f.title}`,
      '',
      ...f.cards.flatMap((c, idx) => [
        `### Card ${idx + 1}${c.topic ? ` (${c.topic})` : ''}`,
        `**Front:** ${c.front}`,
        `**Back:** ${c.back}`,
        c.sourceReference ? `*Source: ${c.sourceReference}*` : '',
        '',
      ]),
    ].join('\n');
  }

  const q = material as QuizOutput | PracticeExamOutput;
  return [
    `# ${q.title}`,
    '',
    q.instructions,
    '',
    ...q.questions.flatMap((item, idx) => {
      const answerStr =
        item.format === 'multiple-select'
          ? (item.correctAnswers ?? []).join(', ')
          : item.format === 'matching'
            ? (item.matchingPairs ?? []).map((p) => `${p.prompt} -> ${p.match}`).join('; ')
            : item.correctAnswer || '';
      return [
        `### ${idx + 1}. ${item.question}`,
        ...(item.choices ?? []).map((c) => `- ${c}`),
        ...(item.matchingPairs ?? []).map((p) => `- ${p.prompt} -> [match]`),
        `**Answer:** ${answerStr}`,
        `**Explanation:** ${item.explanation}`,
        '',
      ];
    }),
  ].join('\n');
}
