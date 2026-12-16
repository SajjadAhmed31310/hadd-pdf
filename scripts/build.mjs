import {build} from 'esbuild'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
const read = name => readFile(name, 'utf8')
const bundle = await build({
  entryPoints: ['web/app.js'], bundle: true, write: false, format: 'esm',
  minify: true, legalComments: 'inline', charset:'utf8', target: 'es2022',
  metafile:true, platform:'browser'
})
const packages = new Set(Object.keys(bundle.metafile.inputs)
  .map(name => name.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean))
const licenses = [await read('LICENSE')]
for (const dep of [...packages].sort()) {
  let found
  for (const file of ['LICENSE','LICENSE.md','LICENSE.txt','LICENSE-MIT','LICENSE-MIT.txt']) {
    try {found = await read('node_modules/' + dep + '/' + file);break} catch {}
  }
  if (!found) throw Error('License file not found for ' + dep)
  licenses.push(dep+'\n'+found)
}
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const css = await read('web/style.css')
const page = (await read('web/index.html'))
  .replace('/*CSS*/',()=>css)
  .replace('<!--LICENSES-->',()=>escape(licenses.join('\n\n')))
  .replace('/*SCRIPT*/',()=>bundle.outputFiles[0].text)
if (!page.includes('<script type="module">') || page.split('</script>').length !== 2) throw Error('Invalid script bundle')
await mkdir('_site',{recursive:true})
await writeFile('_site/index.html',page)
console.log('Offline build:', Buffer.byteLength(page), 'bytes, libraries:', ...packages)
