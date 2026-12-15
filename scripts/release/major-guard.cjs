// A semantic-release plugin: no major version unless the run was told to cut that one.
//
// The version an installed app updates to is the one the feed serves, and the updater never goes
// back down, so a major cut by mistake is permanent for every operator who takes it. v1.0.0 was
// cut on 15 Dec 2026 from a body line the parser misread (release.config.cjs). A major is a
// decision: release.yml's `major` input names it (CUERUNNER_RELEASE_MAJOR), and anything else
// stops the run here, before a tag, a release or a commit exists.

/**
 * @param {{ nextRelease: { version: string, type: string }, lastRelease: { version?: string }, env: Record<string, string | undefined> }} context
 * @returns {string | null} why the release is refused, or null when it may go ahead
 */
function refuseMajor({ nextRelease, lastRelease, env }) {
  if (nextRelease.type !== 'major') return null
  // The first release has no previous version to break.
  if (!lastRelease || !lastRelease.version) return null
  const major = nextRelease.version.split('.')[0]
  const asked = (env.CUERUNNER_RELEASE_MAJOR || '').trim()
  if (asked === major) return null
  return (
    `the commits since v${lastRelease.version} make this release v${nextRelease.version}, a major version, ` +
    (asked === ''
      ? 'and this run was not asked for one. '
      : `and this run was asked for major ${asked}, not ${major}. `) +
    `If the major is meant, run release.yml again with major=${major}. If not, find the commit with a ` +
    '`BREAKING CHANGE:` footer or a breaking header and correct it.'
  )
}

async function verifyRelease(_pluginConfig, context) {
  const refusal = refuseMajor(context)
  if (refusal !== null) throw new Error(refusal)
  context.logger.log(`v${context.nextRelease.version} is a ${context.nextRelease.type} release`)
}

module.exports = { verifyRelease, refuseMajor }
