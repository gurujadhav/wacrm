// Prints a fresh VAPID key pair for Web Push (see .env.example).
//   npm run push:vapid-keys
// Uses only node:crypto — no dependencies. Run once per deployment and
// keep the private key secret. Changing the pair later makes every
// browser re-subscribe on its next visit; until then those browsers get
// no push.
import { generateKeyPairSync } from 'node:crypto'

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const pub = publicKey.export({ format: 'jwk' })
const priv = privateKey.export({ format: 'jwk' })
const raw = Buffer.concat([
  Buffer.from([0x04]),
  Buffer.from(pub.x, 'base64url'),
  Buffer.from(pub.y, 'base64url'),
])

console.log(`VAPID_PUBLIC_KEY=${raw.toString('base64url')}`)
console.log(`VAPID_PRIVATE_KEY=${priv.d}`)
console.log('VAPID_SUBJECT=mailto:you@example.com')
