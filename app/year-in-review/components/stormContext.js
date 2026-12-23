'use client'

import { createContext, useContext } from 'react'

export const StormContext = createContext(null)

/** The papers, the investigators and their crystals, and the storm's controls: `flash`,
 *  `choose` and `catchOne`. Works inside `Storm`. */
export function useStorm() {
  return useContext(StormContext)
}
