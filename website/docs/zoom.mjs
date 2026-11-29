// Pictures that enlarge in the page they are on.
//
// A screenshot in the source is written as a link to its full-size file around the picture:
//
//   <a href="../assets/guide/01-window.png"><img src="../assets/guide/01-window.png" alt="…" /></a>
//
// and `zoomable` turns each one into a button and a popover holding the full-size picture. The
// popover is the browser's own (the `popover` attribute and `popovertarget`), so it needs no
// script: a press on the picture opens it over the page, and a press anywhere — on the picture
// again, or on the dimmed page around it — or Escape puts it away. A reader stays on the page
// and where they were on it, which a new tab with a bare image in it did not do.
//
// `sized` then gives every picture its size, read from the file: the page's picture gets the
// width and height it is drawn at (so the page does not jump as pictures load, and a figure
// shown at its own size is shown at the right one), and the enlarged picture gets how far it may
// grow. The enlarged picture fills the screen up to that limit — a picture shown at the size it
// already has on the page is not enlarged at all — and the limit is the file's own pixels for a
// figure drawn at twice its size, so it stays sharp.
//
// The landing page carries no script by rule (scripts/release-path.test.ts), so this is also
// the only shape of enlarging a picture the site can have.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const site = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * The figures drawn at twice their CSS size, by the folder they live in: the guide's figures are
 * captured with the window scaled 2x (scripts/capture-screenshots.mjs). Anything else is 1x.
 */
const DENSITY = [['assets/guide/', 2]]

/** How far a 1x picture may be enlarged past its own pixels before it is too soft to read. */
const SOFT_LIMIT = 1.5

/** A link to an image file around one picture, with the indent its line starts at. */
const LINKED_PICTURE =
  /^([ \t]*)<a href="([^"]+\.(?:png|jpe?g|webp|gif))"[^>]*>\s*(<img\b[^>]*?)\s*\/?>\s*<\/a>/gim

const attr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? ''

/**
 * The page's HTML with every linked picture made to enlarge in place. Ids are numbered in the
 * order the pictures appear, under `prefix`, so a page can hold as many as it likes.
 */
export function zoomable(html, prefix = 'zoom') {
  let count = 0
  return html.replace(LINKED_PICTURE, (_whole, indent, full, img) => {
    count += 1
    const id = `${prefix}-${count}`
    const alt = attr(img, 'alt')
    const label = alt ? `Enlarge: ${alt}` : 'Enlarge the picture'
    return [
      `${indent}<button type="button" class="zoom" popovertarget="${id}" aria-label="${label}">`,
      `${indent}  ${img} />`,
      `${indent}</button>`,
      `${indent}<div id="${id}" class="lightbox" popover>`,
      `${indent}  <button type="button" class="lightbox-close" popovertarget="${id}" popovertargetaction="hide" aria-label="Close the enlarged picture">`,
      `${indent}    <img class="lightbox-img" src="${full}" alt="${alt}" loading="lazy" />`,
      `${indent}  </button>`,
      `${indent}</div>`
    ].join('\n')
  })
}

/** A PNG's pixel size, from its header; null for anything that is not a readable PNG. */
function pngSize(file) {
  let header
  try {
    const handle = fs.openSync(file, 'r')
    header = Buffer.alloc(24)
    fs.readSync(handle, header, 0, 24, 0)
    fs.closeSync(handle)
  } catch {
    return null
  }
  if (header.readUInt32BE(0) !== 0x89504e47) return null
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
}

/** A picture's file size and the size it is drawn at, for a `src` as the page at `page` writes it. */
export function pictureSize(src, page) {
  if (!/^[^:]+\.png$/i.test(src)) return null
  const file = path.normalize(path.join(site, path.dirname(page), src))
  const relative = path.relative(site, file).split(path.sep).join('/')
  const pixels = pngSize(file)
  if (pixels === null) return null
  const density = DENSITY.find(([folder]) => relative.startsWith(folder))?.[1] ?? 1
  return {
    width: Math.round(pixels.width / density),
    height: Math.round(pixels.height / density),
    max: density > 1 ? pixels.width : Math.round(pixels.width * SOFT_LIMIT),
    ratio: pixels.width / pixels.height
  }
}

/**
 * Every PNG picture on the page given the size it is drawn at, and every enlarged picture the size
 * it may grow to. `page` is the page's path under website/, which the pictures' paths are relative
 * to. A picture that already carries its size is left as it is, so running this twice changes
 * nothing.
 */
export function sized(html, page) {
  return html.replace(/<img\b[^>]*?\/?>/g, tag => {
    const size = pictureSize(attr(tag, 'src'), page)
    if (size === null) return tag
    let out = tag
    const close = /\s*\/>$/.test(out) ? ' />' : '>'
    const add = text => {
      out = out.replace(/\s*\/?>$/, '') + ` ${text}` + close
    }
    if (/\bclass="[^"]*\blightbox-img\b/.test(out)) {
      if (!/\bstyle="/.test(out)) add(`style="--max: ${size.max}px; --ratio: ${size.ratio.toFixed(4)}"`)
    } else {
      if (!/\bwidth="/.test(out)) add(`width="${size.width}"`)
      if (!/\bheight="/.test(out)) add(`height="${size.height}"`)
    }
    return out
  })
}
