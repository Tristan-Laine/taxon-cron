#!/usr/bin/env node
// Replaces one game's nightly rebuild hook by its Cloudflare Deploy Hook. Asks for
// the game and the address, updates deploy-hooks.local.json, runs check-secrets,
// then sends the whole secret to GitHub. The address is a credential: it is read
// from the keyboard, so it stays out of the chat and of every log.
//
//   poser-hook.bat   (or: node scripts/set-deploy-hook.mjs)

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const file = join(root, 'deploy-hooks.local.json')
const ids = JSON.parse(readFileSync(join(root, 'sites.json'), 'utf8')).map((s) => s.id)

// The two answers in either order: an address pasted at the first question is
// taken as the address, and the game is asked next. Never echoed back.
const rl = createInterface({ input: process.stdin, output: process.stdout })
let id = ''
let url = ''
const first = (await rl.question(`Tape le nom du jeu (${ids.join(', ')}), puis Entree : `)).trim()
if (/^https?:\/\//i.test(first)) url = first
else id = first.toLowerCase()
if (!id) id = (await rl.question(`Tape le nom du jeu (${ids.join(', ')}), puis Entree : `)).trim().toLowerCase()
if (!ids.includes(id)) {
  console.error(`Ce jeu n'est pas dans sites.json : rien n'a change.`)
  process.exit(1)
}
if (!url) url = (await rl.question('Colle l\'adresse du Deploy Hook (clic droit dans cette fenetre), puis Entree : ')).trim()
rl.close()

let parsed
try {
  parsed = new URL(url)
} catch {
  parsed = null
}
if (!parsed || parsed.protocol !== 'https:' || parsed.hostname !== 'api.cloudflare.com' || !parsed.pathname.includes('/deploy_hooks/')) {
  console.error("Ce n'est pas une adresse de Deploy Hook Cloudflare : rien n'a change.")
  process.exit(1)
}

const hooks = JSON.parse(readFileSync(file, 'utf8'))
const before = hooks[id]
// The old Vercel hook is the way back if the switch is undone: its address cannot
// be read again from GitHub, so a copy stays here (*.local.json, never committed).
const oldFile = join(root, 'deploy-hooks-avant.local.json')
const old = existsSync(oldFile) ? JSON.parse(readFileSync(oldFile, 'utf8')) : {}
if (before && !old[id]) {
  old[id] = before
  writeFileSync(oldFile, `${JSON.stringify(old, null, 2)}\n`)
}
hooks[id] = url
writeFileSync(file, `${JSON.stringify(hooks, null, 2)}\n`)

const check = spawnSync(process.execPath, [join(root, 'scripts', 'check-secrets.mjs')], { stdio: 'inherit' })
if (check.status !== 0) {
  hooks[id] = before
  writeFileSync(file, `${JSON.stringify(hooks, null, 2)}\n`)
  console.error('Le controle a echoue : ancien lien remis, rien n\'a ete envoye.')
  process.exit(1)
}

const send = spawnSync('gh', ['secret', 'set', 'DEPLOY_HOOKS', '--repo', 'Tristan-Laine/taxon-cron'], {
  input: readFileSync(file, 'utf8'),
  stdio: ['pipe', 'inherit', 'inherit'],
  shell: process.platform === 'win32',
})
if (send.status !== 0) {
  console.error('GitHub a refuse : le lien est dans le fichier local, mais pas envoye. Dis-le a Claude.')
  process.exit(1)
}
console.log(`\nC'est fait : ${id} se reconstruit la nuit par Cloudflare. Tu peux dire a Claude que c'est bon.`)
