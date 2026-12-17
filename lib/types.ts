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
export interface SchedMedia { pathname: string; kind: 'photo' | 'video'; contentType: string; name: string; size: number; }
export interface PublishResult { ok: boolean; error?: string; url?: string; pending?: string; at?: string; tries?: number; fatal?: boolean;
  pages?: Record<string, { ok: boolean; url?: string; error?: string }>; // نتيجة كل صفحة فيسبوك
}
export interface ScheduledPost {
  id: string; text: string; title?: string; platforms: SchedPlatform[]; at: string; media?: SchedMedia;
  fbPages?: string[]; // صفحات فيسبوك المختارة (الافتراضي: الرئيسية)
  status: 'scheduled' | 'sending' | 'done' | 'partial' | 'failed';
  results: Partial<Record<SchedPlatform, PublishResult>>;
  createdAt: string; claimedAt?: string; doneAt?: string;
}
export interface ScheduleResponse { posts: ScheduledPost[]; missing: Record<SchedPlatform, string | null>; storage: boolean; fbPages: FbPage[]; fbMain: string | null; }

// يوتيوب: الفيديوهات والتعليقات
export interface YtVideo { id: string; title: string; publishedAt: string | null; thumb: string | null; duration: string | null; views: number | null; likes: number | null; comments: number | null; }
export interface YtComment { id: string; author: string; avatar: string | null; authorChannelId: string | null; text: string; likes: number; publishedAt: string | null; fromChannel: boolean; }
export interface YtThread { id: string; videoId: string; top: YtComment; replyCount: number; canReply: boolean; replies: YtComment[]; answered: boolean; }
export interface YtStatus { apiKey: boolean; client: boolean; connected: boolean; channelTitle: string | null; connectedAt: string | null; }

// فيسبوك وإنستغرام: المنشورات والتعليقات
export type MetaNet = 'facebook' | 'instagram';
export interface MetaPost { id: string; text: string; date: string | null; url: string | null; thumb: string | null; likes: number | null; comments: number | null; }
export interface MetaComment { id: string; author: string; avatar: string | null; text: string; likes: number; date: string | null; mine: boolean; }
export interface MetaThread { id: string; postId: string; top: MetaComment; replies: MetaComment[]; replyCount: number; canReply: boolean; answered: boolean; }
export interface FbPage { id: string; name: string; username?: string; picture?: string; }
