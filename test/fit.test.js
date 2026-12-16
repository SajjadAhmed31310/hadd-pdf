import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PDFDocument, PDFName, degrees} from 'pdf-lib'
import {limitBytes, verify, packRanges, openPdf, copyRange, splitPdf, partName, manifest} from '../src/fit.js'

const bytes=n=>new Uint8Array(n)
async function build(count=4,edit=()=>{}) {
  const doc=await PDFDocument.create({updateMetadata:false})
  for(let i=0;i<count;i++){
    const page=doc.addPage([500+i,720])
    page.setRotation(degrees((i%4)*90))
    page.drawText('Page '+(i+1),{x:50,y:450})
  }
  await edit(doc)
  return doc.save({addDefaultPage:false})
}

test('decimal and binary units are explicit and floor fractional bytes',()=>{
  assert.equal(limitBytes(2),2000000)
  assert.equal(limitBytes(' 2 ','MiB'),2097152)
  assert.equal(limitBytes('1.2','KiB'),1228)
  assert.equal(limitBytes('0.001','KB'),1)
  assert.equal(limitBytes('0.000001','MB'),1)
  assert.equal(limitBytes('2.000001'),2000001)
  assert.equal(limitBytes(49,'B'),49)
})
test('invalid limits never turn into unlimited mode',()=>{
  for(const x of [0,-1,Infinity,NaN,'0.0000001','0.1.1','2e5','',1e20,null]){
    assert.throws(()=>limitBytes(x),{code:'LIMIT'})
  }
  assert.throws(()=>limitBytes(2,'GB'),{code:'LIMIT'})
})
test('malformed, empty and non-PDF files are rejected',async()=>{
  for(const data of [bytes(10),null,new TextEncoder().encode('%PDF-1.7\n')]){
    await assert.rejects(openPdf(data),{code:'INVALID'})
  }
  await assert.rejects(openPdf(await build(0)),{code:'EMPTY'})
})
test('rejects forms and field widgets before any transformation',async()=>{
  const data=await build(1,d=>d.getForm().createTextField('field').addToPage(d.getPage(0)))
  await assert.rejects(splitPdf(data,10**6),{code:'INTERACTIVE'})
})
test('rejects attachments, layers and document actions',async()=>{
  await assert.rejects(openPdf(await build(1,d=>d.attach(bytes(8),'demo.txt'))),{code:'INTERACTIVE'})
  for(const key of ['OCProperties','OpenAction','Perms','AA','AF']){
    const input=await build(1,d=>d.catalog.set(PDFName.of(key),d.context.obj({})))
    await assert.rejects(openPdf(input),{code:'INTERACTIVE'})
  }
})
test('an annotation on a later page stops the entire job',async()=>{
  const input=await build(3,d=>d.getPage(2).node.set(PDFName.of('Annots'),d.context.obj([{}])))
  await assert.rejects(openPdf(input),{code:'INTERACTIVE',detail:'p. 3'})
})
test('no rewriting for originals exactly at the limit',async()=>{
  const input=await build()
  const [part]=await splitPdf(input,input.length)
  assert.equal(part.original,true)
  assert.equal(part.bytes,input)
  assert.deepEqual(manifest([part],input.length).files,[{name:'pages-001-004.pdf',first:1,last:4,bytes:input.length,original:true,raster:false}])
  assert.equal(partName({first:997,last:1000}),'pages-997-1000.pdf')
})
test('checks caps even in passthrough mode',async()=>{
  const data=await build()
  for(const cap of [0,-1,Infinity,NaN,2.8,undefined]){
    await assert.rejects(splitPdf(data,cap),{code:'LIMIT'})
  }
})
test('copies page ranges with the same order, geometry, rotation and contents',async()=>{
  const input=await build(9)
  const doc=await openPdf(input)
  const single=[]
  for(let i=0;i<9;i++)single.push((await copyRange(doc,i,i+1)).length)
  const limit=Math.max(...single)+20
  const output=await splitPdf(input,limit)
  assert.ok(output.length>1)
  let index=0
  for(const part of output) {
    assert.ok(part.bytes.length<=limit)
    const chunk=await openPdf(part.bytes)
    assert.equal(chunk.getPageCount(),part.last-part.first+1)
    for(const page of chunk.getPages()){
      assert.equal(page.getWidth(),500+index)
      assert.equal(page.getRotation().angle,index%4*90)
      assert.ok(page.node.Contents())
      index++
    }
  }
  assert.equal(index,9)
  await assert.rejects(copyRange(doc,-1,2),{code:'RANGE'})
  await assert.rejects(copyRange(doc,2,10),{code:'RANGE'})
})
test('finds the size of a single oversized page without skipping it',async()=>{
  const weights=[10,20,51,10]
  await assert.rejects(packRanges(4,50,(a,b)=>bytes(weights.slice(a,b).reduce((x,y)=>x+y))),
    {code:'PAGE_TOO_BIG',detail:{page:3,bytes:51}})
})
test('cancellation checked before and after expensive work',async()=>{
  const controller=new AbortController()
  const options={signal:controller.signal}
  await assert.rejects(packRanges(10,500,()=>{controller.abort();return bytes(1)},options),{code:'CANCELLED'})
  await assert.rejects(splitPdf(bytes(4),100,options),{code:'CANCELLED'})
  const two=new AbortController()
  await assert.rejects(splitPdf(await build(),100,{signal:two.signal,yieldControl:()=>two.abort()}),{code:'CANCELLED'})
})
test('growing ranges agree with a linear greedy scan on varied monotone workloads',async()=>{
  let seed=21
  const next=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)%101)+1
  for(let run=0;run<150;run++) {
    const values=Array.from({length:next()},next)
    const cap=101+next()*4
    const result=await packRanges(values.length,cap,(a,b)=>bytes(values.slice(a,b).reduce((x,y)=>x+y,0)))
    let page=0
    for(const part of result) {
      assert.equal(part.first,page+1)
      let size=0
      while(page<values.length && size+values[page]<=cap)size+=values[page++]
      assert.equal(part.last,page)
      assert.equal(part.bytes.length,size)
    }
    assert.equal(page,values.length)
  }
})
test('a long document that fits does not serialize every prefix',async()=>{
  let calls=0
  const result=await packRanges(10000,10000,(a,b)=>{calls++;return bytes(b-a)})
  assert.equal(result.length,1)
  assert.ok(calls<=16)
})
test('incomplete, empty, overlapping and over-budget output are refused',async()=>{
  for(const p of [[],[{first:1,last:1,bytes:bytes(25)}],[{first:1,last:2,bytes:bytes(26)}],
    [{first:1,last:2,bytes:bytes(0)}],[{first:2,last:2,bytes:bytes(20)}],
    [{first:1,last:1,bytes:bytes(25)},{first:1,last:2,bytes:bytes(10)}]]){
    assert.throws(()=>verify(p,2,25),{code:'VERIFY'})
  }
  await assert.rejects(packRanges(0,10,()=>bytes(2)),{code:'EMPTY'})
  await assert.rejects(packRanges(1,10,()=>bytes(0)),{code:'VERIFY'})
})
