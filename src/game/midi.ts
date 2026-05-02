export type MidiCallback = (notesOn: Set<number>) => void

const activeNotes = new Set<number>()
let midiAccess: MIDIAccess | null = null
let onChangeCallback: MidiCallback | null = null

export function getActiveNotes(): Set<number> {
  return new Set(activeNotes)
}

export function onMidiChange(cb: MidiCallback) {
  onChangeCallback = cb
}

export function offMidiChange() {
  onChangeCallback = null
}

function handleMidiMessage(event: MIDIMessageEvent) {
  const [status, note] = event.data!
  const command = status & 0xf0
  if (command === 0x90 && event.data![2] > 0) {
    activeNotes.add(note)
  } else if (command === 0x80 || (command === 0x90 && event.data![2] === 0)) {
    activeNotes.delete(note)
  }
  onChangeCallback?.(new Set(activeNotes))
}

function connectInputs(access: MIDIAccess) {
  access.inputs.forEach((input) => {
    input.onmidimessage = handleMidiMessage
  })
}

export async function initMidi(): Promise<boolean> {
  if (!navigator.requestMIDIAccess) return false
  try {
    midiAccess = await navigator.requestMIDIAccess()
    connectInputs(midiAccess)
    midiAccess.onstatechange = () => connectInputs(midiAccess!)
    return true
  } catch {
    return false
  }
}
