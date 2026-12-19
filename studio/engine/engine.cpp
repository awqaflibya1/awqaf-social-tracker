// محرك البث: برنامج صغير بلا نافذة مبني على libobs (قلب OBS Studio، رخصة GPL-2.0).
// تشغّله الواجهة كعملية تابعة لها، ويتخاطبان عبر stdin/stdout فقط: لا منفذ شبكة ولا تحكم عن بعد.
//
// الوارد: سطر JSON لكل أمر {"n":رقم,"do":"اسم",...}.
// الصادر: [u32 الطول][u8 النوع][المحتوى]. النوع 1 = JSON، والنوع 2 = صورة [u8 طول الاسم][الاسم][u16 عرض][u16 ارتفاع][RGBA].
#include <obs.h>
#include <obs-module.h>
#include <util/platform.h>
#if LIBOBS_API_MAJOR_VER >= 32
#define SET_INFO obs_sceneitem_set_info2
#else
#define SET_INFO obs_sceneitem_set_info
#endif
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <iostream>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#include <windows.h>
#else
#include <X11/Xlib.h>
#include <obs-nix-platform.h>
#endif

using std::string;
static std::mutex out_lock;
static void emit(uint8_t type, const void *a, size_t an, const void *b = nullptr, size_t bn = 0) {
  std::lock_guard<std::mutex> g(out_lock);
  uint32_t n = uint32_t(an + bn + 1);
  fwrite(&n, 4, 1, stdout); fputc(type, stdout); fwrite(a, 1, an, stdout); if (bn) fwrite(b, 1, bn, stdout); fflush(stdout);
}
struct Data { // obs_data يُحرر نفسه
  obs_data_t *d;
  Data() : d(obs_data_create()) {}
  explicit Data(obs_data_t *x) : d(x) {}
  ~Data() { obs_data_release(d); }
  Data(const Data &) = delete;
  operator obs_data_t *() const { return d; }
  string str(const char *k) const { return obs_data_get_string(d, k); }
  int64_t num(const char *k) const { return obs_data_get_int(d, k); }
  double real(const char *k) const { return obs_data_get_double(d, k); }
  bool flag(const char *k) const { return obs_data_get_bool(d, k); }
  Data &set(const char *k, const string &v) { obs_data_set_string(d, k, v.c_str()); return *this; }
  Data &set(const char *k, const char *v) { obs_data_set_string(d, k, v); return *this; }
  Data &set(const char *k, int64_t v) { obs_data_set_int(d, k, v); return *this; }
  Data &set(const char *k, int v) { obs_data_set_int(d, k, v); return *this; }
  Data &set(const char *k, double v) { obs_data_set_double(d, k, v); return *this; }
  Data &set(const char *k, bool v) { obs_data_set_bool(d, k, v); return *this; }
};
static void send(const Data &d) { const char *j = obs_data_get_json(d); emit(1, j, strlen(j)); }
static void event(const char *name, std::function<void(Data &)> fill = {}) { Data d; d.set("event", name); if (fill) fill(d); send(d); }
struct Fail { string text; };

static uint32_t BASE_W = 1920, BASE_H = 1080; static float K = 1; // مساحة التصميم. في 4K تتضاعف، والأماكن تُكتب دائماً بمقاس 1080 وتُضرب في K.

// ───── المصادر ─────
struct Src {
  string id; bool sound = false; int channel = -1;
  obs_source_t *source = nullptr; obs_scene_t *scene = nullptr; obs_sceneitem_t *item = nullptr;
  obs_volmeter_t *meter = nullptr; std::atomic<float> peak{-100.f};
};
static std::map<string, std::unique_ptr<Src>> sources; // يُستعمل من خيط الأوامر، ومن خيط الرسم تحت القفل
static std::mutex view_lock;
static string preview_id, program_id;
static obs_scene_t *stage = nullptr;              // ما يراه المشاهد: الانتقال في الأسفل والطبقات فوقه
static obs_sceneitem_t *stage_item = nullptr;
static std::map<string, obs_source_t *> transitions; static string current_tr;
static std::map<string, std::pair<obs_source_t *, obs_sceneitem_t *>> layers;

