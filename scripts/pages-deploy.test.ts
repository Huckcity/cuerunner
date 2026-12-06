// Both workflows that publish the site deploy it twice if GitHub's Pages service fails the first
// deployment. The soak went red on 26 Nov and 6 Dec for the publish alone (an artifact lookup, then
// "Deployment failed, try again later", the final status deploy-pages reports after GitHub's own
// retries), with every shard green, so a red night stopped meaning the engine. These hold the
// second attempt: only after a failed first, after a wait, and with the job still red if it fails.
// A re-run of the job could not stand in for it: the re-run uploads a second `github-pages`
// artifact and deploy-pages refuses a run holding two, so the artifact is named per attempt.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const root = path.join(__dirname, '..')
const read = (file: string): string => readFileSync(path.join(root, file), 'utf8')

/** The steps from the first deployment to the end of the job, as text. */
function deploySteps(workflow: string): string {
  const at = workflow.indexOf('      - name: Deploy to GitHub Pages\n')
  expect(at, 'no "Deploy to GitHub Pages" step').toBeGreaterThan(0)
  return workflow.slice(at)
}

describe.each(['.github/workflows/soak.yml', '.github/workflows/deploy-website.yml'])('%s', file => {
  const workflow = read(file)
  const steps = deploySteps(workflow)

  it('lets a failed first deployment through to a second', () => {
    expect(steps).toMatch(/- name: Deploy to GitHub Pages\n {8}id: deployment\n {8}continue-on-error: true\n {8}uses: actions\/deploy-pages@v\d+\n {8}with:\n {10}artifact_name: github-pages-\$\{\{ github\.run_attempt \}\}\n/)
  })

  it('waits, then deploys again only when the first failed, with nothing to excuse a second failure', () => {
    const wait = steps.indexOf('- name: Wait before deploying again')
    const again = steps.indexOf('- name: Deploy to GitHub Pages (second attempt)')
    expect(wait).toBeGreaterThan(0)
    expect(again).toBeGreaterThan(wait)
    expect(steps.slice(wait, again)).toContain("if: steps.deployment.outcome == 'failure'")
    expect(steps.slice(wait, again)).toMatch(/run: sleep \d+/)
    const second = steps.slice(again)
    expect(second).toMatch(/^- name: Deploy to GitHub Pages \(second attempt\)\n {8}id: deployment-again\n {8}if: steps\.deployment\.outcome == 'failure'\n {8}uses: actions\/deploy-pages@v\d+\n {8}with:\n {10}artifact_name: github-pages-\$\{\{ github\.run_attempt \}\}\n/)
    expect(second).not.toContain('continue-on-error')
  })

  it('uploads one artifact per run attempt, under the name both deployments read', () => {
    const uploads = workflow.match(/uses: actions\/upload-pages-artifact@v\d+\n {8}with:\n {10}name: (.+)\n/g) ?? []
    expect(uploads).toHaveLength(1)
    expect(uploads[0]).toContain('name: github-pages-${{ github.run_attempt }}')
    expect(workflow.match(/artifact_name: github-pages-\$\{\{ github\.run_attempt \}\}/g)).toHaveLength(2)
  })

  it('names the page whichever attempt deployed it', () => {
    expect(workflow).toContain('url: ${{ steps.deployment.outputs.page_url || steps.deployment-again.outputs.page_url }}')
  })
})
