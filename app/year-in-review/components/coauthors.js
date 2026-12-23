'use client'

import { useMemo, useState } from 'react'

// Shared by the two pictures of who published with whom: the chart on a year's page and the
// circle of faces on the holiday letter.

// Sine and cosine can differ in the last digit between the server and a browser, which
// React reports as a hydration mismatch, so every coordinate is rounded.
export function round(value) {
  return Math.round(value * 10) / 10
}

/** A link between two places on a circle. It bows toward the centre, gently between
 *  neighbours and more across the circle, so a short link does not hook into the middle. */
export function linkPath(from, to, center, radius) {
  const midX = (from.x + to.x) / 2
  const midY = (from.y + to.y) / 2
  const span = Math.hypot(to.x - from.x, to.y - from.y) / (2 * radius)
  const pull = 0.25 + 0.6 * span
  const controlX = midX + (center.x - midX) * pull
  const controlY = midY + (center.y - midY) * pull
  return `M${from.x} ${from.y} Q${round(controlX)} ${round(controlY)} ${to.x} ${to.y}`
}

/**
 * Who is picked, and who that person shared papers with. A name under the pointer or the
 * keyboard focus wins over one that was clicked. `links` are `[index, index, shared papers]`.
 */
export function useCoauthors(nodes, links) {
  const [hovered, setHovered] = useState(null)
  const [pinned, setPinned] = useState(null)
  const partners = useMemo(() => {
    const byNode = nodes.map(() => [])
    for (const [a, b, count] of links) {
      byNode[a]?.push({ index: b, count })
      byNode[b]?.push({ index: a, count })
    }
    for (const list of byNode) list.sort((x, y) => y.count - x.count || x.index - y.index)
    return byNode
  }, [nodes, links])

  const selected = hovered ?? pinned
  return {
    partners,
    pinned,
    selected,
    setHovered,
    setPinned,
    toggle: (index) => setPinned((current) => (current === index ? null : index)),
    isPartner: (index) => selected !== null && partners[selected].some((partner) => partner.index === index),
    maxCount: links.reduce((max, link) => Math.max(max, link[2]), 1),
  }
}

function papers(count) {
  return `${count} ${count === 1 ? 'paper' : 'papers'}`
}

/** One sentence about the picked investigator. `renderName` links the name, and `others` is
 *  what the page calls the group: the letter is written by "us". */
export function CoauthorSentence({ nodes, partners, selected, period, renderName, others = 'these investigators' }) {
  const list = partners[selected]
  if (!list.length) {
    return (
      <>
        {renderName(nodes[selected])} did not share a paper with another of {others} {period}.
      </>
    )
  }
  return (
    <>
      {renderName(nodes[selected])} shared papers with {list.length} of {others} {period}:{' '}
      {list
        .map((partner, index) => `${nodes[partner.index].shortName} (${index === 0 ? papers(partner.count) : partner.count})`)
        .join(', ')}
      .
    </>
  )
}
