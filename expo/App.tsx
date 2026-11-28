import { Bedroom } from './Bedroom.tsx';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, Modal, Platform, PanResponder, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { G, Rect, Line, Text as SvgText } from 'react-native-svg';
import { CATALOG, WALL_PAINTS, createRoomVision, exampleBedroom, generateLayout, previewReplacement, type Clearance, type PlacedItem, type RoomInput, type Wall } from '../backend/index.ts';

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

function TopView({room,layout,clearance,height,unit,pick}: {
  room:RoomInput;layout:PlacedItem[];clearance?:Clearance;height:number;unit:DistanceUnit;pick?:(slot:string)=>void
}) {
  const {widthMm:w,depthMm:d}=room;
  const scale=Math.min(232/w,227/d), left=(320-w*scale)/2, top=(350-d*scale)/2;
  const x=(mm:number)=>left+mm*scale, y=(mm:number)=>top+mm*scale;
  const bed=layout.find(p=>p.slotId===clearance?.slotId);
  const strip=bed&&clearance&&accessStrip(bed,clearance.actualMm);
  const warning=clearance&&clearance.actualMm<clearance.minimumMm;
  return <Svg width="100%" height={height} viewBox="0 0 320 320" accessibilityLabel="План комнаты сверху">
    <Rect x={left-3} y={top-3} width={w*scale+6} height={d*scale+6} fill={room.wallColor??WALL_PAINTS[0].color}/>
    <Rect x={left} y={top} width={w*scale} height={d*scale} fill="#E3C49B"/>
    {Array.from({length:Math.floor(d/210)},(_,i)=><Line key={i} x1={left} x2={x(w)} y1={y((i+1)*210)} y2={y((i+1)*210)} stroke="#BC9468" strokeWidth={.6}/>)}
    {[room.window,room.door].map((o,i)=>{
      const horizontal=o.wall==='north'||o.wall==='south';
      const ox=horizontal?o.offsetMm:o.wall==='west'?0:w;
      const oz=horizontal?(o.wall==='north'?0:d):o.offsetMm;
      return <Line key={i} x1={x(ox)} y1={y(oz)} x2={x(ox+(horizontal?o.widthMm:0))} y2={y(oz+(horizontal?0:o.widthMm))} stroke={i?'#AB7851':'#B9DAD0'} strokeWidth="4"/>;
    })}
    {strip&&<Rect x={x(strip.x)} y={y(strip.z)} width={strip.w*scale} height={strip.d*scale} fill={warning?'#ECB098':'#D8E7AD'}/>}
    {layout.map(slot=>{
      const [fw,fd]=footprint(slot),item=itemOf(slot),ox=x(slot.xMm),oz=y(slot.zMm),sw=fw*scale,sd=fd*scale;
      const turn=slot.rotationDeg;
      return <G key={slot.slotId} onPress={pick?()=>pick(slot.slotId):undefined}>
        <Rect x={ox} y={oz} width={sw} height={sd} fill={item.category==='bed'?'#91AB90':item.category==='desk'?'#BB9266':'#BB9468'} stroke="#8B795F" strokeWidth="1.4"/>
        {item.category==='bed'&&<G rotation={turn} originX={ox+sw/2} originY={oz+sd/2}>
          {[-1,1].map(side=><Rect key={side} x={ox+sw/2+side*item.widthMm*scale*.245-item.widthMm*scale*.22} y={oz+sd/2-item.depthMm*scale*.47} width={item.widthMm*scale*.44} height={item.depthMm*scale*.22} fill="#FFF6E4"/>)}
          {[.08,.14,.20].map(pos=><Line key={pos} x1={ox+sw/2-item.widthMm*scale*.47} x2={ox+sw/2+item.widthMm*scale*.47} y1={oz+sd/2-item.depthMm*scale*pos} y2={oz+sd/2-item.depthMm*scale*pos} stroke="#AABCA2" strokeWidth="1"/>)}
        </G>}
      </G>;
    })}
    {clearance&&strip&&(()=>{
      const label=distance(clearance.actualMm,unit), width=label.length*6.5+12, center=Math.max(width/2,Math.min(320-width/2,x(strip.x+strip.w/2)));
      const base=y(strip.z+strip.d*.37);
      return <G pointerEvents="none"><Rect x={center-width/2} y={base-12} width={width} height={20} rx={4} fill={warning?'#F5D4C2':'#E8F0C9'}/>
        <SvgText textAnchor="middle" x={center} y={base+2} fontSize="11" fontWeight="bold" fill="#183C30">{label}</SvgText></G>;
    })()}
  </Svg>;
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

function Button({label,onPress,primary,disabled,link,wide,selected,lime}: {
  label:string;onPress:()=>void;primary?:boolean;disabled?:boolean;link?:boolean;wide?:boolean;selected?:boolean;lime?:boolean
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress}
    style={({pressed})=>[styles.button,primary&&styles.primary,lime&&styles.limeButton,link&&styles.link,wide&&styles.wide,
      disabled&&{opacity:.43},pressed&&{opacity:.78}]}>
    <Text style={[styles.buttonText,primary&&styles.onPrimary]}>{label}</Text>
  </Pressable>;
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
  const {width}=useWindowDimensions();
  const sceneHeight=Math.min(width,540)-40;
  const [projection,setProjection]=useState<'3d'|'plan'>('3d');
  const [wallColor,setWallColor]=useState<string>(WALL_PAINTS[0].color);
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
    if(result.status==='ready'){setErrors({});setNotice('');pick('bed');setProjection('3d');setPage('plan');update();}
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
    setWallColor(room.wallColor??WALL_PAINTS[0].color);setInput(values(room));setDoor(room.door.wall);setWindow(room.window.wall);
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
    return {wallColor,widthMm:entry('widthMm'),depthMm:entry('depthMm'),heightMm:entry('heightMm'),budgetKopecks:entry('budgetKopecks'),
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
      setSavedInfo(snapshot);setProjection('3d');setPage('saved');setNotice('Проект сохранён на устройстве.');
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
    setMenu(null);setDraft(null);setProjection('3d');pick('bed');setNotice('');setPage('plan');update();
  }
  const clearanceSlot=state.confirmed?.clearances[0]?.slotId;
  const confirmedBed=state.confirmed?.layout.find(piece=>piece.slotId===clearanceSlot);
  const clearance=plan?.clearances[0];
  const guideCards=[
    ['Задайте размеры','Введите габариты комнаты и укажите, где находятся дверь и окно.'],
    ['Примерьте кровать','Выберите другую кровать. На плане сразу видно, сколько места останется для прохода.'],
    ['Проверьте смету','Сравните стоимость мебели с бюджетом. Сохранённая спальня появится на главной.'],
  ];
  function back() {
    if (page==='editor') { draft?.cancel();setDraft(null);setPage('plan');return; }
    if (state.preview) { session.cancelReplacement();setPage('sizes');update();return; }
    setNotice('');
    setPage(page==='estimate' || page==='sizes' || page==='saved' || (page==='form'&&formFromPlan) ? 'plan':'home');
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
    return <View>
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
    </View>;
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
  const home=page==='home';
  const savedPlan=home?savedInfo:null;
  const homeRoom=savedPlan?.room??demo;
  const homeLayout=savedPlan?.layout??exampleLayout;
  const homeClearance=savedPlan?.clearances[0]??(generatedDemo.status==='ready'?generatedDemo.plan.clearances[0]:undefined);
  const planning=page==='plan'||page==='sizes'||page==='saved';
  const preview=state.preview;
  const bed=plan?.layout.find(p=>itemOf(p).category==='bed');
  const over=(plan?.estimate.remainingKopecks??0)<0;
  const saved=page==='saved';
  const meters=(mm:number)=>String(mm/1000).replace('.',',');
  const roomSize=(r:RoomInput)=>meters(r.widthMm)+' × '+meters(r.depthMm)+' м';
  function openEditor() {
    const next=session.beginPlacement();
    if(next){setDraft(next);setMenu(null);setPage('editor');}
  }
  return <SafeAreaView style={[styles.safe,home&&styles.homeSafe]}>
    <StatusBar barStyle={home&&!menu?'light-content':'dark-content'}/>
    <ScrollView ref={screenScroll} automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled" style={styles.safe} contentContainerStyle={[styles.content,home&&styles.homeContent]}>
      {home ? <>
        <View style={styles.hero}>
          <View style={styles.between}><Text style={styles.wordmark}>ROOMVISION</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Меню" hitSlop={8} onPress={()=>openPanel('menu')} style={styles.heroMenu}><Text style={styles.lightText}>☰</Text></Pressable>
          </View>
          <Text style={[styles.title,styles.heroTitle]}>{savedPlan?'Моя спальня':'Спальня\nпо вашим меркам'}</Text>
          <Text style={styles.heroLead}>{savedPlan?'Сохранённая планировка':'Проверьте проход и стоимость мебели'}</Text>
          <View style={styles.heroScene}><Bedroom room={homeRoom} layout={homeLayout} orbitEnabled background="#22483C" height={sceneHeight} unit={preferences.unit} clearance={homeClearance}/></View>
          <View style={styles.between}><Text style={styles.heroMeta}>{savedPlan?'Мой проект':'Пример спальни'}</Text><Text style={styles.heroMeta}>{roomSize(homeRoom)}</Text></View>
        </View>
        <View style={styles.homeActions}>
          {savedPlan&&<Button label="Продолжить проект" lime disabled={saving} onPress={openSaved}/>}
          <Button label="Открыть пример" lime={!savedPlan} disabled={!ready} onPress={()=>showRoom(demo)}/>
          <Button label="Ввести свои размеры" disabled={!ready} onPress={()=>editRoom(demo,false)}/>
        </View>
      </> : <>
        <View style={styles.pageNav}>
          <Pressable accessibilityRole="button" accessibilityLabel="Назад" hitSlop={4} style={styles.navPill} onPress={back}><Text style={styles.navText}>‹ Назад</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Меню" hitSlop={5} style={styles.navPill} onPress={()=>openPanel('menu')}><Text style={styles.navText}>☰</Text></Pressable>
        </View>
      </>}
      {page==='guide' && guideContent(false)}
      {page==='form' && <>
        <View><Text style={styles.title}>Размеры спальни</Text><Text style={styles.caption}>Для планировки укажите размеры комнаты.</Text></View>
        <View style={styles.row}>{field('widthMm')}{field('depthMm')}</View>
        <View style={styles.row}>{field('heightMm')}{field('budgetKopecks')}</View>
        <View style={styles.surface}>{openingCard('door')}<View style={styles.rule}/>{openingCard('window')}</View>
        <View style={styles.surface}><Text style={styles.label}>Цвет стен</Text>
          <View style={styles.swatches}>{WALL_PAINTS.map(paint=><Pressable key={paint.color} accessibilityRole="radio"
            accessibilityLabel={paint.name} accessibilityState={{checked:wallColor===paint.color}} onPress={()=>setWallColor(paint.color)}
            style={[styles.swatchOption,wallColor===paint.color&&styles.currentPaint]}>
            <View style={[styles.swatch,{backgroundColor:paint.color}]}/><Text style={styles.paintLabel}>{paint.name}</Text>
          </Pressable>)}</View>
        </View>
        {!!notice&&<Card tone="alert"><Text style={styles.error}>{notice}</Text></Card>}
        <View style={styles.bottomActions}><Button label={formFromPlan?'Применить параметры':'Расставить мебель'} primary onPress={submit}/>
          {offerReplan&&<Button label="Подобрать новую расстановку" onPress={()=>showRoom(formRoom())}/>}
        </View>
      </>}
      {planning && plan && <>
        <View><Text style={styles.title}>Моя спальня</Text><Text style={styles.caption}>{roomSize(plan.room)} · {preview?'Предпросмотр':saved?'Мой проект':'Планировка'}</Text></View>
        <View style={styles.canvas}>
          {page==='sizes'||preview||projection==='plan'
            ? <TopView room={plan.room} layout={plan.layout} height={sceneHeight} clearance={clearance} unit={preferences.unit} pick={pick}/>
            : <Bedroom room={plan.room} layout={plan.layout} height={sceneHeight} unit={preferences.unit} orbitEnabled pick={pick} clearance={clearance}/>}
          {page==='plan'&&!preview&&<View style={styles.tabs}>{(['plan','3d'] as const).map(view=><Pressable key={view} accessibilityRole="tab" accessibilityState={{selected:projection===view}}
            onPress={()=>setProjection(view)} style={[styles.tab,projection===view&&styles.activeTab]}>
            <Text style={[styles.tabText,projection===view&&styles.activeTabText]}>{view==='plan'?'План':'Объём'}</Text></Pressable>)}</View>}
        </View>
        {page==='sizes'&&!preview&&bed ? <>
          <View style={styles.sizeSheet}><Text style={styles.section}>Размер кровати</Text>
            {CATALOG.filter(item=>item.category==='bed').map(item=>{
              const installed=bed.catalogItemId===item.id;
              return <View key={item.id} style={styles.sizeOption}><Text style={styles.caption}>{installed?'Сейчас в комнате':'Другой размер'}</Text>
                <Button label={(installed?'':'Примерить ')+item.widthMm/10+' × '+item.depthMm/10+' см'+(installed?' · '+rubles(item.priceKopecks):'')}
                  disabled={installed} primary={!installed} onPress={()=>{
                    session.previewReplacement(bed.slotId,item.id);setNotice('');update();
                  }}/></View>;
            })}
          </View>
          <Button label="‹ К планировке" onPress={back}/>
        </> : <>
          <View style={styles.stats}>
            <View style={styles.flex}><Text style={styles.statLabel}>ПРОХОД</Text>
              <Text style={[styles.amount,clearance&&clearance.actualMm<clearance.minimumMm&&styles.warningAmount]}>{clearance?distance(clearance.actualMm,preferences.unit):'—'}</Text>
              {clearance&&<Text style={styles.caption}>Минимум {distance(clearance.minimumMm,preferences.unit)}</Text>}
            </View>
            <View style={styles.flex}><Text style={styles.statLabel}>СМЕТА</Text><Text style={styles.amount}>{rubles(plan.estimate.totalKopecks)}</Text>
              <Text style={[styles.caption,over&&styles.error]}>{over?'Перерасход':'Остаток'} {rubles(Math.abs(plan.estimate.remainingKopecks))}</Text>
            </View>
          </View>
          {!!notice&&<Card tone={notice.startsWith('Не удалось')?'alert':'green'}><Text style={styles.label}>{notice}</Text></Card>}
          {preview ? <>
            {!!preview.violations.length&&<Card tone="alert">{preview.violations.map((v,i)=><Text key={i} style={styles.error}>{v.message}</Text>)}</Card>}
            <View style={styles.bottomActions}>
              {preview.canApply&&<Button label="Применить замену" primary onPress={()=>{if(session.applyReplacement()){setNotice('Кровать заменена');setPage('plan');update();}}}/>}
              <Button label={preview.canApply?'Отмена':'Оставить кровать '+(confirmedBed?itemOf(confirmedBed).widthMm/10+' см':'в комнате')}
                primary={!preview.canApply} onPress={()=>{session.cancelReplacement();setPage('plan');update();}}/>
            </View>
          </> : saved ? <View style={styles.bottomActions}><Button label="‹ На главную" onPress={()=>{setNotice('');setPage('home');}}/></View> : <View style={styles.bottomActions}>
            <Button label="Примерить кровать" primary onPress={()=>{setNotice('');setPage('sizes');}}/>
            <View style={styles.row}><Button wide label="Смета" onPress={()=>setPage('estimate')}/>
              <Button wide label={saving?'Сохраняем…':'Сохранить'} onPress={save} disabled={saving}/></View>
            <View style={styles.row}><Button wide label="Переставить" onPress={openEditor}/><Button wide label="Параметры" onPress={()=>editRoom(plan.room,true)}/></View>
            <Button label="‹ На главную" onPress={back}/>
          </View>}
        </>}
      </>}
      {page==='editor'&&plan&&draft&&<Editor room={plan.room} initialSlot={selected} draft={draft} unit={preferences.unit} finish={()=>{setDraft(null);setPage('plan');update();}}/>}
      {page==='estimate'&&plan&&<>
        <View><Text style={styles.title}>Смета спальни</Text><Text style={styles.caption}>Предварительные цены из демо-каталога</Text></View>
        <View style={styles.estimateHero}><Text style={styles.heroMeta}>Всего за мебель</Text><Text style={styles.total}>{rubles(plan.estimate.totalKopecks)}</Text>
          <Text style={styles.heroMeta}>{over?'Сверх бюджета':'Остаток бюджета'} {rubles(Math.abs(plan.estimate.remainingKopecks))}</Text></View>
        {plan.estimate.lines.map(line=><FurnitureRow key={line.slotId} item={CATALOG.find(item=>item.id===line.catalogItemId)!}/>)}
        <View style={styles.between}><Text style={styles.caption}>Бюджет</Text><Text style={styles.label}>{rubles(plan.estimate.budgetKopecks)}</Text></View>
        <View style={styles.bottomActions}><Button label="‹ К планировке" onPress={back}/></View>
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
const displayFace=Platform.select({ios:"Georgia",android:"serif",default:"serif"});
const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:'#F4EFE3'},
  homeSafe:{backgroundColor:'#102C24'},
  header:{paddingHorizontal:18,minHeight:52,flexDirection:'row',alignItems:'center',gap:8},
  content:{padding:20,paddingBottom:22,gap:14,alignSelf:'center',width:'100%',maxWidth:540,flexGrow:1},
  homeContent:{padding:0,paddingBottom:20,gap:0},
  hero:{backgroundColor:'#102C24',padding:20,paddingBottom:22,gap:11},
  wordmark:{fontSize:11,fontWeight:'700',letterSpacing:2.4,color:'#DCE8AE'},
  heroMenu:{minWidth:44,minHeight:36,alignItems:'flex-end',justifyContent:'center'},
  lightText:{color:'#F6F1E5',fontSize:22},
  heroTitle:{color:'#FFF9EC',fontSize:40,lineHeight:43},
  heroLead:{color:'#D4DECC',fontSize:14,lineHeight:19,marginBottom:5},
  heroScene:{borderRadius:16,backgroundColor:'#22483C',overflow:'hidden'},
  heroMeta:{color:'#E4E9D7',fontSize:13,lineHeight:19},
  homeActions:{padding:20,gap:10,flexGrow:1,justifyContent:'flex-end'},
  pageNav:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  navPill:{minHeight:34,minWidth:44,paddingHorizontal:12,alignItems:'center',justifyContent:'center',backgroundColor:'#E4E9D7',borderRadius:6},
  navText:{color:'#21463A',fontSize:13,fontWeight:'600'},
  canvas:{backgroundColor:'#102C24',borderRadius:14,overflow:'hidden',position:'relative'},
  tabs:{position:'absolute',top:9,left:9,flexDirection:'row',gap:5},
  tab:{backgroundColor:'#21463A',minHeight:38,minWidth:58,borderRadius:6,paddingHorizontal:10,justifyContent:'center',alignItems:'center'},
  activeTab:{backgroundColor:'#DEE9B3'},tabText:{color:'#F4EFE3',fontSize:13,fontWeight:'600'},activeTabText:{color:'#18392F'},
  stats:{flexDirection:'row',gap:18,paddingVertical:4},
  statLabel:{fontSize:10,letterSpacing:1.2,color:'#5C6D60',fontWeight:'700',marginBottom:5},
  warningAmount:{color:'#9A5035'},
  estimateHero:{backgroundColor:'#102C24',borderRadius:12,padding:18,gap:8},
  total:{fontFamily:displayFace,fontSize:44,color:'#FFF9EC',lineHeight:52},
  sizeSheet:{backgroundColor:'#FFF9EC',padding:16,borderRadius:10,gap:16},
  sizeOption:{gap:6},
  bottomActions:{marginTop:'auto',paddingTop:8,gap:8},
  surface:{padding:14,backgroundColor:'#FFF9EC',borderRadius:10,gap:10},
  rule:{height:1,backgroundColor:'#E2DCCB'},
  swatches:{flexDirection:'row',flexWrap:'wrap',gap:6},
  swatchOption:{minHeight:44,minWidth:65,borderWidth:1,borderColor:'transparent',borderRadius:6,padding:5,alignItems:'center',gap:3},
  currentPaint:{borderColor:'#234D3D'},
  swatch:{width:32,height:20,borderRadius:4,borderWidth:1,borderColor:'#AFA88F'},
  paintLabel:{fontSize:11,color:'#19382D'},
  flex:{flex:1},row:{flexDirection:'row',flexWrap:'wrap',gap:8},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  brand:{fontSize:16,fontWeight:'700',color:'#254F3E',flex:1},
  title:{fontFamily:displayFace,fontSize:34,lineHeight:39,fontWeight:'400',letterSpacing:-1,color:'#19382D'},
  section:{fontFamily:displayFace,fontSize:23,fontWeight:'400',color:'#19372A'},label:{fontSize:15,fontWeight:'600',color:'#19372A'},
  amount:{fontFamily:displayFace,fontSize:29,letterSpacing:-.7,fontWeight:'400',color:'#19372A'},copy:{fontSize:16,lineHeight:22,color:'#455F51'},
  caption:{fontSize:13,lineHeight:18,color:'#526759'},error:{fontSize:14,lineHeight:20,color:'#95361D'},
  card:{backgroundColor:'#FFF9EC',borderRadius:10,padding:14,gap:6,borderWidth:1,borderColor:'#E9E9DF'},
  sceneCard:{backgroundColor:'#F0EDE2',borderColor:'#E9E4D4'},
  greenCard:{backgroundColor:'#DEE9B3',borderColor:'#DFE8DA'},
  alertCard:{backgroundColor:'#FBEBDD',borderColor:'#F3DDCC'},
  field:{minWidth:120,flexBasis:0,flexGrow:1,backgroundColor:'#FFF9EC',borderRadius:7,paddingHorizontal:12,paddingTop:8,paddingBottom:5,borderWidth:1,borderColor:'#E8EADF'},
  input:{paddingVertical:6,minHeight:42,fontSize:18,fontWeight:'600',color:'#19372A'},
  inputError:{borderBottomWidth:1,borderBottomColor:'#95361D'},
  button:{backgroundColor:'#E4E9D7',borderRadius:7,paddingHorizontal:12,minHeight:44,justifyContent:'center',alignItems:'center'},
  limeButton:{backgroundColor:'#DCE9B3'},primary:{backgroundColor:'#183D31'},buttonText:{fontSize:15,fontWeight:'700',color:'#19372A'},
  link:{backgroundColor:'transparent'},wide:{flex:1},onPrimary:{color:'#fff'},
  furniture:{minHeight:60,paddingVertical:10,
    flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:1,borderBottomColor:'#DEDCCA'},
  furnitureActive:{borderColor:'#648773',backgroundColor:'#EAF0E6'},
  menuIcon:{width:42,height:42,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:'#E5EDE1'},
  opening:{minHeight:45,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  progress:{flexDirection:'row',gap:7},progressStep:{height:3,flex:1,borderRadius:3,backgroundColor:'#DCE3D8'},
  progressActive:{backgroundColor:'#356149'},
});
