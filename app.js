/* =============================================
   VIRTUAL MUSICAL INSTRUMENT — APP LOGIC
   Uses Tone.js to synthesise Piano, Guitar,
   Violin, and Drum sounds in the browser.
   ============================================= */

// -----------------------------------------------
// 1. NOTE DEFINITIONS (2 full octaves)
//    Each entry: { note, isBlack }
//    We'll generate the actual octave number later
//    based on the user's chosen base octave.
// -----------------------------------------------
const NOTE_PATTERN = [
  { name: 'C',  isBlack: false },
  { name: 'C#', isBlack: true  },
  { name: 'D',  isBlack: false },
  { name: 'D#', isBlack: true  },
  { name: 'E',  isBlack: false },
  { name: 'F',  isBlack: false },
  { name: 'F#', isBlack: true  },
  { name: 'G',  isBlack: false },
  { name: 'G#', isBlack: true  },
  { name: 'A',  isBlack: false },
  { name: 'A#', isBlack: true  },
  { name: 'B',  isBlack: false },
];

// How many octaves we display at once
const OCTAVE_SPAN = 2;

// -----------------------------------------------
// 2. KEYBOARD ↔ NOTE MAPPING
//    Row of letter keys → white keys
//    Number/upper-row keys → black keys
// -----------------------------------------------
// White-key bindings (left-to-right on QWERTY)
const WHITE_KEYS_BINDINGS = [
  'a', 's', 'd', 'f', 'g', 'h', 'j',   // first octave
  'k', 'l', ';', "'", 'z', 'x', 'c',   // second octave (extended)
];

// Black-key bindings — indices correspond to position
// among the black keys in two octaves (10 black keys total)
const BLACK_KEYS_BINDINGS = [
  'w', 'e', 't', 'y', 'u',   // first octave sharps
  'o', 'p', ']', '=', '\\',  // second octave sharps
];

// -----------------------------------------------
// 3. STATE
// -----------------------------------------------
let baseOctave = 3;           // starting octave
let currentInstrument = 'piano';
let sustainEnabled = false;
let audioStarted = false;
let drumStiffness = 50;       // 0–100, affects pitch & decay
const activeKeys = new Set();  // track held keys to avoid re-triggers

// Drum pad key bindings — six keys
const DRUM_KEYS = {
  d: 'kick',     // deep bass kick
  f: 'snare',    // snare hit
  g: 'tom',      // mid tom
  h: 'hihat',    // hi-hat cymbal
  j: 'clap',     // hand clap
  k: 'flapbox',  // wooden box slap (cajón)
};

// -----------------------------------------------
// 4. TONE.JS EFFECTS CHAIN
//    Compressor → Reverb → Destination
//    Compressor makes everything punchier & louder.
// -----------------------------------------------
const compressor = new Tone.Compressor({
  threshold: -18,
  ratio: 4,
  attack: 0.003,
  release: 0.15,
}).toDestination();

const reverb = new Tone.Reverb({
  decay: 2.8,
  wet: 0.22,
}).connect(compressor);

reverb.generate();

// A lighter reverb for drums (less wash, more punch)
const drumReverb = new Tone.Reverb({
  decay: 1.0,
  wet: 0.12,
}).connect(compressor);

drumReverb.generate();

// -----------------------------------------------
// 5. INSTRUMENT DEFINITIONS (enhanced realism)
// -----------------------------------------------

/**
 * Piano — Tone.PolySynth wrapping Tone.Synth
 * - Dual-harmonic oscillator (triangle8 partials) for richer
 *   hammer-strike timbre
 * - Tuned envelope: quick hammer attack, natural decay
 */
const piano = new Tone.PolySynth(Tone.Synth, {
  maxPolyphony: 16,
  oscillator: { type: 'triangle8' },
  envelope: {
    attack: 0.003,
    decay: 0.6,
    sustain: 0.28,
    release: 1.8,
  },
}).connect(reverb);
piano.volume.value = 2;  // boost piano

/**
 * Guitar — Tone.PluckSynth
 * - Higher resonance for longer string ring
 * - Lower dampening for brighter harmonics
 * - More attack noise for realistic pick sound
 */
const guitar = new Tone.PluckSynth({
  attackNoise: 3,
  dampening: 3200,
  resonance: 0.97,
}).connect(reverb);
guitar.volume.value = 4;  // boost guitar

