import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, Modal, PanResponder, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Polygon, Rect, Line, Text as SvgText } from 'react-native-svg';
import { CATALOG, createRoomVision, exampleBedroom, generateLayout, previewReplacement, type Clearance, type Estimate, type PlacedItem, type RoomInput, type Wall } from '../backend/index.ts';

const projectKey = 'roomvision.project';
const preferencesKey = 'roomvision.preferences';
type DistanceUnit = 'cm'|'mm';
type Preferences = {name:string;unit:DistanceUnit};
type MenuPanel = 'menu'|'profile'|'settings'|'guide';
const distance = (mm:number,unit:DistanceUnit) => unit==='mm' ? mm+' мм' : String(mm/10).replace('.',',')+' см';
const demo = exampleBedroom();
const generatedDemo = generateLayout(demo);
const exampleLayout = generatedDemo.status === 'ready' ? generatedDemo.plan.layout : [];
const examplePreview = generatedDemo.status === 'ready'
  ? previewReplacement(generatedDemo.plan, 'bed', 'bed-160')
  : null;
const rubles = (amount: number) => (amount / 100).toLocaleString('ru-RU') + ' ₽';
const itemOf = (slot: PlacedItem) => CATALOG.find(item => item.id === slot.catalogItemId)!;
const colors = { bed: '#88AA91', desk: '#D8B78F', wardrobe: '#BA9473' };
const slots = { bed: 'Кровать', desk: 'Стол', wardrobe: 'Шкаф' };
const walls: Wall[] = ['north', 'east', 'south', 'west'];
const wallLabels = {north:'Север',east:'Восток',south:'Юг',west:'Запад'};
const footprint = (slot: PlacedItem) => {
  const item = itemOf(slot);
  return slot.rotationDeg % 180 ? [item.depthMm, item.widthMm] : [item.widthMm, item.depthMm];
};

function Bedroom({ room, layout, pick, selected, clearance, height = 212, orbitEnabled = false }: {
  room: RoomInput; layout: PlacedItem[]; pick?: (slot: string) => void; selected?: string;
  clearance?: Clearance; height?: number; orbitEnabled?: boolean;
}) {
  const [angle, setAngle] = useState(Math.PI / 4);
  const angleRef = useRef(angle);
  const anchor = useRef(angle);
  const orbit = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 7 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { anchor.current = angleRef.current; },
    onPanResponderMove: (_, g) => { angleRef.current = anchor.current + g.dx * .009; setAngle(angleRef.current); },
  })).current;
  const scale = Math.min(282 / Math.hypot(room.widthMm, room.depthMm), 185 / (Math.hypot(room.widthMm, room.depthMm)*.48 + room.heightMm*.66));
  const c = Math.cos(angle), s = Math.sin(angle);
  function point(x: number, z: number, y = 0) {
    const dx = x - room.widthMm / 2, dz = z - room.depthMm / 2;
    return [160 + (dx*c-dz*s)*scale, 142 + ((dx*s+dz*c)*.48-y*.66)*scale];
  }
  type Point = ReturnType<typeof point>;
  const p = (points: Point[]) => points.map(pt => pt.join(',')).join(' ');
  const w = room.widthMm, d = room.depthMm, h = room.heightMm;
  const edges = [[0,0,w,0],[w,0,w,d],[0,d,w,d],[0,0,0,d]];
  const far = [s >= 0 ? 3 : 1, c >= 0 ? 0 : 2];
  const bed = layout.find(slot => slot.slotId === clearance?.slotId);
  const strip = bed && clearance && accessStrip(bed, clearance.actualMm);
  return <View {...(pick || orbitEnabled ? orbit.panHandlers : {})} accessibilityLabel="План спальни">
    <Svg width="100%" height={height} viewBox="0 0 320 212">
      <Polygon points={p([point(0,0),point(w,0),point(w,d),point(0,d)])} fill="#D7BC95"/>
      {Array.from({length:Math.min(34,Math.floor(d/140))},(_,i)=>{
        const [x1,y1]=point(0,(i+1)*140), [x2,y2]=point(w,(i+1)*140);
        return <Line key={i} x1={x1} x2={x2} y1={y1} y2={y2} stroke="#BE9E76" strokeWidth=".6"/>;
      })}
      {edges.map(([x,z,a,b],i)=>{
        if(!far.includes(i))return null;
        const win = walls[i]===room.window.wall;
        const alongX = x!==a;
        const start = room.window.offsetMm, end = start + room.window.widthMm;
        const q = (u:number,y:number)=>point(alongX?x+u:x,alongX?z:z+u,y);
        return <React.Fragment key={i}>
          <Polygon points={p([point(x,z),point(a,b),point(a,b,h),point(x,z,h)])} fill={i%2?'#D8CFBB':'#EFE7D7'}/>
          {win && <Polygon points={p([q(start,room.window.sillHeightMm),q(end,room.window.sillHeightMm),q(end,room.window.sillHeightMm+room.window.heightMm),q(start,room.window.sillHeightMm+room.window.heightMm)])} fill="#BFD7D6" stroke="#FFF9EC" strokeWidth="2"/>}
        </React.Fragment>;
      })}
      {strip && clearance && <Polygon points={p([point(strip.x,strip.z),point(strip.x+strip.w,strip.z),
        point(strip.x+strip.w,strip.z+strip.d),point(strip.x,strip.z+strip.d)])}
        fill={clearance.actualMm < clearance.minimumMm ? '#D98B58' : '#A5C1A5'}/>}
      {[...layout].sort((a,b)=>(a.xMm-b.xMm)*s+(a.zMm-b.zMm)*c).map(slot=>{
        const item=itemOf(slot), [width,depth]=footprint(slot), x=slot.xMm,z=slot.zMm;
        const top=item.category==='bed'?item.heightMm*.62:item.heightMm;
        const face=(height:number)=>[point(x,z,height),point(x+width,z,height),point(x+width,z+depth,height),point(x,z+depth,height)];
        const base=face(item.category==='desk'?top-50:0), surface=face(top);
        const select=pick ? ()=>pick(slot.slotId) : undefined;
        return <React.Fragment key={slot.slotId}>
          {item.category==='desk' && base.map(([bx,by],i)=>{
            const [tx,ty]=face(0)[i]; return <Line key={i} x1={bx} y1={by} x2={tx} y2={ty} stroke="#6D6656" strokeWidth="2"/>;
          })}
          {base.map((_,i)=>{
            const j=(i+1)%4;
            return <Polygon key={i} points={p([base[i],base[j],surface[j],surface[i]])} fill={item.category==='bed'?'#B09879':'#A68965'} onPress={select}/>;
          })}
          <Polygon points={p(surface)} fill={colors[item.category]} stroke={selected===slot.slotId?'#244E3E':'#AA9275'} strokeWidth={selected===slot.slotId?1.6:.5} onPress={select}/>
          {item.category==='bed' && <Polygon points={p([point(x+90,z+70,top+32),point(x+width-90,z+70,top+32),point(x+width-90,z+depth*.23,top+32),point(x+90,z+depth*.23,top+32)])} fill="#FFF4DC" onPress={select}/>}
        </React.Fragment>;
      })}
    </Svg>
  </View>;
}

