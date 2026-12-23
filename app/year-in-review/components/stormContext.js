'use client'

import { createContext, useContext } from 'react'

export const StormContext = createContext(null)

/** The papers, the investigators with their portraits and crystals, and the storm's controls:
 *  `flash` and `choose`. Works inside `Storm`. */
export function useStorm() {
  return useContext(StormContext)
}
