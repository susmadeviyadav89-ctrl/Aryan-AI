export type MessageRole = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  createdAt: number;
  inputMode?: 'text' | 'voice';
  isError?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  messageCount?: number;
  messagesLoaded?: boolean;
}

export type ThemeMode = 'light' | 'dark';
