export interface ChordDef {
  name: string
  display: string
  notes: number[] // MIDI note numbers (one octave, root position)
}

export type GameMode = 'classic' | 'standards'

// Jazz chord types including altered voicings
const CHORD_INTERVALS: Record<string, { suffix: string; intervals: number[] }> = {
  maj7:     { suffix: 'maj7',    intervals: [0, 4, 7, 11] },
  maj9:     { suffix: 'maj9',    intervals: [0, 4, 7, 11, 14] },
  min7:     { suffix: 'm7',      intervals: [0, 3, 7, 10] },
  min9:     { suffix: 'm9',      intervals: [0, 3, 7, 10, 14] },
  dom7:     { suffix: '7',       intervals: [0, 4, 7, 10] },
  dom9:     { suffix: '9',       intervals: [0, 4, 7, 10, 14] },
  dom7b9:   { suffix: '7♭9',     intervals: [0, 4, 7, 10, 13] },
  dom7s9:   { suffix: '7♯9',     intervals: [0, 4, 7, 10, 15] },
  dom7b13:  { suffix: '7♭13',    intervals: [0, 4, 7, 10, 20] },
  dom7b9b13:{ suffix: '7♭9♭13',  intervals: [0, 4, 7, 10, 13, 20] },
  dom7s11:  { suffix: '7♯11',    intervals: [0, 4, 7, 10, 18] },
  dim7:     { suffix: 'dim7',    intervals: [0, 3, 6, 9] },
  min7b5:   { suffix: 'm7♭5',    intervals: [0, 3, 6, 10] },
  min6:     { suffix: 'm6',      intervals: [0, 3, 7, 9] },
  maj6:     { suffix: '6',       intervals: [0, 4, 7, 9] },
  maj69:    { suffix: '6/9',     intervals: [0, 4, 7, 9, 14] },
  maj13:    { suffix: 'maj13',   intervals: [0, 4, 11, 14, 21] },
  domAlt:   { suffix: '7alt',    intervals: [0, 4, 6, 10, 13, 15, 20] },
}

const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']

function buildChord(rootMidi: number, type: keyof typeof CHORD_INTERVALS): ChordDef {
  const t = CHORD_INTERVALS[type]
  const rootName = NOTE_NAMES[rootMidi % 12]
  return {
    name: `${rootName}${t.suffix}`,
    display: `${rootName}${t.suffix}`,
    notes: t.intervals.map((i) => rootMidi + i),
  }
}

/* ── Harmony-aware progression templates ───────────────── */
// Each template is a sequence of (scale-degree-semitones, chord-type) pairs.
// Degree is semitones from the tonal centre.

type ProgStep = { degree: number; type: keyof typeof CHORD_INTERVALS }

// Classic jazz progressions (degrees in semitones from root)
const PROGRESSIONS: ProgStep[][] = [
  // ii – V – I (major)
  [{ degree: 2, type: 'min7' }, { degree: 7, type: 'dom7' }, { degree: 0, type: 'maj7' }],
  // ii – V7alt – I
  [{ degree: 2, type: 'min7' }, { degree: 7, type: 'dom7b9b13' }, { degree: 0, type: 'maj7' }],
  // ii – V7♭9 – I
  [{ degree: 2, type: 'min7' }, { degree: 7, type: 'dom7b9' }, { degree: 0, type: 'maj7' }],
  // ii – V7♯9 – Imaj9
  [{ degree: 2, type: 'min9' }, { degree: 7, type: 'dom7s9' }, { degree: 0, type: 'maj9' }],
  // ii-V-I minor: iiø – V7♭9 – im6
  [{ degree: 2, type: 'min7b5' }, { degree: 7, type: 'dom7b9' }, { degree: 0, type: 'min6' }],
  // iiø – V7♭9♭13 – im7
  [{ degree: 2, type: 'min7b5' }, { degree: 7, type: 'dom7b9b13' }, { degree: 0, type: 'min7' }],
  // I – vi – ii – V (turnaround)
  [{ degree: 0, type: 'maj7' }, { degree: 9, type: 'min7' }, { degree: 2, type: 'min7' }, { degree: 7, type: 'dom7' }],
  // I – IV – iii – vi – ii – V
  [{ degree: 0, type: 'maj7' }, { degree: 5, type: 'maj7' }, { degree: 4, type: 'min7' }, { degree: 9, type: 'min7' }, { degree: 2, type: 'min7' }, { degree: 7, type: 'dom7' }],
  // iii – VI7♭13 – ii – V7♯11
  [{ degree: 4, type: 'min7' }, { degree: 9, type: 'dom7b13' }, { degree: 2, type: 'min7' }, { degree: 7, type: 'dom7s11' }],
  // I6 – ii – V9 – I
  [{ degree: 0, type: 'maj6' }, { degree: 2, type: 'min7' }, { degree: 7, type: 'dom9' }, { degree: 0, type: 'maj7' }],
  // dim passing: I – #idim – ii – V
  [{ degree: 0, type: 'maj7' }, { degree: 1, type: 'dim7' }, { degree: 2, type: 'min7' }, { degree: 7, type: 'dom7' }],
  // tritone sub: ii – bII7 – I
  [{ degree: 2, type: 'min7' }, { degree: 1, type: 'dom7' }, { degree: 0, type: 'maj7' }],
]

