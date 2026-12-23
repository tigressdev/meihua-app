import { useId, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { BookOpen, Music, Map, Landmark, PanelLeft, ChevronDown, Palette, Feather, Soup, Lamp, Guitar, Castle, Flame, Cpu, Shirt, Mountain, ScrollText } from 'lucide-react'
import media from './media.json'
import './context.css'

type Locale='pt-BR'|'en'|'zh-CN'
const copy={
 'pt-BR':['Dicionário','Música','Minha jornada','Cultura','Alternar menu','Abrir ficha completa','Ilustração Meihua','Imagem redimensionada em WebP'],
 en:['Dictionary','Music','My journey','Culture','Toggle menu','Full entry','Meihua illustration','Resized WebP'],
 'zh-CN':['词典','音乐','我的旅程','文化','切换菜单','查看完整词条','梅花插图','已缩放的 WebP 图片']
} as const
export function Rail({locale,paths,active}:{locale:Locale;paths:[string,string,string,string];active?:number}){
 const [full,set]=useState(()=>{try{return localStorage.getItem('meihua.rail')==='full'}catch{return false}})
 return <nav className={'mh-rail'+(full?' full':'')}>
 {[BookOpen,Music,Map,Landmark].map((Icon,i)=>{
 const label=copy[locale][i]!
 return <NavLink key={i} to={paths[i]!} className={({isActive})=>(active===undefined?isActive:active===i)?'selected':''} title={label} aria-label={label}><Icon aria-hidden/><span>{label}</span></NavLink>})}
 <button type="button" title={copy[locale][4]} aria-label={copy[locale][4]} aria-expanded={full} onClick={()=>{set(!full);try{localStorage.setItem('meihua.rail',full?'compact':'full')}catch{/* private session */}}}><PanelLeft aria-hidden/></button>
 </nav>
}
const themes={history:Landmark,painting:Palette,poetry:Feather,food:Soup,festivals:Lamp,music:Guitar,architecture:Castle,myths:Flame,technology:Cpu,clothing:Shirt,geography:Mountain,script:ScrollText}
export function TopicCover({topic,src}:{topic:keyof typeof themes;src:string}){
 const Icon=themes[topic]??BookOpen
 return <span className="mh-cover"><img alt="" loading="lazy" src={src} onError={e=>{e.currentTarget.hidden=true}}/><Icon aria-hidden/></span>
}
export function Glossary({locale,items,initialOpen=null}:{locale:Locale;items:Array<{id:string;label:ReactNode;render:()=>ReactNode;to:string}>;initialOpen?:string|null}){
 const [open,set]=useState<string|null>(initialOpen)
 const prefix=useId()
 return <div className="mh-gloss">{items.filter((a,i)=>items.findIndex(x=>x.id===a.id)===i).map(x=>{
 const id=prefix+x.id,expanded=open===x.id
 return <div key={x.id}><button type="button" id={id+'-button'} aria-controls={id} aria-expanded={expanded} onClick={()=>set(expanded?null:x.id)}>{x.label}<ChevronDown aria-hidden/></button>
 <div id={id} role="region" aria-labelledby={id+'-button'} hidden={!expanded}>{expanded&&<>{x.render()}<Link to={x.to}>{copy[locale][5]}</Link></>}</div></div>
 })}</div>
}
export function Visual({id,locale,fallback}:{id:string;locale:Locale;fallback:string}){
 return <Picture key={id+fallback} id={id} locale={locale} fallback={fallback}/>
}
function Picture({id,locale,fallback}:{id:string;locale:Locale;fallback:string}){
 const [n,set]=useState(0)
 const m=media.find(x=>x.id===id)
 const list=[m?.localSrc,m?.imageUrl,fallback].filter((s):s is string=>!!s)
 const src=list[n]
 if(!src)return null
 const ref=m&&src!==fallback
 return <figure className="mh-photo"><img loading="lazy" src={src} alt={ref?m.caption[locale]:''} onError={()=>set(n+1)}/>
 <figcaption>{ref?<><a href={m.url} target="_blank" rel="noreferrer">{m.caption[locale]}</a> · {m.author} · <a href={m.licenseUrl}>{m.license}</a>{src===m.localSrc?' · '+copy[locale][7]:''}</>:copy[locale][6]}</figcaption></figure>
}