static Src &get(const string &id) { auto i = sources.find(id); if (i == sources.end()) throw Fail{"المصدر غير موجود في المحرك"}; return *i->second; }
static void on_levels(void *p, const float[MAX_AUDIO_CHANNELS], const float peak[MAX_AUDIO_CHANNELS], const float[MAX_AUDIO_CHANNELS]) {
  auto *s = static_cast<Src *>(p); float v = std::max(peak[0], peak[1]); if (!std::isfinite(v)) v = -100.f;
  float old = s->peak.load(); while (v > old && !s->peak.compare_exchange_weak(old, v)) {}
}
static void on_ended(void *p, calldata_t *) { string id = static_cast<Src *>(p)->id; event("ended", [&](Data &d) { d.set("id", id); }); }

static void fit(obs_sceneitem_t *item, const string &how, bool mirror) {
  obs_transform_info t = {}; vec2_set(&t.scale, mirror ? -1.f : 1.f, 1.f); t.bounds_type = OBS_BOUNDS_SCALE_INNER; t.bounds_alignment = OBS_ALIGN_CENTER; t.alignment = OBS_ALIGN_LEFT | OBS_ALIGN_TOP;
  float x = 0, y = 0, w = BASE_W, h = BASE_H;
  if (how == "corner") { w = BASE_W * .3f; h = BASE_H * .3f; x = BASE_W - w - 48 * K; y = 48 * K; }
  if (how == "half") { w = BASE_W * .5f; x = BASE_W * .5f; }
  if (how == "cover") t.bounds_type = OBS_BOUNDS_SCALE_OUTER;
  vec2_set(&t.pos, x, y); vec2_set(&t.bounds, w, h); SET_INFO(item, &t);
}
static void filters(obs_source_t *s, const Data &c) {
  struct Pair { obs_source_t *s; } p{s};
  obs_source_enum_filters(s, [](obs_source_t *par, obs_source_t *f, void *) { obs_source_filter_remove(par, f); }, &p);
  obs_data_array_t *a = obs_data_get_array(c, "filters");
  for (size_t i = 0; i < obs_data_array_count(a); i++) {
    Data f(obs_data_array_item(a, i)); Data st(obs_data_get_obj(f, "settings"));
    obs_source_t *x = obs_source_create_private(f.str("kind").c_str(), ("f" + std::to_string(i)).c_str(), st);
    if (x) { obs_source_filter_add(s, x); obs_source_release(x); }
  }
  obs_data_array_release(a);
}
static void drop(Src &s) {
  if (s.meter) { obs_volmeter_remove_callback(s.meter, on_levels, &s); obs_volmeter_detach_source(s.meter); obs_volmeter_destroy(s.meter); }
  signal_handler_disconnect(obs_source_get_signal_handler(s.source), "media_ended", on_ended, &s);
  if (s.channel >= 0) obs_set_output_source(s.channel, nullptr);
  if (s.scene) { obs_sceneitem_remove(s.item); obs_scene_release(s.scene); }
  obs_source_remove(s.source); obs_source_release(s.source);
}
// بعض الأنواع لها إصدارات (slideshow_v2)، فيُقبل الاسم العام أيضاً.
static bool exists(const char *kind) { const char *id, *plain; for (size_t i = 0; obs_enum_input_types2(i, &id, &plain); i++) if (!strcmp(id, kind) || (plain && !strcmp(plain, kind))) return true; return false; }

