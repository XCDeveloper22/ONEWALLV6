export type StudyMaterialType =
  | 'reviewer'
  | 'quiz'
  | 'flashcards'
  | 'practice-exam'
  | 'summary';

export type SpecificQuestionFormat =
  | 'multiple-choice'
  | 'true-false'
  | 'identification'
  | 'fill-in-blank'
  | 'matching'
  | 'multiple-select';

export type QuizQuestionType = SpecificQuestionFormat | 'mixed';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'mixed';

export type FeedbackMode = 'immediate' | 'after-submit';

export type SummaryStyle =
  | 'short'
  | 'detailed'
  | 'bullet-point'
  | 'topic-by-topic'
  | 'key-terms'
  | 'important-facts';

export type SupportedStudyFileKind =
  | 'pdf'
  | 'docx'
  | 'doc'
  | 'pptx'
  | 'ppt'
  | 'txt'
  | 'image';

export type UploadedStudyFileStatus =
  | 'reading'
  | 'uploading'
  | 'ready'
  | 'needs-ocr'
  | 'error';

export type ReviewerProgressStage =
  | 'idle'
  | 'uploading'
  | 'reading'
  | 'analyzing-topics'
  | 'preparing-questions'
  | 'generating-reviewer'
  | 'finalizing';

export interface ExtractedSection {
  index: number;
  label: string;
  title?: string;
  text: string;
  tables?: string[][];
}

export interface UploadedStudyFile {
  localId: string;
  sourceId?: string;
  fileName: string;
  fileType: SupportedStudyFileKind;
  mimeType: string;
  sizeBytes: number;
  uploadProgress: number;
  status: UploadedStudyFileStatus;
  errorMessage?: string;
  storagePath?: string;
  previewUrl?: string;
  extractedText: string;
  structureLabel: string;
  sections: ExtractedSection[];
  needsVisionOcr: boolean;
  pageOrSlideCount: number;
}

export interface DetectedTopic {
  id: string;
  title: string;
  summary: string;
  sourceHint: string;
}

export interface MaterialAnalysisResult {
  topics: DetectedTopic[];
  combinedSummaryNote: string;
  unreadableWarnings: string[];
  detectedLanguage: string;
}

export interface ReviewerConfig {
  materialType: StudyMaterialType;
  quizType: QuizQuestionType;
  questionCount: number;
  difficulty: DifficultyLevel;
  topicScope: 'all' | 'selected';
  selectedTopics: string[];
  includeExplanations: boolean;
  feedbackMode: FeedbackMode;
  summaryStyle: SummaryStyle;
  language: string;
  timedMode: boolean;
  timeLimitMinutes: number;
}

export interface ReviewerDefinition {
  term: string;
  definition: string;
}

export interface ReviewerListBlock {
  title: string;
  items: string[];
}

export interface ReviewerTableBlock {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface ReviewerTopicSection {
  topicTitle: string;
  sourceReference: string;
  keyConcepts: string[];
  definitions: ReviewerDefinition[];
  detailedExplanation: string;
  classificationsOrLists: ReviewerListBlock[];
  examplesFromMaterial: string[];
  importantFacts: string[];
  tables: ReviewerTableBlock[];
  keyPointsToRemember: string[];
  shortSummary: string;
}

export interface ReviewerOutput {
  kind: 'reviewer';
  title: string;
  introduction: string;
  sourceCoverageNote: string;
  unclearOrMissingNotes: string[];
  mainTopics: ReviewerTopicSection[];
  overallKeyTakeaways: string[];
}

export interface MatchingPair {
  prompt: string;
  match: string;
}

export interface StudyQuestion {
  id: string;
  format: SpecificQuestionFormat;
  question: string;
  topic?: string;
  sourceReference?: string;
  choices?: string[];
  correctAnswer?: string;
  correctAnswers?: string[];
  acceptedAnswers?: string[];
  matchingPairs?: MatchingPair[];
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface QuizOutput {
  kind: 'quiz';
  title: string;
  sourceCoverageNote: string;
  unclearOrMissingNotes: string[];
  instructions: string;
  questions: StudyQuestion[];
}

export interface PracticeExamOutput {
  kind: 'practice-exam';
  title: string;
  sourceCoverageNote: string;
  unclearOrMissingNotes: string[];
  instructions: string;
  recommendedMinutes: number;
  passingScorePercent: number;
  questions: StudyQuestion[];
}

export interface FlashcardItem {
  id: string;
  topic?: string;
  sourceReference?: string;
  front: string;
  back: string;
  hint?: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface FlashcardsOutput {
  kind: 'flashcards';
  title: string;
  sourceCoverageNote: string;
  unclearOrMissingNotes: string[];
  cards: FlashcardItem[];
}

export interface SummarySectionItem {
  heading: string;
  sourceReference?: string;
  summary: string;
  bullets: string[];
  keyTerms?: ReviewerDefinition[];
}

export interface SummaryOutput {
  kind: 'summary';
  style: SummaryStyle;
  title: string;
  sourceCoverageNote: string;
  unclearOrMissingNotes: string[];
  overview: string;
  sections: SummarySectionItem[];
  keyTermsGlossary: ReviewerDefinition[];
  importantFacts: string[];
}

export type GeneratedStudyMaterial =
  | ReviewerOutput
  | QuizOutput
  | PracticeExamOutput
  | FlashcardsOutput
  | SummaryOutput;

export interface SavedSourceReference {
  sourceId?: string;
  fileName: string;
  fileType: SupportedStudyFileKind;
  mimeType: string;
  sizeBytes: number;
  storagePath?: string;
  structureLabel?: string;
  needsVisionOcr?: boolean;
  extractedTextSnippet?: string;
}

export interface QuizAttemptProgress {
  lastScorePercent?: number;
  correctCount?: number;
  totalQuestions?: number;
  completedAt?: string;
}

export interface SavedStudyMaterialRecord {
  id: string;
  user_id: string;
  title: string;
  material_type: StudyMaterialType;
  settings: ReviewerConfig;
  generated_content: GeneratedStudyMaterial;
  source_files: SavedSourceReference[];
  detected_topics: DetectedTopic[];
  quiz_progress: QuizAttemptProgress | null;
  created_at: string;
  updated_at: string;
}

export const DEFAULT_REVIEWER_CONFIG: ReviewerConfig = {
  materialType: 'reviewer',
  quizType: 'multiple-choice',
  questionCount: 10,
  difficulty: 'medium',
  topicScope: 'all',
  selectedTopics: [],
  includeExplanations: true,
  feedbackMode: 'immediate',
  summaryStyle: 'topic-by-topic',
  language: 'English',
  timedMode: false,
  timeLimitMinutes: 15,
};
