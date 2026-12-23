// Plays a score with Web Audio. What to play is decided in score.js, and what it sounds like in sounds.js.
import { harp, LOW_STRINGS, players, room, STRINGS, tine } from './sounds.js'

/** The written C5 sounds as A flat 4: low enough that the top of the comb does not pierce, and high enough that a phone can play the tune. */
const KEYNOTE = 415.3
const hertz = (note) => KEYNOTE * 2 ** (note / 12)

/** The mixing desk: how loud each part is, and how much of it goes to the room. */
const DESK = {
  'tine': { level: 0.34, room: 0.42 },
  'harp tune': { level: 0.38, room: 0.35, pan: -0.12 },
  'harp chord': { level: 0.36, room: 0.35, pan: -0.12 },
  'strings tune': { level: 0.31, room: 0.55 },
  'strings chord': { level: 0.22, room: 0.55 },
  'bass chord': { level: 0.35, room: 0.15 },
}
const MASTER = 0.8

// Sounds are kept between plays. A buffer belongs to no context, so the next one can use it again.
const made = new Map()
function buffer(channels, sampleRate) {
  const sound = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate })
  channels.forEach((samples, i) => sound.copyToChannel(samples, i))
  return sound
}

/** The recording a note needs. The strings share one between three neighboring notes, and play it a little faster or slower. */
function soundFor(voice, note, rate) {
  const own = voice === 'tine' || voice === 'harp' ? note : 3 * Math.round(note / 3)
  const key = `${voice} ${own} ${rate}`
  if (!made.has(key)) {
    if (voice === 'tine') {
      const { body, strike } = tine(hertz(own), rate)
      made.set(key, { body: buffer([body], rate), strike: buffer([strike], rate) })
    } else if (voice === 'harp') {
      // Harp and strings have nothing above 11 kHz, so half the samples will do.
      made.set(key, { body: buffer([harp(hertz(own), rate / 2)], rate / 2) })
    } else {
      const left = players(hertz(own), rate / 2, voice === 'bass' ? LOW_STRINGS : STRINGS)
      // The same loop from another place in it makes the other side, and the players seem to sit apart.
      const right = new Float32Array(left.length)
      right.set(left.subarray(23000))
      right.set(left.subarray(0, 23000), left.length - 23000)
      made.set(key, { loop: buffer([left, right], rate / 2) })
    }
  }
  return { ...made.get(key), speed: 2 ** ((note - own) / 12) }
}

/** Leaves everything below two thirds of full level alone, and bends the rare peak above it so that it stays under four fifths. */
function limiter(context) {
  const shaper = context.createWaveShaper()
  const reach = 2
  shaper.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = reach * (i / 2048 - 1)
    const over = Math.abs(x) - 0.66
    return over <= 0 ? x : Math.sign(x) * (0.66 + 0.14 * Math.tanh(over / 0.14))
  })
  const before = context.createGain()
  before.gain.value = 1 / reach
  before.connect(shaper)
  return { input: before, output: shaper }
}

/** Everything between the notes and the loudspeaker, for one context. */
export function createOrchestra(context) {
  const rate = Math.min(context.sampleRate, 48000) // more would only take longer to make
  const master = context.createGain()
  master.gain.value = MASTER
  const { input, output } = limiter(context)
  master.connect(input)
  output.connect(context.destination)
  const walls = context.createConvolver()
  walls.normalize = false
  const own = `room ${context.sampleRate}` // the one sound that has to come at the rate of the context
  if (!made.has(own)) made.set(own, buffer(room(context.sampleRate), context.sampleRate))
  walls.buffer = made.get(own)
  walls.connect(master)

  const desk = Object.fromEntries(Object.entries(DESK).map(([part, { level, room: share, pan = 0 }]) => {
    const fader = context.createGain()
    fader.gain.value = level
    const place = context.createStereoPanner()
    place.pan.value = pan
    const send = context.createGain()
    send.gain.value = share
    fader.connect(place)
    place.connect(master)
    place.connect(send).connect(walls)
    return [part, fader]
  }))
  // Low tines to the left and high ones to the right, as on the comb.
  const spots = new Map()
  function spotOf(note) {
    if (!spots.has(note)) {
      const spot = context.createStereoPanner()
      spot.pan.value = Math.max(-0.6, Math.min(0.6, (note - 14) / 31))
      spot.connect(desk.tine)
      spots.set(note, spot)
    }
    return spots.get(note)
  }

  function start(sound, at, loud, to) {
    const source = context.createBufferSource()
    source.buffer = sound
    const gain = context.createGain()
    gain.gain.value = loud
    source.connect(gain).connect(to)
    source.start(at)
  }

  // A bow takes time to speak, so a note of the tune begins a little before its beat. Long notes swell, and loud ones are
  // brighter, as they are with real strings. Every note starts somewhere else in its loop, or it would sound copied.
  function bow({ at, voice, part, long, bright, fade = part === 'tune' || voice === 'bass' ? 0.12 : 0.25 }, { loop, speed }, when, loud) {
    const tune = part === 'tune'
    const source = context.createBufferSource()
    source.buffer = loop
    source.loop = true
    source.playbackRate.value = speed
    const tone = context.createBiquadFilter()
    tone.frequency.value = 500 * 8 ** bright
    tone.Q.value = -3
    const gain = context.createGain()
    gain.gain.value = 0
    source.connect(tone).connect(gain).connect(desk[`${voice} ${part}`])
    const early = Math.max(context.currentTime, when - (tune ? 0.07 : 0))
    gain.gain.setTargetAtTime(loud, early, tune ? 0.07 : 0.2)
    if (tune && long > 1) {
      gain.gain.setTargetAtTime(1.12 * loud, when + 0.3, 0.4)
      gain.gain.setTargetAtTime(0.82 * loud, when + 0.6 * long, 0.5)
    }
    gain.gain.setTargetAtTime(0, when + long - 0.03, fade)
    source.start(early, (7.3 * at) % loop.duration)
    source.stop(when + long + 8 * fade)
  }

  function play(event, zero) {
    const { at, voice, part, note, loud } = event
    const sound = soundFor(voice, note, rate)
    const when = Math.max(context.currentTime, zero + at)
    if (voice === 'tine') {
      // Above the written C6 the ear hears a tine more easily the higher it is, so high tines are struck more softly.
      const even = Math.min(1, (830 / hertz(note)) ** 0.4)
      start(sound.body, when, loud * even, spotOf(note))
      start(sound.strike, when, loud ** 1.7 * even, spotOf(note))
    } else if (voice === 'harp') start(sound.body, when, loud, desk[`harp ${part}`])
    else bow(event, sound, when, loud)
  }

  function fade(seconds) {
    master.gain.setValueAtTime(MASTER, context.currentTime)
    master.gain.linearRampToValueAtTime(0, context.currentTime + seconds)
  }

  return { play, fade, prepare: ({ voice, note }) => soundFor(voice, note, rate) }
}