static void add(const Data &c) {
  string id = c.str("id"), kind = c.str("kind");
  if (id.empty() || sources.count(id)) throw Fail{"رقم المصدر مكرر"};
  if (!exists(kind.c_str())) throw Fail{"هذا النوع غير مدعوم على هذا الجهاز"};
  Data st(obs_data_get_obj(c, "settings"));
  auto s = std::make_unique<Src>(); s->id = id; s->sound = c.flag("sound");
  s->source = obs_source_create(kind.c_str(), ("in_" + id).c_str(), st, nullptr);
  if (!s->source) throw Fail{"تعذر فتح المصدر"};
  if (s->sound) {
    for (int ch = 1; ch < MAX_CHANNELS; ch++) { obs_source_t *x = obs_get_output_source(ch); if (!x) { s->channel = ch; break; } obs_source_release(x); }
    if (s->channel < 0) { obs_source_release(s->source); throw Fail{"المازج ممتلئ"}; }
    obs_set_output_source(s->channel, s->source);
  } else {
    s->scene = obs_scene_create(("sc_" + id).c_str()); s->item = obs_scene_add(s->scene, s->source); fit(s->item, c.str("fit"), c.flag("mirror"));
    if (!c.flag("audio")) obs_source_set_audio_mixers(s->source, 0);
  }
  filters(s->source, c);
  signal_handler_connect(obs_source_get_signal_handler(s->source), "media_ended", on_ended, s.get());
  s->meter = obs_volmeter_create(OBS_FADER_LOG); obs_volmeter_add_callback(s->meter, on_levels, s.get()); obs_volmeter_attach_source(s->meter, s->source);
  std::lock_guard<std::mutex> g(view_lock); sources[id] = std::move(s);
}
static void update(const Data &c) {
  Src &s = get(c.str("id")); Data st(obs_data_get_obj(c, "settings")); obs_source_update(s.source, st);
  if (s.item) { fit(s.item, c.str("fit"), c.flag("mirror")); obs_source_set_audio_mixers(s.source, c.flag("audio") ? 1 : 0); }
  filters(s.source, c);
}
static void remove(const string &id) {
  Src &s = get(id); if (id == program_id) throw Fail{"المصدر على الهواء"};
  std::unique_ptr<Src> own; { std::lock_guard<std::mutex> g(view_lock); if (preview_id == id) { if (s.scene) obs_source_dec_showing(obs_scene_get_source(s.scene)); preview_id.clear(); } own = std::move(sources[id]); sources.erase(id); }
  drop(*own);
}
static void audio(const Data &c) {
  Src &s = get(c.str("id"));
  if (obs_data_has_user_value(c, "db")) obs_source_set_volume(s.source, obs_db_to_mul(float(c.real("db"))));
  if (obs_data_has_user_value(c, "muted")) obs_source_set_muted(s.source, c.flag("muted"));
  if (obs_data_has_user_value(c, "delay")) obs_source_set_sync_offset(s.source, c.num("delay") * 1000000);
  if (obs_data_has_user_value(c, "listen")) obs_source_set_monitoring_type(s.source, c.flag("listen") ? OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT : OBS_MONITORING_TYPE_NONE);
}
static void preview(const string &id) {
  Src &s = get(id); if (!s.scene) throw Fail{"هذا مصدر صوت"};
  std::lock_guard<std::mutex> g(view_lock); if (preview_id == id) return;
  obs_source_inc_showing(obs_scene_get_source(s.scene));
  if (!preview_id.empty()) obs_source_dec_showing(obs_scene_get_source(get(preview_id).scene));
  preview_id = id;
}
static void take(const Data &c) {
  Src &s = get(c.str("id")); if (!s.scene) throw Fail{"هذا مصدر صوت"};
  string kind = c.str("with"); if (!transitions.count(kind)) kind = "cut";
  obs_source_t *old = transitions[current_tr], *tr = transitions[kind], *target = obs_scene_get_source(s.scene);
  if (obs_data_get_bool(c, "restart")) obs_source_media_restart(s.source);
  if (tr != old) {
    // نفس ما يفعله OBS عند تبديل نوع الانتقال: الجديد يبدأ من الصورة الحالية.
    obs_transition_swap_begin(tr, old);
    obs_sceneitem_t *n = obs_scene_add(stage, tr); obs_sceneitem_set_order(n, OBS_ORDER_MOVE_BOTTOM); obs_sceneitem_remove(stage_item); stage_item = n;
    obs_transition_swap_end(tr, old); current_tr = kind;
  }
  if (kind == "cut") obs_transition_set(tr, target);
  else obs_transition_start(tr, OBS_TRANSITION_MODE_AUTO, uint32_t(std::clamp<int64_t>(c.num("ms"), 100, 3000)), target);
  program_id = c.str("id");
}
static void layer(const Data &c) {
  string id = c.str("id"); auto i = layers.find(id);
  if (i == layers.end()) {
    Data st(obs_data_get_obj(c, "settings")); obs_source_t *s = obs_source_create("image_source", ("ly_" + id).c_str(), st, nullptr);
    if (!s) throw Fail{"تعذر فتح الطبقة"};
    obs_sceneitem_t *it = obs_scene_add(stage, s); filters(s, c);
    i = layers.emplace(id, std::make_pair(s, it)).first;
  } else { Data st(obs_data_get_obj(c, "settings")); obs_source_update(i->second.first, st); filters(i->second.first, c); }
  vec2 pos; vec2_set(&pos, float(c.num("x")) * K, float(c.num("y")) * K); obs_sceneitem_set_pos(i->second.second, &pos);
  obs_sceneitem_set_visible(i->second.second, c.flag("on")); obs_sceneitem_set_order(i->second.second, OBS_ORDER_MOVE_TOP);
}

