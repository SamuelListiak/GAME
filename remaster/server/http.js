import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../../', import.meta.url))
const libs = {
  '/three.core.js': 'three/build/three.core.js',
  '/three.js': 'three/build/three.module.js',
  '/rapier.js': '@dimforge/rapier3d-compat/dist/rapier.mjs',
  '/addons/loaders/GLTFLoader.js': 'three/examples/jsm/loaders/GLTFLoader.js',
  '/addons/utils/BufferGeometryUtils.js': 'three/examples/jsm/utils/BufferGeometryUtils.js',
}
const mime = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  woff2: 'font/woff2',
  glb: 'model/gltf-binary',
  svg: 'image/svg+xml',
}
export const http = createServer(async (req, res) => {
  let path = req.url.split('?')[0]
  if (path === '/') path = '/client/index.html'
  const font = path.match(/^\/(barlow(?:-condensed)?)-(latin(?:-ext)?)-(500|600|700|800)-normal.woff2$/)
  let file = font
    ? 'node_modules/@fontsource/' + font[1] + '/files' + path
    : Object.hasOwn(libs, path)
      ? 'node_modules/' + libs[path]
      : /^\/(client|shared)\/(models\/)?[a-zA-Z0-9_-]+\.(js|css|html|glb|svg)$/.test(path)
        ? 'remaster' + path
        : null
  try {
    if (!file) throw Error()
    const bytes = await readFile(root + file)
    const importMap =
      path.endsWith('.html') &&
      bytes.toString().match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1]
    const allowMap = importMap
      ? " 'sha256-" + createHash('sha256').update(importMap).digest('base64') + "'"
      : ''
    res.writeHead(200, {
      'Content-Type': mime[path.split('.').pop()],
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'" +
        allowMap +
        "; object-src 'none'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'",
    })
    res.end(bytes)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
export function listen() {
  const host = process.env.HOST || '127.0.0.1'
  if (
    !['localhost', '127.0.0.1', '::1'].includes(host) &&
    !process.env.RIDGE_ORIGIN?.startsWith('https://')
  )
    throw Error('Use an HTTPS proxy and configure RIDGE_ORIGIN for multiplayer outside localhost.')
  http.listen(Number(process.env.PORT ?? 3080), host, () =>
    console.log('http://' + host + ':' + http.address().port)
  )
}
