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
export interface SettingsResponse { storage: boolean; secret: boolean; canSave: boolean; fields: SettingField[]; }

export interface ChangeEntry { sha: string; author: string; date: string; subject: string; }

// جدولة المنشورات
export type SchedPlatform = 'telegram' | 'instagram' | 'x';
export interface SchedMedia { pathname: string; kind: 'photo' | 'video'; contentType: string; name: string; size: number; }
export interface PublishResult { ok: boolean; error?: string; url?: string; pending?: string; at?: string; tries?: number; fatal?: boolean; }
export interface ScheduledPost {
  id: string; text: string; platforms: SchedPlatform[]; at: string; media?: SchedMedia;
  status: 'scheduled' | 'sending' | 'done' | 'partial' | 'failed';
  results: Partial<Record<SchedPlatform, PublishResult>>;
  createdAt: string; claimedAt?: string; doneAt?: string;
}
export interface ScheduleResponse { posts: ScheduledPost[]; missing: Record<SchedPlatform, string | null>; storage: boolean; }
