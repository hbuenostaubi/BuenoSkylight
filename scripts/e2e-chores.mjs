// E2E: full chores + rewards loop through the real UI —
// add two children, create chores (one of them for several kids at once via the
// multi-select "Who" chips), check every chore off and back on the board across
// morning/anytime/evening — also while the browser reports offline — redeem a
// reward, and grant it as a parent.
import { _electron as electron } from 'playwright-core'
import { waitForBoot } from './e2e-lib.mjs'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const electronPath = require('electron')
const userData = mkdtempSync(join(tmpdir(), 'osl-chores-'))
mkdirSync('shots', { recursive: true })

const app = await electron.launch({
  executablePath: electronPath,
  args: ['out/main/index.js', '--windowed'],
  env: { ...process.env, OSL_USER_DATA: userData }
})

// main-process log, which on the Pi is the kiosk log file
let mainLog = ''
app.process().stdout.on('data', (d) => (mainLog += d))
app.process().stderr.on('data', (d) => (mainLog += d))

try {
  const page = await app.firstWindow()
  await waitForBoot(page)

  // 1. add a child
  await page.getByLabel('Settings').click()
  await page.getByRole('button', { name: 'Add family member', exact: true }).click()
  await page.getByPlaceholder('Name').fill('Emma')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Add family member', exact: true }).click()
  await page.getByPlaceholder('Name').fill('Liam')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  const sheet = () => page.locator('.animate-sheet-up')
  const dialog = () => page.locator('.animate-pop')
  const inv = (ch, p) => page.evaluate(([ch, p]) => window.osl.invoke(ch, p), [ch, p])

  // 2. create a chore worth 2 stars
  await sheet().getByRole('button', { name: 'Chores', exact: true }).click()
  await page.getByRole('button', { name: 'Add chore' }).click()
  await page.getByPlaceholder('e.g. Make your bed').fill('Make bed')
  await page.getByRole('button', { name: '+', exact: true }).click() // stars 1 -> 2
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  // 2b. one chore for several kids at once: "Everyone" selects all, chips toggle
  await page.getByRole('button', { name: 'Add chore' }).click()
  await page.getByPlaceholder('e.g. Make your bed').fill('Brush teeth')
  const chip = (name) => dialog().getByRole('button', { name, exact: true })
  if ((await chip('Emma').getAttribute('aria-pressed')) !== 'true') throw new Error('new chore should default to the first person')
  await chip('Everyone').click()
  if ((await chip('Liam').getAttribute('aria-pressed')) !== 'true') throw new Error('Everyone should select all')
  await chip('Everyone').click()
  if ((await dialog().getByRole('button', { name: 'Save', exact: true }).isDisabled()) !== true) {
    throw new Error('Save must be disabled with nobody selected')
  }
  await chip('Everyone').click()
  await dialog().getByRole('button', { name: 'Morning', exact: true }).click()
  await dialog().getByRole('button', { name: 'Save', exact: true }).click()
  // same title again for the evening, picking both kids chip by chip
  await page.getByRole('button', { name: 'Add chore' }).click()
  await page.getByPlaceholder('e.g. Make your bed').fill('Brush teeth')
  await chip('Liam').click()
  await dialog().getByRole('button', { name: 'Evening', exact: true }).click()
  await dialog().getByRole('button', { name: 'Save', exact: true }).click()
  // the multi-create runs one create per kid; wait for all of them to land
  let list = []
  for (let i = 0; i < 50 && list.length < 5; i++) {
    list = (await inv('chores:list')).data
    await page.waitForTimeout(100)
  }
  const people = (await inv('people:list')).data
  const nameOf = (id) => people.find((p) => p.id === id)?.name
  const summary = list.map((c) => `${nameOf(c.personId)}:${c.title}:${c.routine ?? 'any'}`).sort()
  const expected = [
    'Emma:Brush teeth:evening', 'Emma:Brush teeth:morning', 'Emma:Make bed:any',
    'Liam:Brush teeth:evening', 'Liam:Brush teeth:morning'
  ]
  if (JSON.stringify(summary) !== JSON.stringify(expected)) throw new Error(`chores after multi-create: ${summary}`)

  // 2c. editing keeps a single owner: tapping another kid moves the chore
  await sheet().getByRole('button', { name: /Brush teeth.*Liam.*evening/ }).click()
  if (await chip('Everyone').count()) throw new Error('Everyone chip must not appear when editing')
  await chip('Emma').click()
  if ((await chip('Liam').getAttribute('aria-pressed')) !== 'false') throw new Error('edit must stay single-select')
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click()

  // 3. create a reward costing 2 stars
  await page.getByRole('button', { name: 'Add reward' }).click()
  await page.getByPlaceholder('e.g. Movie night pick').fill('Ice cream')
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: '−', exact: true }).click() // 10 -> 2
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByLabel('Close').click()

  // 4. chores board: every chore in every routine group can be checked and
  // unchecked. Do it with the browser reporting offline (a Wi-Fi drop on the
  // Pi): the IPC-backed mutations must not pause waiting for the network.
  await page.getByRole('button', { name: 'Chores', exact: true }).click()
  await page.waitForSelector('text=Make bed', { timeout: 5000 })
  const cdp = await page.context().newCDPSession(page)
  const offline = (on) =>
    cdp.send('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  await cdp.send('Network.enable')
  await offline(true)
  if (await page.evaluate(() => navigator.onLine)) throw new Error('expected navigator.onLine=false')
  for (const [kid, n] of [['Emma', 3], ['Liam', 2]]) {
    const col = page.locator('div.w-80').filter({ hasText: kid })
    for (const group of ['Morning', 'Evening']) await col.getByText(group, { exact: true }).waitFor()
    if ((await col.locator('button').count()) !== n) throw new Error(`${kid} should have ${n} chores`)
    for (let i = 0; i < n; i++) {
      await col.locator('button').nth(i).click()
      await col.getByText(`${i + 1}/${n} done`).waitFor({ timeout: 5000 })
    }
    for (let i = 0; i < n; i++) {
      await col.locator('button').nth(i).click()
      await col.getByText(`${n - i - 1}/${n} done`).waitFor({ timeout: 5000 })
    }
  }
  await offline(false)
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'))
  if ((await inv('chores:getDay', { date: today })).data.some((c) => c.completed)) throw new Error('all chores should be unchecked')
  await page.getByRole('button', { name: /Make bed/ }).click()
  await page.waitForSelector('text=1/3 done', { timeout: 5000 })
  // renderer diagnostics (taps, connectivity changes) are forwarded to the main log
  for (const needle of ['renderer loaded', '[osl] browser offline', '[osl] browser online', '[osl] chore tap', '[osl] chore checked', '[osl] chore unchecked']) {
    const deadline = Date.now() + 3000
    while (!mainLog.includes(needle) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100))
    if (!mainLog.includes(needle)) throw new Error(`main log is missing "${needle}"`)
  }

  // 5. redeem the reward
  await page.getByRole('button', { name: '★ Rewards' }).click()
  await page.waitForSelector('text=★ 2', { timeout: 5000 })
  await page.getByRole('button', { name: 'Redeem', exact: true }).click()
  await page.waitForSelector('text=ask a parent', { timeout: 5000 })
  await page.screenshot({ path: 'shots/chores.png' })
  await page.keyboard.press('Escape').catch(() => {})
  await page.mouse.click(40, 300) // dismiss dialog via backdrop

  // 6. grant it in settings
  await page.getByLabel('Settings').click()
  await sheet().getByRole('button', { name: 'Chores', exact: true }).click()
  await page.waitForSelector('text=Waiting for approval', { timeout: 5000 })
  await page.getByRole('button', { name: 'Grant', exact: true }).click()
  await page.waitForSelector('text=Waiting for approval', { state: 'detached', timeout: 5000 })

  console.log('CHORES E2E PASS: multi-person create, every routine checked/unchecked (offline too), chore checked, stars awarded, reward redeemed and granted')
} finally {
  await app.close()
  rmSync(userData, { recursive: true, force: true })
}