// Tonal centres (MIDI root notes) — common jazz keys
const TONAL_CENTRES = [60, 65, 67, 63, 58, 70] // C4, F4, G4, Eb4, Bb3, Bb4

/* ── Jazz Standards ────────────────────────────────────── */
export interface JazzStandard {
  title: string
  chords: ProgStep[]
  centre: number // MIDI root
}

const JAZZ_STANDARDS: JazzStandard[] = [
  {
    // Misty (Erroll Garner) — key of Eb
    title: 'Misty',
    centre: 63, // Eb4
    chords: [
      { degree: 0, type: 'maj7' },   // Ebmaj7
      { degree: 7, type: 'min7' },   // Bbm7 (as related ii)
      { degree: 0, type: 'dom7' },   // Eb7
      { degree: 5, type: 'maj7' },   // Abmaj7
      { degree: 5, type: 'min7' },   // Abm7
      { degree: 0, type: 'dom7' },   // Db7 (bVII7) — we use degree 11
      { degree: 0, type: 'maj7' },   // Ebmaj7
      { degree: 2, type: 'min7' },   // Fm7
      { degree: 7, type: 'dom7' },   // Bb7
    ],
  },
  {
    // Autumn Leaves — key of G minor (relative Bb major)
    title: 'Autumn Leaves',
    centre: 58, // Bb3
    chords: [
      { degree: 2, type: 'min7' },   // Cm7
      { degree: 7, type: 'dom7' },   // F7
      { degree: 0, type: 'maj7' },   // Bbmaj7
      { degree: 5, type: 'maj7' },   // Ebmaj7
      { degree: 4, type: 'min7b5' }, // Am7b5
      { degree: 9, type: 'dom7' },   // D7
      { degree: 10, type: 'min7' },  // Gm7 (vi in Bb = degree 10 semitones)
      { degree: 10, type: 'min7' },  // Gm7
    ],
  },
  {
    // Blue Bossa — key of C minor
    title: 'Blue Bossa',
    centre: 60, // C4
    chords: [
      { degree: 0, type: 'min7' },   // Cm7
      { degree: 5, type: 'min7' },   // Fm7
      { degree: 2, type: 'min7b5' }, // Dm7b5
      { degree: 7, type: 'dom7b9' }, // G7b9
      { degree: 0, type: 'min7' },   // Cm7
      { degree: 1, type: 'min7b5' }, // Dbm7b5 (enharmonic)
      { degree: 8, type: 'dom7' },   // Ab7 (bVI7) — degree 8
      { degree: 1, type: 'maj7' },   // Dbmaj7
      { degree: 2, type: 'min7b5' }, // Dm7b5
      { degree: 7, type: 'dom7b9' }, // G7b9
      { degree: 0, type: 'min7' },   // Cm7
    ],
  },
  {
    // Fly Me to the Moon — key of C
    title: 'Fly Me to the Moon',
    centre: 60, // C4
    chords: [
      { degree: 9, type: 'min7' },   // Am7
      { degree: 2, type: 'min7' },   // Dm7
      { degree: 7, type: 'dom7' },   // G7
      { degree: 0, type: 'maj7' },   // Cmaj7
      { degree: 5, type: 'maj7' },   // Fmaj7
      { degree: 2, type: 'min7b5' }, // Bm7b5 (degree 11 from C)
      { degree: 4, type: 'dom7' },   // E7
      { degree: 9, type: 'min7' },   // Am7
      { degree: 2, type: 'min7' },   // Dm7
      { degree: 7, type: 'dom7' },   // G7
      { degree: 0, type: 'maj7' },   // Cmaj7
    ],
  },
  {
    // All The Things You Are — key of Ab
    title: 'All The Things You Are',
    centre: 68, // Ab4
    chords: [
      { degree: 5, type: 'min7' },   // Fm7 (vi)
      { degree: 10, type: 'min7' },  // Bbm7 (ii)
      { degree: 5, type: 'dom7' },   // Eb7 (V)
      { degree: 0, type: 'maj7' },   // Abmaj7 (I)
      { degree: 5, type: 'maj7' },   // Dbmaj7 (IV)
      { degree: 2, type: 'min7' },   // G7 — degree 11 from Ab
      { degree: 0, type: 'maj7' },   // Cmaj7 (bIII)
      { degree: 0, type: 'maj7' },   // Cmaj7
    ],
  },
]

