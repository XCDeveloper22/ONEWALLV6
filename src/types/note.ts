export const NOTE_TITLE_MAX_LENGTH = 200;
export const NOTE_CONTENT_MAX_LENGTH = 100000;
export const AUTHOR_NAME_MAX_LENGTH = 80;

export interface NoteRecord {
  id: string;
  user_id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  is_public: boolean;
  author_name: string;
  created_at: string;
  updated_at: string;
}

export type SyncState = 'idle' | 'saving' | 'saved' | 'error';