function accessStrip(bed: PlacedItem, gap: number) {
  const [w,d] = footprint(bed);
  const x = bed.xMm, z = bed.zMm;
  switch (bed.accessSide) {
    case 'east': return {x:x+w,z,w:gap,d};
    case 'west': return {x:x-gap,z,w:gap,d};
    case 'south': return {x,z:z+d,w,d:gap};
    case 'north': return {x,z:z-gap,w,d:gap};
  }
}

type Session = ReturnType<typeof createRoomVision>;
type Draft = NonNullable<ReturnType<Session['beginPlacement']>>;
function Editor({ room, initialSlot, draft, finish, unit }: { room: RoomInput; initialSlot: string; draft: Draft; finish:()=>void; unit:DistanceUnit }) {
  const {width} = useWindowDimensions();
  const [selected,setSelected]=useState(initialSlot);
  const [state,setState]=useState(draft.state);
  const scale=Math.min(Math.min(width-68,340)/room.widthMm,280/room.depthMm);
  const moving=useRef<PlacedItem|null>(null);
  const gesture=PanResponder.create({
    onStartShouldSetPanResponder:()=>true,
    onPanResponderGrant:e=>{
      const {locationX:x,locationY:y}=e.nativeEvent;
      const slot=[...draft.state().layout].reverse().find(p=>{
        const [w,d]=footprint(p);
        return x>=p.xMm*scale && x<=(p.xMm+w)*scale && y>=p.zMm*scale && y<=(p.zMm+d)*scale;
      });
      moving.current=slot??null;
      if(slot)setSelected(slot.slotId);
    },
    onPanResponderMove:(_,g)=>{
      if(!moving.current)return;
      const slot=moving.current,[w,d]=footprint(slot);
      const fit=(v:number,max:number)=>Math.max(0,Math.min(max,Math.round(v/10)*10));
      draft.move(slot.slotId,fit(slot.xMm+g.dx/scale,room.widthMm-w),fit(slot.zMm+g.dy/scale,room.depthMm-d));
      setState(draft.state());
    },
    onPanResponderRelease:()=>{moving.current=null;},
    onPanResponderTerminate:()=>{
      const slot=moving.current;
      if(slot){draft.move(slot.slotId,slot.xMm,slot.zMm);setState(draft.state());}
      moving.current=null;
    },
  });
  const gap=state.clearances[0];
  return <>
    <Text style={styles.title}>Расстановка</Text>
    <Text style={styles.copy}>Перетащите предмет или поверните его на 90°.</Text>
    <Card>
    <View style={{alignSelf:'center',width:room.widthMm*scale,height:room.depthMm*scale,backgroundColor:'#EBDFC8'}} {...gesture.panHandlers}>
      <View pointerEvents="none"><Svg width={room.widthMm*scale} height={room.depthMm*scale}>
        {[room.door,room.window].map((opening,i)=>{
          const h=opening.wall==='north'||opening.wall==='south';
          const x=h?opening.offsetMm*scale:opening.wall==='west'?0:room.widthMm*scale-4;
          const y=!h?opening.offsetMm*scale:opening.wall==='north'?0:room.depthMm*scale-4;
          return <Rect key={i} x={x} y={y} width={h?opening.widthMm*scale:4} height={!h?opening.widthMm*scale:4} fill={i?'#428997':'#A26747'}/>;
        })}
        {state.layout.map(slot=>{
          const [w,d]=footprint(slot), item=itemOf(slot);
          return <React.Fragment key={slot.slotId}>
            <Rect x={slot.xMm*scale} y={slot.zMm*scale} width={w*scale} height={d*scale} rx={4} fill={colors[item.category]} stroke="#244E3E" strokeWidth={selected===slot.slotId?3:1}/>
            <SvgText x={(slot.xMm+w/2)*scale} y={(slot.zMm+d/2)*scale+5} textAnchor="middle" fontSize={13}>{slots[item.category].slice(0,1)}</SvgText>
          </React.Fragment>;
        })}
      </Svg></View>
    </View>
    <Text style={styles.caption}>Охристая линия — дверь, голубая — окно.</Text>
    </Card>
    <View style={styles.row}>{state.layout.map(slot=><Button key={slot.slotId} label={slots[itemOf(slot).category]} primary={slot.slotId===selected} onPress={()=>setSelected(slot.slotId)}/>)}</View>
    <Button label="Повернуть на 90°" onPress={()=>{draft.rotate(selected);setState(draft.state());}}/>
    {!!gap && <Text style={styles.copy}>Проход {distance(gap.actualMm,unit)} · минимум {distance(gap.minimumMm,unit)}</Text>}
    {!!state.violations.length && <Text style={styles.error}>{state.violations[0].message}</Text>}
    <View style={styles.row}><Button label="Отмена" onPress={()=>{draft.cancel();finish();}}/><Button label="Применить" primary disabled={!!state.violations.length} onPress={()=>{if(draft.apply())finish();}}/></View>
  </>;
}

