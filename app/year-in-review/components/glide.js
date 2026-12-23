// Carries the reader through the opening of the letter while the music plays: a move to each
// element with `data-linger`, a slow pass over it while the snow lands, and a stop where the
// first part to read begins. Any touch of the page gives the scroll back to the reader.

const WAIT = 1.4 // seconds before it moves, so that the first notes are heard on the cover
const LINGER = 5.5 // seconds that each scene holds
const MOVE = 0.34 // screens a second between scenes
const EDGE = 0.05 // the share of a screen before and after a scene that already counts as in it
const KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab', 'Escape']

/** Starts to glide and returns a function that stops it. `onRest` is called once it has arrived, not when it is stopped. */
export function glide(onRest) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {}
  const scenes = [...document.querySelectorAll('[data-linger]')]
  let y = window.scrollY
  let speed = 0
  let waited = 0
  let last = null
  let frame = requestAnimationFrame(step)

  function stop() {
    cancelAnimationFrame(frame)
    window.removeEventListener('wheel', onWheel)
    window.removeEventListener('touchstart', stop)
    window.removeEventListener('pointerdown', stop)
    window.removeEventListener('keydown', onKey)
  }
  const onWheel = (event) => { if (Math.abs(event.deltaY) > 2) stop() }
  const onKey = (event) => { if (KEYS.includes(event.key)) stop() }

  function step(now) {
    const dt = Math.min(0.05, last === null ? 0 : (now - last) / 1000)
    last = now
    // The scroll bar and a search in the page move it without an event of their own.
    if (Math.abs(window.scrollY - y) > 4) {
      stop()
      return
    }
    frame = requestAnimationFrame(step)
    waited += dt
    if (waited < WAIT) return

    const screen = window.innerHeight
    const boxes = scenes.map((scene) => scene.getBoundingClientRect())
    const left = (boxes.at(-1)?.bottom ?? 0)
    if (left < 2) {
      stop()
      onRest()
      return
    }
    // A scene that is taller than the screen stays put while its extra height goes by.
    const scene = boxes.find(({ top, bottom }) => top <= EDGE * screen && bottom >= (1 - EDGE) * screen)
    const wanted = scene ? (scene.height - screen + 2 * EDGE * screen) / LINGER : MOVE * screen
    speed += (Math.min(wanted, left * 1.6) - speed) * (1 - Math.exp(-2.4 * dt))
    y += speed * dt
    window.scrollTo({ top: y, behavior: 'instant' })
  }

  window.addEventListener('wheel', onWheel, { passive: true })
  window.addEventListener('touchstart', stop, { passive: true })
  window.addEventListener('pointerdown', stop)
  window.addEventListener('keydown', onKey)
  return stop
}
