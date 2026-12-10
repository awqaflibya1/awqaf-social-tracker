// سجل الحسابات: الهيئة العامة للأوقاف والشؤون الإسلامية (طرابلس) وفروعها.
// status: official | branch | unclear | excluded
import type { Account } from './types';

export const ACCOUNTS: Account[] = [
  { id: 'fb-main', platform: 'facebook', name: 'الصفحة الرئيسية', handle: 'AwqafLibya', url: 'https://www.facebook.com/AwqafLibya/', status: 'official', collect: 'facebook' },
  { id: 'tg-main', platform: 'telegram', name: 'القناة الرسمية', handle: 'awqaflibya', url: 'https://t.me/awqaflibya', status: 'official', collect: 'telegram' },
  { id: 'yt-main', platform: 'youtube', name: 'القناة الرسمية', handle: '@AwqafofLibya', channelId: 'UCv_TpyJTxuACvBgQP49DiZA', url: 'https://www.youtube.com/channel/UCv_TpyJTxuACvBgQP49DiZA', status: 'official', collect: 'youtube' },
  { id: 'x-main', platform: 'x', name: 'حساب X', handle: 'Awqafoflibya', url: 'https://x.com/Awqafoflibya', status: 'official', collect: null },
  { id: 'ig-main', platform: 'instagram', name: 'حساب إنستغرام', handle: 'awqaf_ly', url: 'https://www.instagram.com/awqaf_ly/', status: 'official', collect: 'instagram' },
  { id: 'web', platform: 'website', name: 'الموقع الرسمي', handle: 'awqaf.gov.ly', url: 'https://awqaf.gov.ly/', status: 'official', collect: null },
  { id: 'fb-oqaf', platform: 'facebook', name: 'صفحة "دولة ليبيا" المشابهة', handle: 'OqafLibya', url: 'https://www.facebook.com/OqafLibya/', status: 'unclear', collect: null },
  { id: 'fb-tripoli', platform: 'facebook', name: 'مكتب طرابلس المركز', handle: 'awqaf.tripoli.Office', url: 'https://www.facebook.com/awqaf.tripoli.Office/', status: 'branch', collect: null },
  { id: 'fb-janzour', platform: 'facebook', name: 'مكتب جنزور', handle: '100027030443433', url: 'https://www.facebook.com/100027030443433', status: 'branch', collect: null },
  { id: 'fb-zawia-west', platform: 'facebook', name: 'مكتب الزاوية الغرب', handle: 'awqafalzawiaalgharb', url: 'https://www.facebook.com/awqafalzawiaalgharb/', status: 'branch', collect: null },
  { id: 'fb-sabratha', platform: 'facebook', name: 'مكتب صبراتة', handle: '100066943059701', url: 'https://www.facebook.com/100066943059701', status: 'branch', collect: null },
  { id: 'fb-drs', platform: 'facebook', name: 'إدارة الدراسات والبحوث', handle: 'awqaflibya.drs', url: 'https://www.facebook.com/awqaflibya.drs/', status: 'branch', collect: null },
];