// قوائم الأجهزة (كاميرات، ميكروفونات، شاشات) من خصائص نوع المصدر نفسه.
static void devices(const Data &c, Data &r) {
  // من مصدر مؤقت لا من النوع مباشرة: بعض الوحدات (linux-v4l2) تنهار بلا مصدر.
  obs_source_t *probe = exists(c.str("kind").c_str()) ? obs_source_create_private(c.str("kind").c_str(), "probe", nullptr) : nullptr;
  obs_properties_t *ps = probe ? obs_source_properties(probe) : nullptr; obs_data_array_t *out = obs_data_array_create();
  obs_property_t *p = ps ? obs_properties_get(ps, c.str("prop").c_str()) : nullptr;
  if (p && obs_property_get_type(p) == OBS_PROPERTY_LIST)
    for (size_t i = 0; i < obs_property_list_item_count(p); i++) {
      if (obs_property_list_item_disabled(p, i)) continue;
      Data d; d.set("name", obs_property_list_item_name(p, i));
      if (obs_property_list_format(p) == OBS_COMBO_FORMAT_INT) d.set("value", int64_t(obs_property_list_item_int(p, i))); else d.set("value", obs_property_list_item_string(p, i) ? obs_property_list_item_string(p, i) : "");
      obs_data_array_push_back(out, d);
    }
  obs_data_set_array(r, "items", out); obs_data_array_release(out); if (ps) obs_properties_destroy(ps); obs_source_release(probe);
}

// ───── البث والتسجيل: لكل (دقة، سرعة) ترميز واحد يتقاسمه من يطلبه ─────
struct Coder { obs_encoder_t *v = nullptr; int height = 0, kbps = 0; };
static std::map<string, Coder> coders; static obs_encoder_t *aenc = nullptr; static string venc_kind;
struct Target { string id, coder; obs_output_t *out = nullptr; obs_service_t *svc = nullptr; std::atomic<bool> ended{false}; };
static std::map<string, std::unique_ptr<Target>> targets; static obs_output_t *recorder = nullptr; static string rec_coder;

