export const $ = id=>document.getElementById(id)
export const tr = (en,ar)=>document.documentElement.lang==='ar'?ar:en
export function localize() {
  const ar = location.hash==='#ar' || (location.hash!=='#en' && navigator.language.startsWith('ar'))
  document.documentElement.lang=ar?'ar':'en'
  document.documentElement.dir=ar?'rtl':'ltr'
  for(const el of document.querySelectorAll('[data-ar]')) {
    el.dataset.en ??= el.textContent
    el.textContent=ar?el.dataset.ar:el.dataset.en
  }
  $('language').textContent=ar?'English':'العربية'
  $('offline').hidden=location.protocol==='file:'
}
export function setup(onLanguage) {
  localize()
  $('language').onclick=()=>{
    location.hash=tr('ar','en')
    localize()
    onLanguage()
  }
}
export function node(tag,text,cls) {
  const el=document.createElement(tag)
  if(text!==undefined)el.textContent=text
  if(cls)el.className=cls
  return el
}
export function save(name,bytes,type='application/octet-stream') {
  const url=URL.createObjectURL(new Blob([bytes],{type}))
  const a=node('a')
  a.href=url
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export function announce(message='') {
  $('message').hidden=!message
  $('message').textContent=message
}
export function picker(id,open) {
  const input=$(id), zone=$('drop')
  input.onchange=()=>{const files=[...input.files];input.value='';if(files.length) open(files)}
  zone.ondragover=e=>{e.preventDefault();zone.classList.add('over')}
  zone.ondragleave=()=>zone.classList.remove('over')
  zone.ondrop=e=>{
    e.preventDefault()
    zone.classList.remove('over')
    if(e.dataTransfer.files.length)open([...e.dataTransfer.files])
  }
}
