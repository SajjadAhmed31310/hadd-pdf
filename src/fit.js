import {PDFDocument,PDFName} from 'pdf-lib'

export class FitError extends Error {
  constructor(code,detail='') {
    super(code + (detail!==''?' · '+detail:''))
    this.code=code
    this.detail=detail
  }
}

export function limitBytes(value,unit='MB') {
  const scale = new Map([['MB',1e6],['KB',1000],['MiB',1048576],['KiB',1024],['B',1]]).get(unit)
  const str=String(value).trim()
  if(!scale || !/^\d+(?:\.\d{1,6})?$/.test(str))throw new FitError('LIMIT')
  const [whole,decimal='']=str.split('.')
  const amount=Number(whole)*scale + Math.floor(Number(decimal)*scale/10**decimal.length)
  if(!Number.isSafeInteger(amount)||amount<1)throw new FitError('LIMIT')
  return amount
}

export function check(signal) {
  if(signal?.aborted)throw new FitError('CANCELLED')
}

export async function openPdf(bytes) {
  if (!(bytes instanceof Uint8Array) || !new TextDecoder().decode(bytes.slice(0,1024)).includes('%PDF-')) {
    throw new FitError('INVALID')
  }
  try {
    const doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true})
    return checkDocument(doc)
  } catch (e) {
    if(e instanceof FitError)throw e
    throw new FitError(/encrypt|password/i.test(e.message)?'LOCKED':'INVALID')
  }
}

function checkDocument(doc) {
  if(doc.isEncrypted)throw new FitError('LOCKED')
  if(!doc.getPageCount())throw new FitError('EMPTY')
  // Only work on plain pages. Do not silently discard forms, signed content,
  // attachments or annotations during copying or rasterization.
  for (const key of ['AcroForm','Perms','Collection','AF','OpenAction','AA','OCProperties']) {
    if(doc.catalog.has(PDFName.of(key)))throw new FitError('INTERACTIVE',key)
  }
  const names=doc.catalog.lookup(PDFName.of('Names'))
  for (const key of ['EmbeddedFiles','JavaScript']) {
    if(names?.has?.(PDFName.of(key)))throw new FitError('INTERACTIVE',key)
  }
  for(const [i,page] of doc.getPages().entries()){
    if(page.node.Annots()?.size() || page.node.has(PDFName.of('AA')) || page.node.has(PDFName.of('AF'))) {
      throw new FitError('INTERACTIVE','p. '+(i+1))
    }
  }
  return doc
}

export async function copyRange(doc,first,end) {
  if(!Number.isInteger(first)||!Number.isInteger(end)||first<0||end<=first||end>doc.getPageCount())throw new FitError('RANGE')
  const dest=await PDFDocument.create({updateMetadata:false})
  const pageIds=Array.from({length:end-first},(_,i)=>first+i)
  for(const p of await dest.copyPages(doc,pageIds))dest.addPage(p)
  return dest.save({useObjectStreams:true,addDefaultPage:false})
}

export function validateCap(cap) {
  if(!Number.isSafeInteger(cap)||cap<1)throw new FitError('LIMIT')
}
export function verify(parts,pageCount,cap) {
  validateCap(cap)
  if(!Number.isSafeInteger(pageCount)||pageCount<1)throw new FitError('EMPTY')
  let next=1
  for(const part of parts) {
    if(part.first!==next || !Number.isSafeInteger(part.last) || part.last<part.first || !(part.bytes instanceof Uint8Array) || !part.bytes.length || part.bytes.length>cap) {
      throw new FitError('VERIFY')
    }
    next=part.last+1
  }
  if(next!==pageCount+1)throw new FitError('VERIFY')
  return parts
}

// A growing window finds a useful upper bound even for a very large document.
// Each proposed range is serialized. Shared images and fonts count only once.
export async function packRanges(total,cap,serialize,{signal,progress=()=>{}}={}) {
  validateCap(cap)
  if(!Number.isSafeInteger(total)||total<1)throw new FitError('EMPTY')
  const parts=[]
  let start=0
  while(start<total) {
    let best,low=start,high=total+1,end=start+1
    while(low+1<high) {
      check(signal)
      const bytes=await serialize(start,end)
      check(signal)
      if(!(bytes instanceof Uint8Array)||bytes.length===0)throw new FitError('VERIFY')
      if(bytes.length<=cap) {
        best={first:start+1,last:end,bytes}
        low=end
        if(end===total)break
      } else {
        high=end
        if(!best)throw new FitError('PAGE_TOO_BIG',{page:start+1,bytes:bytes.length})
      }
      end=high===total+1?Math.min(total,start+2*(low-start)):Math.floor((low+high)/2)
      progress({page:start+1,end:low,total,parts:parts.length})
    }
    if(!best)throw new FitError('VERIFY')
    parts.push(best)
    start=best.last
  }
  return verify(parts,total,cap)
}

export async function splitPdf(input,cap,opts={}) {
  validateCap(cap)
  check(opts.signal)
  const doc=await openPdf(input)
  check(opts.signal)
  const n=doc.getPageCount()
  if(input.length<=cap)return verify([{first:1,last:n,bytes:input,original:true}],n,cap)
  return packRanges(n,cap,async(a,b)=>{
    await opts.yieldControl?.()
    check(opts.signal)
    return copyRange(doc,a,b)
  },opts)
}

export function partName(part) {
  const pad=n=>String(n).padStart(3,'0')
  return 'pages-'+pad(part.first)+'-'+pad(part.last)+'.pdf'
}

export function manifest(parts,cap) {
  return {version:1,maxBytes:cap,files:parts.map(p=>({
    name:partName(p),first:p.first,last:p.last,bytes:p.bytes.length,
    original:Boolean(p.original),raster:Boolean(p.raster),
    ...(p.settings?{pages:p.settings}:{})
  }))}
}
