// semantic-release, run by .github/workflows/release.yml from main.
//
// A breaking note is read only from a footer that starts its line with `BREAKING CHANGE:` or
// `BREAKING-CHANGE:`, in capitals, as the Conventional Commits spec has it. The parser's own
// pattern ignores case and needs no colon, so a body line that began "breaking change is the
// Node range" (#80's) was read as a breaking note and cut v1.0.0 on 15 Dec 2026, a major nobody
// had decided on. The same options go to the analyzer and to the notes, so the two agree.
//
// A major version is also refused unless the run was told to cut it (scripts/release/major-guard.cjs).
const parserOpts = {
  noteKeywords: ['BREAKING CHANGE', 'BREAKING-CHANGE'],
  notesPattern: (keywords) => new RegExp(`^(${keywords}):\\s+(.*)`)
}

module.exports = {
  branches: ['main'],
  plugins: [
    ['@semantic-release/commit-analyzer', { parserOpts }],
    './scripts/release/major-guard.cjs',
    ['@semantic-release/release-notes-generator', { parserOpts }],
    '@semantic-release/changelog',
    ['@semantic-release/npm', { npmPublish: false }],
    '@semantic-release/github',
    ['@semantic-release/git', {
      assets: ['package.json', 'CHANGELOG.md'],
      message: 'chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}'
    }]
  ]
}
