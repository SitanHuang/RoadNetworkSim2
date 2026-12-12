import type { Game } from '../city/game.ts'
import type { View } from './view.ts'

export type Save = {state:ReturnType<Game['save']>, camera:{x:number,y:number,zoom:number}}
export type Entry = {id:string,name:string,when:number,time:number}

export function pack(game:Game,view:View): Save {
  const {x,y,zoom}=view
  return {state:game.save(),camera:{x,y,zoom}}
}

function database() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('road-network-sim',1)
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('cities')
      req.result.createObjectStore('index')
    }
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}

export async function read(id:string):Promise<Save|undefined> {
  const db=await database()
  const req=db.transaction('cities').objectStore('cities').get(id)
  db.close()
  return new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}

export async function entries():Promise<Entry[]> {
  const db=await database()
  const req=db.transaction('index').objectStore('index').getAll()
  db.close()
  return new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result.sort((a,b)=>b.when-a.when))
    req.onerror=()=>reject(req.error)
  })
}

export async function store(id:string,save?:Save) {
  const db=await database()
  const tr=db.transaction(['cities','index'],'readwrite')
  if(save) {
    const {city,simulation}=save.state
    const entry:Entry={id,name:city.name,when:Date.now(),time:simulation.tick*.4}
    tr.objectStore('cities').put(save,id)
    tr.objectStore('index').put(entry,id)
  } else {
    tr.objectStore('cities').delete(id)
    tr.objectStore('index').delete(id)
  }
  db.close()
  return new Promise<void>((resolve,reject)=>{
    tr.oncomplete=()=>resolve()
    tr.onabort=()=>reject(tr.error)
  })
}

export function download(name:string,data:string,type:string) {
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(new Blob([data],{type}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
