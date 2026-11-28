import { effectiveItem, type Clearance, type PlacedItem, type RoomInput } from '../backend/index.ts'

type Vertex = [number, number, number]
const ink = '#102C24'
function shade(hex:string, factor:number) {
  return '#' + [1,3,5].map(start=>Math.round(parseInt(hex.slice(start,start+2),16)*factor).toString(16).padStart(2,'0')).join('')
}

/** Orthographic room view for the scrollable home card. All geometry stays in world coordinates. */
export function roomDrawing(room:RoomInput, layout:PlacedItem[], clearance?:Clearance, interactive=false, height=interactive?292:174) {
  const { widthMm:w, depthMm:d, heightMm:h }=room
  let yaw=Math.PI/4
  function render() {
    const s=Math.sin(yaw), c=Math.cos(yaw), diagonal=Math.hypot(w,d)
    const scale=Math.min(294/diagonal,275/(diagonal*.44+h*.84))
    const project=([x,y,z]:Vertex) => [
      160+((x-w/2)*c-(z-d/2)*s)*scale,
      154+((x-w/2)*s*.44+(z-d/2)*c*.44-(y-h/2)*.84)*scale,
    ].map(n=>Math.round(n*10)/10)
    const face=(paint:string,points:Vertex[],alpha=1)=>'<polygon fill="'+paint+'" opacity="'+alpha+'" points="'+points.map(v=>project(v).join(',')).join(' ')+'"/>'
    const line=(paint:string,a:Vertex,b:Vertex)=>'<line stroke="'+paint+'" stroke-width=".65" x1="'+project(a)[0]+'" y1="'+project(a)[1]+'" x2="'+project(b)[0]+'" y2="'+project(b)[1]+'"/>'
    const block=(x:number,z:number,a:number,b:number,bottom:number,top:number,paint:string)=>{
      const u=s>0?x+a:x,v=c>0?z+b:z
      return face(shade(paint,.82),[[u,bottom,z],[u,bottom,z+b],[u,top,z+b],[u,top,z]])+
        face(shade(paint,.65),[[x,bottom,v],[x+a,bottom,v],[x+a,top,v],[x,top,v]])+
        face(paint,[[x,top,z],[x+a,top,z],[x+a,top,z+b],[x,top,z+b]])
    }
    const walls=['north','east','south','west'] as const
    const behind=[c>=0,s<0,c<0,s>=0]
    const wall=(i:number)=>{
      const side=walls[i], alongX=i%2===0, span=alongX?w:d
      const pt=(u:number,y:number):Vertex=>[alongX?u:i===1?w:0,y,alongX?(i===2?d:0):u]
      const rect=(u:number,end:number,low:number,high:number,paint:string,opacity:number)=>
        face(paint,[pt(u,low),pt(end,low),pt(end,high),pt(u,high)],opacity)
      const alpha=behind[i]?1:.15
      let content=rect(0,span,0,h,shade(room.wallColor??'#EDDFC4',alongX?1:.83),alpha)
      if(room.window.wall===side){
        const start=room.window.offsetMm,end=start+room.window.widthMm,low=room.window.sillHeightMm,top=low+room.window.heightMm
        content+=rect(start,end,low,top,'#FAF4DD',alpha)+rect(start+18,end-18,low+18,top-18,'#B1D0C7',alpha)+
          rect((start+end)/2-8,(start+end)/2+8,low,top,'#FAF4DD',alpha)+rect(start,end,(low+top)/2-8,(low+top)/2+8,'#FAF4DD',alpha)
      }
      return content
    }
    let art=block(0,0,w,d,-100,0,'#DFC298')
    for(let z=200;z<d;z+=200)art+=line('#B99A75',[0,0,z],[w,0,z])
    walls.forEach((_,i)=>{if(behind[i])art+=wall(i)})
    const furniture=layout.map(slot=>{
      const item=effectiveItem(slot)!
      const q=slot.rotationDeg/90, a=q%2?item.depthMm:item.widthMm,b=q%2?item.widthMm:item.depthMm
      return {slot,item,a,b,depth:(slot.xMm+a/2)*s+(slot.zMm+b/2)*c}
    }).sort((a,b)=>a.depth-b.depth)
    let badge=''
    for(const {slot,item,a,b} of furniture){
      if(item.category!=='bed'||!clearance||!slot.accessSide)continue
      const gap=clearance.actualMm,side=slot.accessSide,u=slot.xMm+(side==='west'?-gap:side==='east'?a:0),v=slot.zMm+(side==='north'?-gap:side==='south'?b:0)
      const width=side==='east'||side==='west'?gap:a,depth=side==='north'||side==='south'?gap:b
      const paint=gap<clearance.minimumMm?'#F0BEAA':'#DCE9AF'
      art+=face(paint,[[u,2,v],[u+width,2,v],[u+width,2,v+depth],[u,2,v+depth]])
      const [x,y]=project([u+width/2,250,v+depth/2])
      badge='<rect x="'+(x-23)+'" y="'+(y-14)+'" width="46" height="20" rx="4" fill="'+paint+'"/><text x="'+x+'" y="'+y+'" text-anchor="middle" font-size="12" font-weight="bold" fill="'+ink+'">'+gap/10+' см</text>'
    }
    for(const {slot,item,a,b} of furniture){
      const q=slot.rotationDeg/90,cos=[1,0,-1,0][q],sin=[0,1,0,-1][q]
      const part=(x:number,z:number,width:number,depth:number,bottom:number,top:number,paint:string)=>{
        const cx=(x+width/2-.5)*item.widthMm,cz=(z+depth/2-.5)*item.depthMm
        const sw=q%2?depth*item.depthMm:width*item.widthMm,sd=q%2?width*item.widthMm:depth*item.depthMm
        return block(slot.xMm+a/2+cx*cos-cz*sin-sw/2,slot.zMm+b/2+cx*sin+cz*cos-sd/2,sw,sd,bottom,top,paint)
      }
      const height=item.heightMm
      if(item.category==='bed'){
        art+=part(0,0,1,.055,0,height,'#AE8C6D')+part(0,0,1,1,0,height*.33,'#A88662')+part(.014,.015,.972,.97,height*.33,height*.51,'#F7EFDD')+
          part(.012,.32,.976,.67,height*.51,height*.52,'#82A28D')
        for(const x of [.05,.52]) art+=part(x,.05,.43,.20,height*.51,height*.565,'#FFF7E4')
        for(const z of [.44,.59,.74,.89])art+=part(.02,z,.96,.009,height*.52,height*.521,'#A4BBA7')
      } else if(item.category==='tv'){
        art+=part(.23,.13,.54,.74,0,height*.035,'#333D42')+part(.47,.41,.06,.18,height*.035,height*.17,'#434B4E')+
          part(0,.42,1,.16,height*.17,height,'#253038')+part(.025,.58,.95,.012,height*.20,height*.97,'#476270')
      } else if(item.category==='chair'){
        for(const x of [.07,.84])for(const z of [.06,.83])art+=part(x,z,.075,.075,0,height*.48,'#8D6F50')
        art+=part(.02,.03,.96,.92,height*.46,height*.54,'#91AC98')+part(.03,.015,.94,.09,height*.53,height,'#758F7A')
      } else if(item.category==='desk'){
        for(const x of [.04,.90])for(const z of [.05,.89])art+=part(x,z,.06,.06,0,height*.94,'#986F4E')
        art+=part(0,0,1,1,height*.94,height,'#C69B70')
      } else {
        art+=part(0,0,1,1,0,height,'#BF976F')
        for(const x of [.46,.53])art+=part(x,.985,.013,.02,height*.45,height*.56,'#EAD4A3')
      }
    }
    walls.forEach((_,i)=>{if(!behind[i])art+=wall(i)})
    return SvgSource('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="310" viewBox="0 0 320 310"><rect width="320" height="310" rx="14" fill="'+ink+'"/>'+art+badge+'</svg>')
  }
  const image=UIImage(render()).style({width:'100%',height,objectFit:'contain'})
  if(interactive)return UIButton(image).style({width:'100%',backgroundColor:ink,borderRadius:14}).named('home-room-orbit').onTouchStart(ev=>{
    const start=yaw,x=ev.clientX
    const move=(pos:{clientX:number})=>{yaw=start-(pos.clientX-x)*.012;image.src=render()}
    ev.track({claim:'pan-x',onMove:move,onEnd:move})
  })
  return image
}
export function floorSketch(room:RoomInput) {
  const clamp=(value:number,upper:number)=>Math.max(0,Math.min(upper,Number.isFinite(value)?value:0))
  const w=Math.max(2000,clamp(room.widthMm,8000)), d=Math.max(2000,clamp(room.depthMm,8000))
  const scale=Math.min(220/w,86/d), lx=(250-w*scale)/2, top=9
  let art='<rect x="'+lx+'" y="'+top+'" width="'+w*scale+'" height="'+d*scale+'" fill="#EAE9DE" stroke="#688576" stroke-width="2"/>'
  for(const [opening,color] of [[room.door,'#AD7745'],[room.window,'#5E98AC']] as const) {
    const horizontal=opening.wall==='north'||opening.wall==='south'
    const limit=horizontal?w:d, start=clamp(opening.offsetMm,limit), width=clamp(opening.widthMm,limit-start)
    const x=lx+(horizontal?start:opening.wall==='east'?w:0)*scale
    const y=top+(horizontal?(opening.wall==='south'?d:0):start)*scale
    art+='<line x1="'+x+'" y1="'+y+'" x2="'+(x+(horizontal?width*scale:0))+'" y2="'+(y+(horizontal?0:width*scale))+'" stroke="'+color+'" stroke-width="5"/>'
  }
  return SvgSource('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="208" viewBox="0 0 250 104">'+art+'</svg>')
}
