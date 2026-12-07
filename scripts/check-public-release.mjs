import assert from 'node:assert/strict'

const base = new URL(process.argv[2] ?? 'https://retivox.vercel.app')
const publicRoutes = new Map([
  ['/', 'Run your business smarter'],
  ['/pricing', 'Pricing'],
  ['/downloads', 'Downloads'],
  ['/support', 'Support'],
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['/account-deletion', 'Start a request'],
])

for (const [path, expectedText] of publicRoutes) {
  const response = await fetch(new URL(path, base), { redirect: 'manual' })
  assert.equal(response.status, 200, path)
  const html = await response.text()
  assert.ok(html.includes(expectedText), `${path} is missing ${expectedText}`)
  assert.ok(html.includes('href="/pricing"'), `${path} is missing public navigation`)
  console.log(`PASS ${path}`)
}

const entry = await fetch(new URL('/app', base), { redirect: 'manual' })
if ([302, 303, 307, 308].includes(entry.status)) {
  assert.equal(new URL(entry.headers.get('location'), base).pathname, '/login')
} else {
  assert.equal(entry.status, 200, '/app')
  assert.match(await entry.text(), /<meta[^>]+http-equiv="refresh"[^>]+content="\d+;url=\/login"/)
}
const login = await fetch(new URL('/login', base), { redirect: 'manual' })
assert.equal(login.status, 200, '/login')
assert.ok(!(await login.text()).includes('href="/pricing"'), '/login should omit public navigation')
const manifest = await fetch(new URL('/manifest.webmanifest', base))
assert.equal(manifest.status, 200, 'PWA manifest')
assert.equal((await manifest.json()).start_url, '/login')
console.log('PASS /app, /login and PWA start URL')