function Card({children,tone}: {children:ReactNode;tone?:'green'|'alert'|'scene'}) {
  return <View style={[styles.card,tone==='green'&&styles.greenCard,tone==='alert'&&styles.alertCard,tone==='scene'&&styles.sceneCard]}>{children}</View>;
}

function Button({label,onPress,primary,disabled,link,wide,selected}: {
  label:string;onPress:()=>void;primary?:boolean;disabled?:boolean;link?:boolean;wide?:boolean;selected?:boolean
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress}
    style={({pressed})=>[styles.button,primary&&styles.primary,link&&styles.link,wide&&styles.wide,
      disabled&&{opacity:.43},pressed&&{opacity:.78}]}>
    <Text style={[styles.buttonText,primary&&styles.onPrimary]}>{label}</Text>
  </Pressable>;
}

function Summary({estimate,title='Итого'}: {estimate:Estimate;title?:string}) {
  const over=estimate.remainingKopecks<0;
  return <Card tone={over?'alert':'green'}>
    <View style={styles.between}><Text style={styles.label}>{title}</Text><Text style={[styles.amount,over&&styles.error]}>{rubles(estimate.totalKopecks)}</Text></View>
    <View style={styles.between}><Text style={styles.caption}>{over?'Сверх бюджета':'Осталось в бюджете'}</Text><Text style={[styles.label,over&&styles.error]}>{rubles(Math.abs(estimate.remainingKopecks))}</Text></View>
  </Card>;
}
const dimensions = (room:RoomInput) => [room.widthMm,room.depthMm,room.heightMm]
  .map(mm=>String(mm/1000).replace('.',',')).join(' × ')+' м';

function FurnitureRow({item,active,hint,onPress}: {item:typeof CATALOG[number];active?:boolean;hint?:string;onPress?:()=>void}) {
  const body=<>
    <View style={styles.flex}><Text style={styles.label}>{slots[item.category]}</Text>
      <Text style={styles.caption}>{item.widthMm/10} × {item.depthMm/10} см{hint?' · '+hint:''}</Text></View>
    <Text style={styles.label}>{rubles(item.priceKopecks)}</Text>
  </>;
  if(!onPress)return <View style={styles.furniture}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityState={{selected:active}} onPress={onPress}
    style={({pressed})=>[styles.furniture,active&&styles.furnitureActive,pressed&&{opacity:.8}]}>{body}</Pressable>;
}

