export type Platform = 'facebook' | 'telegram' | 'youtube' | 'x' | 'instagram' | 'website';
export type Status = 'official' | 'branch' | 'unclear' | 'excluded';
export type Collector = 'facebook' | 'telegram' | 'youtube' | 'instagram' | null;

export interface Account {
  id: string; platform: Platform; name: string; handle: string; url: string;
  status: Status; collect: Collector; channelId?: string;
}

export interface Post {
  id: string; url: string; date: string | null; views: number | null; type: string; text: string;
  likes?: number; engagement?: number; reactions?: number; comments?: number; shares?: number;
  saved?: number; reach?: number;
}

export interface AccountResult {
  followers?: number | null; followersApprox?: boolean; totalViews?: number | null; videoCount?: number | null;
  following?: number | null; mediaCount?: number | null;
  posts?: Post[]; error?: string; skipped?: string;
}

export interface Snapshot { date: string; collectedAt: string; accounts: Record<string, AccountResult>; }

export interface DataResponse { accounts: Account[]; snapshots: Snapshot[]; storage: boolean; live: boolean; }

export interface SettingField { key: string; label: string; hint: string; source: 'settings' | 'env' | null; preview: string | null; }
export interface SettingsResponse { storage: boolean; secret: boolean; canSave: boolean; fields: SettingField[]; pages?: { count: number; at: string } | { error: string }; }

export interface ChangeEntry { sha: string; author: string; date: string; subject: string; }

// جدولة المنشورات
export type SchedPlatform = 'telegram' | 'facebook' | 'instagram' | 'x' | 'youtube';
export interface SchedMedia { pathname: string; kind: 'photo' | 'video'; contentType: string; name: string; size: number;
  source?: 'bridge';  // الملف محفوظ على خادم البوت (فيديو أُرسل للبوت، حتى 2 جيجا) وليس في Blob
  bridgeId?: string;  // معرّف الملف على خادم البوت
  tgFileId?: string;  // معرّف الملف في تليجرام: يُعاد نشره في القناة فوراً بدون رفع
}
// warn: نُشر لكن مع ملاحظة (مثلاً تعذّرت إضافة فيديو يوتيوب لقائمة تشغيل)
export interface PublishResult { ok: boolean; error?: string; warn?: string; url?: string; pending?: string; at?: string; tries?: number; fatal?: boolean;
  pages?: Record<string, { ok: boolean; url?: string; error?: string }>; // نتيجة كل صفحة فيسبوك أو قناة تليجرام
}
export interface ScheduledPost {
  id: string; text: string; title?: string; platforms: SchedPlatform[]; at: string; media?: SchedMedia;
  fbPages?: string[]; // صفحات فيسبوك المختارة (الافتراضي: الرئيسية)
  fbReel?: boolean; // الفيديو على فيسبوك يُنشر ريلز
  ytPlaylists?: string[]; // قوائم تشغيل يوتيوب التي يُضاف إليها الفيديو بعد رفعه
  tgChats?: string[]; // قنوات تليجرام المختارة (أرقامها). الافتراضي: كل القنوات المسجلة
  status: 'draft' | 'scheduled' | 'sending' | 'done' | 'partial' | 'failed'; // draft: فيديو وصل من بوت تليجرام ولم يُحدد نشره بعد
  from?: string; // من أرسل الفيديو للبوت
  results: Partial<Record<SchedPlatform, PublishResult>>;
  createdAt: string; claimedAt?: string; doneAt?: string;
}
export interface ScheduleResponse { posts: ScheduledPost[]; missing: Record<SchedPlatform, string | null>; storage: boolean; fbPages: FbPage[]; fbMain: string | null;
  bridge: boolean; group: boolean; tgChannels: TgChannel[]; // خادم البوت (ملفات حتى 2 جيجا) ومجموعة البوت مضبوطان
}

// يوتيوب: الفيديوهات والتعليقات
export interface YtVideo { id: string; title: string; publishedAt: string | null; thumb: string | null; duration: string | null; hd: boolean; height: number | null; views: number | null; likes: number | null; comments: number | null; }
export interface YtComment { id: string; author: string; avatar: string | null; authorChannelId: string | null; text: string; likes: number; publishedAt: string | null; fromChannel: boolean; }
export interface YtThread { id: string; videoId: string; top: YtComment; replyCount: number; canReply: boolean; replies: YtComment[]; answered: boolean; }
export interface YtPlaylist { id: string; title: string; privacy: string; count: number; }
export interface YtStatus { apiKey: boolean; client: boolean; connected: boolean; channelTitle: string | null; connectedAt: string | null; }

// البث المباشر (lib/live.ts).
export interface LiveYtStream { id: string; server: string; key: string; receiving: boolean; health: string | null; }
export interface LivePlatform { id?: string; url?: string | null; server?: string; key?: string; state?: string | null; error?: string; }
export interface LiveCurrent { title: string; startedAt: string; youtube?: LivePlatform; facebook?: LivePlatform; }
export interface LiveResponse {
  youtube: { ready: boolean; error: string | null };
  facebook: { ready: boolean; error: string | null };
  stream: LiveYtStream | null; current: LiveCurrent | null; warning?: string;
}

// فيسبوك وإنستغرام: المنشورات والتعليقات
export type MetaPlatform = 'facebook' | 'instagram';
export interface MetaPost { id: string; url: string; date: string | null; text: string; thumb: string | null; type: string; likes: number | null; comments: number | null; shares: number | null; saved: number | null; views: number | null; reach: number | null; }
export interface MetaComment { id: string; author: string; text: string; likes: number; publishedAt: string | null; mine: boolean; }
export interface MetaThread { id: string; postId: string; top: MetaComment; replyCount: number; canReply: boolean; replies: MetaComment[]; answered: boolean; }
export interface MetaStatus { configured: boolean; name: string | null; username: string | null; error: string | null; }

export interface FbPage { id: string; name: string; username?: string; picture?: string; }

export interface TgChannel { id: string; title: string; username?: string; }
