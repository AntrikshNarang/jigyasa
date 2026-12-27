import { spawnSync } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Resolves a path that Git cannot commit: either ignored by this repository or outside it. */
export async function privatePath(path: string): Promise<string> {
  const root = await realpath(dirname(dirname(fileURLToPath(import.meta.url))))
  const real = await realpath(path)
  const fromRoot = relative(root, real)
  if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) return real
  const ignored = fromRoot !== '' && spawnSync('git', ['check-ignore', '-q', '--', fromRoot], { cwd: root }).status === 0
  if (!ignored) throw Error('Voice files must be in a folder that Git ignores, such as voice-clips')
  return real
}
