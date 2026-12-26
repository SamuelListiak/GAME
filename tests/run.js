import { spawn } from 'node:child_process'
import { once } from 'node:events'
const env = { ...process.env, PORT: '5198' }
const server = spawn(process.execPath, ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('test server stopped')
    }),
  ])
  for (const command of process.argv.slice(2)) {
    const [file, ...args] = command.split(',')
    const test = spawn(process.execPath, ['tests/' + file + '.js', ...args], { env, stdio: 'inherit' })
    const [status] = await once(test, 'exit')
    if (status !== 0) {
      process.exitCode = 1
      break
    }
  }
} finally {
  server.kill()
}
