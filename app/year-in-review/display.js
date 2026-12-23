import { Bodoni_Moda } from 'next/font/google'

// The typeface of the holiday letter's title and headings: hairlines and thick strokes, like
// the crystals. Loaded on this route only.
export const display = Bodoni_Moda({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
  display: 'swap',
  fallback: ['Didot', 'Georgia', 'serif'],
})