static const char *why(int64_t code) {
  switch (code) { case OBS_OUTPUT_SUCCESS: return ""; case OBS_OUTPUT_BAD_PATH: return "رابط الخادم أو مسار الملف غير صحيح"; case OBS_OUTPUT_CONNECT_FAILED: return "تعذر الوصول إلى خادم المنصة"; case OBS_OUTPUT_INVALID_STREAM: return "المنصة رفضت مفتاح البث"; case OBS_OUTPUT_DISCONNECTED: return "انقطع الاتصال بالمنصة"; case OBS_OUTPUT_NO_SPACE: return "القرص ممتلئ"; case OBS_OUTPUT_ENCODE_ERROR: return "فشل ترميز الفيديو"; default: return "توقف بسبب خطأ"; }
}
static void on_state(void *p, const char *state, int64_t code = 0) { auto *t = static_cast<Target *>(p); event("target", [&](Data &d) { d.set("id", t->id).set("state", state).set("why", why(code)); }); }
static void hook(Target *t, bool on) {
  auto *h = obs_output_get_signal_handler(t->out); auto f = on ? signal_handler_connect : signal_handler_disconnect;
  static auto start = [](void *p, calldata_t *) { on_state(p, "live"); }; static auto stop = [](void *p, calldata_t *c) { static_cast<Target *>(p)->ended = true; on_state(p, "off", calldata_int(c, "code")); };
  static auto again = [](void *p, calldata_t *) { on_state(p, "retry"); }; static auto back = [](void *p, calldata_t *) { on_state(p, "live"); };
  f(h, "start", start, t); f(h, "stop", stop, t); f(h, "reconnect", again, t); f(h, "reconnect_success", back, t);
}
// منصة ما زالت تتصل لا يعدّها libobs «نشطة» بعد، لكنها تمسك الترميز، فلا يُحذف تحتها.
static bool recording() { return recorder && obs_output_active(recorder); }
static bool held(const string &k) { if (recording() && rec_coder == k) return true; for (auto &t : targets) if (!t.second->ended && t.second->coder == k) return true; return false; }
static string coder(const Data &c) {
  int h = int(std::clamp<int64_t>(c.num("height"), 360, 2160)) / 2 * 2, w = h * 16 / 9 / 2 * 2, kb = int(std::clamp<int64_t>(c.num("kbps"), 300, 80000)); string key = std::to_string(h) + ":" + std::to_string(kb);
  // المتروك يُحذف أولاً، لأن كروت الشاشة تحدد عدد الترميزات المفتوحة.
  for (auto i = coders.begin(); i != coders.end();) if (!held(i->first)) { obs_encoder_release(i->second.v); i = coders.erase(i); } else ++i;
  if (!aenc) { Data a; a.set("bitrate", 160); aenc = obs_audio_encoder_create("ffmpeg_aac", "audio", a, 0, nullptr); if (!aenc) throw Fail{"تعذر تجهيز ترميز الصوت"}; obs_encoder_set_audio(aenc, obs_get_audio()); }
  if (coders.count(key)) return key;
  // الأخف على الجهاز أولاً: ترميز كرت الشاشة، ثم المعالج.
  for (string k : {"obs_nvenc_h264_tex", "jim_nvenc", "obs_qsv11_v2", "obs_qsv11", "h264_texture_amf", "obs_x264"}) {
    if (!obs_get_encoder_codec(k.c_str())) continue;
    Data s(obs_encoder_defaults(k.c_str())); s.set("rate_control", "CBR").set("bitrate", kb).set("keyint_sec", 2).set("bf", 2).set("profile", "high");
    // الافتراضي ثقيل على 4K مع أكثر من مخرج فتسقط صور.
    if (k.find("nvenc") != string::npos) s.set("preset", h > 1080 ? "p2" : "p4").set("preset2", h > 1080 ? "p2" : "p4").set("multipass", "disabled").set("lookahead", false);
    if (k == "obs_x264") s.set("preset", "veryfast").set("buffer_size", kb);
    obs_encoder_t *v = obs_video_encoder_create(k.c_str(), ("video" + key).c_str(), s, nullptr); if (!v) continue;
    obs_video_info vi = {}; obs_get_video_info(&vi);
    if (vi.output_height != uint32_t(h)) { obs_encoder_set_scaled_size(v, uint32_t(w), uint32_t(h)); obs_encoder_set_gpu_scale_type(v, OBS_SCALE_BICUBIC); }
    obs_encoder_set_video(v, obs_get_video()); venc_kind = k; coders[key] = {v, h, kb}; return key;
  }
  throw Fail{"تعذر تجهيز ترميز الفيديو"};
}
static void untarget(const string &id) { auto i = targets.find(id); if (i == targets.end()) return; Target *t = i->second.get(); hook(t, false); if (obs_output_active(t->out)) obs_output_force_stop(t->out); obs_output_release(t->out); obs_service_release(t->svc); targets.erase(i); }
static void go(const Data &c) {
  string id = c.str("id"); untarget(id); string key = coder(c), server = c.str("server");
  auto t = std::make_unique<Target>(); t->id = id; t->coder = key;
  Data s; s.set("server", server).set("key", c.str("key")); t->svc = obs_service_create("rtmp_custom", ("svc_" + id).c_str(), s, nullptr);
  Data o; o.set("dyn_bitrate", true); t->out = obs_output_create(server.rfind("srt://", 0) == 0 ? "ffmpeg_mpegts_muxer" : "rtmp_output", ("out_" + id).c_str(), o, nullptr);
  if (!t->svc || !t->out) throw Fail{"تعذر تجهيز البث"};
  obs_output_set_service(t->out, t->svc); obs_output_set_video_encoder(t->out, coders[key].v); obs_output_set_audio_encoder(t->out, aenc, 0); obs_output_set_reconnect_settings(t->out, 500, 2);
  hook(t.get(), true); Target *raw = t.get(); targets[id] = std::move(t);
  if (!obs_output_start(raw->out)) { const char *e = obs_output_get_last_error(raw->out); string m = e ? e : ""; untarget(id); throw Fail{"لم يبدأ البث" + (m.empty() ? string() : ": " + m)}; }
}
static void halt(const string &id) { auto i = targets.find(id); if (i != targets.end()) obs_output_stop(i->second->out); }
static void record(const Data &c) {
  if (recording()) return;
  obs_output_release(recorder); recorder = nullptr; rec_coder = coder(c);
  Data s; s.set("path", c.str("path")); recorder = obs_output_create("ffmpeg_muxer", "recorder", s, nullptr); if (!recorder) throw Fail{"تعذر تجهيز التسجيل"};
  obs_output_set_video_encoder(recorder, coders[rec_coder].v); obs_output_set_audio_encoder(recorder, aenc, 0);
  signal_handler_connect(obs_output_get_signal_handler(recorder), "stop", [](void *, calldata_t *cd) { int64_t code = calldata_int(cd, "code"); event("record", [&](Data &d) { d.set("on", false).set("why", why(code)); }); }, nullptr);
  if (!obs_output_start(recorder)) { const char *e = obs_output_get_last_error(recorder); throw Fail{string("لم يبدأ التسجيل") + (e ? string(": ") + e : "")}; }
  event("record", [](Data &d) { d.set("on", true).set("why", ""); });
}