/**
 * Violin — Tone.PolySynth wrapping Tone.AMSynth
 * - AM synthesis creates richer harmonic content
 *   than a plain sawtooth, closer to a bowed string
 * - Slow attack simulates bow engagement
 * - Long sustain and gentle release for legato
 */
const violin = new Tone.PolySynth(Tone.AMSynth, {
  maxPolyphony: 16,
  harmonicity: 2.5,
  oscillator: { type: 'sawtooth' },
  modulation: { type: 'sine' },
  envelope: {
    attack: 0.5,
    decay: 0.4,
    sustain: 0.85,
    release: 2.5,
  },
  modulationEnvelope: {
    attack: 0.8,
    decay: 0.3,
    sustain: 0.7,
    release: 1.5,
  },
}).connect(reverb);
violin.volume.value = 2;

/**
 * Organ — Tone.PolySynth wrapping Tone.FMSynth
 * - FM synthesis with harmonicity 1 = classic drawbar organ tone
 * - Square-wave modulation adds gritty harmonic content
 * - Fast attack, long sustain for held chords
 */
const organ = new Tone.PolySynth(Tone.FMSynth, {
  maxPolyphony: 16,
  harmonicity: 1,
  modulationIndex: 2,
  oscillator: { type: 'sine' },
  modulation: { type: 'square' },
  envelope: {
    attack: 0.01,
    decay: 0.2,
    sustain: 0.9,
    release: 0.4,
  },
  modulationEnvelope: {
    attack: 0.05,
    decay: 0.1,
    sustain: 0.8,
    release: 0.3,
  },
}).connect(reverb);
organ.volume.value = 2;

/**
 * Flute — Tone.PolySynth with sine oscillator
 * - Pure sine tone for breathy quality
 * - Slow attack simulates breath onset
 * - Vibrato effect added via Tone.Vibrato for realism
 */
const fluteVibrato = new Tone.Vibrato({
  frequency: 5,
  depth: 0.15,
  wet: 0.6,
}).connect(reverb);

const flute = new Tone.PolySynth(Tone.Synth, {
  maxPolyphony: 16,
  oscillator: { type: 'sine' },
  envelope: {
    attack: 0.15,
    decay: 0.1,
    sustain: 0.85,
    release: 1.2,
  },
}).connect(fluteVibrato);
flute.volume.value = 3;

/**
 * Synth Lead — Tone.MonoSynth
 * - Sawtooth oscillator with lowpass filter for classic synth lead
 * - Portamento (glide) for smooth note transitions
 * - Filter envelope creates a bright "wow" attack
 */
const synthLead = new Tone.MonoSynth({
  oscillator: { type: 'sawtooth' },
  filter: {
    Q: 3,
    type: 'lowpass',
    rolloff: -24,
  },
  envelope: {
    attack: 0.01,
    decay: 0.4,
    sustain: 0.6,
    release: 0.8,
  },
  filterEnvelope: {
    attack: 0.02,
    decay: 0.3,
    sustain: 0.4,
    release: 0.6,
    baseFrequency: 300,
    octaves: 3,
  },
}).connect(reverb);
synthLead.volume.value = 2;

/**
 * Bass — Tone.MonoSynth
 * - Square wave for thick, punchy bass
 * - Lowpass filter to keep it warm and deep
 * - Short release for tight, controlled notes
 */
const bass = new Tone.MonoSynth({
  oscillator: { type: 'square' },
  filter: {
    Q: 2,
    type: 'lowpass',
    rolloff: -12,
  },
  envelope: {
    attack: 0.005,
    decay: 0.3,
    sustain: 0.5,
    release: 0.4,
  },
  filterEnvelope: {
    attack: 0.01,
    decay: 0.2,
    sustain: 0.3,
    release: 0.3,
    baseFrequency: 200,
    octaves: 2.5,
  },
}).connect(reverb);
bass.volume.value = 5;

// -----------------------------------------------
// 5b. DRUM PAD DEFINITIONS (6 pads, realistic)
//     Pitch & decay modified by the "stiffness" slider.
//     Each drum is boosted in volume for punch.
// -----------------------------------------------