function RoomDiagram({room}: {room:RoomInput}) {
  const valid=Number.isFinite(room.widthMm)&&Number.isFinite(room.depthMm)&&room.widthMm>0&&room.depthMm>0;
  if(!valid)return <Text style={styles.caption}>Введите ширину и длину, чтобы увидеть план.</Text>;
  const scale=Math.min(85/room.widthMm,100/room.depthMm),w=room.widthMm*scale,d=room.depthMm*scale;
  return <View style={styles.between}>
    <Svg width={w+10} height={d+10}>
      <Rect x={5} y={5} width={w} height={d} fill="#F8F7ED" stroke="#466755" strokeWidth={2}/>
      {[room.door,room.window].map((o,i)=>{
        const horizontal=o.wall==='north'||o.wall==='south';
        const length=horizontal?w:d, start=o.offsetMm*scale, span=o.widthMm*scale;
        if(!Number.isFinite(start+span)||start<0||span<=0||start+span>length+.001)return null;
        const x=5+(horizontal?start:o.wall==='west'?0:w), y=5+(horizontal?(o.wall==='north'?0:d):start);
        return <Line key={i} x1={x} y1={y} x2={x+(horizontal?span:0)} y2={y+(horizontal?0:span)}
          stroke={i?'#438894':'#AE764E'} strokeWidth={4}/>;
      })}
    </Svg>
    <View style={styles.flex}><Text style={styles.label}>
      {Number.isFinite(room.heightMm)?dimensions(room):String(room.widthMm/1000).replace('.',',')+' × '+String(room.depthMm/1000).replace('.',',')+' м'}
    </Text><Text style={styles.caption}>Дверь и окно на плане</Text></View>
  </View>;
}
const fields = [
  ['widthMm','Ширина, м',1000],['depthMm','Длина, м',1000],['heightMm','Высота, м',1000],['budgetKopecks','Бюджет, ₽',100],
  ['door.offsetMm','Отступ двери, см',10],['door.widthMm','Ширина двери, см',10],
  ['window.offsetMm','Отступ окна, см',10],['window.widthMm','Ширина окна, см',10],
  ['window.heightMm','Высота окна, см',10],['window.sillHeightMm','Подоконник, см',10],
] as const;
const fieldMessages:Record<string,string>={
  widthMm:'Введите ширину от 2 до 8 м.',
  depthMm:'Введите длину от 2 до 8 м.',
  heightMm:'Введите высоту от 2 до 4 м.',
  budgetKopecks:'Введите сумму от 0 ₽.',
};
function values(room:RoomInput) {
  return Object.fromEntries(fields.map(([key,,factor])=>{
    const [part,prop]=key.split('.');
    const value=prop?room[part as 'window'][prop as 'widthMm']:room[part as 'widthMm'];
    return [key,String(value/factor).replace('.',',')];
  }));
}
function RoomVision() {
  const [page,setPage]=useState('home');
  const [cache]=useState(()=>new Map<string,string>());
  const [session]=useState(()=>createRoomVision({
    getItem:key=>cache.get(key)??null, setItem:(key,value)=>{cache.set(key,value);},
  }));
  const [savedInfo,setSavedInfo]=useState<ReturnType<Session['getState']>['confirmed']>(null);
  const [ready,setReady]=useState(false);
  const screenScroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const menuScroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [,redraw]=useState(0);
  const update=()=>redraw(revision=>revision+1);
  const [selected,pick]=useState('bed'), [notice,setNotice]=useState('');
  const [input,setInput]=useState(()=>values(demo));
  const [door,setDoor]=useState<Wall>('south'), [window,setWindow]=useState<Wall>('north');
  const [errors,setErrors]=useState<Record<string,string>>({});
  const [opening,setOpening]=useState<'door'|'window'|null>(null);
  const [formFromPlan,setFormFromPlan]=useState(false);
  const [offerReplan,setOfferReplan]=useState(false);
  const [draft,setDraft]=useState<Draft|null>(null);
  const [saving,setSaving]=useState(false);
  const [guide,setGuide]=useState(0);
  const [menuGuide,setMenuGuide]=useState(0);
  const [menu,setMenu]=useState<MenuPanel|null>(null);
  const [preferences,setPreferences]=useState<Preferences>({name:'',unit:'cm'});
  const [preferencesReady,setPreferencesReady]=useState(false);
  const [nameInput,setNameInput]=useState('');
  const [preferencesBusy,setPreferencesBusy]=useState(false);
  const [menuMessage,setMenuMessage]=useState('');
  const preferenceWrite=useRef(false);
  const projectWrite=useRef(false);
  useEffect(()=>{screenScroll.current?.scrollTo({y:0,animated:false});},[page]);
  useEffect(()=>{menuScroll.current?.scrollTo({y:0,animated:false});},[menu,menuGuide]);
  useEffect(()=>{
    let live=true;
    AsyncStorage.getItem(projectKey).then(raw=>{
      if(!live)return;
      if(raw)cache.set(projectKey,raw);
      const result=session.loadProject();
      if(result.status==='loaded')setSavedInfo(session.getState().confirmed);
      else if(result.status==='unavailable')setNotice('Не удалось открыть сохранённую спальню.');
    }).catch(()=>{if(live)setNotice('Не удалось прочитать сохранение.');}).finally(()=>{if(live)setReady(true);});
    AsyncStorage.getItem(preferencesKey).then(raw=>{
      if(!live||!raw)return;
      const value=JSON.parse(raw) as Partial<Preferences>|null;
      setPreferences({
        name:typeof value?.name==='string'?value.name.trim().slice(0,40):'',
        unit:value?.unit==='mm'?'mm':'cm',
      });
    }).catch(()=>{}).finally(()=>{if(live)setPreferencesReady(true);});
    return ()=>{live=false;};
  },[cache,session]);
  async function savePreferences(next:Preferences) {
    if(preferenceWrite.current||!preferencesReady)return;
    preferenceWrite.current=true;
    setPreferencesBusy(true);
    setMenuMessage('');
    try {
      await AsyncStorage.setItem(preferencesKey,JSON.stringify(next));
      setPreferences(next);
      setMenuMessage('Изменения сохранены.');
    } catch {
      setMenuMessage('Не удалось сохранить. Попробуйте ещё раз.');
    } finally {
      preferenceWrite.current=false;
      setPreferencesBusy(false);
    }
  }
  function openPanel(panel:MenuPanel) {
    Keyboard.dismiss();
    setMenuMessage('');
    if(panel==='profile')setNameInput(preferences.name);
    if(panel==='guide')setMenuGuide(0);
    setMenu(panel);
  }
  function menuBack() {
    if(menu==='menu')setMenu(null);
    else openPanel('menu');
  }
  const state=session.getState(), plan=state.preview?.plan??state.confirmed;
  function showRoom(room:unknown, keepLayout=false) {
    const result=keepLayout?session.updateRoom(room):session.generate(room);
    setOfferReplan(false);
    if(result.status==='ready'){setErrors({});setNotice('');pick('bed');setPage('plan');update();}
    else if(result.status==='invalid_input'){
      setErrors(Object.fromEntries(result.errors.map(e=>[e.field,fieldMessages[e.field]??e.message])));
      const field=result.errors[0]?.field;
      if(field?.startsWith('door.'))setOpening('door');
      else if(field?.startsWith('window.'))setOpening('window');
      else screenScroll.current?.scrollTo({y:0,animated:true});
    } else if(result.status==='layout_conflict'){
      setErrors({});
      setNotice('Текущая расстановка не подходит. '+result.violations[0].message);
      setOfferReplan(true);
    } else {setErrors({});setNotice(result.reason);}
  }
  function editRoom(room:RoomInput,fromPlan:boolean) {
    setInput(values(room));setDoor(room.door.wall);setWindow(room.window.wall);
    setErrors({});setNotice('');setOpening(null);setOfferReplan(false);setFormFromPlan(fromPlan);setPage('form');
  }
  function formRoom():RoomInput {
    const entry=(key:typeof fields[number][0])=>{
      const raw=input[key].trim().replace(/\s/g,'').replace(',','.');
      if(!/^\d+(\.\d+)?$/.test(raw))return NaN;
      const scaled=Number(raw)*fields.find(f=>f[0]===key)![2];
      const rounded=Math.round(scaled);
      return Math.abs(scaled-rounded)<1e-7?rounded:NaN;
    };
    return {widthMm:entry('widthMm'),depthMm:entry('depthMm'),heightMm:entry('heightMm'),budgetKopecks:entry('budgetKopecks'),
      door:{wall:door,offsetMm:entry('door.offsetMm'),widthMm:entry('door.widthMm')},
      window:{wall:window,offsetMm:entry('window.offsetMm'),widthMm:entry('window.widthMm'),heightMm:entry('window.heightMm'),sillHeightMm:entry('window.sillHeightMm')}};
  }
  function submit(){Keyboard.dismiss();setNotice('');showRoom(formRoom(),formFromPlan);}
  async function save() {
    if(projectWrite.current)return;
    projectWrite.current=true;
    setSaving(true);
    const previous=cache.get(projectKey);
    try {
      if(session.saveProject().status!=='saved')throw new Error();
      const snapshot=session.getState().confirmed;
      await AsyncStorage.setItem(projectKey,cache.get(projectKey)!);
      setSavedInfo(snapshot);setNotice('Проект сохранён на устройстве.');
    } catch {
      if(previous===undefined)cache.delete(projectKey);
      else cache.set(projectKey,previous);
      setNotice('Не удалось сохранить проект.');
    }
    finally {projectWrite.current=false;setSaving(false);}
  }
  function openSaved() {
    if(projectWrite.current)return;
    const result=session.loadProject();
    if(result.status!=='loaded'){setNotice('Не удалось открыть сохранённую спальню.');return;}
    setMenu(null);setDraft(null);pick('bed');setNotice('');setPage('plan');update();
  }
  const slot=plan?.layout.find(p=>p.slotId===selected)??plan?.layout[0];
  const activeItem=slot && itemOf(slot);
  const clearance=plan?.clearances[0];
  const guideCards=[
    ['Задайте размеры','Введите габариты комнаты и укажите, где находятся дверь и окно.'],
    ['Примерьте кровать','Выберите другую кровать. На плане сразу видно, сколько места останется для прохода.'],
    ['Проверьте смету','Сравните стоимость мебели с бюджетом. Сохранённая спальня появится на главной.'],
  ];
  function back() {
    if (page==='editor') { draft?.cancel();setDraft(null);setPage('plan');return; }
    if (state.preview) { session.cancelReplacement();update();return; }
    setNotice('');
    setPage(page==='estimate' || (page==='form'&&formFromPlan) ? 'plan':'home');
  }
  useEffect(()=>{
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{
      if(page==='home')return false;
      back();return true;
    });
    return ()=>subscription.remove();
  });
  function field(key:typeof fields[number][0]) {
    const label=fields.find(f=>f[0]===key)![1];
    return <View key={key} style={styles.field}>
      <Text style={styles.caption}>{label}</Text>
      <TextInput style={[styles.input,!!errors[key]&&styles.inputError]} accessibilityLabel={label}
        keyboardType="decimal-pad" value={input[key]} onChangeText={v=>setInput(previous=>({...previous,[key]:v}))}/>
      {!!errors[key]&&<Text style={styles.error}>{errors[key]}</Text>}
    </View>;
  }
  function openingCard(kind:'door'|'window') {
    const isDoor=kind==='door', selectedWall=isDoor?door:window;
    const label=isDoor?'Дверь':'Окно';
    return <Card>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:opening===kind}} onPress={()=>setOpening(opening===kind?null:kind)} style={styles.opening}>
        <View style={styles.flex}><Text style={styles.label}>{label} · {wallLabels[selectedWall].toLowerCase()}</Text>
          <Text style={styles.caption}>{input[kind+'.widthMm']} см · отступ {input[kind+'.offsetMm']} см</Text></View>
        <Text style={styles.label}>{opening===kind?'Свернуть':'Изменить'}</Text>
      </Pressable>
      {opening===kind&&<>
        <View style={styles.row}>{walls.map(w=><Button key={w} label={wallLabels[w]} primary={w===selectedWall} onPress={()=>isDoor?setDoor(w):setWindow(w)}/>)}</View>
        <Text style={styles.caption}>{['north','south'].includes(selectedWall)?'Отсчёт от левого угла':'Отсчёт от верхнего угла'}</Text>
        <View style={styles.row}>{field(isDoor?'door.offsetMm':'window.offsetMm')}{field(isDoor?'door.widthMm':'window.widthMm')}</View>
        {!isDoor&&<View style={styles.row}>{field('window.heightMm')}{field('window.sillHeightMm')}</View>}
      </>}
    </Card>;
  }
  function guideContent(inMenu:boolean) {
    const step=inMenu?menuGuide:guide;
    const setStep=inMenu?setMenuGuide:setGuide;
    const last=step===guideCards.length-1;
    const guidePlan=step===1&&examplePreview?.status==='preview'
      ? examplePreview.plan : generatedDemo.status==='ready'?generatedDemo.plan:null;
    return <>
      <View style={styles.progress}>{guideCards.map((_,i)=><View key={i} style={[styles.progressStep,i<=step&&styles.progressActive]}/>)}</View>
      <Text style={styles.caption}>Шаг {step+1} из {guideCards.length}</Text>
      <Text style={styles.title}>{guideCards[step][0]}</Text>
      <Card tone="scene">{step===0
        ? <RoomDiagram room={demo}/>
        : <Bedroom room={demo} layout={guidePlan?.layout??exampleLayout} clearance={guidePlan?.clearances[0]}/>}
        {step===1&&<Text style={styles.error}>70 → 50 см · минимум 60 см</Text>}
        {last&&<Text style={styles.amount}>69 700 ₽</Text>}
      </Card>
      <Text style={styles.copy}>{guideCards[step][1]}</Text>
      <View style={styles.row}>
        {step>0&&<Button label="Предыдущий шаг" wide onPress={()=>setStep(step-1)}/>}
        <Button primary wide label={last?(inMenu?'Вернуться в меню':'Попробовать на примере'):'Дальше'} onPress={()=>{
          if(!last)setStep(step+1);
          else if(inMenu)menuBack();
          else showRoom(demo);
        }}/>
      </View>
    </>;
  }
  const savedPlan=page==='home'?savedInfo:null;
  const header = page==='home' ? 'RoomVision' : ({
    guide:'Как пользоваться',form:'Параметры спальни',plan:'Моя спальня',estimate:'Смета',editor:'Расстановка',
  } as Record<string,string>)[page];
  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content"/>
    <View style={styles.header}>
      {page!=='home'&&<Button label="‹ Назад" link onPress={back}/>}
      <Text accessibilityRole="header" style={styles.brand}>{header}</Text>
      <Button label="☰ Меню" link onPress={()=>openPanel('menu')}/>
    </View>
    <ScrollView ref={screenScroll} automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      {page==='home' && <>
        <Text style={styles.title}>{preferences.name?'Привет, '+preferences.name+'!':savedPlan?'С возвращением':'Поместится ли кровать в вашей спальне?'}</Text>
        {savedPlan
          ? <Card><Text style={styles.label}>Моя спальня</Text>
            <Bedroom room={savedPlan.room} layout={savedPlan.layout} clearance={savedPlan.clearances[0]}/>
            <Text style={styles.caption}>{dimensions(savedPlan.room)}</Text>
            <Text style={styles.amount}>{rubles(savedPlan.estimate.totalKopecks)}</Text>
          </Card>
          : <Card tone="scene"><Bedroom room={demo} layout={exampleLayout} clearance={generatedDemo.status==='ready'?generatedDemo.plan.clearances[0]:undefined}/>
            <Text style={styles.label}>Размеры, примерка и смета мебели</Text>
          </Card>}
        {savedPlan&&<Button label="Продолжить проект" primary disabled={saving} onPress={openSaved}/>}
        <Button label="Открыть пример" primary={!savedPlan} disabled={!ready} onPress={()=>showRoom(demo)}/>
        <Button label="Новая спальня" disabled={!ready} onPress={()=>editRoom(demo,false)}/>
        <Button label="Как пользоваться" link onPress={()=>{setGuide(0);setPage('guide');}}/>
      </>}
      {page==='guide' && guideContent(false)}
      {page==='form' && <>
        <Text style={styles.title}>Размеры комнаты</Text>
        <View style={styles.row}>{field('widthMm')}{field('depthMm')}</View>
        <View style={styles.row}>{field('heightMm')}{field('budgetKopecks')}</View>
        {openingCard('door')}{openingCard('window')}
        <Card tone="green"><RoomDiagram room={formRoom()}/></Card>
        {!!notice&&<Card tone="alert"><Text style={styles.error}>{notice}</Text></Card>}
        <Button label={formFromPlan?'Применить параметры':'Расставить мебель'} primary onPress={submit}/>
        {offerReplan&&<Button label="Подобрать новую расстановку" onPress={()=>showRoom(formRoom())}/>}
      </>}
      {page==='plan' && plan && slot && activeItem && <>
        <Text style={styles.caption}>{dimensions(plan.room)}{state.preview?' · предпросмотр':''}</Text>
        <Card tone="scene">
          <Bedroom room={plan.room} layout={plan.layout} selected={selected} orbitEnabled pick={state.preview?undefined:pick} clearance={clearance}/>
          <View style={styles.between}><Text style={[styles.label,clearance&&clearance.actualMm<clearance.minimumMm&&styles.error]}>
            {clearance?'Проход '+distance(clearance.actualMm,preferences.unit):'Проход'}
          </Text><Text style={styles.caption}>{clearance?'Минимум '+distance(clearance.minimumMm,preferences.unit):''}</Text></View>
        </Card>
        {!!notice&&<Card tone={notice.startsWith('Не удалось')?'alert':'green'}><Text style={styles.label}>{notice}</Text></Card>}
        <Summary estimate={plan.estimate} title={state.preview?'Итого в примерке':'Мебель'}/>
        {state.preview ? <>
          <Text style={styles.section}>Замена кровати</Text>
          {CATALOG.filter(item=>item.category==='bed').map(item=>{
            const installed=state.confirmed?.layout.find(p=>p.slotId===slot.slotId)?.catalogItemId===item.id;
            return <FurnitureRow key={item.id} item={item} active={item.id===slot.catalogItemId}
              hint={installed?'Уже в комнате':item.id===slot.catalogItemId?'Предпросмотр':'Примерить'}
              onPress={()=>{session.previewReplacement(slot.slotId,item.id);update();}}/>;
          })}
          {!!state.preview.violations.length&&<Card tone="alert">{state.preview.violations.map((v,i)=><Text key={i} style={styles.error}>{v.message}</Text>)}</Card>}
          <View style={styles.row}><Button wide label="Отмена" onPress={back}/>
            <Button wide label="Применить" primary disabled={!state.preview.canApply ||
              state.confirmed?.layout.find(p=>p.slotId===slot.slotId)?.catalogItemId===slot.catalogItemId}
              onPress={()=>{if(session.applyReplacement()){setNotice('Кровать заменена');update();}}}/></View>
        </> : <>
          <Text style={styles.section}>Мебель в комнате</Text>
          {plan.layout.map(p=><FurnitureRow key={p.slotId} item={itemOf(p)} active={p.slotId===slot.slotId} onPress={()=>pick(p.slotId)}/>)}
          <View style={styles.row}>
            <Button wide label="Переставить" onPress={()=>{const next=session.beginPlacement();if(next){setDraft(next);setPage('editor');}}}/>
            {activeItem.category==='bed'&&<Button wide label="Сменить размер" onPress={()=>{
              session.previewReplacement(slot.slotId,slot.catalogItemId==='bed-140'?'bed-160':'bed-140');setNotice('');update();
            }}/>}
          </View>
          <View style={styles.row}><Button wide label="Смета" onPress={()=>setPage('estimate')}/>
            <Button wide label={saving?'Сохраняем…':'Сохранить'} primary onPress={save} disabled={saving}/></View>
          <Button label="Изменить параметры" link onPress={()=>editRoom(plan.room,true)}/>
        </>}
      </>}
      {page==='editor'&&plan&&draft&&<Editor room={plan.room} initialSlot={selected} draft={draft} unit={preferences.unit} finish={()=>{setDraft(null);setPage('plan');update();}}/>}
      {page==='estimate'&&plan&&<>
        <Text style={styles.title}>Предварительная смета мебели</Text>
        <Text style={styles.caption}>Демо-каталог · {plan.estimate.lines.length} позиции</Text>
        {plan.estimate.lines.map(line=><FurnitureRow key={line.slotId} item={CATALOG.find(item=>item.id===line.catalogItemId)!}/>)}
        <Card><View style={styles.between}><Text style={styles.label}>Лимит бюджета</Text><Text style={styles.label}>{rubles(plan.estimate.budgetKopecks)}</Text></View></Card>
        <Summary estimate={plan.estimate}/>
        <Button label="К планировке" primary onPress={back}/>
      </>}
      {!!notice&&page==='home'&&<Card tone="alert"><Text style={styles.error}>{notice}</Text></Card>}
    </ScrollView>
    <Modal visible={menu!==null} animationType="slide" presentationStyle="fullScreen" onRequestClose={menuBack}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          {menu!=='menu'&&<Button label="‹ Меню" link onPress={menuBack}/>}
          <Text accessibilityRole="header" style={styles.brand}>
            {menu==='profile'?'Личный кабинет':menu==='settings'?'Настройки':menu==='guide'?'Как пользоваться':'Меню'}
          </Text>
          <Button label="Закрыть" link onPress={()=>setMenu(null)}/>
        </View>
        <ScrollView ref={menuScroll} automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {menu==='menu'&&<>
            <MenuRow icon="ЛК" title="Личный кабинет" subtitle={preferences.name||'Имя и сохранённая спальня'} onPress={()=>openPanel('profile')}/>
            <MenuRow icon="мм" title="Настройки" subtitle="Единицы измерения прохода" onPress={()=>openPanel('settings')}/>
            <MenuRow icon="?" title="Как пользоваться" subtitle="Размеры, расстановка и смета" onPress={()=>openPanel('guide')}/>
          </>}
          {menu==='profile'&&<>
            <Text style={styles.title}>{preferences.name||'Ваш профиль'}</Text>
            <Card>
              <Text style={styles.caption}>Имя на этом устройстве</Text>
              <TextInput accessibilityLabel="Имя" autoComplete="off" maxLength={40} style={styles.input}
                value={nameInput} onChangeText={setNameInput} placeholder="Введите имя" placeholderTextColor="#526759"
                returnKeyType="done"/>
              <Button label="Сохранить имя" primary disabled={!preferencesReady||preferencesBusy||nameInput.trim()===preferences.name}
                onPress={()=>{Keyboard.dismiss();void savePreferences({...preferences,name:nameInput.trim()});}}/>
            </Card>
            {savedInfo&&page==='home'&&<Button label="Открыть спальню" primary disabled={saving} onPress={openSaved}/>}
            <Text style={styles.section}>Сохранённая спальня</Text>
            <Card tone={savedInfo?'green':undefined}>
              {savedInfo?<><Text style={styles.label}>Моя спальня</Text><Text style={styles.caption}>{dimensions(savedInfo.room)}</Text>
                <Text style={styles.amount}>{rubles(savedInfo.estimate.totalKopecks)}</Text></>:
                <Text style={styles.copy}>{ready?'Сохраните планировку, и она появится здесь.':'Проверяем сохранение…'}</Text>}
            </Card>
          </>}
          {menu==='settings'&&<>
            <Text style={styles.title}>Единицы измерения</Text>
            <Card>
              <Text style={styles.label}>Ширина прохода</Text>
              <Text style={styles.caption}>На планировке и в редакторе мебели.</Text>
              <View style={styles.row}>{(['cm','mm'] as const).map(unit=><Button key={unit}
                label={unit==='cm'?'Сантиметры':'Миллиметры'} wide primary={preferences.unit===unit} selected={preferences.unit===unit}
                disabled={!preferencesReady||preferencesBusy}
                onPress={()=>{if(unit!==preferences.unit)void savePreferences({...preferences,unit});}}/>)}</View>
              <Text style={styles.caption}>Минимальный проход · {distance(600,preferences.unit)}</Text>
            </Card>
          </>}
          {menu==='guide'&&guideContent(true)}
          {!!menuMessage&&menu!=='menu'&&<Text accessibilityLiveRegion="polite"
            style={menuMessage.startsWith('Не удалось')?styles.error:styles.copy}>{menuMessage}</Text>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}
