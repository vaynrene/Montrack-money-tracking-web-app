// Each note specifies its delay, frequency, duration, gain, and waveform.
const cues = {
  opening: [[0, 890, .18, .08, 'sine'], [.023, 1810, .2, .027, 'sine'], [.037, 2730, .12, .016, 'triangle']],
  signIn: [[0, 523.25, .22, .11, 'sine'], [.103, 783.99, .24, .085, 'sine']],
  coin: [[0, 1046.5, .09, .12, 'triangle'], [0, 3281, .047, .042, 'sine'],
    [.064, 1567.98, .17, .12, 'triangle'], [.069, 3135.96, .13, .061, 'sine'], [.073, 4495, .08, .019, 'sine']]
};

let context;

export function unlockSound() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    context ??= new Audio();
    if (context.state !== 'running') context.resume().catch(() => {});
  } catch {
    // Sound never gates a ledger action.
  }
}

function scheduleCue(name) {
  const start = context.currentTime;
  for (const [offset, frequency, duration, amplitude, wave] of cues[name]) {
    const oscillator = context.createOscillator();
    const level = context.createGain();
    const time = start + offset;
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    level.gain.setValueAtTime(.0001, time);
    level.gain.exponentialRampToValueAtTime(amplitude, time + .005);
    level.gain.exponentialRampToValueAtTime(.0001, time + duration);
    oscillator.connect(level);
    level.connect(context.destination);
    oscillator.start(time);
    oscillator.stop(time + duration);
    oscillator.onended = () => {
      oscillator.disconnect();
      level.disconnect();
    };
  }
}

export function playSound(name) {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    context ??= new Audio();
    if (context.state === 'running') {
      scheduleCue(name);
      return true;
    }
    if (name === 'opening') return false;
    // Resume during the gesture. Any failure leaves the completed UI action intact.
    context.resume().then(() => {
      if (context.state === 'running') scheduleCue(name);
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
