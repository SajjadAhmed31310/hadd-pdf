#!/usr/bin/env node
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {splitPdf, limitBytes, partName, manifest} from './fit.js'

const [file,limit,dir,...rest]=process.argv.slice(2)
const usage='node src/cli.js input.pdf 2MB [new-output-folder]  (B, KB, MB, KiB, MiB)'
try {
  if(file==='--help'){console.log(usage);process.exit(0)}
  const match=limit?.match(/^(\d+(?:\.\d+)?)(KiB|MiB|KB|MB|B)$/)
  if (!file || !match || rest.length)throw Error(usage)
  const cap=limitBytes(match[1],match[2])
  const parts=await splitPdf(new Uint8Array(await readFile(file)),cap)
  const json=JSON.stringify(manifest(parts,cap),null,2)+'\n'
  if(dir){
    await mkdir(dir)
    for(const part of parts)await writeFile(join(dir,partName(part)),part.bytes,{flag:'wx'})
    await writeFile(join(dir,'manifest.json'),json,{flag:'wx'})
  }
  process.stdout.write(json)
} catch(e) {
  console.error(e.code==='PAGE_TOO_BIG'?
    'Page '+e.detail.page+' alone needs '+e.detail.bytes+' bytes. Try the scan mode in the browser.':e.message)
  process.exitCode=2
}
