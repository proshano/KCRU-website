'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { CoauthorSentence, linkPath, round, useCoauthors } from './coauthors'

const WIDTH = 600
const HEIGHT = 440
const CENTER = { x: WIDTH / 2, y: HEIGHT / 2 }
const RADIUS = 160
const NODE_RADIUS = 9
const LABEL_GAP = 16
const LINK_COLOR = '#4F2683'

// Investigators sit evenly around a circle, with one empty place between groups.
function placeNodes(nodes) {
  const groupCount = new Set(nodes.map((node) => node.groupKey)).size
  const places = nodes.length + (groupCount > 1 ? groupCount : 0)
  const step = (2 * Math.PI) / Math.max(places, 1)
  let place = groupCount > 1 ? 0.5 : 0
  return nodes.map((node, index) => {
    if (index > 0 && nodes[index - 1].groupKey !== node.groupKey) place += 1
    const angle = -Math.PI / 2 + step * place
    place += 1
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    return {
      ...node,
      index,
      x: round(CENTER.x + RADIUS * cos),
      y: round(CENTER.y + RADIUS * sin),
      labelX: round(CENTER.x + (RADIUS + LABEL_GAP) * cos),
      labelY: round(CENTER.y + (RADIUS + LABEL_GAP) * sin),
      anchor: cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle',
      // Labels at the top and bottom sit clear of the circle rather than beside it.
      baselineShift: Math.abs(cos) > 0.25 ? 0 : sin < 0 ? -6 : 6,
    }
  })
}

/**
 * Who published with whom over a period. `period` completes a sentence ("in 2026", "from
 * 2024 to 2026"), `nodes` are the investigators in group order, `links` are `[index, index,
 * shared papers]`, and `groups` name the colours. The pairs are also listed in a table beside
 * this chart, so the chart is not the only way to read them.
 */
export default function CollaborationNetwork({ period, nodes = [], links = [], groups = [] }) {
  const placed = useMemo(() => placeNodes(nodes), [nodes])
  const { partners, pinned, selected, setHovered, setPinned, toggle, isPartner, maxCount } = useCoauthors(placed, links)
  const widthFor = (count) => (maxCount > 1 ? 1.5 + (8 * (count - 1)) / (maxCount - 1) : 2)

  return (
    <figure className="m-0">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-[#555] list-none p-0 m-0">
        {groups.map((group) => (
          <li key={group.key} className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: group.color }} aria-hidden="true" />
            {group.label}
          </li>
        ))}
      </ul>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-2 block w-full h-auto max-w-[640px] mx-auto overflow-visible"
        role="group"
        aria-label={`Investigators who shared papers ${period}. Select a name to see that investigator's co-authors.`}
        onMouseLeave={() => setHovered(null)}
      >
        <rect width={WIDTH} height={HEIGHT} fill="transparent" onClick={() => setPinned(null)} />
        <g fill="none" stroke={LINK_COLOR} strokeLinecap="round" aria-hidden="true">
          {links.map(([a, b, count]) => {
            const active = selected === null ? null : a === selected || b === selected
            return (
              <path
                key={`${a}-${b}`}
                d={linkPath(placed[a], placed[b], CENTER, RADIUS)}
                strokeWidth={widthFor(count)}
                strokeOpacity={active === null ? 0.3 : active ? 0.85 : 0.05}
                className="transition-[stroke-opacity] duration-150"
              />
            )
          })}
        </g>
        {placed.map((node) => {
          const dimmed = selected !== null && selected !== node.index && !isPartner(node.index)
          const count = partners[node.index].length
          return (
            <g
              key={node.index}
              role="button"
              tabIndex={0}
              aria-pressed={pinned === node.index}
              aria-label={`${node.name}: shared papers with ${count} ${count === 1 ? 'investigator' : 'investigators'}`}
              className="cursor-pointer outline-none transition-opacity duration-150 [&:focus-visible>circle:last-of-type]:stroke-[#1a1a1a]"
              opacity={dimmed ? 0.3 : 1}
              onMouseEnter={() => setHovered(node.index)}
              onFocus={() => setHovered(node.index)}
              onBlur={() => setHovered(null)}
              onClick={() => toggle(node.index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  toggle(node.index)
                }
              }}
            >
              {/* A target larger than the dot, for fingers and for the label. */}
              <circle cx={node.x} cy={node.y} r={20} fill="transparent" />
              <circle cx={node.x} cy={node.y} r={NODE_RADIUS} fill={node.color} stroke="#ffffff" strokeWidth={2} />
              <text
                x={node.labelX}
                y={node.labelY + node.baselineShift}
                textAnchor={node.anchor}
                dominantBaseline="middle"
                fontSize={15}
                fontWeight={selected === node.index ? 700 : 600}
                fill="#1a1a1a"
              >
                {node.shortName}
              </text>
            </g>
          )
        })}
      </svg>

      <figcaption className="mt-3 min-h-[4.5rem] text-sm leading-relaxed text-[#444]" aria-live="polite">
        {selected === null ? (
          <>Select a name to see who that investigator published with. A wider line means more shared papers.</>
        ) : (
          <CoauthorSentence
            nodes={placed}
            partners={partners}
            selected={selected}
            period={period}
            renderName={(node) => <ProfileLink node={node} />}
          />
        )}
      </figcaption>
    </figure>
  )
}

function ProfileLink({ node }) {
  if (!node.slug) return <strong className="font-semibold text-[#1a1a1a]">{node.name}</strong>
  return (
    <Link href={`/team/${node.slug}`} prefetch={false} className="font-semibold text-purple underline underline-offset-2">
      {node.name}
    </Link>
  )
}
