import {getDocument} from 'pdfjs-dist/build/pdf.mjs'
import 'pdfjs-dist/build/pdf.worker.mjs'
import {PDFDocument} from 'pdf-lib'
import {levels,fitLadders} from '../src/quality.js'
import {check,FitError,openPdf,validateCap} from '../src/fit.js'

export async function pdfReader(data) {
  return getDocument({
    data:data.slice(),useWorkerFetch:false,useWasm:false,
    disableWorkerRendering:true,isEvalSupported:false,stopAtErrors:true,
    useSystemFonts:true,disableFontFace:false,verbosity:0
  }).promise
}

const canvas=(w,h)=>{
  const view=document.createElement('canvas')
  view.width=Math.max(1,Math.round(w))
  view.height=Math.max(1,Math.round(h))
  return view
}
export async function drawPage(page,scale) {
  const base=page.getViewport({scale:1})
  const normal=Math.min(scale,Math.sqrt(8500000/(base.width*base.height)),5000/Math.max(base.width,base.height))
  if(!Number.isFinite(normal)||normal<=0)throw new FitError('INVALID')
  const viewport=page.getViewport({scale:normal})
  const view=canvas(Math.ceil(viewport.width),Math.ceil(viewport.height))
  await page.render({canvas:view,canvasContext:view.getContext('2d',{alpha:false}),viewport,background:'#fff'}).promise
  return view
}

export async function preview(data,num) {
  const reader=await pdfReader(data)
  try {
    const page=await reader.getPage(num)
    const {width}=page.getViewport({scale:1})
    return await drawPage(page,960/width)
  } finally {await reader.loadingTask.destroy()}
}

async function jpeg(view,quality) {
  const blob=await new Promise(resolve=>view.toBlob(resolve,'image/jpeg',quality))
  if(!blob)throw Error('JPEG encoding failed')
  return new Uint8Array(await blob.arrayBuffer())
}

export async function compress(data,cap,{signal,gray,progress=()=>{}}={}) {
  validateCap(cap)
  check(signal)
  const doc=await openPdf(data)
  check(signal)
  const total=doc.getPageCount()
  if(data.length<=cap)return [{first:1,last:total,bytes:data,original:true}]
  if(total>60)throw new FitError('PAGES')
  const pdf=await pdfReader(data)
  const ladders=[]
  let memory=0
  try {
    if(pdf.numPages!==total)throw new FitError('INVALID')
    for(let n=1;n<=total;n++){
      check(signal)
      const page=await pdf.getPage(n)
      const base=page.getViewport({scale:1})
      const master=await drawPage(page,levels[0][0]/72)
      const ladder=[]
      for(const [level,[dpi,quality]] of levels.entries()) {
        check(signal)
        const scale=Math.min(dpi/72,master.width/base.width,master.height/base.height)
        const frame=canvas(base.width*scale,base.height*scale)
        const ctx=frame.getContext('2d',{alpha:false})
        ctx.imageSmoothingEnabled=true
        ctx.imageSmoothingQuality='high'
        if(gray && 'filter' in ctx)ctx.filter='grayscale(100%)'
        ctx.drawImage(master,0,0,frame.width,frame.height)
        if(gray && !('filter' in ctx)){
          const pix=ctx.getImageData(0,0,frame.width,frame.height)
          const p=pix.data
          for(let i=0;i<p.length;i+=4)p[i]=p[i+1]=p[i+2]=.2126*p[i]+.7152*p[i+1]+.0722*p[i+2]
          ctx.putImageData(pix,0,0)
        }
        const widthPx=frame.width,heightPx=frame.height
        const data=await jpeg(frame,quality)
        frame.width=1;frame.height=1
        if(!ladder.length||ladder.at(-1).data.length>data.length) {
          memory+=data.length
          if(memory>160000000)throw new FitError('MEMORY')
          ladder.push({level,data,width:base.width,height:base.height,widthPx,heightPx})
        }
        progress({page:n,total,level})
      }
      master.width=1;master.height=1
      page.cleanup()
      ladders.push(ladder)
    }
  } finally {await pdf.loadingTask.destroy()}
  return fitLadders(ladders,cap,{signal})
}

export async function demo() {
  const doc=await PDFDocument.create({updateMetadata:false})
  const view=canvas(1100,1480)
  const ctx=view.getContext('2d')
  const names=['Basra','Baghdad','Erbil']
  for(let n=0;n<3;n++) {
    ctx.fillStyle='#fffcf7';ctx.fillRect(0,0,1100,1480)
    ctx.fillStyle='#24353e';ctx.fillRect(0,0,1100,310)
    ctx.fillStyle='#ffca84';ctx.font='bold 32px sans-serif';ctx.fillText('FIELD NOTES    /    0'+(n+1),85,90)
    ctx.fillStyle='white';ctx.font='bold 86px sans-serif';ctx.fillText(names[n],85,218)
    ctx.font='bold 36px sans-serif';ctx.fillStyle='#223337'
    ctx.fillText('Sample page · '+(n+1)+' of 3',85,410)
    let seed=3789+n
    const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
    for(let j=0;j<15;j++) {
      ctx.font='28px sans-serif';ctx.fillStyle='#3e4c51';ctx.fillText('Item '+String(j+1).padStart(2,'0'),85,500+j*54)
      ctx.fillStyle='#d9e3e5';ctx.fillRect(260,478+j*54,710,26)
      ctx.fillStyle=n===0?'#b94727':n===1?'#187669':'#3f64ab'
      ctx.fillRect(260,478+j*54,120+random()*550,26)
    }
    ctx.font='24px sans-serif';ctx.fillStyle='#45484d';ctx.fillText('Illustrative data only.  Verify smaller text before uploading.',85,1395)
    const pix=ctx.getImageData(0,0,1100,1480)
    for(let i=0;i<pix.data.length;i+=4){
      const offset=(random()-.5)*18
      for(let j=i;j<i+3;j++)pix.data[j]+=offset
    }
    ctx.putImageData(pix,0,0)
    const image=await doc.embedJpg(await jpeg(view,.92))
    doc.addPage([550,740]).drawImage(image,{width:550,height:740,x:0,y:0})
  }
  return doc.save()
}
