// يترجم مصادر المشروع إلى ما يفهمه المحرك، حسب نظام التشغيل.
import { pathToFileURL } from 'node:url';
import { KINDS, toDb } from '../shared/kinds.js';

const WIN = process.platform === 'win32';
// نوع المصدر في المحرك، والخاصية التي فيها قائمة الأجهزة.
export const DEVICE = {
  camera: WIN ? ['dshow_input', 'video_device_id'] : ['v4l2_input', 'device_id'],
  capture: WIN ? ['dshow_input', 'video_device_id'] : ['v4l2_input', 'device_id'],
  mic: WIN ? ['wasapi_input_capture', 'device_id'] : ['pulse_input_capture', 'device_id'],
  pc: WIN ? ['wasapi_output_capture', 'device_id'] : ['pulse_output_capture', 'device_id'],
  monitor: WIN ? ['monitor_capture', 'monitor_id'] : ['xshm_input_v2', 'screen'],
  window: WIN ? ['window_capture', 'window'] : ['xcomposite_input', 'capture_window'],
};
const file = p => ({ is_local_file: true, local_file: p });

// image(name): مسار الصورة التي ترسمها الواجهة (النص والعداد والطبقات).
export function spec(s, { image, mics = [], uhd = false, feed = () => '' }) {
  const o = s.opts, base = { fit: o.fit || 'full', mirror: !!o.mirror, audio: !!o.audio, sound: !!KINDS[s.kind].sound, filters: [] };
  const dev = k => ({ kind: DEVICE[k][0], settings: o.device ? { [DEVICE[k][1]]: DEVICE[k][1] === 'screen' ? Number(o.device) : o.device } : {} });
  switch (s.kind) {
    case 'camera': case 'capture': {
      const d = dev(s.kind);
      if (WIN) Object.assign(d.settings, { audio_output_mode: 0, ...(o.size && o.size !== 'auto' ? { res_type: 1, resolution: o.size } : { res_type: 0 }) });
      return { ...base, ...d };
    }
    case 'video': return { ...base, kind: 'ffmpeg_source', settings: { ...file(o.path), looping: o.end === 'loop', restart_on_activate: !!o.restart, clear_on_media_end: o.end !== 'hold', hw_decode: true } };
    case 'image': return { ...base, kind: 'image_source', settings: { file: o.path, unload: false } };
    case 'still': return { ...base, kind: 'image_source', settings: { file: image(`still-${s.id}`), unload: false } };
    case 'text': case 'timer': return { ...base, kind: 'image_source', settings: { file: image(`card-${s.id}`), unload: false } };
    case 'slides': return { ...base, kind: 'slideshow', settings: { files: o.paths.map(value => ({ value, hidden: false, selected: false })), slide_time: Number(o.every) * 1000, transition: o.move, transition_speed: 700, randomize: !!o.random, loop: true, use_custom_size: uhd ? '3840x2160' : '1920x1080' } };
    case 'link': return { ...base, kind: 'ffmpeg_source', settings: { is_local_file: false, restart_on_activate: false, input: o.url.trim(), reconnect_delay_sec: 3, buffering_mb: Number(o.buffer) * 2, clear_on_media_end: false, hw_decode: true } };
    case 'feed': return { ...base, kind: 'ffmpeg_source', settings: { is_local_file: false, restart_on_activate: false, input: feed(), input_format: 'mpegts', reconnect_delay_sec: 2, buffering_mb: 4, clear_on_media_end: true, hw_decode: true } };
    case 'phone': return { ...base, kind: 'ffmpeg_source', settings: { is_local_file: false, restart_on_activate: false, input: `srt://0.0.0.0:${o.port}?mode=listener`, input_format: 'mpegts', reconnect_delay_sec: 2, buffering_mb: 1, clear_on_media_end: false } };
    case 'screen': { const d = dev(o.what); d.settings[WIN ? (o.what === 'window' ? 'cursor' : 'capture_cursor') : 'show_cursor'] = !!o.cursor; return { ...base, ...d }; }
    case 'mic': return { ...base, ...dev('mic'), delay: Number(o.delay), filters: [
      ...(o.clean ? [{ kind: 'noise_suppress_filter_v2', settings: { method: 'rnnoise' } }] : []),
      ...(o.level ? [{ kind: 'compressor_filter', settings: { ratio: 4, threshold: -24, attack_time: 6, release_time: 80, output_gain: 6 } }] : []),
      { kind: 'limiter_filter', settings: { threshold: -2, release_time: 60 } }] };
    case 'pc': return { ...base, ...dev('pc') };
    case 'sound': return { ...base, kind: 'ffmpeg_source', settings: { ...file(o.path), looping: o.end === 'loop', restart_on_activate: false }, filters: o.duck && mics[0] ? [{ kind: 'compressor_filter', settings: { ratio: 8, threshold: -32, attack_time: 100, release_time: 800, sidechain_source: `in_${mics[0]}` } }] : [] };
  }
  throw new Error('نوع المصدر غير مدعوم');
}
export const level = s => ({ id: s.id, db: toDb(s.vol), muted: s.muted });
export const href = p => pathToFileURL(p).href;
