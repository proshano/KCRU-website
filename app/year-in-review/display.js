import { Playfair_Display } from 'next/font/google'

const playfair = Playfair_Display({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  display: 'swap',
  fallback: ['Georgia', 'serif'],
})

// The typeface of the holiday letter's title and headings, loaded on this route only. Its thin
// strokes stay solid at large sizes, in white on the night. Numerals stand on the line.
export const display = { className: `${playfair.className} font-medium lining-nums` }
