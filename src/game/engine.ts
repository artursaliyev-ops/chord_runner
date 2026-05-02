import type { ChordDef, GameMode } from './chords'
import { randomChord, matchesChord, setGameMode, setStandard, getStandardsList, getStandardTitle } from './chords'
import { onMidiChange, offMidiChange } from './midi'

/* ── Constants ─────────────────────────────────────────── */
const GRAVITY = 0.6
const JUMP_FORCE = -12
const GROUND_Y = 400
const PLAYER_W = 40
const PLAYER_H = 52
const SCROLL_SPEED = 3
const CHORD_SPACING = 350
const CHORD_W = 70
const CHORD_H = 50
const CANVAS_W = 800
const CANVAS_H = 600
const PIANO_H = 90
const PIANO_Y = CANVAS_H - PIANO_H
const CLOUD_COUNT = 6
const HILL_COUNT = 4
const TIME_LIMIT = 6 // seconds to play each chord

/* ── Types ─────────────────────────────────────────────── */
interface ChordEntity {
  x: number
  chord: ChordDef
  collected: boolean
  failed: boolean
}

interface Cloud {
  x: number
  y: number
  w: number
}

interface Hill {
  x: number
  w: number
  h: number
}

export interface GameState {
  running: boolean
  gameOver: boolean
  score: number
  lives: number
  playerX: number
  playerY: number
  velY: number
  onGround: boolean
  cameraX: number
  chords: ChordEntity[]
  nextChordX: number
  activeChord: ChordEntity | null
  waitingForInput: boolean
  chordTimer: number
  clouds: Cloud[]
  hills: Hill[]
  flash: { type: 'correct' | 'wrong'; timer: number } | null
  midiConnected: boolean
  startScreen: boolean
  modeSelectScreen: boolean
  standardSelectScreen: boolean
  selectedModeIndex: number
  selectedStandardIndex: number
  gameMode: GameMode
  playedNotes: Set<number>
}

/* ── State ─────────────────────────────────────────────── */
let state: GameState
let ctx: CanvasRenderingContext2D
let animFrame: number
let lastTime: number
let keysDown: Set<string>

function createInitialState(): GameState {
  const clouds: Cloud[] = []
  for (let i = 0; i < CLOUD_COUNT; i++) {
    clouds.push({
      x: Math.random() * CANVAS_W * 2,
      y: 30 + Math.random() * 100,
      w: 60 + Math.random() * 80,
    })
  }
  const hills: Hill[] = []
  for (let i = 0; i < HILL_COUNT; i++) {
    hills.push({
      x: i * (CANVAS_W / HILL_COUNT) + Math.random() * 100,
      w: 150 + Math.random() * 150,
      h: 40 + Math.random() * 60,
    })
  }
  return {
    running: false,
    gameOver: false,
    score: 0,
    lives: 10,
    playerX: 100,
    playerY: GROUND_Y - PLAYER_H,
    velY: 0,
    onGround: true,
    cameraX: 0,
    chords: [],
    nextChordX: 400,
    activeChord: null,
    waitingForInput: false,
    chordTimer: 0,
    clouds,
    hills,
    flash: null,
    midiConnected: false,
    startScreen: false,
    modeSelectScreen: true,
    standardSelectScreen: false,
    selectedModeIndex: 0,
    selectedStandardIndex: 0,
    gameMode: 'classic',
    playedNotes: new Set(),
  }
}

/* ── Chord spawning ────────────────────────────────────── */
function spawnChords() {
  while (state.nextChordX < state.cameraX + CANVAS_W + 600) {
    state.chords.push({
      x: state.nextChordX,
      chord: randomChord(),
      collected: false,
      failed: false,
    })
    state.nextChordX += CHORD_SPACING + Math.random() * 150
  }
  // Remove chords far behind camera
  state.chords = state.chords.filter((c) => c.x > state.cameraX - 200)
}

