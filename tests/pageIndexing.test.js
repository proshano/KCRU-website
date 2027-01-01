import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { getAllowedOutboundUrl } from '../lib/outboundLinks.js'
import { getPublicationHref } from '../lib/publicationUtils.js'
import { getShareButtons } from '../lib/sharing.js'
import nextConfig from '../next.config.js'

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

test('public pages do not turn external links into crawlable /go URLs', () => {
  for (const page of ['app/page.js', 'app/publications/PublicationsBrowser.js', 'app/team/[slug]/page.js']) {
    assert.ok(!/buildOutboundRedirectUrl|\/go\?/.test(source(page)), page)
  }
})

test('publication links use the original URL, then PubMed or DOI where available', () => {
  const paper = { doi: '10.1000/abc', pmid: '35636639' }
  const url = 'https://doi.org/10.1000/abc'
  assert.equal(getPublicationHref({ ...paper, url }), url)
  assert.equal(getPublicationHref(paper), 'https://pubmed.ncbi.nlm.nih.gov/35636639/')
  assert.equal(getPublicationHref({ doi: paper.doi }), url)
  assert.equal(getPublicationHref({}), undefined)
})

test('share actions link directly to the service and preserve the full article URL', () => {
  const paper = { title: 'A & B', doi: '10.1000/abc', pmid: '35636639' }
  const buttons = getShareButtons(paper)
  const urls = buttons.map(button => new URL(button.url))
  assert.deepEqual(urls.map(url => url.hostname), ['twitter.com', 'www.linkedin.com'])
  for (const url of urls) assert.equal(url.searchParams.get('url'), 'https://doi.org/10.1000/abc')
  assert.equal(urls[0].searchParams.get('text'), paper.title)
  assert.deepEqual(getShareButtons({ title: 'No link available' }), [])
})

test('old /go links still accept only allowed destinations', () => {
  const pubmed = 'https://pubmed.ncbi.nlm.nih.gov/35636639/'
  const share = getShareButtons({ title: 'A & B', pmid: '35636639' })[0].url
  assert.equal(getAllowedOutboundUrl(pubmed).href, pubmed)
  assert.equal(getAllowedOutboundUrl(share).href, share)
  assert.equal(getAllowedOutboundUrl('https://doi.org.example.com/'), null)
  assert.equal(getAllowedOutboundUrl('https://doi.org@example.com/'), null)
})

test('crawlers can see noindex on the Study Manager redirect and its login destination', async () => {
  const rules = await nextConfig.headers()
  for (const path of ['/trials/manage', '/login']) {
    assert.ok(rules.some(rule => rule.source === path && rule.headers.some(header =>
      header.key === 'X-Robots-Tag' && header.value.includes('noindex')
    )), path)
    assert.ok(!source('app/robots.js').includes(`'${path}'`), path)
  }
})

test('a closed year keeps the title and link of each paper in the page', () => {
  // Search engines do not open a year, so a list that waits for a click is a list they never see.
  const browser = source('app/publications/PublicationsBrowser.js')
  const year = browser.match(/const YearBlock = memo\([\s\S]*?\n}\)\n/)[0]
  const list = year.slice(year.indexOf('<YearCards'))
  assert.match(list, /^<YearCards [^\n]*>\n\s*{pubs\.map\(\(pub\) => \(\n\s*<PublicationItem\n/)
  assert.ok(!/isOpen &&|titlesOnly &&/.test(year.slice(year.lastIndexOf('</p>'))), 'the list itself has no condition')

  const item = browser.match(/function PublicationItem\([\s\S]*?\n}\n/)[0]
  const heading = item.slice(item.indexOf('<h3'), item.indexOf('</h3>'))
  assert.match(heading, /href={getPublicationHref\(pub\)}[\s\S]*{pub\.title}/)
  assert.ok(!item.slice(0, item.indexOf('</h3>')).includes('!titleOnly &&'), 'nothing around the title waits either')
})

test('the sitemap leaves out pages that have nothing on them yet', () => {
  const sitemap = source('app/sitemap.js')
  assert.match(sitemap, /route === '\/opportunities'\) return opportunities\?\.length > 0/)
  assert.match(sitemap, /route === '\/research-digest'\) return isResearchDigestPublicEnabled\(/)
})

test('the footer names the group and its city, and links to the page for sponsors', () => {
  const layout = source('app/layout.js')
  const footer = layout.slice(layout.indexOf('<footer'), layout.indexOf('</footer>'))
  assert.match(footer, /{groupName}, London, Ontario, Canada/)
  assert.match(footer, /href="\/capabilities"/)
})
