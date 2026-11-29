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
// The landing page carries no script by rule (scripts/release-path.test.ts), so this is also
// the only shape of enlarging a picture the site can have.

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
      `${indent}    <img src="${full}" alt="${alt}" loading="lazy" />`,
      `${indent}  </button>`,
      `${indent}</div>`
    ].join('\n')
  })
}