/** Kick — deep, punchy bass drum with sub-bass thump */
const drumKick = new Tone.MembraneSynth({
  pitchDecay: 0.06,
  octaves: 8,
  oscillator: { type: 'sine' },
  envelope: { attack: 0.001, decay: 0.6, sustain: 0.01, release: 0.9 },
}).connect(drumReverb);
drumKick.volume.value = 6;

/** Snare — layered body + noisy rattle */
const drumSnare = new Tone.NoiseSynth({
  noise: { type: 'white' },
  envelope: { attack: 0.001, decay: 0.22, sustain: 0.02, release: 0.18 },
}).connect(drumReverb);
drumSnare.volume.value = 4;

// Snare body layer (tonal component for realism)
const snareBody = new Tone.MembraneSynth({
  pitchDecay: 0.01,
  octaves: 4,
  oscillator: { type: 'triangle' },
  envelope: { attack: 0.001, decay: 0.12, sustain: 0.0, release: 0.1 },
}).connect(drumReverb);
snareBody.volume.value = 0;

/** Tom — warm mid-range drum */
const drumTom = new Tone.MembraneSynth({
  pitchDecay: 0.05,
  octaves: 5,
  oscillator: { type: 'sine' },
  envelope: { attack: 0.001, decay: 0.4, sustain: 0.01, release: 0.5 },
}).connect(drumReverb);
drumTom.volume.value = 4;

/** Hi-Hat — crisp metallic shimmer */
const drumHihat = new Tone.MetalSynth({
  frequency: 450,
  envelope: { attack: 0.001, decay: 0.18, release: 0.08 },
  harmonicity: 5.1,
  modulationIndex: 40,
  resonance: 5000,
  octaves: 1.5,
}).connect(drumReverb);
drumHihat.volume.value = 4;

/** Clap — layered hand clap with scatter effect */
const drumClap = new Tone.NoiseSynth({
  noise: { type: 'pink' },
  envelope: { attack: 0.001, decay: 0.15, sustain: 0.01, release: 0.12 },
}).connect(drumReverb);
drumClap.volume.value = 3;

/**
 * Flap Box (Cajón) — wooden box slap
 * Layered: MembraneSynth for the boxy thump +
 * filtered NoiseSynth for the slappy attack.
 */
const flapboxBody = new Tone.MembraneSynth({
  pitchDecay: 0.04,
  octaves: 3,
  oscillator: { type: 'triangle' },
  envelope: { attack: 0.001, decay: 0.25, sustain: 0.0, release: 0.3 },
}).connect(drumReverb);
flapboxBody.volume.value = 4;

const flapboxSlap = new Tone.NoiseSynth({
  noise: { type: 'brown' },
  envelope: { attack: 0.001, decay: 0.06, sustain: 0.0, release: 0.05 },
}).connect(drumReverb);
flapboxSlap.volume.value = 2;

/** Map instrument names to their Tone objects */
const instruments = { piano, guitar, violin, organ, flute, synthlead: synthLead, bass };

// -----------------------------------------------
// 6. SOUND PLAYBACK
// -----------------------------------------------

/**
 * Trigger a note on the current instrument.
 * @param {string} note  e.g. "C4", "F#3"
 */
function playNote(note) {
  const synth = instruments[currentInstrument];
  const duration = sustainEnabled ? '2n' : '8n';

  // PluckSynth is mono and uses .triggerAttack only
  if (currentInstrument === 'guitar') {
    synth.triggerAttack(note, Tone.now());
  } else {
    // Works for PolySynth AND MonoSynth
    synth.triggerAttackRelease(note, duration, Tone.now());
  }
}

/**
 * Play a drum hit.
 * @param {'kick'|'snare'|'tom'|'hihat'|'clap'|'flapbox'} type
 *
 * Stiffness (0–100) modifies pitch & decay dynamically.
 * Random velocity variation for realism.
 */
