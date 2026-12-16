import { PDFDocument } from 'pdf-lib'
import { FitError, check, verify, validateCap } from './fit.js'

// Ordered from text-friendly to compact. Never go below the last explicit floor.
export const levels = [
  [180,.91],[165,.86],[150,.81],[136,.77],[120,.72],
  [108,.65],[96,.60],[84,.56],[72,.50]
]

// Each page has a monotonic ladder of actual encodings. Allocate a common
// quality floor, then spend leftover bytes where the next upgrade costs least.
export function allocate(ladders,budget) {
  if(!ladders.length||ladders.some(a=>!a.length)) throw new FitError('EMPTY')
  const index=ladders.map(a=>a.length-1)
  let used=index.reduce((sum,k,i)=>sum+ladders[i][k].data.length,0)
  while(true) {
    let chosen=-1, cost=Infinity, worst=-1
    for(let i=0;i<index.length;i++) {
      const k=index[i],ladder=ladders[i]
      if(!k) continue
      const diff=ladder[k-1].data.length-ladder[k].data.length
      if(used+diff>budget)continue
      if(ladder[k].level>worst || (ladder[k].level===worst && diff<cost)){
        chosen=i;worst=ladder[k].level;cost=diff
      }
    }
    if(chosen===-1)break
    index[chosen]--
    used+=cost
  }
  return index.map((k,i)=>ladders[i][k])
}

export async function assemble(pages,signal) {
  const result=await PDFDocument.create({updateMetadata:false})
  for (const {data,width,height} of pages) {
    check(signal)
    const image=await result.embedJpg(data)
    const page=result.addPage([width,height])
    page.drawImage(image,{x:0,y:0,width,height})
  }
  return result.save({useObjectStreams:false,addDefaultPage:false})
}

export async function fitLadders(ladders,cap,{signal}={}) {
  validateCap(cap)
  let budget=cap
  for(let pass=0;pass<5;pass++) {
    check(signal)
    const pages=allocate(ladders,budget)
    const bytes=await assemble(pages,signal)
    check(signal)
    if(bytes.length<=cap) {
      return verify([{first:1,last:pages.length,bytes,raster:true,
        levels:pages.map(p=>p.level),settings:pages.map((p,i)=>({
          page:i+1,level:p.level+1,widthPx:p.widthPx,heightPx:p.heightPx,
          quality:levels[p.level][1],jpegBytes:p.data.length
        }))}],pages.length,cap)
    }
    const raw=pages.reduce((sum,p)=>sum+p.data.length,0)
    if(pages.every((p,i)=>p===ladders[i].at(-1)))throw new FitError('SCAN_TOO_BIG',bytes.length)
    budget=cap-(bytes.length-raw)-32*ladders.length
    if(pass===3)budget=0
  }
  throw new FitError('VERIFY')
}
