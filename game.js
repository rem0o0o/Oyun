const $ = id => document.getElementById(id);
const arena = $('arena');
const target = $('target');
const startButton = $('start');
const pauseButton = $('pause');
const modes = [...document.querySelectorAll('[name=mode]')];
const settings = {
  easy: { size: 76, lifetime: 2150, points: 10 },
  normal: { size: 58, lifetime: 1450, points: 15 },
  hard: { size: 44, lifetime: 950, points: 20 }
};
const duration = 30_000;
const best = {};
for (const name of Object.keys(settings)) {
  try { best[name] = Number(localStorage.getItem('tam-isabet-' + name)) || 0; }
  catch { best[name] = 0; }
}

let mode = 'normal';
let state = 'ready';
let score = 0, hits = 0, attempts = 0, streak = 0, longest = 0;
let remaining = duration, targetRemaining = 0;
let deadline = 0, expires = 0, frame = 0;
let x = 0, y = 0, aimX = 0, aimY = 0;
let sound = false, audio, animation;
const held = new Set();
let lastFrame = 0;
const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function number(value) { return String(value).padStart(3, '0'); }
function percent() { return attempts ? Math.round(100 * hits / attempts) : 0; }
function updateStats() {
  $('score').textContent = number(score);
  $('accuracy').textContent = attempts ? '%' + percent() : '—';
  $('best').textContent = number(best[mode]);
  $('streak').lastElementChild.textContent = streak;
}
function updateTime() {
  $('time').textContent = Math.ceil(remaining / 1000);
  $('progress').style.transform = 'scaleX(' + remaining / duration + ')';
}
function position(node, left, top) {
  node.style.left = left + 'px';
  node.style.top = top + 'px';
}
function spawn(now) {
  const size = settings[mode].size;
  const margin = size / 2 + 16;
  let nextX, nextY;
  for (let tries = 0; tries < 8; tries++) {
    nextX = margin + Math.random() * Math.max(0, arena.clientWidth - margin * 2);
    nextY = margin + Math.random() * Math.max(0, arena.clientHeight - margin * 2);
    if (Math.hypot(nextX - x, nextY - y) > size * 1.2) break;
  }
  x = nextX;
  y = nextY;
  target.style.width = target.style.height = size + 'px';
  position(target, x, y);
  target.hidden = false;
  expires = now + settings[mode].lifetime;
}
function tone(hit) {
  if (!sound || !audio || audio.state !== 'running') return;
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  const now = audio.currentTime;
  oscillator.frequency.setValueAtTime(hit ? 660 : 180, now);
  oscillator.frequency.exponentialRampToValueAtTime(hit ? 1040 : 100, now + 0.09);
  volume.gain.setValueAtTime(0.11, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  oscillator.connect(volume).connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.13);
}
function showFeedback(label, left, top, hit) {
  const feedback = $('feedback');
  animation?.cancel();
  feedback.textContent = label;
  feedback.classList.toggle('miss', !hit);
  position(feedback, Math.max(10, Math.min(left - 14, arena.clientWidth - 75)), Math.max(6, top - 24));
  animation = feedback.animate([
    { opacity: 1, transform: 'translateY(0)' },
    { opacity: 0, transform: reduceMotion ? 'none' : 'translateY(-22px)' }
  ], { duration: 430, easing: 'ease-out' });
}
function attempt(left, top, hit) {
  if (state !== 'playing') return;
  const now = performance.now();
  if (now >= deadline) { finish(); return; }
  if (now >= expires) {
    recordExpiry(now);
    return;
  }
  attempts++;
  if (hit) {
    hits++;
    streak++;
    longest = Math.max(longest, streak);
    const points = settings[mode].points * Math.min(3, 1 + Math.floor(streak / 3));
    score += points;
    showFeedback('+' + points, left, top, true);
    spawn(now);
  } else {
    streak = 0;
    showFeedback('Kaçtı', left, top, false);
  }
  tone(hit);
  updateStats();
}
function recordExpiry(now) {
  attempts++;
  streak = 0;
  updateStats();
  spawn(now);
}
function tick(now) {
  if (state !== 'playing') return;
  remaining = Math.max(0, deadline - now);
  updateTime();
  if (!remaining) { finish(); return; }
  if (now >= expires) recordExpiry(now);
  const step = Math.min(40, Math.max(0, now - lastFrame)) * .52;
  lastFrame = now;
  if (held.size) {
    aimX += step * (Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')));
    aimY += step * (Number(held.has('ArrowDown')) - Number(held.has('ArrowUp')));
    aimX = Math.min(arena.clientWidth - 10, Math.max(10, aimX));
    aimY = Math.min(arena.clientHeight - 10, Math.max(10, aimY));
    position($('reticle'), aimX, aimY);
  }
  frame = requestAnimationFrame(tick);
}
function play(resume) {
  const now = performance.now();
  if (!resume) {
    score = hits = attempts = streak = longest = 0;
    remaining = duration;
    aimX = arena.clientWidth / 2;
    aimY = arena.clientHeight / 2;
    position($('reticle'), aimX, aimY);
    updateStats();
    spawn(now);
  } else {
    expires = now + targetRemaining;
    target.hidden = false;
  }
  state = 'playing';
  deadline = now + remaining;
  lastFrame = now;
  arena.classList.add('playing');
  $('overlay').hidden = true;
  modes.forEach(input => input.disabled = true);
  pauseButton.disabled = false;
  pauseButton.textContent = 'Duraklat';
  arena.tabIndex = -1;
  arena.focus({ preventScroll: true });
  updateTime();
  frame = requestAnimationFrame(tick);
}
function overlay(title, description, action, summary = '') {
  cancelAnimationFrame(frame);
  held.clear();
  animation?.cancel();
  arena.classList.remove('playing');
  target.hidden = true;
  $('reticle').hidden = true;
  $('overlay').hidden = false;
  $('title').replaceChildren(title, Object.assign(document.createElement('span'), { textContent: '.' }));
  $('description').textContent = description;
  $('result').textContent = summary;
  $('result').hidden = !summary;
  startButton.textContent = action;
  startButton.focus({ preventScroll: true });
}
function pause() {
  if (state !== 'playing') return;
  const now = performance.now();
  remaining = Math.max(0, deadline - now);
  if (!remaining) { finish(); return; }
  if (now >= expires) recordExpiry(now);
  targetRemaining = expires - now;
  state = 'paused';
  pauseButton.textContent = 'Devam et';
  updateTime();
  overlay('Duraklatıldı', 'Kaldığın yerden devam et.', 'Devam et');
}
function finish() {
  state = 'finished';
  remaining = 0;
  const record = score > best[mode];
  if (record) {
    best[mode] = score;
    try { localStorage.setItem('tam-isabet-' + mode, String(score)); } catch {}
  }
  modes.forEach(input => input.disabled = false);
  pauseButton.disabled = true;
  pauseButton.textContent = 'Duraklat';
  updateStats();
  updateTime();
  const summary = score + ' puan · %' + percent() + ' isabet · En uzun seri ' + longest;
  overlay(record ? 'Yeni rekor' : 'Süre doldu', hits + ' hedefi yakaladın.', 'Tekrar oyna', summary);
  $('announcement').textContent = summary;
}
startButton.addEventListener('click', () => play(state === 'paused'));
pauseButton.addEventListener('click', () => state === 'paused' ? play(true) : pause());
modes.forEach(input => input.addEventListener('change', () => {
  mode = input.value;
  score = hits = attempts = streak = longest = 0;
  remaining = duration;
  state = 'ready';
  updateStats();
  updateTime();
  overlay('Tam İsabet', 'Hedeflere tıkla veya dokun. İsabet serisiyle puanını katla.', 'Oyunu başlat');
  input.focus({ preventScroll: true });
}));
arena.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || state !== 'playing') return;
  event.preventDefault();
  const rect = arena.getBoundingClientRect();
  attempt(event.clientX - rect.left - arena.clientLeft, event.clientY - rect.top - arena.clientTop, event.target === target);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (state === 'playing') pause();
    else if (state === 'paused' && !event.repeat) play(true);
    return;
  }
  if (state !== 'playing') return;
  if (arrows.includes(event.key)) {
    event.preventDefault();
    held.add(event.key);
    $('reticle').hidden = false;
  } else if (event.code === 'Space' && event.target !== pauseButton && event.target !== $('sound')) {
    event.preventDefault();
    if (event.repeat) return;
    $('reticle').hidden = false;
    attempt(aimX, aimY, Math.hypot(aimX - x, aimY - y) <= settings[mode].size / 2);
  }
});
document.addEventListener('keyup', event => held.delete(event.key));
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('blur', () => held.clear());
window.addEventListener('resize', () => {
  if (state !== 'playing' && state !== 'paused') return;
  const radius = settings[mode].size / 2;
  x = Math.max(radius, Math.min(x, arena.clientWidth - radius));
  y = Math.max(radius, Math.min(y, arena.clientHeight - radius));
  aimX = Math.max(10, Math.min(aimX, arena.clientWidth - 10));
  aimY = Math.max(10, Math.min(aimY, arena.clientHeight - 10));
  position(target, x, y);
  position($('reticle'), aimX, aimY);
});
$('sound').addEventListener('click', async () => {
  sound = !sound;
  if (sound) {
    try {
      audio ||= new AudioContext();
      await audio.resume();
    } catch { sound = false; }
  }
  $('sound').setAttribute('aria-pressed', String(sound));
  $('soundLabel').textContent = sound ? 'Ses açık' : 'Ses kapalı';
});
updateStats();
updateTime();
