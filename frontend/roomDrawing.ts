import { CATALOG, type PlacedItem, type RoomInput } from '../backend/index.ts'

// Simple axonometric thumbnail, built from the same anchors as the 3D room.
export function roomDrawing(room: RoomInput, layout: PlacedItem[]) {
  const w = room.widthMm, d = room.depthMm
  const scale = Math.min(275 / (w + d), 145 / ((w + d) * .42 + room.heightMm * .64))
  const point = (x: number, z: number, y: number) =>
    [155 + (x - z - (w - d) / 2) * scale, 160 - ((w + d - x - z) * .42 + y * .64) * scale].join(',')
  const polygon = (color: string, ...p: string[]) => '<polygon fill="' + color + '" points="' + p.join(' ') + '"/>'
  function block(x: number, z: number, a: number, b: number, y: number, h: number, colors: string[]) {
    const nw = point(x,z,h), ne = point(x+a,z,h), sw = point(x,z+b,h), se = point(x+a,z+b,h)
    return polygon(colors[1], sw,se,point(x+a,z+b,y),point(x,z+b,y)) +
      polygon(colors[2], ne,se,point(x+a,z+b,y),point(x+a,z,y)) + polygon(colors[0], nw,ne,se,sw)
  }
  let art = polygon('#E5DDCB',point(0,0,0),point(w,0,0),point(w,0,room.heightMm),point(0,0,room.heightMm))
    + polygon('#D8CDB7',point(0,0,0),point(0,d,0),point(0,d,room.heightMm),point(0,0,room.heightMm))
    + block(0,0,w,d,-65,0,['#D8C3A3','#BDA582','#B19674'])
  const ordered = [...layout].sort((a,b) => a.xMm+a.zMm-b.xMm-b.zMm)
  for (const p of ordered) {
    const item = CATALOG.find(it => it.id === p.catalogItemId)
    if (!item) continue
    const turned = p.rotationDeg % 180 !== 0
    const a = turned ? item.depthMm : item.widthMm, b = turned ? item.widthMm : item.depthMm
    const draw = (x:number,z:number,dx:number,dz:number,y:number,h:number,colors:string[]) =>
      block(p.xMm+x,p.zMm+z,dx,dz,y,h,colors)
    const wood = ['#CEAC82','#B69268','#A17C56']
    if (item.category === 'bed') {
      art += draw(0,0,a,b,0,280,wood) + draw(12,12,a-24,b-24,280,495,['#FFF7E7','#E5D7C2','#D6C8B1'])
      art += draw(16,b*.35,a-32,b*.63,495,518,['#81A38B','#73967D','#699078'])
    } else if (item.category === 'desk') {
      for (const x of [30,a-75]) for (const z of [30,b-75]) art += draw(x,z,45,45,0,700,wood)
      art += draw(0,0,a,b,700,750,wood)
    } else art += draw(0,0,a,b,0,item.heightMm,wood)
  }
  return UIImage(SvgSource('<svg xmlns="http://www.w3.org/2000/svg" width="620" height="348" viewBox="0 0 310 174">'+art+'</svg>'))
    .style({width:'100%',height:174,objectFit:'contain'})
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
