export type CategoryName =
  | "تكنولوجيا"
  | "علوم وفضاء"
  | "صحة وطب"
  | "بيئة ومناخ"
  | "ثقافة رقمية"
  | "تكنولوجيا زراعية وهيدروبونيك";

export interface Article {
  id: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  date: number; // millisecond timestamp
  author: string;
  source: string;
  sourceUrl?: string;
  imageUrl?: string;
  readingTime: string;
  tags: string[];
}

export interface NotificationLogEntry {
  id: string;
  timestamp: number;
  recipient: string;
  articleTitle: string;
  status: "sent" | "pending_config" | "error";
  detail: string;
  allowedTestEmail?: string;
}

export interface NotificationSettings {
  email: string;
  enabled: boolean;
  providerConfigured: boolean;
  providerName: string | null;
  lastSentAt: number | null;
  lastStatus: "sent" | "pending_config" | "error" | null;
  lastMessage: string | null;
  logs: NotificationLogEntry[];
}

export interface NewsResponse {
  articles: Article[];
  nextGenerationTime: number;
  currentTime: number;
  intervalHours: number;
  notificationSettings: NotificationSettings;
}
