/* SA.settings: grown-up settings logic (pure; no THREE, no DOM; unit-tested in node:vm). Needs SA.save.
 *
 *   SA.settings.DIFFICULTIES      ['auto','beginner','intermediate','challenge']
 *   SA.settings.get()             -> { english, difficulty, muted }
 *   SA.settings.setEnglish(on)    persists settings.english (default off)
 *   SA.settings.setDifficulty(d)  persists settings.difficulty. 'auto' lets SA.scaffold adapt; the others pin
 *                                 settings.scaffold to 1/2/3 and stop auto adaptation. Unknown values are ignored.
 *   SA.settings.setQuality(q)     (AS-0414) 'auto'|'low'|'medium'|'high': persists settings.quality, calls SA.quality.pin(level) (pin(null) for
 *                                 auto), tracks 'settings.quality' {value}. applyQuality() re-applies the saved choice (called on boot).
 *   SA.settings.setMuted(on)     via SA.audio when present (keeps the Web Audio master gain in sync), else the save
 *   SA.settings.resetProgress()   back to a fresh save but KEEPS the grown-up settings; returns the new save
 *   SA.settings.feedbackContext() -> { level, stars, round } for SAT.feedback
 *   SA.settings.sendFeedback(text, kind?) -> event | null (empty text sends nothing)
 *
 * No UI opens these any more (the ⚙️ drawer and 🎒 menu were removed, AS-0438): this is pure settings state that save, audio, scaffold,
 * the album and the boards read, with safe defaults (english off, difficulty auto, quality auto, muted false). Later posters may drive it.
 */
(function (root) {
  'use strict';
  var SA = root.SA = root.SA || {};
  var DIFFICULTIES = ['auto', 'beginner', 'intermediate', 'challenge'];
  var QUALITIES = ['auto', 'low', 'medium', 'high'];

  function difficultyOf(s) {
    return s && DIFFICULTIES.indexOf(s.difficulty) >= 0 ? s.difficulty : 'auto';
  }

  function qualityOf(s) {
    return s && QUALITIES.indexOf(s.quality) >= 0 ? s.quality : 'auto';
  }

  function get() {
    var s = SA.save.get().settings;
    return { english: !!s.english, difficulty: difficultyOf(s), muted: !!s.muted, quality: qualityOf(s) };
  }

  // Hands the saved choice to SA.quality: a level pins it, 'auto' (pin(null)) lets measured fps drive it again.
  function applyQuality() {
    var q = qualityOf(SA.save.get().settings);
    if (SA.quality && SA.quality.pin) SA.quality.pin(q === 'auto' ? null : q);
    return q;
  }

  function setQuality(q) {
    if (QUALITIES.indexOf(q) < 0) return false;
    SA.save.update({ settings: { quality: q } });
    applyQuality();
    if (root.SAT && root.SAT.track) root.SAT.track('settings.quality', { value: q });
    return true;
  }

  function setEnglish(on) { SA.save.update({ settings: { english: !!on } }); return !!on; }

  function setDifficulty(d) {
    var i = DIFFICULTIES.indexOf(d);
    if (i < 0) return false;
    var patch = { difficulty: d };
    if (i > 0) patch.scaffold = i;          // beginner=1, intermediate=2, challenge=3
    SA.save.update({ settings: patch });
    return true;
  }

  function setMuted(on) {
    if (SA.audio && SA.audio.setMuted) return SA.audio.setMuted(!!on);
    SA.save.update({ settings: { muted: !!on } });
    return !!on;
  }

  function resetProgress() {
    var keep = SA.save.get().settings;
    SA.save.reset();
    SA.save.update({ settings: keep });
    SA.save.flush();
    return SA.save.get();
  }

  function feedbackContext() {
    var s = SA.save.get();
    return { level: s.settings.scaffold, stars: s.stars, round: s.rounds.completed };
  }

  function sendFeedback(text, kind) {
    var t = String(text == null ? '' : text).trim();
    if (!t || !root.SAT || !root.SAT.feedback) return null;
    return root.SAT.feedback(t, kind || 'feedback', feedbackContext());
  }

  SA.settings = {
    DIFFICULTIES: DIFFICULTIES, get: get, setEnglish: setEnglish, setDifficulty: setDifficulty,
    QUALITIES: QUALITIES, setQuality: setQuality, applyQuality: applyQuality,
    setMuted: setMuted, resetProgress: resetProgress, feedbackContext: feedbackContext, sendFeedback: sendFeedback
  };
})(typeof window !== 'undefined' ? window : globalThis);
