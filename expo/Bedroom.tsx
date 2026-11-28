import React, { useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { G, Line, Polygon, Rect, Text } from 'react-native-svg';
import { effectiveItem, WALL_PAINTS, type Clearance, type PlacedItem, type RoomInput, type Wall } from '../backend/index.ts';

type Point = [number, number];
type Props = {
  room: RoomInput; layout: PlacedItem[]; clearance?: Clearance; selected?: string;
  pick?: (id: string) => void; orbitEnabled?: boolean; height?: number; unit?: 'cm'|'mm'; background?: string;
};
const shade = (hex: string, factor: number) => '#' + [1, 3, 5].map(i =>
  Math.round(parseInt(hex.slice(i, i + 2), 16) * factor).toString(16).padStart(2, '0')).join('');

export function Bedroom({room, layout, clearance, selected, pick, orbitEnabled, height=258, unit='cm', background='#102C24'}: Props) {
  const [yaw, setYaw] = useState(Math.PI / 4);
  const angle = useRef(yaw), start = useRef(yaw);
  const responder = React.useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { start.current = angle.current; },
    onPanResponderMove: (_, g) => {
      angle.current = start.current - g.dx * .012;
      setYaw(angle.current);
    },
  }), []);
  const w = room.widthMm, d = room.depthMm, h = room.heightMm;
  const c = Math.cos(yaw), s = Math.sin(yaw), span = Math.hypot(w, d);
  const scale = Math.min(298 / span, 222 / (span * .48 + h * .66 + 80));
  const project = (x:number, z:number, y=0):Point => [
    160 + ((x-w/2)*c - (z-d/2)*s)*scale,
    128 + (h*.33 + ((x-w/2)*s + (z-d/2)*c)*.48 - y*.66)*scale,
  ];
  const polygon = (color:string, pts:Point[], key?:string|number) =>
    <Polygon key={key} points={pts.map(p=>p.join(',')).join(' ')} fill={color}/>;
  const line = (a:Point,b:Point,color:string,width:number,key?:number) =>
    <Line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth={width}/>;
  const box = (x:number,z:number,y:number,dx:number,dz:number,dy:number,paint:string) => {
    const high=y+dy, fx=s>=0?x+dx:x, fz=c>=0?z+dz:z;
    return <>
      {polygon(shade(paint,.73),[project(fx,z,y),project(fx,z+dz,y),project(fx,z+dz,high),project(fx,z,high)])}
      {polygon(shade(paint,.84),[project(x,fz,y),project(x+dx,fz,y),project(x+dx,fz,high),project(x,fz,high)])}
      {polygon(paint,[project(x,z,high),project(x+dx,z,high),project(x+dx,z+dz,high),project(x,z+dz,high)])}
    </>;
  };
  const normals = {north:-c,east:s,south:c,west:-s};
  const edges:Wall[] = ['north','east','south','west'];
  const drawWall = (wall:Wall) => {
    const horizontal = wall==='north'||wall==='south', length=horizontal?w:d;
    const pt=(along:number,y:number) => project(horizontal?along:wall==='east'?w:0,horizontal?wall==='south'?d:0:along,y);
    const win=room.window, door=room.door;
    const panel=(a:number,b:number,low:number,high:number,color:string)=>
      polygon(color,[pt(a,low),pt(b,low),pt(b,high),pt(a,high)]);
    const paint=shade(room.wallColor??WALL_PAINTS[0].color,horizontal?1:.82);
    const opacity=1-.9*Math.min(1,Math.max(0,normals[wall])/.25);
    return <G key={wall} opacity={opacity} pointerEvents="none">
      {panel(0,length,0,h,paint)}
      {wall===door.wall&&panel(door.offsetMm,door.offsetMm+door.widthMm,0,Math.min(h,2050),'#BE9671')}
      {wall===win.wall&&<>
        {panel(win.offsetMm,win.offsetMm+win.widthMm,win.sillHeightMm,win.sillHeightMm+win.heightMm,'#FFF6DF')}
        {panel(win.offsetMm+30,win.offsetMm+win.widthMm-30,win.sillHeightMm+30,win.sillHeightMm+win.heightMm-30,'#BBD4CA')}
        {line(pt(win.offsetMm+win.widthMm/2,win.sillHeightMm),pt(win.offsetMm+win.widthMm/2,win.sillHeightMm+win.heightMm),'#FFF6DF',1.3)}
        {line(pt(win.offsetMm,win.sillHeightMm+win.heightMm/2),pt(win.offsetMm+win.widthMm,win.sillHeightMm+win.heightMm/2),'#FFF6DF',1.3)}
      </>}
    </G>;
  };
  const pieces=layout.map(slot=>{
    const item=effectiveItem(slot);
    const turn=slot.rotationDeg/90, width=turn%2?item.depthMm:item.widthMm, depth=turn%2?item.widthMm:item.depthMm;
    const x=slot.xMm,z=slot.zMm;
    const local=(u:number,v:number):Point=>{
      const corners:Point[]=[[u,v],[1-v,u],[1-u,1-v],[v,1-u]];
      return [x+corners[turn][0]*width,z+corners[turn][1]*depth];
    };
    const part=(u:number,v:number,a:number,b:number,y:number,dy:number,paint:string)=>{
      const [x1,z1]=local(u,v),[x2,z2]=local(u+a,v+b);
      return box(Math.min(x1,x2),Math.min(z1,z2),y,Math.abs(x2-x1),Math.abs(z2-z1),dy,paint);
    };
    return {slot,item,width,depth,part,local,depthKey:(x+width/2)*s+(z+depth/2)*c};
  }).sort((a,b)=>a.depthKey-b.depthKey);
  const bed=pieces.find(p=>p.slot.slotId===clearance?.slotId);
  let carpet, badge;
  if(bed&&clearance&&bed.slot.accessSide&&clearance.actualMm>0){
    const gap=clearance.actualMm, side=bed.slot.accessSide;
    const x=bed.slot.xMm+(side==='east'?bed.width:side==='west'?-gap:0);
    const z=bed.slot.zMm+(side==='south'?bed.depth:side==='north'?-gap:0);
    const dx=side==='east'||side==='west'?gap:bed.width, dz=side==='north'||side==='south'?gap:bed.depth;
    const paint=gap<clearance.minimumMm?'#F0B9A6':'#DCEAAB';
    carpet=polygon(paint,[project(x,z),project(x+dx,z),project(x+dx,z+dz),project(x,z+dz)]);
    const [bx,by]=project(x+dx/2,z+dz/2,180);
    const label=unit==='mm'?gap+' мм':gap/10+' см', badgeWidth=label.length*6+10;
    badge=<G pointerEvents="none"><Rect x={bx-badgeWidth/2} y={by-14} width={badgeWidth} height={17} rx={5} fill={paint}/>
      <Text x={bx} y={by-2} fill="#17392E" fontSize={10} fontWeight="bold" textAnchor="middle">{label}</Text></G>;
  }
  return <View style={{backgroundColor:background,borderRadius:14,overflow:'hidden'}}
    {...(orbitEnabled||pick?responder.panHandlers:{})} accessibilityLabel="Объёмная модель спальни">
    <Svg width="100%" height={height} viewBox="0 0 320 256">
      {box(0,0,-110,w,d,110,'#E7C79A')}
      {Array.from({length:Math.floor(d/190)},(_,i)=>line(project(0,(i+1)*190),project(w,(i+1)*190),'#BD9F77',.65,i))}
      {edges.filter(wall=>normals[wall]<=0).map(drawWall)}
      {carpet}
      {pieces.map(({slot,item,part,local})=><G key={slot.slotId} onPress={pick?()=>pick(slot.slotId):undefined}>
        {item.category==='bed'?<>
          {part(0,0,1,.045,0,item.heightMm,'#977754')}
          {part(0,0,1,1,0,item.heightMm*.38,'#AD8966')}
          {part(.015,.01,.97,.98,item.heightMm*.38,item.heightMm*.17,'#FFF4D9')}
          {part(0,.28,1,.71,item.heightMm*.55,item.heightMm*.07,selected===slot.slotId?'#87AB8B':'#8DA78C')}
          {[.36,.49,.62,.75,.88].map((v,i)=>line(project(...local(.025,v),item.heightMm*.621),project(...local(.975,v),item.heightMm*.621),'#B2BDA2',.8,i))}
          {[.045,.52].map(u=><G key={u}>{part(u,.025,.435,.21,item.heightMm*.55,item.heightMm*.1,'#FFF7E2')}</G>)}
        </>:item.category==='wardrobe'?<>
          {part(0,0,1,1,0,item.heightMm,'#BF966B')}
          {([0,1] as const).filter(v=>{
            const [u0,v0]=local(.5,.5),[u1,v1]=local(.5,v);
            return (u1-u0)*s+(v1-v0)*c>0;
          }).map(v=><G key={v}>
            {line(project(...local(.5,v)),project(...local(.5,v),item.heightMm),'#7C5F48',.6)}
            {[.44,.56].map((u,i)=>line(project(...local(u,v),item.heightMm*.45),project(...local(u,v),item.heightMm*.55),'#E5CA9F',1,i))}
          </G>)}
        </>:item.category==='tv'?<>
          {part(.17,.03,.66,.94,0,item.heightMm*.045,'#404843')}
          {part(.46,.43,.08,.14,0,item.heightMm*.18,'#373C3B')}
          {part(0,.42,1,.16,item.heightMm*.15,item.heightMm*.85,'#26373A')}
        </>:item.category==='chair'?<>
          {[.04,.86].flatMap(u=>[.04,.86].map(v=><G key={u+','+v}>{part(u,v,.1,.1,0,item.heightMm*.46,'#9D7B59')}</G>))}
          {part(0,0,1,.11,item.heightMm*.46,item.heightMm*.54,'#957657')}
          {part(0,.08,1,.92,item.heightMm*.46,item.heightMm*.11,'#819F8C')}
        </>:<>
          {[.04,.88].flatMap(u=>[.04,.88].map(v=><G key={u+','+v}>{part(u,v,.08,.08,0,item.heightMm*.92,'#987350')}</G>))}
          {part(0,0,1,1,item.heightMm*.92,item.heightMm*.08,'#CFAB7D')}
        </>}
      </G>)}
      {edges.filter(wall=>normals[wall]>0).map(drawWall)}
      {badge}
    </Svg>
  </View>;
}
