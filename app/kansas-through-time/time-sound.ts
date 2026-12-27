// The county's own numbers as notes, one per new figure. It is off until the visitor turns it on. A figure is placed
// between the least and the most in its own record and played on the nearest note of a five-note scale.
const STEPS = [0, 3, 5, 7, 10], OCTAVES = 3, LOW = 146.83; // from the D below middle C

/** 0 is the least in the record and 1 is the most. */
export function pitchFor(share: number) {
  const note = Math.round(Math.max(0, Math.min(1, share)) * STEPS.length * OCTAVES), octave = Math.floor(note / STEPS.length);
  return LOW * 2 ** (octave + STEPS[note % STEPS.length] / 12);
}

export type TimeSound = { play: (share: number) => void; stop: () => void };
export function startTimeSound(context: AudioContext): TimeSound {
  const out = context.createGain(), soft = context.createBiquadFilter(), echo = context.createDelay(1), again = context.createGain();
  out.gain.value = 0.3; soft.type = "lowpass"; soft.frequency.value = 2600; echo.delayTime.value = 0.23; again.gain.value = 0.24;
  soft.connect(out); soft.connect(echo); echo.connect(again); again.connect(echo); again.connect(out); out.connect(context.destination);
  let last = 0;
  return {
    play: share => {
      const now = context.currentTime;
      if (now - last < 0.05) return; // a fast drag stays a run of notes, not a buzz
      last = now;
      const loud = context.createGain(); loud.connect(soft);
      loud.gain.setValueAtTime(0, now); loud.gain.linearRampToValueAtTime(0.5, now + 0.008); loud.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      for (const [type, times, level] of [["triangle", 1, 1], ["sine", 2, 0.22]] as const) {
        const tone = context.createOscillator(), part = context.createGain(); tone.type = type; tone.frequency.value = pitchFor(share) * times; part.gain.value = level;
        tone.connect(part); part.connect(loud); tone.start(now); tone.stop(now + 1);
      }
    },
    stop: () => { void context.close().catch(() => undefined); },
  };
}