export function getStandardsList(): { title: string; index: number }[] {
  return JAZZ_STANDARDS.map((s, i) => ({ title: s.title, index: i }))
}

/**
 * Harmony-aware chord generator.
 * Supports two modes: classic progressions and jazz standards.
 */
class ProgressionGenerator {
  private queue: ChordDef[] = []
  private mode: GameMode = 'classic'
  private standardIndex = 0
  private standardPos = 0
  private currentStandardTitle = ''

  setMode(mode: GameMode) {
    this.mode = mode
    this.queue = []
    this.standardPos = 0
  }

  setStandard(index: number) {
    this.standardIndex = index
    this.standardPos = 0
    this.queue = []
    this.currentStandardTitle = JAZZ_STANDARDS[index]?.title ?? ''
  }

  getStandardTitle(): string {
    return this.currentStandardTitle
  }

  next(): ChordDef {
    if (this.queue.length === 0) {
      this.enqueueProgression()
    }
    return this.queue.shift()!
  }

  private enqueueProgression() {
    if (this.mode === 'standards') {
      this.enqueueStandard()
    } else {
      this.enqueueClassic()
    }
  }

  private enqueueClassic() {
    const centre = TONAL_CENTRES[Math.floor(Math.random() * TONAL_CENTRES.length)]
    const prog = PROGRESSIONS[Math.floor(Math.random() * PROGRESSIONS.length)]
    for (const step of prog) {
      const rootMidi = centre + step.degree
      this.queue.push(buildChord(rootMidi, step.type))
    }
  }

  private enqueueStandard() {
    const std = JAZZ_STANDARDS[this.standardIndex]
    if (!std) {
      this.enqueueClassic()
      return
    }
    // Enqueue the full standard, looping from current position
    const chords = std.chords
    const count = chords.length
    for (let i = 0; i < count; i++) {
      const step = chords[(this.standardPos + i) % count]
      const rootMidi = std.centre + step.degree
      this.queue.push(buildChord(rootMidi, step.type))
    }
    this.standardPos = (this.standardPos + count) % count
  }
}

const generator = new ProgressionGenerator()

export function setGameMode(mode: GameMode) {
  generator.setMode(mode)
}

export function setStandard(index: number) {
  generator.setStandard(index)
}

export function getStandardTitle(): string {
  return generator.getStandardTitle()
}

/** Returns the next chord from a harmony-aware progression. */
export function nextChord(): ChordDef {
  return generator.next()
}

// Keep for backward compat — now delegates to the progression generator
export function randomChord(): ChordDef {
  return nextChord()
}

/**
 * Check if the played notes match the chord.
 * We normalize to pitch classes (mod 12) so any octave / inversion is accepted.
 */
export function matchesChord(played: Set<number>, chord: ChordDef): boolean {
  const required = new Set(chord.notes.map((n) => n % 12))
  const playedClasses = new Set<number>()
  played.forEach((n) => playedClasses.add(n % 12))
  if (playedClasses.size < required.size) return false
  for (const pc of required) {
    if (!playedClasses.has(pc)) return false
  }
  return true
}
