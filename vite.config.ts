import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, normalizePath, type Plugin, type ResolvedConfig } from 'vite'

function offlineShell(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'expo-offline-shell',
    apply: 'build',
    configResolved(value) { config = value },
    async closeBundle() {
      const outDir = resolve(config.root, config.build.outDir)
      const files = (await readdir(outDir, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
        .map((entry) => normalizePath(relative(outDir, join(entry.parentPath, entry.name))))
        .sort()
      const template = await readFile(resolve(config.root, config.publicDir, 'sw.js'), 'utf8')
      const revision = createHash('sha256').update(template)
      for (const file of files) revision.update(file).update(await readFile(join(outDir, file)))
      const worker = template
        .replace('__BUILD_REVISION__', revision.digest('hex').slice(0, 16))
        .replace("/* __PRECACHE__ */ ['./', './index.html']", JSON.stringify(['./', ...files.map((file) => './' + file)]))
      await writeFile(join(outDir, 'sw.js'), worker)
    },
  }
}

export default defineConfig({ base: './', plugins: [react(), tailwindcss(), offlineShell()] })
