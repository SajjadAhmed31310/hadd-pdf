import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {allocate,assemble,fitLadders,levels} from '../src/quality.js'
import {openPdf} from '../src/fit.js'

function mock(...sizes){
  return sizes.map((length,level)=>({level,data:new Uint8Array(length)}))
}
function candidates(n){
  const canvas=createCanvas(600,900),ctx=canvas.getContext('2d')
  ctx.fillStyle=n%2?'#183758':'#572c3c'
  ctx.fillRect(0,0,600,900)
  for(let i=0;i<220;i++){
    ctx.fillStyle=i%2?'#b9ccd8':'#e7aa6e'
    ctx.fillRect(31,14+i*4,45+(i*n*29)%485,2)
  }
  return levels.map(([,quality],level)=>({
    width:300+n,height:450,level,
    data:new Uint8Array(canvas.toBuffer('image/jpeg',Math.round(quality*100)))
  })).filter((v,i,all)=>all.slice(0,i).every(p=>p.data.length>v.data.length))
}
test('spends bytes on the least expensive upgrade at the lowest grade',()=>{
  const plan=allocate([mock(90,50,20),mock(100,40,20)],70)
  assert.deepEqual(plan.map(x=>x.level),[2,1])
})
test('a larger budget prioritizes the least clear remaining page',()=>{
  const plan=allocate([mock(85,50,20),mock(45,40,20)],90)
  assert.deepEqual(plan.map(x=>x.level),[1,1])
})
test('even zero budget yields actual lowest settings for a measured size error',()=>{
  assert.deepEqual(allocate([mock(120,80,50),mock(70,20)],0).map(x=>x.level),[2,1])
  assert.throws(()=>allocate([[]],0),{code:'EMPTY'})
})
test('actual multiframe JPEG PDF fits the measured budget and reopens',async()=>{
  const ladders=[1,2,3].map(candidates)
  const full=await assemble(ladders.map(x=>x[0]))
  const low=await assemble(ladders.map(x=>x.at(-1)))
  assert.ok(full.length>low.length)
  const cap=Math.floor((full.length+low.length)/2)
  const [part]=await fitLadders(ladders,cap)
  assert.ok(part.bytes.length<=cap)
  assert.equal(part.raster,true)
  assert.equal(part.levels.length,3)
  const doc=await openPdf(part.bytes)
  assert.deepEqual(doc.getPages().map(p=>p.getWidth()),[301,302,303])
})
test('fits exactly at the smallest measured result or reports how many bytes it needs',async()=>{
  const ladders=[candidates(7)]
  const min=await assemble(ladders.map(x=>x.at(-1)))
  const [part]=await fitLadders(ladders,min.length)
  assert.equal(part.bytes.length,min.length)
  await assert.rejects(fitLadders(ladders,min.length-1),{code:'SCAN_TOO_BIG',detail:min.length})
})
test('fitting respects a cancelled job and validates its budget',async()=>{
  await assert.rejects(fitLadders([],1,{signal:AbortSignal.abort()}),{code:'CANCELLED'})
  await assert.rejects(fitLadders([],0),{code:'LIMIT'})
})