// ───── الصور المعروضة في الواجهة: تُقرأ من كرت الشاشة مصغرة ─────
struct Shot { gs_texrender_t *tex = nullptr; gs_stagesurf_t *surf = nullptr; uint32_t w, h; bool pending = false; string name; };
static Shot big[2], tiny, still; static std::atomic<bool> still_want{false}; // still: لقطة كاملة الدقة من المعاينة
static std::atomic<int> view_fps{12}; static uint64_t last_big = 0, last_tiny = 0; static size_t tiny_at = 0;
static void grab(Shot &s) {
  uint8_t *p; uint32_t line; if (!s.pending || !gs_stagesurface_map(s.surf, &p, &line)) { s.pending = false; return; }
  std::vector<uint8_t> head; head.push_back(uint8_t(s.name.size())); head.insert(head.end(), s.name.begin(), s.name.end()); uint16_t wh[2] = {uint16_t(s.w), uint16_t(s.h)}; head.insert(head.end(), (uint8_t *)wh, (uint8_t *)wh + 4);
  std::vector<uint8_t> px(size_t(s.w) * s.h * 4); for (uint32_t y = 0; y < s.h; y++) memcpy(&px[size_t(y) * s.w * 4], p + size_t(y) * line, s.w * 4);
  gs_stagesurface_unmap(s.surf); s.pending = false; emit(2, head.data(), head.size(), px.data(), px.size());
}
static void shoot(Shot &s, const string &name, obs_source_t *src) {
  if (!s.tex) { s.tex = gs_texrender_create(GS_RGBA, GS_ZS_NONE); s.surf = gs_stagesurface_create(s.w, s.h, GS_RGBA); }
  gs_texrender_reset(s.tex); if (!gs_texrender_begin(s.tex, s.w, s.h)) return;
  vec4 black; vec4_set(&black, 0, 0, 0, 1); gs_clear(GS_CLEAR_COLOR, &black, 0, 0); gs_ortho(0, BASE_W, 0, BASE_H, -100, 100);
  if (src) obs_source_video_render(src);
  gs_texrender_end(s.tex); gs_stage_texture(s.surf, gs_texrender_get_texture(s.tex)); s.pending = true; s.name = name;
}
static void draw(void *, uint32_t, uint32_t) {
  int fps = view_fps; if (fps <= 0) return; uint64_t now = os_gettime_ns();
  // القراءة في دورة لاحقة للرسم، حتى لا ينتظر المعالج كرت الشاشة.
  if (now - last_big >= 1000000000ull / fps) {
    for (auto &b : big) grab(b);
    last_big = now; obs_source_t *pv = nullptr; { std::lock_guard<std::mutex> g(view_lock); auto i = sources.find(preview_id); if (i != sources.end()) pv = obs_source_get_ref(obs_scene_get_source(i->second->scene)); }
    bool pv_ok = pv; if (pv) { shoot(big[0], "preview", pv); obs_source_release(pv); } shoot(big[1], "program", obs_scene_get_source(stage));
    if (still.pending) { grab(still); still_want = false; } else if (still_want && pv_ok) { std::lock_guard<std::mutex> g(view_lock); auto i = sources.find(preview_id); if (i != sources.end()) shoot(still, "still", obs_scene_get_source(i->second->scene)); }
  } else if (now - last_tiny >= 150000000ull) {
    grab(tiny); last_tiny = now; obs_source_t *src = nullptr; string id;
    { std::lock_guard<std::mutex> g(view_lock); std::vector<Src *> v; for (auto &s : sources) if (s.second->scene) v.push_back(s.second.get()); if (!v.empty()) { Src *s = v[tiny_at++ % v.size()]; id = s->id; src = obs_source_get_ref(obs_scene_get_source(s->scene)); } }
    if (src) { shoot(tiny, id, src); obs_source_release(src); }
  }
}