function playDrum(type) {
  const t = drumStiffness / 100; // normalised 0–1
  const velocity = 0.75 + Math.random() * 0.25;

  switch (type) {
    case 'kick': {
      const freq = 38 + t * 42;
      drumKick.envelope.decay = 0.8 - t * 0.55;
      drumKick.envelope.release = 1.0 - t * 0.55;
      drumKick.triggerAttackRelease(freq, '8n', Tone.now(), velocity);
      break;
    }
    case 'snare': {
      drumSnare.envelope.decay = 0.28 - t * 0.16;
      drumSnare.triggerAttackRelease('8n', Tone.now());
      // Fire the tonal body layer simultaneously
      snareBody.triggerAttackRelease(180 + t * 40, '16n', Tone.now(), velocity * 0.6);
      break;
    }
    case 'tom': {
      const freq = 90 + t * 110;
      drumTom.envelope.decay = 0.55 - t * 0.3;
      drumTom.envelope.release = 0.65 - t * 0.3;
      drumTom.triggerAttackRelease(freq, '8n', Tone.now(), velocity);
      break;
    }
    case 'hihat': {
      drumHihat.envelope.decay = 0.22 - t * 0.12; // 0.22s–0.10s
      drumHihat.triggerAttackRelease('16n', Tone.now(), velocity);
      break;
    }
    case 'clap': {
      drumClap.envelope.decay = 0.20 - t * 0.12;
      drumClap.triggerAttackRelease('16n', Tone.now());
      // Scatter: fire a second micro-delayed hit for realism
      setTimeout(() => {
        drumClap.triggerAttackRelease('32n', Tone.now());
      }, 15 + Math.random() * 10);
      break;
    }
    case 'flapbox': {
      // Wooden box body thump
      const bodyFreq = 70 + t * 50;
      flapboxBody.envelope.decay = 0.30 - t * 0.18;
      flapboxBody.triggerAttackRelease(bodyFreq, '8n', Tone.now(), velocity);
      // Slappy attack noise
      flapboxSlap.envelope.decay = 0.08 - t * 0.04;
      flapboxSlap.triggerAttackRelease('32n', Tone.now());
      break;
    }
  }
}

// -----------------------------------------------
// 7. GENERATE VISUAL KEYBOARD & DRUM PAD UI
// -----------------------------------------------
const keyboardEl = document.getElementById('keyboard');
const drumPadEl  = document.getElementById('drum-pads');

/**
 * Build key elements for OCTAVE_SPAN octaves starting
 * at `baseOctave`. Returns nothing — modifies the DOM
 * directly.
 */
function buildKeyboard() {
  keyboardEl.innerHTML = '';

  let whiteIndex = 0;   // counter for positioning & bindings
  let blackIndex = 0;

  // Running x-offset for positioning black keys absolutely
  let whiteKeyCount = 0;

  // We need two passes — first create white keys, then overlay blacks.
  const whiteKeys = [];
  const blackKeys = [];

  for (let oct = 0; oct < OCTAVE_SPAN; oct++) {
    const octNum = baseOctave + oct;
    NOTE_PATTERN.forEach((entry) => {
      const fullNote = entry.name + octNum;

      if (!entry.isBlack) {
        // White key
        const el = document.createElement('div');
        el.classList.add('key', 'white');
        el.dataset.note = fullNote;

        // Note label
        const noteLabel = document.createElement('span');
        noteLabel.classList.add('key-note');
        noteLabel.textContent = fullNote;
        el.appendChild(noteLabel);

        // Keyboard binding label
        if (whiteIndex < WHITE_KEYS_BINDINGS.length) {
          const bindLabel = document.createElement('span');
          bindLabel.classList.add('key-binding');
          bindLabel.textContent = WHITE_KEYS_BINDINGS[whiteIndex];
          el.appendChild(bindLabel);
          el.dataset.key = WHITE_KEYS_BINDINGS[whiteIndex];
        }

        whiteKeys.push(el);
        whiteIndex++;
      } else {
        // Black key — we'll position it after whites are laid out
        blackKeys.push({
          note: fullNote,
          // The black key sits between the previous white key
          // and the next one. We calculate position relative
          // to white key widths.
          whiteOffset: whiteIndex,  // how many white keys precede this
          bindIndex: blackIndex,
        });
        blackIndex++;
      }
    });
  }

  // Append white keys
  whiteKeys.forEach((el) => keyboardEl.appendChild(el));

  // Now compute positions for black keys.
  // Each white key is 52px wide (matches CSS).
  const WK_WIDTH = 52;
  const BK_WIDTH = 34;

  blackKeys.forEach((bk) => {
    const el = document.createElement('div');
    el.classList.add('key', 'black');
    el.dataset.note = bk.note;

    // Position: centered between preceding white key's right edge
    const left = bk.whiteOffset * WK_WIDTH - BK_WIDTH / 2;
    el.style.left = left + 'px';

    // Note label
    const noteLabel = document.createElement('span');
    noteLabel.classList.add('key-note');
    noteLabel.textContent = bk.note;
    el.appendChild(noteLabel);

    // Binding label
    if (bk.bindIndex < BLACK_KEYS_BINDINGS.length) {
      const bindLabel = document.createElement('span');
      bindLabel.classList.add('key-binding');
      bindLabel.textContent = BLACK_KEYS_BINDINGS[bk.bindIndex];
      el.appendChild(bindLabel);
      el.dataset.key = BLACK_KEYS_BINDINGS[bk.bindIndex];
    }

    keyboardEl.appendChild(el);
  });
}