const AHEAD = 3 // seconds of music that are always handed to the browser before they are due
const SLICE = 8 // milliseconds of work at a time, so that the page keeps moving

/**
 * Plays the score that `compose` returns, and returns a function that stops it. Call it inside the press of a button,
 * or the browser keeps it silent. `onMonth`, `onPaper`, and `onPerson` are called at the moment an item of the score is
 * heard, with the item and its number in the list, counted from one. `onEnd` is called once the music is over.
 */
export function playScore(compose, { onMonth, onPaper, onPerson, onEnd }) {
  // Without this an iPhone with its ringer switched off plays nothing.
  if (navigator.audioSession) navigator.audioSession.type = 'playback'
  const context = new AudioContext({ latencyHint: 'playback' })
  const resume = () => { if (context.state !== 'running') context.resume() }
  resume()
  // A phone call or a locked screen silences the page. Go on when the reader is back.
  document.addEventListener('visibilitychange', resume)
  let score = null
  let orchestra = null
  let begin = null // on the clock of the context, once the first sounds are made
  let next = 0
  let timer = null
  let frame = null
  let over = false

  function stop() {
    if (over) return
    over = true
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', resume)
    orchestra?.fade(0.08)
    setTimeout(() => context.close(), 250)
  }

  // Makes the sounds of the first seconds, then starts the clock, and from there on stays ahead of it, so that a busy
  // page or a tab in the background cannot make the music stumble.
  function work() {
    const pause = performance.now() + SLICE
    const now = begin === null ? 0 : context.currentTime - begin
    while (next < score.events.length && score.events[next].at < now + AHEAD) {
      if (performance.now() > pause) {
        timer = setTimeout(work, 0)
        return
      }
      const event = score.events[next]
      if (begin === null) orchestra.prepare(event)
      // After a very long pause some notes are already past. Leave them out, or they would all sound at once.
      else if (event.at > now - 0.2) orchestra.play(event, begin)
      next += 1
    }
    if (begin === null) {
      begin = context.currentTime + 0.1
      next = 0
      work()
    } else if (now > score.seconds) {
      stop()
      onEnd()
    } else timer = setTimeout(work, 200)
  }

  // The page follows what is heard, which with wireless headphones is well after it was played. Papers that sounded
  // while the tab was hidden are passed over.
  function follow(cues) {
    frame = requestAnimationFrame(() => follow(cues))
    if (begin === null) return
    const heard = context.currentTime - begin - (context.outputLatency || context.baseLatency || 0)
    for (const cue of cues) {
      while (cue.seen < cue.items.length && cue.items[cue.seen].at <= heard) {
        const item = cue.items[cue.seen]
        cue.seen += 1
        if (heard - item.at < cue.late) cue.call(item, cue.seen)
      }
    }
  }

  // Only the context has to be made inside the press. Let the button change first.
  timer = setTimeout(() => {
    score = compose()
    orchestra = createOrchestra(context)
    work()
    follow([
      { items: score.months, call: onMonth, late: Infinity, seen: 0 },
      { items: score.papers, call: onPaper, late: 0.5, seen: 0 },
      { items: score.finale, call: onPerson, late: 0.5, seen: 0 },
    ])
  }, 30)
  return stop
}

/** The same music as samples, faster than it plays, for checking it by eye. */
export function renderScore(score, sampleRate = 44100) {
  const context = new OfflineAudioContext(2, Math.ceil(score.seconds * sampleRate), sampleRate)
  const { play } = createOrchestra(context)
  score.events.forEach((event) => play(event, 0))
  return context.startRendering()
}