// ───── التشغيل ─────
// الوحدات المسموحة فقط. لا تُحمّل إضافات OBS المثبتة على الجهاز ولا خادم التحكم عن بعد.
static const char *MODULES[] = {"image-source", "obs-ffmpeg", "obs-filters", "obs-outputs", "obs-transitions", "obs-x264", "rtmp-services", "linux-v4l2", "linux-pulseaudio", "linux-capture", "win-dshow", "win-wasapi", "win-capture", "obs-nvenc", "obs-qsv11"};
static string module_name(const char *path) { string s = path ? path : ""; size_t a = s.find_last_of("/\\"); s = a == string::npos ? s : s.substr(a + 1); size_t b = s.rfind('.'); return s.substr(0, b); }
static void boot(const Data &c) {
  string bin = c.str("plugins"), data = c.str("data"), conf = c.str("config");
#ifndef _WIN32
  Display *dpy = XOpenDisplay(nullptr); if (!dpy) throw Fail{"لا توجد شاشة"}; obs_set_nix_platform(OBS_NIX_PLATFORM_X11_EGL); obs_set_nix_platform_display(dpy);
#endif
  if (!obs_startup("en-US", conf.c_str(), nullptr)) throw Fail{"تعذر تشغيل قلب البث"};
  if (!c.str("core").empty()) obs_add_data_path(c.str("core").c_str());
  obs_audio_info ai = {48000, SPEAKERS_STEREO}; if (!obs_reset_audio(&ai)) throw Fail{"تعذر تشغيل الصوت"};
  int h = int(std::clamp<int64_t>(c.num("height"), 360, 2160)); obs_video_info vi = {}; if (h > 1080) { BASE_W = 3840; BASE_H = 2160; K = 2; h = 2160; }
#ifdef _WIN32
  vi.graphics_module = "libobs-d3d11";
#else
  vi.graphics_module = "libobs-opengl";
#endif
  vi.fps_num = uint32_t(std::clamp<int64_t>(c.num("fps"), 15, 60)); vi.fps_den = 1; vi.base_width = BASE_W; vi.base_height = BASE_H; vi.output_width = uint32_t(h * 16 / 9 / 2 * 2); vi.output_height = uint32_t(h / 2 * 2);
  vi.output_format = VIDEO_FORMAT_NV12; vi.adapter = 0; vi.gpu_conversion = true; vi.colorspace = VIDEO_CS_709; vi.range = VIDEO_RANGE_PARTIAL; vi.scale_type = OBS_SCALE_BICUBIC;
  int r = obs_reset_video(&vi); if (r != OBS_VIDEO_SUCCESS) throw Fail{r == OBS_VIDEO_NOT_SUPPORTED ? "كرت الشاشة لا يدعم البث" : "تعذر تشغيل الصورة"};
  obs_add_module_path(bin.c_str(), data.c_str());
  obs_find_modules2([](void *, const obs_module_info2 *i) {
    string n = module_name(i->bin_path); bool ok = false; for (auto m : MODULES) ok = ok || n == m; if (!ok) return;
    static std::map<string, bool> seen; if (seen[n]) return; seen[n] = true; // libobs يضيف المسار الافتراضي أيضاً، فلا تُحمّل الوحدة مرتين
    obs_module_t *m = nullptr; if (obs_open_module(&m, i->bin_path, i->data_path) == MODULE_SUCCESS) obs_init_module(m); else blog(LOG_WARNING, "module %s not loaded", n.c_str());
  }, nullptr);
  obs_post_load_modules();
  stage = obs_scene_create("stage");
  struct T { const char *key, *kind; }; for (T t : {T{"cut", "cut_transition"}, T{"fade", "fade_transition"}, T{"slide", "slide_transition"}, T{"brand", "fade_to_color_transition"}}) {
    Data s; if (!strcmp(t.key, "brand")) s.set("color", int64_t(0xff4a5714)).set("switch_point", 50); if (!strcmp(t.key, "slide")) s.set("direction", "right");
    obs_source_t *x = obs_source_create_private(t.kind, t.key, s); if (!x) throw Fail{"انتقال ناقص"}; obs_transition_set_size(x, BASE_W, BASE_H); transitions[t.key] = x;
  }
  current_tr = "cut"; stage_item = obs_scene_add(stage, transitions["cut"]); obs_set_output_source(0, obs_scene_get_source(stage));
  big[0].w = big[1].w = 640; big[0].h = big[1].h = 360; tiny.w = 192; tiny.h = 108; still.w = BASE_W; still.h = BASE_H;
  obs_add_main_render_callback(draw, nullptr);
}
static void stats(Data &r) {
  static os_cpu_usage_info_t *cpu = os_cpu_usage_info_start();
  double use = os_cpu_usage_info_query(cpu); r.set("cpu", std::isfinite(use) ? use : 0.0).set("fps", obs_get_active_fps()).set("lagged", int(obs_get_lagged_frames())).set("frames", int(obs_get_total_frames())).set("encoder", venc_kind);
  int n = 0; for (auto &k : coders) if (held(k.first)) n++; r.set("coders", n);
  { obs_data_array_t *f = obs_data_array_create(); for (auto &s : sources) if (s.second->scene) { Data d; d.set("id", s.first).set("w", int(obs_source_get_width(s.second->source))).set("h", int(obs_source_get_height(s.second->source))); obs_data_array_push_back(f, d); } obs_data_set_array(r, "sizes", f); obs_data_array_release(f); }
  r.set("recording", recorder && obs_output_active(recorder)); obs_data_array_t *a = obs_data_array_create();
  for (auto &t : targets) { Data d; d.set("id", t.first).set("active", obs_output_active(t.second->out)).set("retry", obs_output_reconnecting(t.second->out)).set("bytes", int64_t(obs_output_get_total_bytes(t.second->out))).set("dropped", obs_output_get_frames_dropped(t.second->out)).set("total", obs_output_get_total_frames(t.second->out)).set("congestion", double(obs_output_get_congestion(t.second->out))); obs_data_array_push_back(a, d); }
  obs_data_set_array(r, "targets", a); obs_data_array_release(a);
}
static void levels(Data &r) { Data l; for (auto &s : sources) l.set(s.first.c_str(), double(s.second->peak.exchange(-100.f))); obs_data_set_obj(r, "levels", l); }