// Initial build
buildKeyboard();

/**
 * Toggle visibility and visual theme depending on
 * the currently selected instrument.
 */
const INSTRUMENT_THEMES = {
  piano:     { emoji: '🎹', name: 'Piano',      theme: 'theme-piano' },
  guitar:    { emoji: '🎸', name: 'Guitar',     theme: 'theme-guitar' },
  violin:    { emoji: '🎻', name: 'Violin',     theme: 'theme-violin' },
  organ:     { emoji: '🎙️', name: 'Organ',      theme: 'theme-organ' },
  flute:     { emoji: '🪈', name: 'Flute',      theme: 'theme-flute' },
  synthlead: { emoji: '🎛️', name: 'Synth Lead', theme: 'theme-synthlead' },
  bass:      { emoji: '🎸', name: 'Bass',       theme: 'theme-bass' },
  drum:      { emoji: '🥁', name: 'Drum',       theme: 'theme-drum' },
};

function updateInstrumentUI() {
  const keyboardSection = document.getElementById('keyboard-section');
  const drumSection     = document.getElementById('drum-section');
  const stiffnessGroup  = document.getElementById('stiffness-group');
  const indicator       = document.getElementById('instrument-indicator');

  // Remove all previous theme classes
  Object.values(INSTRUMENT_THEMES).forEach(t => {
    keyboardSection.classList.remove(t.theme);
  });

  if (currentInstrument === 'drum') {
    keyboardSection.style.display = 'none';
    drumSection.style.display     = '';
    stiffnessGroup.style.display  = '';
  } else {
    keyboardSection.style.display = '';
    drumSection.style.display     = 'none';
    stiffnessGroup.style.display  = 'none';

    // Apply instrument-specific theme
    const info = INSTRUMENT_THEMES[currentInstrument] || INSTRUMENT_THEMES.piano;
    keyboardSection.classList.add(info.theme);

    // Update indicator
    indicator.querySelector('.indicator-emoji').textContent = info.emoji;
    indicator.querySelector('.indicator-name').textContent  = info.name;
  }
}

// -----------------------------------------------
// 8. EVENT HANDLERS
// -----------------------------------------------

/** Find a .key element by its data-key attribute */
function getKeyElement(keyChar) {
  return keyboardEl.querySelector(`.key[data-key="${keyChar}"]`);
}

/** Find a .key element by its data-note attribute */
function getKeyElementByNote(note) {
  return keyboardEl.querySelector(`.key[data-note="${note}"]`);
}

// --- Keyboard events ---
document.addEventListener('keydown', async (e) => {
  // Start audio context on first interaction
  if (!audioStarted) {
    await Tone.start();
    audioStarted = true;
    document.getElementById('start-overlay').classList.add('hidden');
  }

  const key = e.key.toLowerCase();

  // Prevent repeat triggers while key is held
  if (activeKeys.has(key)) return;
  activeKeys.add(key);

  // --- DRUM MODE: only D, F, G, H, J keys produce sound ---
  if (currentInstrument === 'drum') {
    if (DRUM_KEYS[key]) {
      const padEl = document.querySelector(`.drum-pad[data-type="${DRUM_KEYS[key]}"]`);
      if (padEl) padEl.classList.add('active');
      playDrum(DRUM_KEYS[key]);
    }
    return; // ignore all other keys in drum mode
  }

  // --- MELODIC MODE (piano / guitar / violin) ---
  const el = getKeyElement(key);
  if (el) {
    el.classList.add('active');
    playNote(el.dataset.note);
  }
});

