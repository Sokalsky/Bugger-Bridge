import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
const result = await build({
  entryPoints: ['online/solo.jsx'], bundle: true, write: false, minify: true, outdir: 'dist-online',
  loader: { '.woff2': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"' }
})
const asset = suffix => result.outputFiles.find(f => f.path.endsWith(suffix)).text
const html = (await readFile('online/index.html', 'utf8'))
  .replace('Play Online', 'Solo Preview')
  .replace('<script type="module" src="./main.jsx"></script>', () =>
    '<style>' + asset('.css') + '</style><script>' + asset('.js').replaceAll('</script', '<\\/script') + '</script>')
await writeFile('solo-preview.html', html)
