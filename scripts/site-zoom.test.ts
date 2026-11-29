// Pictures on the site enlarge in the page they are on.
//
// Every screenshot used to be a link to its own file with `target="_blank"`: a press on one
// opened a new tab holding a bare image, and the reader had to find their way back. The pages
// now carry a button and a popover per picture (website/docs/zoom.mjs), which the browser opens
// over the page and puts away on a second press, a press outside it, or Escape. This holds the
// served tree to that: no page links an image file, and every button names a popover the page
// has.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// @ts-ignore — js file, no type declarations
import { sized, zoomable } from '../website/docs/zoom.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Every page the site ships, as text. */
function sitePages(): Array<{ file: string; text: string }> {
  const entries = fs.readdirSync(path.join(root, 'website'), { recursive: true, encoding: 'utf-8' })
  const pages = entries.filter(entry => entry.endsWith('.html')).sort()
  if (pages.length === 0) throw new Error('site zoom: website/ has no pages to read')
  return pages.map(entry => {
    const file = `website/${entry.split(path.sep).join('/')}`
    return { file, text: fs.readFileSync(path.join(root, file), 'utf-8') }
  })
}

const IMAGE_LINK = /<a\b[^>]*\bhref="[^"]+\.(?:png|jpe?g|webp|gif)"/gi

/** The problems on one page: an image link, or a button whose popover is not on the page. */
function problems(file: string, text: string): string[] {
  const found: string[] = []
  for (const link of text.match(IMAGE_LINK) ?? []) {
    found.push(`${file} links an image file (${link}…): a press leaves the page — make the picture enlarge in place (website/docs/zoom.mjs)`)
  }
  const popovers = new Set([...text.matchAll(/<[a-z]+\b[^>]*\bid="([^"]+)"[^>]*\bpopover\b/gi)].map(match => match[1]))
  for (const [, target] of text.matchAll(/\bpopovertarget="([^"]+)"/g)) {
    if (!popovers.has(target)) found.push(`${file} has a button for popover "${target}", which the page does not hold`)
  }
  return found
}

describe('pictures on the site', () => {
  it('enlarge in the page rather than opening their file', () => {
    expect(sitePages().flatMap(page => problems(page.file, page.text))).toEqual([])
  })

  it('are found when a page links an image or names a popover it lacks', () => {
    expect(problems('x.html', '<a href="a.png" target="_blank"><img src="a.png" /></a>')).toHaveLength(1)
    expect(problems('x.html', '<button popovertarget="gone">')).toHaveLength(1)
  })
})

describe('the size of each picture', () => {
  it('is on every page: the page picture at the size it is drawn, the enlarged one with how far it may grow', () => {
    const unsized: string[] = []
    for (const page of sitePages()) {
      for (const tag of page.text.match(/<img\b[^>]*\.png"[^>]*>/g) ?? []) {
        const enlarged = /\blightbox-img\b/.test(tag)
        if (enlarged ? !/--max: \d+px/.test(tag) : !/\bwidth="\d+"/.test(tag)) unsized.push(`${page.file}: ${tag.slice(0, 90)}`)
      }
    }
    expect(unsized).toEqual([])
  })

  it('is already written into the pages nothing renders, so sizing them again changes nothing', () => {
    for (const page of ['index.html', 'redundancy.html']) {
      const text = fs.readFileSync(path.join(root, 'website', page), 'utf-8')
      expect(sized(text, page), `website/${page}: run sized() over it`).toBe(text)
    }
  })

  it('reads a guide figure as drawn at twice its size, and lets it grow to its own pixels', () => {
    const out = sized('<img src="../assets/guide/01-window.png" /><img class="lightbox-img" src="../assets/guide/01-window.png" />', 'guides/x.html')
    expect(out).toMatch(/width="1280" height="772"/)
    expect(out).toMatch(/--max: 2560px/)
  })
})

describe('zoomable', () => {
  const linked = '    <a href="../assets/a.png">\n      <img src="../assets/a.png" alt="The window" />\n    </a>'

  it('turns a linked picture into a button and the popover it opens, at the same indent', () => {
    const out = zoomable(linked)
    expect(out).not.toMatch(/<a\b/)
    expect(out).toContain('    <button type="button" class="zoom" popovertarget="zoom-1" aria-label="Enlarge: The window">')
    expect(out).toContain('<div id="zoom-1" class="lightbox" popover>')
    expect(out).toContain('popovertarget="zoom-1" popovertargetaction="hide"')
    expect(out).toContain('<img class="lightbox-img" src="../assets/a.png" alt="The window" loading="lazy" />')
    expect(problems('x.html', out)).toEqual([])
  })

  it('numbers each picture on a page apart', () => {
    const out = zoomable(`${linked}\n${linked}`)
    expect(out).toContain('id="zoom-1"')
    expect(out).toContain('id="zoom-2"')
  })

  it('leaves a link to anything but an image alone', () => {
    const page = '<a href="./guide.html"><img src="./assets/logo.svg" alt="" /></a>'
    expect(zoomable(page)).toBe(page)
  })
})
