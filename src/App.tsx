import { useEffect, useRef } from 'react'
import { startGame, stopGame, setMidiConnected } from './game/engine'
import { initMidi } from './game/midi'
import './App.css'

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    startGame(canvas)

    initMidi().then((ok) => {
      setMidiConnected(ok)
    })

    return () => {
      stopGame()
    }
  }, [])

  return (
    <div className="game-container">
      <canvas ref={canvasRef} />
    </div>
  )
}

export default App