static void log_line(int level, const char *f, va_list a, void *) { if (level > LOG_INFO) return; char b[4096]; vsnprintf(b, sizeof b, f, a); fprintf(stderr, "%s\n", b); }

int main() {
#ifdef _WIN32
  _setmode(_fileno(stdout), _O_BINARY); _setmode(_fileno(stdin), _O_BINARY); SetProcessDPIAware();
#else
  XInitThreads();
#endif
  base_set_log_handler(log_line, nullptr);
  bool up = false; string line;
  while (std::getline(std::cin, line)) {
    obs_data_t *raw = obs_data_create_from_json(line.c_str()); if (!raw) continue;
    Data c(raw), r; string cmd = c.str("do"); r.set("n", c.num("n"));
    try {
      if (cmd == "boot") { if (!up) { boot(c); up = true; } }
      else if (!up) throw Fail{"المحرك لم يبدأ"};
      else if (cmd == "add") add(c); else if (cmd == "update") update(c); else if (cmd == "remove") remove(c.str("id"));
      else if (cmd == "audio") audio(c); else if (cmd == "preview") preview(c.str("id")); else if (cmd == "take") take(c); else if (cmd == "layer") layer(c);
      else if (cmd == "devices") devices(c, r); else if (cmd == "go") go(c); else if (cmd == "halt") halt(c.str("id")); else if (cmd == "record") record(c);
      else if (cmd == "unrecord") { if (recorder) obs_output_stop(recorder); } else if (cmd == "stats") stats(r); else if (cmd == "levels") levels(r);
      else if (cmd == "still") still_want = true; else if (cmd == "view") view_fps = int(c.num("fps")); else if (cmd == "quit") break; else throw Fail{"أمر غير معروف"};
      r.set("ok", true);
    } catch (const Fail &f) { r.set("ok", false).set("error", f.text); }
    send(r);
  }
  // إغلاق الواجهة يغلق stdin، فيتوقف المحرك معها دائماً ولا يبقى بث بلا واجهة.
  if (up) {
    obs_remove_main_render_callback(draw, nullptr);
    if (recorder) { obs_output_stop(recorder); for (int i = 0; i < 50 && obs_output_active(recorder); i++) os_sleep_ms(100); obs_output_release(recorder); recorder = nullptr; }
    while (!targets.empty()) untarget(targets.begin()->first);
    // البث والتسجيل أُغلقا سليمين. الباقي يحرره نظام التشغيل، وهذا أسلم من تفريغ الوحدات (linux-capture ينهار فيه).
    fflush(stdout); std::_Exit(0);
  }
  return 0;
}