document.addEventListener('keyup', (e) => {
  const key = e.key.toLowerCase();
  activeKeys.delete(key);

  // Drum pad highlight removal
  if (currentInstrument === 'drum') {
    if (DRUM_KEYS[key]) {
      const padEl = document.querySelector(`.drum-pad[data-type="${DRUM_KEYS[key]}"]`);
      if (padEl) padEl.classList.remove('active');
    }
    return;
  }

  const el = getKeyElement(key);
  if (el) {
    el.classList.remove('active');
  }
});

// --- Mouse / touch on visual keys ---
keyboardEl.addEventListener('pointerdown', async (e) => {
  const keyEl = e.target.closest('.key');
  if (!keyEl) return;

  if (!audioStarted) {
    await Tone.start();
    audioStarted = true;
    document.getElementById('start-overlay').classList.add('hidden');
  }

  keyEl.classList.add('active');
  playNote(keyEl.dataset.note);

  // Remove highlight on pointer up (anywhere)
  const cleanup = () => {
    keyEl.classList.remove('active');
    document.removeEventListener('pointerup', cleanup);
  };
  document.addEventListener('pointerup', cleanup);
});

// --- Start overlay button ---
document.getElementById('start-btn').addEventListener('click', async () => {
  await Tone.start();
  audioStarted = true;
  document.getElementById('start-overlay').classList.add('hidden');
});

// -----------------------------------------------
// 9. CONTROLS WIRING
// -----------------------------------------------

// Instrument selector buttons
document.querySelectorAll('.instrument-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    // Update active class
    document.querySelectorAll('.instrument-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentInstrument = btn.dataset.instrument;
    // Swap between piano keyboard and drum pads UI
    updateInstrumentUI();
  });
});

// Volume slider
const volumeSlider = document.getElementById('volume-slider');
volumeSlider.addEventListener('input', () => {
  // Map 0–100 → -24 dB to 0 dB (louder curve)
  const val = parseFloat(volumeSlider.value);
  const db = val === 0 ? -Infinity : (val / 100) * 24 - 24;
  Tone.Destination.volume.value = db;
});

// Sustain toggle
document.getElementById('sustain-toggle').addEventListener('change', (e) => {
  sustainEnabled = e.target.checked;
});

// Octave controls
document.getElementById('octave-down').addEventListener('click', () => {
  if (baseOctave > 1) {
    baseOctave--;
    document.getElementById('octave-value').textContent = baseOctave;
    buildKeyboard();
  }
});

document.getElementById('octave-up').addEventListener('click', () => {
  if (baseOctave < 6) {
    baseOctave++;
    document.getElementById('octave-value').textContent = baseOctave;
    buildKeyboard();
  }
});

// -----------------------------------------------
// 10. STIFFNESS SLIDER (Tabla-specific)
// -----------------------------------------------
const stiffnessSlider = document.getElementById('stiffness-slider');
const stiffnessValue  = document.getElementById('stiffness-value');

stiffnessSlider.addEventListener('input', () => {
  drumStiffness = parseInt(stiffnessSlider.value, 10);
  stiffnessValue.textContent = drumStiffness;
});

// -----------------------------------------------
// 11. DRUM PAD MOUSE / TOUCH SUPPORT
// -----------------------------------------------
drumPadEl.addEventListener('pointerdown', async (e) => {
  const pad = e.target.closest('.drum-pad');
  if (!pad) return;

  if (!audioStarted) {
    await Tone.start();
    audioStarted = true;
    document.getElementById('start-overlay').classList.add('hidden');
  }

  pad.classList.add('active');
  playDrum(pad.dataset.type);

  const cleanup = () => {
    pad.classList.remove('active');
    document.removeEventListener('pointerup', cleanup);
  };
  document.addEventListener('pointerup', cleanup);
});

// -----------------------------------------------
// 12. INITIAL VOLUME SYNC & UI STATE
// -----------------------------------------------
// Volume mapping: 0–100 → -24 dB to 0 dB (louder curve)
(function setInitialVolume() {
  const val = parseFloat(volumeSlider.value);
  const db = val === 0 ? -Infinity : (val / 100) * 24 - 24;
  Tone.Destination.volume.value = db;
})();

// Make sure correct UI is shown on load
updateInstrumentUI();
