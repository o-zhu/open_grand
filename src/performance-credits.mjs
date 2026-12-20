const performances = new Map([
  ['debussy', ['Maria João Pires', 'Debussy · Clair de lune, live at Jardin Musical', 'Ch2mrPm1JnM']],
  ['chopin', ['Seong-Jin Cho', 'Chopin · Prelude in E minor, Op. 28 No. 4', 'R-ESEyc9-pI']],
  ['zimerman', ['Krystian Zimerman', 'Chopin · Sonata No. 2 in B-flat minor, Op. 35', '8G0g5TbkyE0']],
  ['bach', ['Víkingur Ólafsson', 'Bach · Prelude & Fugue in C minor, BWV 847, live at Harpa, Reykjavík', 'CGVL5j6BEKs']],
  ['mendelssohn', ['Yuja Wang', 'Mendelssohn · Song Without Words in F-sharp minor, Op. 67 No. 2', 'mGaruN5VZPA']],
  ['nutcracker', ['Yeol Eum Son', 'Tchaikovsky · The Nutcracker Suite, arranged by Mikhail Pletnev', 'TCXFbH2rDtI']],
  ['smile', ['Riyandi Kusuma', 'Lady Gaga & Bruno Mars · Die With A Smile, arranged by Riyandi Kusuma', 'IGhWoBfQWmQ']]
])

export const performer = id=>performances.get(id)?.[0]
const bindings = new WeakMap()
const card = document.createElement('aside')
card.className = 'performance-credit'
card.id = 'performance-credit'
card.innerHTML = '<small>Reference performance</small><strong></strong><span></span><a target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>'
const link = card.querySelector('a')
let anchor, timer

function close(){
  clearTimeout(timer)
  anchor?.removeAttribute('aria-describedby')
  anchor = null
  card.remove()
}

function position(){
  if(!anchor) return
  const row = anchor.getBoundingClientRect()
  const menu = anchor.closest('#pieces')?.getBoundingClientRect()
  const footer = document.querySelector('footer').getBoundingClientRect()
  if(!row.width || (menu && (row.bottom <= menu.top || row.top >= menu.bottom))) return close()
  const width = card.offsetWidth
  const beside = menu && menu.right + width + 18 <= innerWidth
  const bottom = (beside ? Math.min(footer.top, menu.bottom) : menu?.top ?? footer.top) - 8
  card.style.maxHeight = Math.max(52, bottom - 8) + 'px'
  const left = beside ? menu.right + 10 : Math.min(row.left, innerWidth - width - 8)
  const top = Math.min(row.top + (row.height - card.offsetHeight)/2, bottom - card.offsetHeight)
  card.style.left = Math.max(8,left) + 'px'
  card.style.top = Math.max(8,top) + 'px'
}

function show(button, [artist, work, video]){
  close()
  if(!button.isConnected || button.getAttribute('aria-expanded') === 'true') return
  anchor = button
  card.querySelector('strong').textContent = artist
  card.querySelector('span').textContent = work
  link.href = 'https://www.youtube.com/watch?v=' + video
  link.setAttribute('aria-label', 'Watch ' + artist + ' on YouTube')
  button.setAttribute('aria-describedby',card.id)
  // Keep the link next in tab order and inside the playlist's dismissal boundary.
  button.after(card)
  position()
}

function leave(){
  clearTimeout(timer)
  timer = setTimeout(()=>{
    if(!card.matches(':hover,:focus-within') && !anchor?.matches(':hover,:focus-visible')) close()
  }, 320)
}
card.onpointerenter = ()=>clearTimeout(timer)
card.onpointerleave = card.onfocusout = leave
document.addEventListener('keydown', e=>{
  if(anchor && e.key === 'Escape'){
    if(card.contains(document.activeElement)) anchor.focus({preventScroll:true})
    close()
  }
})
window.addEventListener('resize',position)
document.addEventListener('scroll',position,true)

export function attachCredit(button, id){
  bindings.get(button)?.abort()
  if(anchor === button) close()
  const credit = performances.get(id)
  if(!credit) return
  const controller = new AbortController()
  bindings.set(button,controller)
  const on = (name,fn)=>button.addEventListener(name,fn,{signal:controller.signal})
  on('pointerenter',e=>{
    if(e.pointerType === 'touch') return
    clearTimeout(timer)
    // Allow the pointer to cross intervening rows on narrow screens.
    if(anchor && anchor !== button) timer = setTimeout(()=>show(button,credit),220)
    else show(button,credit)
  })
  on('focus',()=>show(button,credit))
  on('pointerleave',leave)
  on('blur',leave)
  on('click',close)
}
