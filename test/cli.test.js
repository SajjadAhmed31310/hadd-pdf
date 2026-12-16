import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {PDFDocument} from 'pdf-lib'

const cli=fileURLToPath(new URL('../src/cli.js',import.meta.url))
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'})
async function example(t) {
  const folder=await mkdtemp(join(tmpdir(),'hadd-'))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  const doc=await PDFDocument.create()
  doc.addPage([300,500]).drawText('Test')
  const input=join(folder,'مثال.pdf')
  await writeFile(input,await doc.save())
  return {folder,input,dir:join(folder,'copy')}
}
test('CLI dry run is machine-readable and creates no files',async t=>{
  const {folder,input}=await example(t)
  const out=run(input,'1.5MiB')
  assert.equal(out.status,0,out.stderr)
  assert.equal(JSON.parse(out.stdout).maxBytes,1572864)
  assert.deepEqual(await readdir(folder),['مثال.pdf'])
})
test('CLI writes a manifest and refuses to replace an existing folder',async t=>{
  const {input,dir}=await example(t)
  const out=run(input,'1MB',dir)
  assert.equal(out.status,0,out.stderr)
  assert.equal(await readFile(join(dir,'manifest.json'),'utf8'),out.stdout)
  assert.deepEqual(await readFile(join(dir,'pages-001-001.pdf')),await readFile(input))
  assert.equal(run(input,'1MB',dir).status,2)
})
test('CLI diagnoses impossible and invalid requests without output',async t=>{
  const {folder,input,dir}=await example(t)
  const out=run(input,'1B',dir)
  assert.equal(out.status,2)
  assert.match(out.stderr,/Page 1 alone needs/)
  assert.equal(run(input,'1M',dir).status,2)
  assert.equal(run('--help').status,0)
  assert.deepEqual(await readdir(folder),['مثال.pdf'])
})