function MenuRow({icon,title,subtitle,onPress}: {icon:string;title:string;subtitle:string;onPress:()=>void}) {
  return <Pressable accessibilityRole="button" onPress={onPress}
    style={({pressed})=>[styles.furniture,pressed&&{opacity:.78}]}>
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.menuIcon}><Text style={styles.label}>{icon}</Text></View>
    <View style={styles.flex}><Text style={styles.section}>{title}</Text><Text style={styles.caption}>{subtitle}</Text></View>
    <Text style={styles.section}>›</Text>
  </Pressable>;
}
export default function App() {return <SafeAreaProvider><RoomVision/></SafeAreaProvider>;}
const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:'#F7F6EF'},
  header:{paddingHorizontal:18,minHeight:52,flexDirection:'row',alignItems:'center',gap:7,borderBottomWidth:1,borderBottomColor:'#E8E9DF'},
  content:{padding:18,paddingBottom:28,gap:12,alignSelf:'center',width:'100%',maxWidth:540},
  flex:{flex:1},row:{flexDirection:'row',flexWrap:'wrap',gap:8},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  brand:{fontSize:16,fontWeight:'700',color:'#254F3E',flex:1},
  title:{fontSize:29,lineHeight:34,fontWeight:'700',letterSpacing:-.5,color:'#19372A'},
  section:{fontSize:18,fontWeight:'700',color:'#19372A'},label:{fontSize:15,fontWeight:'600',color:'#19372A'},
  amount:{fontSize:25,letterSpacing:-.5,fontWeight:'700',color:'#19372A'},copy:{fontSize:16,lineHeight:22,color:'#455F51'},
  caption:{fontSize:13,lineHeight:18,color:'#526759'},error:{fontSize:14,lineHeight:20,color:'#95361D'},
  card:{backgroundColor:'#FFFFFF',borderRadius:14,padding:14,gap:6,borderWidth:1,borderColor:'#E9E9DF'},
  sceneCard:{backgroundColor:'#F0EDE2',borderColor:'#E9E4D4'},
  greenCard:{backgroundColor:'#E5EDE1',borderColor:'#DFE8DA'},
  alertCard:{backgroundColor:'#FBEBDD',borderColor:'#F3DDCC'},
  field:{minWidth:120,flexBasis:0,flexGrow:1,backgroundColor:'#fff',borderRadius:12,paddingHorizontal:12,paddingTop:8,paddingBottom:5,borderWidth:1,borderColor:'#E8EADF'},
  input:{paddingVertical:6,minHeight:42,fontSize:18,fontWeight:'600',color:'#19372A'},
  inputError:{borderBottomWidth:1,borderBottomColor:'#95361D'},
  button:{backgroundColor:'#E5EBE1',borderRadius:10,paddingHorizontal:12,minHeight:44,justifyContent:'center',alignItems:'center'},
  primary:{backgroundColor:'#254F3E'},buttonText:{fontSize:15,fontWeight:'700',color:'#19372A'},
  link:{backgroundColor:'transparent'},wide:{flex:1},onPrimary:{color:'#fff'},
  furniture:{backgroundColor:'#fff',minHeight:62,borderRadius:12,paddingHorizontal:13,paddingVertical:10,
    flexDirection:'row',alignItems:'center',gap:10,borderWidth:1,borderColor:'#E9E9DF'},
  furnitureActive:{borderColor:'#648773',backgroundColor:'#EAF0E6'},
  menuIcon:{width:42,height:42,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:'#E5EDE1'},
  opening:{minHeight:45,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  progress:{flexDirection:'row',gap:7},progressStep:{height:3,flex:1,borderRadius:3,backgroundColor:'#DCE3D8'},
  progressActive:{backgroundColor:'#356149'},
});
