import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Music, Map, Landmark, PanelLeft, Palette, Feather, Soup, Lamp, Guitar, Castle, Flame, Cpu, Shirt, Mountain, ScrollText } from 'lucide-react'
import { DocPicture } from '../components/DocPicture'
import { Icon } from '../components/Icon'
import type { UiLocale } from '../i18n/preferences'
import { usePhone } from '../state/usePhone'
import './context.css'

const copy={
 'pt-BR':['Dicionário','Música','Minha jornada','Cultura','Alternar menu','Abrir ficha completa'],
 en:['Dictionary','Music','My journey','Culture','Toggle menu','Full entry'],
 ru:['Словарь','Музыка','Моё путешествие','Культура','Переключить меню','Полная статья'],
 'zh-CN':['词典','音乐','我的旅程','文化','切换菜单','查看完整词条']
} as const
/** On a phone the third name is shorter, so that the bar keeps one line on the narrowest screens. */
const journey={'pt-BR':'Jornada',en:'Journey',ru:'Поездка','zh-CN':'我的旅程'} as const
const destinations={'pt-BR':'Menu',en:'Menu',ru:'Меню','zh-CN':'菜单'} as const
export function Rail({locale,paths,active}:{locale:UiLocale;paths:[string,string,string,string];active?:number}){
 const [full,set]=useState(()=>{try{return localStorage.getItem('meihua.rail')==='full'}catch{return false}})
 const phone=usePhone()
 return <nav className={'mh-rail'+(full?' full':'')+(phone?' mh-mobile-rail':'')} aria-label={destinations[locale]}>
 {(phone?(['book','music','map','temple'] as const):[BookOpen,Music,Map,Landmark]).map((Pic,i)=>{
 const label=copy[locale][i]!
 const seen=phone&&i===2?journey[locale]:label
 // Whoever speaks to the phone says what is written there: the name has to contain it. In Russian the short one is another word.
 const name=label.toLowerCase().includes(seen.toLowerCase())?label:seen
 return <Link key={i} to={paths[i]!} className={active===i?'selected':undefined} aria-current={active===i?'true':undefined} title={name} aria-label={name}>{typeof Pic==='string'?<Icon of={Pic} size={24}/>:<Pic aria-hidden/>}<span>{seen}</span></Link>})}
 <button type="button" title={copy[locale][4]} aria-label={copy[locale][4]} aria-expanded={full} onClick={()=>{set(!full);try{localStorage.setItem('meihua.rail',full?'compact':'full')}catch{/* private session */}}}><PanelLeft aria-hidden/></button>
 </nav>
}
const themes={history:Landmark,painting:Palette,poetry:Feather,food:Soup,festivals:Lamp,music:Guitar,architecture:Castle,myths:Flame,technology:Cpu,clothing:Shirt,geography:Mountain,script:ScrollText}
export function TopicCover({topic,src,fallback=''}:{topic:keyof typeof themes;src:string;fallback?:string}){
 const Icon=themes[topic]??BookOpen
 const [n,set]=useState(0)
 const now=[src,fallback].filter((x,i,a)=>!!x&&a.indexOf(x)===i)[n]
 return <span className="mh-cover">{now&&<img key={now} alt="" loading="lazy" decoding="async" src={now} onError={()=>set(n+1)}/>}<Icon aria-hidden/></span>
}
/** Documentary picture with Meihua's illustration as fallback; see components/DocPicture. */
export function Visual({id,fallback}:{id:string;fallback:string}){
 return <DocPicture key={id+fallback} id={id} fallback={fallback}/>
}