/* ── Input ─────────────────────────────────────────────── */
function handleKeyDown(e: KeyboardEvent) {
  keysDown.add(e.code)

  // Mode selection screen
  if (state.modeSelectScreen) {
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      state.selectedModeIndex = state.selectedModeIndex === 0 ? 1 : 0
    }
    if (e.code === 'Space' || e.code === 'Enter') {
      if (state.selectedModeIndex === 0) {
        state.gameMode = 'classic'
        setGameMode('classic')
        state.modeSelectScreen = false
        state.startScreen = true
      } else {
        state.gameMode = 'standards'
        setGameMode('standards')
        state.modeSelectScreen = false
        state.standardSelectScreen = true
        state.selectedStandardIndex = 0
      }
    }
    return
  }

  // Standard selection screen
  if (state.standardSelectScreen) {
    const standards = getStandardsList()
    if (e.code === 'ArrowUp') {
      state.selectedStandardIndex = (state.selectedStandardIndex - 1 + standards.length) % standards.length
    }
    if (e.code === 'ArrowDown') {
      state.selectedStandardIndex = (state.selectedStandardIndex + 1) % standards.length
    }
    if (e.code === 'Escape') {
      state.standardSelectScreen = false
      state.modeSelectScreen = true
      return
    }
    if (e.code === 'Space' || e.code === 'Enter') {
      setStandard(state.selectedStandardIndex)
      state.standardSelectScreen = false
      state.startScreen = true
    }
    return
  }

  if (state.startScreen && (e.code === 'Space' || e.code === 'Enter')) {
    state.startScreen = false
    state.running = true
    return
  }
  if (state.gameOver && (e.code === 'Space' || e.code === 'Enter')) {
    const prevMode = state.gameMode
    Object.assign(state, createInitialState())
    state.modeSelectScreen = true
    return
  }
  if (e.code === 'Space' || e.code === 'ArrowUp') {
    if (state.onGround && state.running) {
      state.velY = JUMP_FORCE
      state.onGround = false
    }
  }
}

function handleKeyUp(e: KeyboardEvent) {
  keysDown.delete(e.code)
}

/* ── MIDI chord checking ───────────────────────────────── */
function handleMidiInput(notesOn: Set<number>) {
  state.playedNotes = notesOn
  if (!state.waitingForInput || !state.activeChord) return
  // Only check when player has pressed enough unique pitch classes
  const requiredPCs = new Set(state.activeChord.chord.notes.map((n) => n % 12))
  if (notesOn.size < requiredPCs.size) return

  if (matchesChord(notesOn, state.activeChord.chord)) {
    // Correct!
    state.activeChord.collected = true
    state.score += 100
    state.flash = { type: 'correct', timer: 0.5 }
    state.waitingForInput = false
    state.activeChord = null
    state.running = true
  } else {
    // Wrong chord
    state.activeChord.failed = true
    state.lives--
    state.flash = { type: 'wrong', timer: 0.5 }
    state.waitingForInput = false
    state.activeChord = null
    state.running = true
    if (state.lives <= 0) {
      state.gameOver = true
      state.running = false
    }
  }
}

/* ── Update ────────────────────────────────────────────── */
function update(dt: number) {
  if (!state.running) return

  // Flash timer
  if (state.flash) {
    state.flash.timer -= dt
    if (state.flash.timer <= 0) state.flash = null
  }

  // Player physics
  state.velY += GRAVITY
  state.playerY += state.velY
  if (state.playerY >= GROUND_Y - PLAYER_H) {
    state.playerY = GROUND_Y - PLAYER_H
    state.velY = 0
    state.onGround = true
  }

  // Scroll
  state.cameraX += SCROLL_SPEED
  state.playerX += SCROLL_SPEED

  // Spawn chords
  spawnChords()

  // Check chord collision
  for (const ce of state.chords) {
    if (ce.collected || ce.failed) continue
    const chordScreenX = ce.x - state.cameraX
    const playerScreenX = state.playerX - state.cameraX
    // Player reaches the chord
    if (
      playerScreenX + PLAYER_W > chordScreenX &&
      playerScreenX < chordScreenX + CHORD_W &&
      !state.waitingForInput
    ) {
      state.activeChord = ce
      state.waitingForInput = true
      state.chordTimer = TIME_LIMIT
      state.running = false // Pause scrolling while waiting for input
      break
    }
  }

  // Chord timer countdown (runs even when paused via waitingForInput)
}

