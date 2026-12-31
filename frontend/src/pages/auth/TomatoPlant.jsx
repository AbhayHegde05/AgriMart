import { useEffect, useRef, useState } from 'react'
import { ArrowDown, Droplet, Move } from 'lucide-react'
import { frames } from '@landing-media'
import { createTomatoModel } from './tomatoModel'

const last = frames.length - 1

// Only keep a short decode window. Slow decoders hold the last good image
// rather than skipping straight from the seedling to the fully grown plant.
function playGrowth(canvas, speed, finish) {
  const context = canvas.getContext('2d')
  const queue = new Map()
  let index = 0, tick, next = 0, stopped = false
  function stop() {
    stopped = true
    cancelAnimationFrame(tick)
    queue.clear()
  }
  function prime() {
    for (let i = index; i <= Math.min(index + 5, last); i++) {
      if (queue.has(i)) continue
      const img = new Image()
      img.src = frames[i]
      queue.set(i, img)
      img.decode().catch(() => {
        if (!stopped) {
          stop()
          finish()
        }
      })
    }
  }
  function draw(now) {
    if (stopped) return
    const image = queue.get(index)
    if (now >= next && image.complete && image.naturalWidth) {
      context.drawImage(image, 0, 0)
      queue.delete(index)
      if (index === last) {
        finish()
        return
      }
      index++
      prime()
      next = Math.max(next, now - 17) + 1000 / (24 * speed.current)
    }
    tick = requestAnimationFrame(draw)
  }
  if (context) {
    prime()
    tick = requestAnimationFrame(draw)
  } else finish()
  return stop
}

function trackPointer(stage, model, layer) {
  let x = 0, y = 0, targetX = 0, targetY = 0, frame, lastDraw
  function render(now) {
    frame = null
    const easing = 1 - Math.exp(-Math.min(64, now - lastDraw) / 115)
    lastDraw = now
    x += (targetX - x) * easing
    y += (targetY - y) * easing
    const still = Math.hypot(targetX - x, targetY - y) < .001
    if (still) {
      x = targetX
      y = targetY
    }
    model.draw(x, y)
    layer.toggleAttribute('data-moving', Boolean(x || y))
    if (!still) frame = requestAnimationFrame(render)
  }
  function aim(a, b) {
    targetX = a
    targetY = b
    if (frame == null) {
      lastDraw = performance.now()
      frame = requestAnimationFrame(render)
    }
  }
  function move(event) {
    const rect = stage.getBoundingClientRect()
    const axis = value => Math.max(-1, Math.min(1, (value - .5) * 2.65))
    aim(axis((event.clientX - rect.left) / rect.width), axis((event.clientY - rect.top) / rect.height))
  }
  const centre = () => aim(0, 0)
  stage.addEventListener('pointermove', move, { passive: true })
  stage.addEventListener('pointerleave', centre)
  stage.addEventListener('pointercancel', centre)
  window.addEventListener('blur', centre)
  return () => {
    cancelAnimationFrame(frame)
    stage.removeEventListener('pointermove', move)
    stage.removeEventListener('pointerleave', centre)
    stage.removeEventListener('pointercancel', centre)
    window.removeEventListener('blur', centre)
    layer.removeAttribute('data-moving')
    model.dispose()
  }
}

export default function TomatoPlant({ reduced, replay }) {
  const [phase, setPhase] = useState(reduced ? 'still' : replay ? 'growing' : 'waiting')
  const [watered, setWatered] = useState(false)
  const [interactive, setInteractive] = useState(false)
  const [failed, setFailed] = useState(false)
  const sequence = useRef(null)
  const modelCanvas = useRef(null)
  const layer = useRef(null)
  const speed = useRef(1)

  useEffect(() => {
    if (phase !== 'waiting') return
    function start() {
      if (window.scrollY > 0) setPhase('growing')
    }
    window.addEventListener('scroll', start, { passive: true })
    start()
    return () => window.removeEventListener('scroll', start)
  }, [phase])

  useEffect(() => {
    if (phase === 'growing') {
      return playGrowth(sequence.current, speed, () => setPhase('mature'))
    }
  }, [phase])

  useEffect(() => {
    if (phase !== 'mature' || reduced || failed) return
    const canvas = modelCanvas.current
    const holder = layer.current
    const photo = new Image()
    let cancelled = false, disconnect
    function lost() {
      disconnect?.()
      disconnect = null
      setInteractive(false)
    }
    canvas.addEventListener('webglcontextlost', lost)
    photo.src = frames[last]
    photo.decode().then(() => {
      if (cancelled) return
      const model = createTomatoModel(canvas, photo)
      if (!model) return
      disconnect = trackPointer(holder.parentElement, model, holder)
      setInteractive(true)
    }).catch(lost)
    return () => {
      cancelled = true
      canvas.removeEventListener('webglcontextlost', lost)
      disconnect?.()
    }
  }, [phase, reduced, failed])

  if (failed) return null
  const growing = phase === 'growing'
  return (
    <>
      <div ref={layer} className="tomato-plant" aria-hidden="true">
        {phase === 'mature' && <canvas ref={modelCanvas} width="1920" height="1080" />}
        {growing
          ? <canvas className="growth-film" ref={sequence} width="1920" height="1080" style={{ backgroundImage: `url(${frames[0]})` }} />
          : <img className="growth-film" alt="" src={frames[phase === 'waiting' ? 0 : last]} onError={() => setFailed(true)} />}
      </div>
      <div className="growth-controls">
        {phase === 'waiting' && <button onClick={() => setPhase('growing')}><ArrowDown /> Scroll to grow</button>}
        {growing && <>
          <button disabled={watered} onClick={() => {
            speed.current = 1.85
            setWatered(true)
          }}><Droplet /> {watered ? 'Growing faster' : 'Add more water'}</button>
          <button onClick={() => setPhase('mature')}>Skip growth</button>
        </>}
        {interactive && <span><Move /> Move to explore</span>}
      </div>
    </>
  )
}
