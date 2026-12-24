import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCustomNewsletterEmail, normalizeEmailAddressUrl } from '../lib/customNewsletterEmailTemplate.js'

const base = { subscriber: { name: 'Ann' }, subject: 'News', message: 'One.\n\nTwo.', manageUrl: 'https://example.org/manage' }

test('a newsletter without a link or picture has neither', () => {
  const { html, text } = buildCustomNewsletterEmail(base)
  assert.doesNotMatch(html, /<img/)
  assert.doesNotMatch(text, /Read more/)
  assert.equal(html.match(/<a /g).length, 1)
})

test('the picture opens the link, and the plain text carries the address', () => {
  const { html, text } = buildCustomNewsletterEmail({
    ...base, linkUrl: 'https://example.org/a?b=1&c=2', linkLabel: 'Open <it>', imageUrl: 'https://example.org/a.jpg',
  })
  assert.match(html, /<a href="https:\/\/example\.org\/a\?b=1&amp;c=2"><img src="https:\/\/example\.org\/a\.jpg" alt="News"/)
  assert.match(html, />Open &lt;it&gt;<\/a>/)
  assert.ok(text.includes('Open <it>: https://example.org/a?b=1&c=2'))
})

test('only full https addresses are used', () => {
  for (const url of ['javascript:alert(1)', 'http://example.org', '/year-in-review', 'example.org', '']) assert.equal(normalizeEmailAddressUrl(url), '')
  assert.doesNotMatch(buildCustomNewsletterEmail({ ...base, linkUrl: 'javascript:alert(1)' }).html, /javascript/)
})