function updateChordTimer(dt: number) {
  if (!state.waitingForInput || !state.activeChord) return
  state.chordTimer -= dt
  if (state.chordTimer <= 0) {
    // Time's up — wrong
    state.activeChord.failed = true
    state.lives--
    state.flash = { type: 'wrong', timer: 0.5 }
    state.waitingForInput = false
    state.activeChord = null
    state.running = true
    if (state.lives <= 0) {
      state.gameOver = true
      state.running = false
    }
  }
}

/* ── Draw ──────────────────────────────────────────────── */
function draw() {
  // Sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H)
  grad.addColorStop(0, '#4a90d9')
  grad.addColorStop(1, '#87ceeb')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Clouds (parallax)
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  for (const c of state.clouds) {
    const sx = ((c.x - state.cameraX * 0.3) % (CANVAS_W + c.w * 2)) - c.w
    ctx.beginPath()
    ctx.ellipse(sx + c.w / 2, c.y, c.w / 2, 20, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(sx + c.w / 3, c.y - 8, c.w / 3, 16, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Hills (parallax)
  ctx.fillStyle = '#5b8c3e'
  for (const h of state.hills) {
    const sx = ((h.x - state.cameraX * 0.5) % (CANVAS_W + h.w)) - h.w / 2
    ctx.beginPath()
    ctx.ellipse(sx + h.w / 2, GROUND_Y, h.w / 2, h.h, 0, Math.PI, 0)
    ctx.fill()
  }

  // Ground
  ctx.fillStyle = '#8B4513'
  ctx.fillRect(0, GROUND_Y, CANVAS_W, CANVAS_H - GROUND_Y)
  ctx.fillStyle = '#228B22'
  ctx.fillRect(0, GROUND_Y, CANVAS_W, 8)

  // Ground pattern (bricks)
  ctx.fillStyle = '#7a3b10'
  for (let x = 0; x < CANVAS_W; x += 40) {
    const offset = ((x / 40) % 2) * 20
    ctx.fillRect(x, GROUND_Y + 20 + offset, 38, 18)
    ctx.strokeStyle = '#5a2a08'
    ctx.strokeRect(x, GROUND_Y + 20 + offset, 38, 18)
  }

  // Chords (floating blocks)
  for (const ce of state.chords) {
    const sx = ce.x - state.cameraX
    if (sx < -CHORD_W || sx > CANVAS_W + CHORD_W) continue
    const cy = GROUND_Y - PLAYER_H - 80

    if (ce.collected) {
      // Faded out
      ctx.globalAlpha = 0.3
    } else if (ce.failed) {
      ctx.globalAlpha = 0.3
    }

    // Question block style
    const isActive = state.activeChord === ce
    ctx.fillStyle = isActive ? '#FFD700' : ce.collected ? '#aaa' : '#E8A317'
    ctx.fillRect(sx, cy, CHORD_W, CHORD_H)
    ctx.strokeStyle = '#8B6914'
    ctx.lineWidth = 2
    ctx.strokeRect(sx, cy, CHORD_W, CHORD_H)

    // Inner border
    ctx.strokeStyle = '#FFF5CC'
    ctx.strokeRect(sx + 3, cy + 3, CHORD_W - 6, CHORD_H - 6)

    // Chord name
    ctx.fillStyle = isActive ? '#000' : '#4a2800'
    ctx.font = 'bold 14px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(ce.chord.display, sx + CHORD_W / 2, cy + CHORD_H / 2)

    ctx.globalAlpha = 1
  }

  // Player (simple Mario-like character)
  const px = state.playerX - state.cameraX
  const py = state.playerY

  // Body
  ctx.fillStyle = '#E74C3C' // Red shirt
  ctx.fillRect(px + 8, py + 16, 24, 20)

  // Head
  ctx.fillStyle = '#FDBCB4' // Skin
  ctx.beginPath()
  ctx.arc(px + PLAYER_W / 2, py + 10, 12, 0, Math.PI * 2)
  ctx.fill()

  // Hat
  ctx.fillStyle = '#E74C3C'
  ctx.fillRect(px + 4, py, 32, 8)
  ctx.fillRect(px + 8, py - 4, 24, 8)

  // Eyes
  ctx.fillStyle = '#000'
  ctx.fillRect(px + 16, py + 7, 3, 4)
  ctx.fillRect(px + 24, py + 7, 3, 4)

  // Legs
  const legOffset = state.onGround ? 0 : 4
  ctx.fillStyle = '#2C3E50' // Blue pants
  ctx.fillRect(px + 10, py + 36, 8, 16 - legOffset)
  ctx.fillRect(px + 22, py + 36, 8, 16 + legOffset)

  // Shoes
  ctx.fillStyle = '#8B4513'
  ctx.fillRect(px + 8, py + 48 - legOffset, 12, 4)
  ctx.fillRect(px + 20, py + 48 + legOffset, 12, 4)

  // HUD
  drawHUD()

  // Flash overlay
  if (state.flash) {
    ctx.globalAlpha = state.flash.timer * 0.6
    ctx.fillStyle = state.flash.type === 'correct' ? '#00ff00' : '#ff0000'
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)
    ctx.globalAlpha = 1
  }

  // Piano keyboard
  drawPianoKeyboard()

  // Chord prompt
  if (state.waitingForInput && state.activeChord) {
    drawChordPrompt()
  }

  // Mode select screen
  if (state.modeSelectScreen) {
    drawModeSelectScreen()
  }

  // Standard select screen
  if (state.standardSelectScreen) {
    drawStandardSelectScreen()
  }

  // Start screen
  if (state.startScreen) {
    drawStartScreen()
  }

  // Game over
  if (state.gameOver) {
    drawGameOver()
  }
}

function drawHUD() {
  // Score
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 20px monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(`Score: ${state.score}`, 16, 16)

  // Lives (hearts)
  ctx.font = '22px serif'
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < state.lives ? '#E74C3C' : '#555'
    ctx.fillText('♥', CANVAS_W - 90 + i * 28, 14)
  }

  // MIDI status
  ctx.font = '12px monospace'
  ctx.fillStyle = state.midiConnected ? '#0f0' : '#f80'
  ctx.textAlign = 'right'
  ctx.fillText(state.midiConnected ? 'MIDI ✓' : 'No MIDI', CANVAS_W - 16, 44)
}

function drawChordPrompt() {
  const ce = state.activeChord!
  // Dim background
  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  // Prompt box
  const bx = CANVAS_W / 2 - 160
  const by = CANVAS_H / 2 - 80
  const bw = 320
  const bh = 160

  ctx.fillStyle = '#1a1a2e'
  ctx.strokeStyle = '#FFD700'
  ctx.lineWidth = 3
  roundRect(ctx, bx, by, bw, bh, 12)
  ctx.fill()
  ctx.stroke()

  // Title
  ctx.fillStyle = '#FFD700'
  ctx.font = 'bold 28px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('🎵 Play this chord!', CANVAS_W / 2, by + 30)

  // Chord name
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 36px monospace'
  ctx.fillText(ce.chord.display, CANVAS_W / 2, by + 75)

  // Timer bar
  const timerFrac = Math.max(0, state.chordTimer / TIME_LIMIT)
  const barW = bw - 40
  ctx.fillStyle = '#333'
  ctx.fillRect(bx + 20, by + 110, barW, 14)
  ctx.fillStyle = timerFrac > 0.3 ? '#FFD700' : '#E74C3C'
  ctx.fillRect(bx + 20, by + 110, barW * timerFrac, 14)

  // Note names hint — split into left hand (lower) and right hand (upper)
  ctx.fillStyle = '#aaa'
  ctx.font = '13px monospace'
  const sortedNotes = [...ce.chord.notes].sort((a, b) => a - b)
  const names = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
  const noteWithOctave = (n: number) => `${names[n % 12]}${Math.floor(n / 12) - 1}`
  if (sortedNotes.length > 3) {
    const mid = Math.ceil(sortedNotes.length / 2)
    const lhNotes = sortedNotes.slice(0, mid).map(noteWithOctave).join(' - ')
    const rhNotes = sortedNotes.slice(mid).map(noteWithOctave).join(' - ')
    ctx.fillText(`LH: ${lhNotes}  |  RH: ${rhNotes}`, CANVAS_W / 2, by + 145)
  } else {
    ctx.fillText(`Notes: ${sortedNotes.map(noteWithOctave).join(' - ')}`, CANVAS_W / 2, by + 145)
  }

  // Show currently played notes
  if (state.playedNotes.size > 0) {
    ctx.fillStyle = '#8af'
    ctx.font = '12px monospace'
    const playedNames: string[] = []
    const names = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
    state.playedNotes.forEach((n) => playedNames.push(names[n % 12]))
    ctx.fillText(`Playing: ${playedNames.join(' - ')}`, CANVAS_W / 2, by + bh + 20)
  }
}

function drawModeSelectScreen() {
  ctx.fillStyle = 'rgba(0,0,0,0.8)'
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  ctx.fillStyle = '#FFD700'
  ctx.font = 'bold 36px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('🎹 Jazz Runner 🎵', CANVAS_W / 2, 100)

  ctx.fillStyle = '#fff'
  ctx.font = '20px monospace'
  ctx.fillText('Choose a mode:', CANVAS_W / 2, 180)

  const modes = ['Classic Jazz Progressions', 'Jazz Standards']
  for (let i = 0; i < modes.length; i++) {
    const y = 240 + i * 60
    const selected = state.selectedModeIndex === i

    if (selected) {
      ctx.fillStyle = '#FFD700'
      roundRect(ctx, CANVAS_W / 2 - 200, y - 20, 400, 44, 8)
      ctx.fill()
      ctx.fillStyle = '#000'
    } else {
      ctx.fillStyle = '#555'
      roundRect(ctx, CANVAS_W / 2 - 200, y - 20, 400, 44, 8)
      ctx.fill()
      ctx.fillStyle = '#ccc'
    }

    ctx.font = selected ? 'bold 20px monospace' : '18px monospace'
    ctx.fillText(modes[i], CANVAS_W / 2, y)
  }

  ctx.fillStyle = '#aaa'
  ctx.font = '14px monospace'
  ctx.fillText('↑ ↓ to select  •  SPACE / ENTER to confirm', CANVAS_W / 2, 420)
}

function drawStandardSelectScreen() {
  ctx.fillStyle = 'rgba(0,0,0,0.8)'
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  ctx.fillStyle = '#FFD700'
  ctx.font = 'bold 30px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('🎶 Choose a Standard', CANVAS_W / 2, 80)

  const standards = getStandardsList()
  const startY = 150
  const itemH = 48

  for (let i = 0; i < standards.length; i++) {
    const y = startY + i * itemH
    const selected = state.selectedStandardIndex === i

    if (selected) {
      ctx.fillStyle = '#FFD700'
      roundRect(ctx, CANVAS_W / 2 - 200, y - 16, 400, 38, 8)
      ctx.fill()
      ctx.fillStyle = '#000'
    } else {
      ctx.fillStyle = '#444'
      roundRect(ctx, CANVAS_W / 2 - 200, y - 16, 400, 38, 8)
      ctx.fill()
      ctx.fillStyle = '#ccc'
    }

    ctx.font = selected ? 'bold 18px monospace' : '16px monospace'
    ctx.fillText(standards[i].title, CANVAS_W / 2, y + 3)
  }

  ctx.fillStyle = '#aaa'
  ctx.font = '14px monospace'
  ctx.fillText('↑ ↓ to select  •  SPACE / ENTER to confirm  •  ESC to go back', CANVAS_W / 2, 430)
}

function drawStartScreen() {
  ctx.fillStyle = 'rgba(0,0,0,0.7)'
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  ctx.fillStyle = '#FFD700'
  ctx.font = 'bold 42px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('🎹 Jazz Runner 🎵', CANVAS_W / 2, CANVAS_H / 2 - 60)

  ctx.fillStyle = '#8af'
  ctx.font = '16px monospace'
  const modeLabel = state.gameMode === 'standards'
    ? `Standard: ${getStandardTitle()}`
    : 'Classic Jazz Progressions'
  ctx.fillText(`Mode: ${modeLabel}`, CANVAS_W / 2, CANVAS_H / 2 - 20)

  ctx.fillStyle = '#fff'
  ctx.font = '18px monospace'
  ctx.fillText('Collect jazz chords by playing them', CANVAS_W / 2, CANVAS_H / 2 + 10)
  ctx.fillText('on your MIDI keyboard!', CANVAS_W / 2, CANVAS_H / 2 + 38)

  ctx.fillStyle = '#aaa'
  ctx.font = '14px monospace'
  ctx.fillText('SPACE / ↑ to jump  •  10 lives  •  6s per chord', CANVAS_W / 2, CANVAS_H / 2 + 70)

  ctx.fillStyle = '#FFD700'
  ctx.font = 'bold 20px monospace'
  const blink = Math.sin(Date.now() / 300) > 0
  if (blink) ctx.fillText('Press SPACE to start', CANVAS_W / 2, CANVAS_H / 2 + 120)
}

function drawGameOver() {
  ctx.fillStyle = 'rgba(0,0,0,0.75)'
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

  ctx.fillStyle = '#E74C3C'
  ctx.font = 'bold 48px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('GAME OVER', CANVAS_W / 2, CANVAS_H / 2 - 40)

  ctx.fillStyle = '#FFD700'
  ctx.font = 'bold 28px monospace'
  ctx.fillText(`Score: ${state.score}`, CANVAS_W / 2, CANVAS_H / 2 + 20)

  ctx.fillStyle = '#aaa'
  ctx.font = '16px monospace'
  const blink = Math.sin(Date.now() / 300) > 0
  if (blink) ctx.fillText('Press SPACE to restart', CANVAS_W / 2, CANVAS_H / 2 + 70)
}

/* ── Piano Keyboard ────────────────────────────────────── */
function drawPianoKeyboard() {
  // 3 octaves (C3–B5): 21 white keys spanning the full canvas width
  const isWhite = [true, false, true, false, true, true, false, true, false, true, false, true]
  const startMidi = 48 // C3
  const totalSemitones = 36 // 3 octaves

  // Count white keys
  let whiteCount = 0
  for (let i = 0; i < totalSemitones; i++) {
    if (isWhite[i % 12]) whiteCount++
  }

  const whiteW = CANVAS_W / whiteCount
  const whiteH = PIANO_H
  const blackW = whiteW * 0.6
  const blackH = PIANO_H * 0.6

  // Build highlight set from active chord (absolute MIDI numbers)
  const highlightMidi = new Set<number>()
  if (state.activeChord && state.waitingForInput) {
    for (const n of state.activeChord.chord.notes) {
      highlightMidi.add(n)
    }
  }

  // Build played MIDI notes and pitch classes
  const playedMidi = new Set<number>(state.playedNotes)
  const playedPCs = new Set<number>()
  state.playedNotes.forEach((n) => playedPCs.add(n % 12))

  // Background behind piano
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(0, PIANO_Y, CANVAS_W, PIANO_H)

  // Draw white keys first
  let wx = 0
  for (let i = 0; i < totalSemitones; i++) {
    if (!isWhite[i % 12]) continue
    const midi = startMidi + i
    const pc = midi % 12
    const isHighlighted = highlightMidi.has(midi)
    const isPlayedCorrect = playedMidi.has(midi) && highlightMidi.has(midi)
    const isPlayedPc = playedPCs.has(pc)

    if (isHighlighted && isPlayedCorrect) {
      ctx.fillStyle = '#4CAF50' // green — correct match
    } else if (isHighlighted) {
      ctx.fillStyle = '#FFD700' // gold — needs to play
    } else if (isPlayedPc) {
      ctx.fillStyle = '#E0E0E0' // slight tint for played but wrong octave
    } else {
      ctx.fillStyle = '#FAFAFA'
    }
    ctx.fillRect(wx, PIANO_Y, whiteW - 1, whiteH)
    ctx.strokeStyle = '#999'
    ctx.lineWidth = 1
    ctx.strokeRect(wx, PIANO_Y, whiteW - 1, whiteH)

    // Label for C keys
    if (pc === 0) {
      ctx.fillStyle = '#999'
      ctx.font = '10px monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      const octave = Math.floor(midi / 12) - 1
      ctx.fillText(`C${octave}`, wx + whiteW / 2, PIANO_Y + whiteH - 4)
    }

    wx += whiteW
  }

  // Draw black keys on top
  // We need to map each black key to the correct x position based on preceding white keys
  wx = 0
  let whiteIdx = 0
  for (let i = 0; i < totalSemitones; i++) {
    if (isWhite[i % 12]) {
      whiteIdx++
      continue
    }
    // Black key sits between the previous and next white key
    const midi = startMidi + i
    const pc = midi % 12
    const isHighlighted = highlightMidi.has(midi)
    const isPlayedCorrect = playedMidi.has(midi) && highlightMidi.has(midi)
    const isPlayedPc = playedPCs.has(pc)

    const bx = whiteIdx * whiteW - blackW / 2

    if (isHighlighted && isPlayedCorrect) {
      ctx.fillStyle = '#388E3C' // dark green
    } else if (isHighlighted) {
      ctx.fillStyle = '#DAA520' // dark gold
    } else if (isPlayedPc) {
      ctx.fillStyle = '#333' // slight tint for played but wrong octave
    } else {
      ctx.fillStyle = '#222'
    }
    ctx.fillRect(bx, PIANO_Y, blackW, blackH)
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 1
    ctx.strokeRect(bx, PIANO_Y, blackW, blackH)
  }
}

function roundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  c.beginPath()
  c.moveTo(x + r, y)
  c.lineTo(x + w - r, y)
  c.quadraticCurveTo(x + w, y, x + w, y + r)
  c.lineTo(x + w, y + h - r)
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  c.lineTo(x + r, y + h)
  c.quadraticCurveTo(x, y + h, x, y + h - r)
  c.lineTo(x, y + r)
  c.quadraticCurveTo(x, y, x + r, y)
  c.closePath()
}

/* ── Game loop ─────────────────────────────────────────── */
function loop(time: number) {
  const dt = Math.min((time - lastTime) / 1000, 0.05)
  lastTime = time

  update(dt)
  updateChordTimer(dt)
  draw()

  animFrame = requestAnimationFrame(loop)
}

/* ── Public API ────────────────────────────────────────── */
export function startGame(canvas: HTMLCanvasElement) {
  ctx = canvas.getContext('2d')!
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  keysDown = new Set()
  state = createInitialState()
  lastTime = performance.now()

  window.addEventListener('keydown', handleKeyDown)
  window.addEventListener('keyup', handleKeyUp)
  onMidiChange(handleMidiInput)

  animFrame = requestAnimationFrame(loop)
}

export function stopGame() {
  cancelAnimationFrame(animFrame)
  window.removeEventListener('keydown', handleKeyDown)
  window.removeEventListener('keyup', handleKeyUp)
  offMidiChange()
}

export function setMidiConnected(connected: boolean) {
  if (state) state.midiConnected = connected
}
