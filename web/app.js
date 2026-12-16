import {$,tr,setup,picker,announce,save,node} from './ui.js'
import {openPdf,splitPdf,partName,manifest,limitBytes,FitError,check} from '../src/fit.js'
import {compress,demo,preview} from './render.js'
import {zipSync,strToU8} from 'fflate'

let data, total=0, current=1, parts=[], busy=false, job, version=0
let filename=''
const units=n=>n.toLocaleString('en-US')+' B'
const cap=()=>limitBytes($('limit').value,$('unit').value)
const scan=()=>$('scan').checked
const messages={
  INTERACTIVE:['Forms, annotations, layers or attachments detected. Use a plain scan.','الملف يتضمن نموذجاً أو تعليقات أو طبقات أو مرفقات. استخدم نسخة ممسوحة عادية.'],
  LOCKED:['Encrypted PDFs are not supported.','الملفات المشفّرة غير مدعومة.'],
  INVALID:['Unable to open this PDF.','تعذّر فتح ملف PDF.'],
  EMPTY:['No pages found.','الملف بلا صفحات.'],
  LIMIT:['Enter a positive limit (up to six decimal places).','أدخل حداً موجباً حتى ست خانات عشرية.'],
  PAGES:['Scan mode supports up to 60 pages. Split this document first.','وضع الضغط يدعم 60 صفحة. قسّم المستند أولاً.'],
  MEMORY:['Memory budget reached. Try fewer pages.','بلغنا حد الذاكرة. جرّب صفحات أقل.'],
  CANCELLED:['Cancelled. Your original is unchanged.','أُلغيت العملية. الملف الأصلي لم يتغير.'],
  SIZE:['Choose one PDF up to 50 MB.','اختر ملف PDF واحداً حتى 50 ميغابايت.']
}
function fail(error){
  if(error.code==='PAGE_TOO_BIG'){
    const {page,bytes}=error.detail
    return announce(tr('Page '+page+' alone needs '+units(bytes)+'. Try scan compression or a larger limit.',
      'الصفحة '+page+' وحدها تتطلب '+units(bytes)+'. جرّب ضغط النسخ الممسوحة أو ارفع الحد.'))
  }
  if(error.code==='SCAN_TOO_BIG')return announce(tr('The smallest tested result is '+units(error.detail)+'. Split the PDF or raise the limit.',
    'أصغر نسخة اختبرناها حجمها '+units(error.detail)+'. قسّم الملف أو ارفع الحد.'))
  announce(messages[error.code]?tr(...messages[error.code]):tr('Processing failed. ','تعذّرت المعالجة. ')+error.message)
}
function state(){
  let valid=true,limit
  try{limit=cap();$('bytes').textContent=units(limit)}
  catch(e){valid=false;$('bytes').textContent=tr(...messages.LIMIT)}
  $('scanOpts').hidden=!scan()
  for(const id of ['limit','unit','scan','split','gray','confirm','demo','pick','file','language'])$(id).disabled=busy
  $('run').disabled=busy||!valid||!data||(scan()&&!$('confirm').checked&&data.length>limit)
  $('cancel').hidden=!job
  $('run').hidden=Boolean(job)
  $('prev').disabled=busy||current===1
  $('next').disabled=busy||current>=total
  $('pageLabel').textContent=total?current+' / '+total:'–'
  $('filename').textContent=filename||tr('Drop one PDF here','اسحب ملف PDF هنا')
  $('sourceInfo').textContent=data?total+' '+tr('pages','صفحات')+' · '+units(data.length):tr('Up to 50 MB','حتى 50 ميغابايت')
}
function report() {
  return JSON.stringify(manifest(parts,cap()),null,2)
}
function results(){
  $('parts').replaceChildren()
  $('downloads').hidden=!parts.length
  $('zip').hidden=parts.length<2
  $('progress').hidden=!job
  $('badge').textContent=parts.length?tr('Within limit','ضمن الحدّ'):data?tr('Ready','جاهز'):tr('Waiting','بانتظار ملف')
  $('status').textContent=!data?tr('Choose a PDF to get started.','اختر ملف PDF للبدء.'):
    !parts.length?tr('Set a size limit, then prepare the output.','حدّد الحجم ثم اضغط على تجهيز الملفات.'):
    parts[0].original?tr('Already within the limit. The original bytes are preserved.','الملف مناسب كما هو. حُفظت البيانات الأصلية.'):
    parts[0].raster?tr('Image-only PDF. Check every page before use.','النسخة صور فقط. راجع كل صفحة قبل الاستخدام.'):
    tr('Files in original page order. Upload separately only if permitted.','الملفات بترتيب الصفحات الأصلي. ارفعها منفصلة إذا كانت الجهة تقبل ذلك.')
  for(const part of parts){
    const el=node('section',undefined,'part'), details=node('div')
    const indices=part.first===part.last?part.first:part.first+'–'+part.last
    details.append(node('b',tr('Pages ','الصفحات ')+indices),node('small',units(part.bytes.length)+' / '+units(cap())))
    const track=node('div',undefined,'track'),bar=node('span')
    bar.style.width=(part.bytes.length*100/cap())+'%'
    track.append(bar);details.append(track)
    const show=node('button',tr('Preview','معاينة'))
    show.onclick=()=>{current=part.first;views()}
    const get=node('button',tr('Save PDF','تنزيل PDF'))
    get.onclick=()=>save(partName(part),part.bytes,'application/pdf')
    el.append(details,show,get)
    $('parts').append(el)
  }
}
async function views(){
  const request=++version
  state()
  const area=$('views')
  area.classList.remove('zoom')
  if(!data){area.replaceChildren(node('p',tr('Choose a file or try the example.','اختر ملفاً أو جرّب المثال.')));return}
  area.replaceChildren(node('p',tr('Rendering…','تجهيز المعاينة…')))
  const part=parts.find(p=>current>=p.first&&current<=p.last)
  const pairs=[[data,current,tr('Original','الأصل')]]
  if(part&&!part.original)pairs.push([part.bytes,current-part.first+1,tr('Output','الناتج')])
  const figures=[]
  try {
    for(const [input,page,caption] of pairs){
      const view=await preview(input,page)
      if(request!==version)return
      const figure=node('figure')
      view.tabIndex=0
      view.setAttribute('role','button')
      view.setAttribute('aria-label',caption+' · '+tr('Zoom','تكبير'))
      view.onclick=()=>area.classList.toggle('zoom')
      view.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();view.click()}}
      const title=node('figcaption',caption)
      const detail=part?.settings?.[page-1]
      if(input!==data && detail){
        const info=node('small',detail.widthPx+' × '+detail.heightPx+' px · JPEG '+Math.round(detail.quality*100)+'%','quality')
        info.dir='ltr'
        title.append(info)
      }
      figure.append(title,view)
      figures.push(figure)
    }
    area.replaceChildren(...figures)
  }catch(error){
    if(request!==version)return
    console.warn('Preview unavailable:',error.message)
    area.replaceChildren(node('p',tr('Preview unavailable. Check the document in a PDF viewer.','تعذرت المعاينة. راجع المستند في قارئ PDF.')))
  }
}
async function load(files){
  if(busy)return
  busy=true;version++;parts=[];total=0;current=1;data=null;filename=''
  $('confirm').checked=false
  state();results();announce()
  $('status').textContent=tr('Reading PDF…','قراءة الملف…')
  try {
    if(files && (files.length!==1 ||files[0].size>50000000))throw new FitError('SIZE')
    const bytes=files?new Uint8Array(await files[0].arrayBuffer()):await demo()
    total=(await openPdf(bytes)).getPageCount()
    data=bytes
    filename=files?files[0].name:'example.pdf'
    if(!files){$('limit').value='250';$('unit').value='KB';$('scan').checked=true;$('gray').checked=false}
  } catch(e){fail(e)}
  finally{busy=false;state();results();await views()}
}
function reset(){
  const hadResult=parts.length>0
  parts=[]
  if(data)announce()
  results();state()
  if(hadResult)views()
}
async function prepare(){
  if(busy||!data||$('run').disabled)return
  busy=true;job=new AbortController();parts=[];version++;announce()
  state();results();$('progress').value=0
  $('status').textContent=tr('Preparing…','جارٍ التجهيز…')
  const signal=job.signal
  function progress({page,total,level}){
    $('progress').value=100*(page-1+((level??0)+1)/9)/total
    $('status').textContent=tr('Checking page ','فحص الصفحة ')+page+' / '+total
  }
  try {
    const fn=scan()?compress:splitPdf
    const output=await fn(data,cap(),{signal,gray:$('gray').checked,progress,yieldControl:()=>new Promise(r=>setTimeout(r,0))})
    for(const piece of output) {
      await new Promise(r=>setTimeout(r,0))
      check(signal)
      if((await openPdf(piece.bytes)).getPageCount()!==piece.last-piece.first+1)throw new FitError('VERIFY')
    }
    check(signal)
    parts=output
  }catch(e){fail(e)}
  finally{busy=false;job=null;results();await views()}
}

setup(()=>{state();results();if(data)views()})
picker('file',load)
$('pick').onclick=()=>$('file').click()
$('demo').onclick=()=>load(null)
$('run').onclick=prepare
$('cancel').onclick=()=>job?.abort()
$('prev').onclick=()=>{current--;views()}
$('next').onclick=()=>{current++;views()}
$('report').onclick=()=>save('hadd-sizes.json',report(),'application/json')
$('zip').onclick=()=>{
  const files={'manifest.json':strToU8(report())}
  for(const part of parts)files[partName(part)]=part.bytes
  save('hadd-files.zip',zipSync(files,{level:0}),'application/zip')
}
for(const id of ['limit','unit','scan','split','gray','confirm'])$(id).oninput=reset
state()
results()
