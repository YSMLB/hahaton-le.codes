import { Bedroom } from './Bedroom.tsx';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, PanResponder, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { G, Path, Rect, Line, Text as SvgText } from 'react-native-svg';
import { CATALOG, WALL_PAINTS, effectiveItem, createRoomVision, exampleBedroom, generateLayout, previewReplacement, type Clearance, type PlacedItem, type RoomInput, type Wall } from '../backend/index.ts';

const projectKey = 'roomvision.project';
const preferencesKey = 'roomvision.preferences';
type DistanceUnit = 'cm'|'mm';
type ThemeMode='system'|'light'|'dark';
type Projection='3d'|'plan';
type Preferences={name:string;unit:DistanceUnit;theme:ThemeMode;projection:Projection;showClearance:boolean};
const defaults:Preferences={name:'',unit:'cm',theme:'system',projection:'3d',showClearance:true};
const themeContext=React.createContext(false);
const useDarkMode=()=>React.useContext(themeContext);
const useStyles=()=>useDarkMode()?darkStyles:lightStyles;
type MainTab = 'home'|'planner'|'profile';
const mainTabs = [
  {id:'home',label:'Основное',icon:'M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z'},
  {id:'planner',label:'Планировка',icon:'M3 3h18v18H3z M3 12h8 M14 3v9h7 M9 17v4'},
  {id:'profile',label:'Профиль',icon:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0z M4 21v-2a8 6 0 0 1 16 0v2'},
] as const;

function BottomTabs({active,onSelect,disabled}: {active:MainTab;onSelect:(tab:MainTab)=>void;disabled:boolean}) {
  const styles=useStyles();
  return <View style={styles.bottomBar}>{mainTabs.map(tab=>{
    const current=tab.id===active;
    const color=current?styles.bottomLabelActive.color:styles.bottomLabel.color;
    return <Pressable key={tab.id} accessibilityRole="tab" accessibilityLabel={tab.label}
      accessibilityState={{selected:current,disabled:tab.id==='planner'&&disabled}} disabled={tab.id==='planner'&&disabled} onPress={()=>onSelect(tab.id)} style={styles.bottomTab}>
      <View style={[styles.tabIcon,current&&styles.tabIconSelected]}><Svg width={20} height={20} viewBox="0 0 24 24">
        <Path d={tab.icon} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"/>
      </Svg></View>
      <Text style={[styles.bottomLabel,{color}]}>{tab.label}</Text>
    </Pressable>;
  })}</View>;
}

// The controls take their natural height. The room fills exactly the remaining canvas.
function RoomViewport({home=false,children}: {home?:boolean;children:(height:number)=>ReactNode}) {
  const styles=useStyles();
  const [height,setHeight]=useState(0);
  return <View style={[styles.canvas,styles.viewport,home&&styles.heroScene]}
    onLayout={e=>{const next=Math.round(e.nativeEvent.layout.height);if(next!==height)setHeight(next);}}>
    {height>0&&children(height)}
  </View>;
}

const distance = (mm:number,unit:DistanceUnit) => unit==='mm' ? mm+' мм' : String(mm/10).replace('.',',')+' см';
const demo = exampleBedroom();
const generatedDemo = generateLayout(demo);
const exampleLayout = generatedDemo.status === 'ready' ? generatedDemo.plan.layout : [];
const examplePreview = generatedDemo.status === 'ready'
  ? previewReplacement(generatedDemo.plan, 'bed', 'bed-160')
  : null;
const rubles = (amount: number) => (amount / 100).toLocaleString('ru-RU') + ' ₽';
const itemOf = (slot:PlacedItem) => effectiveItem(slot);
const furnitureSize=(item:typeof CATALOG[number])=>[item.widthMm,item.depthMm,item.heightMm]
  .map(mm=>String(mm/10).replace('.',',')).join(' × ')+' см';
const colors = { bed: '#88AA91', desk: '#D8B78F', wardrobe: '#BA9473', chair:'#CAAD78', tv:'#495456' };
const slots = { bed: 'Кровать', desk: 'Стол', wardrobe: 'Шкаф', chair:'Стул', tv:'Телевизор' };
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
        <Rect x={ox} y={oz} width={sw} height={sd} fill={colors[item.category]} stroke="#8B795F" strokeWidth="1.4"/>
        {item.category==='tv'&&<G rotation={turn} originX={ox+sw/2} originY={oz+sd/2}>
          <Rect x={ox+sw/2-item.widthMm*scale*.45} y={oz+sd/2-item.depthMm*scale*.12} width={item.widthMm*scale*.9} height={item.depthMm*scale*.24} fill="#293033"/>
        </G>}
        {item.category==='chair'&&<G rotation={turn} originX={ox+sw/2} originY={oz+sd/2}>
          <Rect x={ox+sw/2-item.widthMm*scale*.44} y={oz+sd/2-item.depthMm*scale*.44} width={item.widthMm*scale*.88} height={item.depthMm*scale*.17} rx={1} fill="#866949"/>
        </G>}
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
type MovePiece = (slot:PlacedItem, dxMm:number, dzMm:number)=>void;

function DraggablePiece({slot,scale,selected,onSelect,onMove}:{
  slot:PlacedItem;scale:number;selected:boolean;onSelect:()=>void;onMove:MovePiece;
}) {
  const live=useRef({slot,scale,onSelect,onMove});
  live.current={slot,scale,onSelect,onMove};
  const origin=useRef(slot);
  const drag=React.useMemo(()=>PanResponder.create({
    onStartShouldSetPanResponder:()=>true,
    onPanResponderGrant:()=>{origin.current=live.current.slot;live.current.onSelect();},
    onPanResponderMove:(_,g)=>live.current.onMove(origin.current,g.dx/live.current.scale,g.dy/live.current.scale),
    onPanResponderRelease:(_,g)=>live.current.onMove(origin.current,g.dx/live.current.scale,g.dy/live.current.scale),
    onPanResponderTerminationRequest:()=>false,
    onPanResponderTerminate:()=>live.current.onMove(origin.current,0,0),
  }),[]);
  const [w,d]=footprint(slot), category=itemOf(slot).category;
  const shortName={bed:'Кр',wardrobe:'Ш',desk:'Ст',chair:'Стул',tv:'ТВ'}[category];
  const label=w*scale>=slots[category].length*8+8?slots[category]:shortName;
  return <View {...drag.panHandlers} accessibilityLabel={slots[category]} style={{
    position:'absolute',left:slot.xMm*scale,top:slot.zMm*scale,width:w*scale,height:d*scale,
    alignItems:'center',justifyContent:'center',borderRadius:3,backgroundColor:colors[category],
    overflow:'hidden',borderColor:selected?'#173B2E':'#826E58',borderWidth:selected?2.5:1,zIndex:selected?2:1,
  }}><View pointerEvents="none"><Text numberOfLines={1} adjustsFontSizeToFit style={{color:category==='tv'?'#FFFFFF':'#14281F',fontWeight:'700',fontSize:12}}>{label}</Text></View></View>;
}

function Editor({ room, initialSlot, draft, finish, unit, backRef }: { room: RoomInput; initialSlot: string; draft: Draft; finish:()=>void; unit:DistanceUnit; backRef?:React.RefObject<(()=>boolean)|null> }) {
  const styles=useStyles();
  const [panel,setPanel]=useState<'plan'|'items'|'size'>('plan');
  const [message,setMessage]=useState('');
  const [fields,setFields]=useState({widthMm:'',depthMm:'',heightMm:''});
  const [adding,setAdding]=useState<'chair'|'tv'|null>(null);
  useEffect(()=>{
    if(!backRef)return;
    backRef.current=()=>{
      if(panel==='plan')return false;
      Keyboard.dismiss();setMessage('');setPanel(panel==='size'?'items':'plan');return true;
    };
    return ()=>{backRef.current=null;};
  },[panel,backRef]);
  const [selected,setSelected]=useState(initialSlot);
  const [state,setState]=useState(draft.state);
  const [area,setArea]=useState({width:240,height:160});
  const scale=Math.max(.001,Math.min((area.width-12)/room.widthMm,(area.height-12)/room.depthMm));
  const piece=state.layout.find(p=>p.slotId===selected)??state.layout[0];
  function move(slot:PlacedItem,dxMm:number,dzMm:number){
    setMessage('');
    const [w,d]=footprint(slot);
    const clamp=(v:number,max:number)=>Math.max(0,Math.min(max,Math.round(v/10)*10));
    draft.move(slot.slotId,clamp(slot.xMm+dxMm,room.widthMm-w),clamp(slot.zMm+dzMm,room.depthMm-d));
    setState(draft.state());
  }
  const actions=[
    {label:'←',name:'Сдвинуть влево',x:-100,z:0},{label:'↑',name:'Сдвинуть вверх',x:0,z:-100},
    {label:'↓',name:'Сдвинуть вниз',x:0,z:100},{label:'→',name:'Сдвинуть вправо',x:100,z:0},
  ];
  const gap=state.clearances[0];
  const current=itemOf(piece);
  const axes=[['widthMm','Ширина'],['depthMm','Глубина'],['heightMm','Высота']] as const;
  function editSize(slot:PlacedItem, optional:'chair'|'tv'|null=null) {
    setAdding(optional);
    const item=itemOf(slot);
    setFields({widthMm:String(item.widthMm/10),depthMm:String(item.depthMm/10),heightMm:String(item.heightMm/10)});
    if(!optional)setSelected(slot.slotId);
    setMessage('');setPanel('size');
  }
  function acceptSize() {
    const mm=(v:string)=>/^\d+([.,]\d)?$/.test(v.trim())?Math.round(Number(v.replace(',','.'))*10):NaN;
    const size={widthMm:mm(fields.widthMm),depthMm:mm(fields.depthMm),heightMm:mm(fields.heightMm)};
    if(!Object.values(size).every(v=>Number.isSafeInteger(v)&&v>0)){setMessage('Введите положительные размеры в сантиметрах с точностью до 1 мм.');return;}
    if(adding){
      if(!draft.add(adding,size)){setMessage('Нет свободного места. Уменьшите размеры или передвиньте мебель.');return;}
      setSelected(adding);setAdding(null);
    }else if(!draft.resize(piece.slotId,size)){setMessage('Предмет с такими размерами не помещается в комнате.');return;}
    Keyboard.dismiss();setState(draft.state());setPanel('plan');setMessage('');
  }
  if(panel==='size')return <View style={{flex:1,gap:8}}>
    <Text style={styles.section}>{slots[adding??current.category]} · размеры</Text>
    <Text style={styles.caption}>Размеры предмета до поворота, в сантиметрах.</Text>
    <ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {axes.map(([key,label])=><View key={key} style={{marginBottom:6}}>
        <Text style={styles.caption}>{label}, см</Text><TextInput accessibilityLabel={label+', см'} style={styles.input}
          value={fields[key]} keyboardType="decimal-pad" onChangeText={value=>setFields(prev=>({...prev,[key]:value}))}/>
      </View>)}
      {!adding&&(current.category==='chair'||current.category==='tv')&&<Button label="Убрать из комнаты" onPress={()=>{
        if(draft.remove(piece.slotId)){Keyboard.dismiss();setState(draft.state());setSelected('bed');setMessage('');setPanel('items');}
      }}/>}
      {!!message&&<Text style={styles.error}>{message}</Text>}
    </ScrollView>
    <View style={styles.row}><Button wide label="Назад" onPress={()=>{Keyboard.dismiss();setPanel('items');setMessage('');}}/><Button wide primary label="Готово" onPress={acceptSize}/></View>
  </View>;
  if(panel==='items')return <View style={{flex:1,gap:6}}>
    <Text style={styles.section}>Мебель и размеры</Text>
    <View style={{flex:1,gap:4}}>{state.layout.map(slot=>{
      const item=itemOf(slot);
      return <Pressable key={slot.slotId} accessibilityRole="button" accessibilityLabel={'Размеры: '+slots[item.category]} onPress={()=>editSize(slot)}
        style={[styles.between,{minHeight:44}]}><Text style={styles.label}>{slots[item.category]}</Text>
        <Text style={styles.caption}>{item.widthMm/10} × {item.depthMm/10} × {item.heightMm/10} см ›</Text></Pressable>;
    })}
    {(['chair','tv'] as const).filter(kind=>!state.layout.some(s=>itemOf(s).category===kind)).map(kind=><Button key={kind}
      label={'Добавить: '+slots[kind]} onPress={()=>{
        editSize({slotId:kind,catalogItemId:kind,rotationDeg:0,xMm:0,zMm:0},kind);
      }}/>)}
    {!!message&&<Text style={styles.error}>{message}</Text>}
    </View><Button label="К расстановке" onPress={()=>{setPanel('plan');setMessage('');}}/>
  </View>;
  return <View style={{flex:1,gap:6}}>
    <View style={styles.between}><Text style={styles.section}>Расстановка</Text>
      <Button label="Мебель и размеры" onPress={()=>{setMessage('');setPanel('items');}}/></View>
    <Text style={styles.caption}>Перетащите мебель на плане или сдвигайте стрелками по 10 см.</Text>
    <View style={{flex:1,minHeight:60,overflow:'hidden',backgroundColor:'#183B30',borderRadius:12,alignItems:'center',justifyContent:'center'}}
      onLayout={e=>{const {width,height}=e.nativeEvent.layout;setArea(prev=>prev.width===width&&prev.height===height?prev:{width,height});}}>
      <View style={{width:room.widthMm*scale,height:room.depthMm*scale,overflow:'hidden',backgroundColor:'#EBDFC8'}}>
        {[room.door,room.window].map((opening,i)=>{
          const h=opening.wall==='north'||opening.wall==='south';
          return <View key={i} pointerEvents="none" style={{position:'absolute',
            left:h?opening.offsetMm*scale:opening.wall==='west'?0:room.widthMm*scale-4,
            top:!h?opening.offsetMm*scale:opening.wall==='north'?0:room.depthMm*scale-4,
            width:h?opening.widthMm*scale:4,height:h?4:opening.widthMm*scale,backgroundColor:i?'#428997':'#A26747'}}/>;
        })}
        {state.layout.map(slot=><DraggablePiece key={slot.slotId} slot={slot} selected={selected===slot.slotId} scale={scale}
          onSelect={()=>setSelected(slot.slotId)} onMove={move}/>)}
      </View>
    </View>
    <View style={styles.row}>{state.layout.length>3?<Button wide label={slots[current.category]+' · изменить размеры'} onPress={()=>editSize(piece)}/>:state.layout.map(slot=><Button key={slot.slotId} wide label={slots[itemOf(slot).category]}
      primary={slot.slotId===selected} selected={slot.slotId===selected} onPress={()=>setSelected(slot.slotId)}/>)}</View>
    <View style={styles.row}>{actions.map(a=><Pressable key={a.name} accessibilityRole="button" accessibilityLabel={a.name}
      style={[styles.button,styles.wide]} onPress={()=>move(piece,a.x,a.z)}><Text style={styles.label}>{a.label}</Text></Pressable>)}
      <Pressable accessibilityRole="button" accessibilityLabel="Повернуть на 90°" style={styles.button}
        onPress={()=>{setMessage(draft.rotate(piece.slotId)?'':'Для поворота не хватает места.');setState(draft.state());}}><Text style={styles.label}>↻ 90°</Text></Pressable>
    </View>
    <Text accessibilityLiveRegion="polite" style={state.violations.length?styles.error:styles.caption}>
      {message||state.violations[0]?.message||('X '+distance(piece.xMm,unit)+' · Z '+distance(piece.zMm,unit)+(gap?' · Проход '+distance(gap.actualMm,unit):''))}
    </Text>
    <View style={styles.row}><Button wide label="Отмена" onPress={()=>{draft.cancel();finish();}}/>
      <Button wide label="Применить" primary disabled={!!state.violations.length} onPress={()=>{if(draft.apply())finish();}}/></View>
  </View>;
}

function Card({children,tone}: {children:ReactNode;tone?:'green'|'alert'|'scene'}) {
  const styles=useStyles();
  return <View style={[styles.card,tone==='green'&&styles.greenCard,tone==='alert'&&styles.alertCard,tone==='scene'&&styles.sceneCard]}>{children}</View>;
}

function Button({label,onPress,primary,disabled,link,wide,selected,lime}: {
  label:string;onPress:()=>void;primary?:boolean;disabled?:boolean;link?:boolean;wide?:boolean;selected?:boolean;lime?:boolean
}) {
  const styles=useStyles();
  return <Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress}
    style={({pressed})=>[styles.button,primary&&styles.primary,lime&&styles.limeButton,link&&styles.link,wide&&styles.wide,
      disabled&&{opacity:.43},pressed&&{opacity:.78}]}>
    <Text style={[styles.buttonText,primary&&styles.onPrimary,lime&&styles.onLime]}>{label}</Text>
  </Pressable>;
}

const dimensions = (room:RoomInput) => [room.widthMm,room.depthMm,room.heightMm]
  .map(mm=>String(mm/1000).replace('.',',')).join(' × ')+' м';

function FurnitureRow({item,active,hint,onPress}: {item:typeof CATALOG[number];active?:boolean;hint?:string;onPress?:()=>void}) {
  const styles=useStyles();
  const body=<>
    <View style={styles.flex}><Text style={styles.label}>{slots[item.category]}</Text>
      <Text style={styles.caption}>{furnitureSize(item)}{hint?' · '+hint:''}</Text></View>
    <Text style={styles.label}>{rubles(item.priceKopecks)}</Text>
  </>;
  if(!onPress)return <View style={styles.furniture}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityState={{selected:active}} onPress={onPress}
    style={({pressed})=>[styles.furniture,active&&styles.furnitureActive,pressed&&{opacity:.8}]}>{body}</Pressable>;
}

function RoomDiagram({room}: {room:RoomInput}) {
  const styles=useStyles();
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
  const [activeTab,setActiveTab]=useState<MainTab>('home');
  const [workPage,setWorkPage]=useState('plan');
  const [profilePage,setProfilePage]=useState<'profile'|'settings'|'guide'>('profile');
  const prevTab=useRef<MainTab>('home');
  const plannerStarted=useRef(false);
  const page=activeTab==='planner'?workPage:activeTab;
  function setPage(next:string) {
    if(next==='home'){setActiveTab('home');return;}
    plannerStarted.current=true;setWorkPage(next);setActiveTab('planner');
  }
  const [projection,setProjection]=useState<'3d'|'plan'>('3d');
  const [wallColor,setWallColor]=useState<string>(WALL_PAINTS[0].color);
  const [cache]=useState(()=>new Map<string,string>());
  const [session]=useState(()=>createRoomVision({
    getItem:key=>cache.get(key)??null, setItem:(key,value)=>{cache.set(key,value);},
  }));
  const [savedInfo,setSavedInfo]=useState<ReturnType<Session['getState']>['confirmed']>(null);
  const [ready,setReady]=useState(false);
  const screenScroll=useRef<React.ComponentRef<typeof ScrollView>>(null);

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
  const editorBack=useRef<(()=>boolean)|null>(null);
  const [saving,setSaving]=useState(false);
  const [guide,setGuide]=useState(0);


  const [preferences,setPreferences]=useState<Preferences>(defaults);
  const systemScheme=useColorScheme();
  const dark=preferences.theme==='system'?systemScheme==='dark':preferences.theme==='dark';
  const styles=dark?darkStyles:lightStyles;
  const [settingsSection,setSettingsSection]=useState<'appearance'|'room'|'name'>('appearance');
  const [savedAt,setSavedAt]=useState('');
  const [preferencesReady,setPreferencesReady]=useState(false);
  const [nameInput,setNameInput]=useState('');
  const [preferencesBusy,setPreferencesBusy]=useState(false);
  const [profileMessage,setProfileMessage]=useState('');
  const preferenceWrite=useRef(false);
  const projectWrite=useRef(false);
  useEffect(()=>{screenScroll.current?.scrollTo({y:0,animated:false});},[page]);

  useEffect(()=>{
    let live=true;
    AsyncStorage.getItem(projectKey).then(raw=>{
      if(!live)return;
      if(raw)cache.set(projectKey,raw);
      const result=session.loadProject();
      if(result.status==='loaded'){setSavedInfo(session.getState().confirmed);setSavedAt(result.project.updatedAt);}
      else if(result.status==='unavailable')setNotice('Не удалось открыть сохранённую спальню.');
    }).catch(()=>{if(live)setNotice('Не удалось прочитать сохранение.');}).finally(()=>{if(live)setReady(true);});
    AsyncStorage.getItem(preferencesKey).then(raw=>{
      if(!live||!raw)return;
      const value=JSON.parse(raw) as Partial<Preferences>|null;
      setProjection(value?.projection==='plan'?'plan':'3d');
      setNameInput(typeof value?.name==='string'?value.name.trim().slice(0,40):'');
      setPreferences({
        name:typeof value?.name==='string'?value.name.trim().slice(0,40):'',
        unit:value?.unit==='mm'?'mm':'cm',
        theme:value?.theme==='light'||value?.theme==='dark'?value.theme:'system',
        projection:value?.projection==='plan'?'plan':'3d',
        showClearance:value?.showClearance!==false,
      });
    }).catch(()=>{}).finally(()=>{if(live)setPreferencesReady(true);});
    return ()=>{live=false;};
  },[cache,session]);
  async function savePreferences(next:Preferences) {
    if(preferenceWrite.current||!preferencesReady)return;
    preferenceWrite.current=true;
    setPreferencesBusy(true);
    setProfileMessage('');
    try {
      await AsyncStorage.setItem(preferencesKey,JSON.stringify(next));
      if(next.projection!==preferences.projection)setProjection(next.projection);
      setPreferences(next);
      setProfileMessage('Изменения сохранены.');
    } catch {
      setProfileMessage('Не удалось сохранить. Попробуйте ещё раз.');
    } finally {
      preferenceWrite.current=false;
      setPreferencesBusy(false);
    }
  }
  const state=session.getState(), plan=state.preview?.plan??state.confirmed;
  function showRoom(room:unknown, keepLayout=false) {
    const result=keepLayout?session.updateRoom(room):session.generate(room);
    setOfferReplan(false);
    if(result.status==='ready'){draft?.cancel();setDraft(null);setErrors({});setNotice('');pick('bed');setProjection(preferences.projection);setPage('plan');update();}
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
    draft?.cancel();setDraft(null);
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
      const savedData=cache.get(projectKey)!;
      await AsyncStorage.setItem(projectKey,savedData);
      setSavedAt(JSON.parse(savedData).updatedAt);
      setSavedInfo(snapshot);setProjection(preferences.projection);setWorkPage('saved');setNotice('Проект сохранён на устройстве.');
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
    setDraft(null);setProjection(preferences.projection);pick('bed');setNotice('');setPage('plan');update();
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
    if(activeTab==='profile'){if(profilePage!=='profile')setProfilePage('profile');else setActiveTab(prevTab.current);return;}
    if (page==='editor') { if(editorBack.current?.())return;draft?.cancel();setDraft(null);setPage('plan');return; }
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
        keyboardType="decimal-pad" keyboardAppearance={dark?'dark':'light'} value={input[key]} onChangeText={v=>setInput(previous=>({...previous,[key]:v}))}/>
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
  function guideContent() {
    const step=guide, setStep=setGuide;
    const last=step===guideCards.length-1;
    const guidePlan=step===1&&examplePreview?.status==='preview'
      ? examplePreview.plan : generatedDemo.status==='ready'?generatedDemo.plan:null;
    return <>
      <View style={styles.progress}>{guideCards.map((_,i)=><View key={i} style={[styles.progressStep,i<=step&&styles.progressActive]}/>)}</View>
      <Text style={styles.caption}>Шаг {step+1} из {guideCards.length}</Text>
      <Text style={styles.title}>{guideCards[step][0]}</Text>
      <Card tone="scene">{step===0
        ? <RoomDiagram room={demo}/>
        : <Bedroom height={140} room={demo} layout={guidePlan?.layout??exampleLayout} clearance={guidePlan?.clearances[0]}/>}
        {step===1&&<Text style={styles.error}>70 → 50 см · минимум 60 см</Text>}
        {last&&<Text style={styles.amount}>69 700 ₽</Text>}
      </Card>
      <Text style={styles.copy}>{guideCards[step][1]}</Text>
      <View style={styles.row}>
        {step>0&&<Button label="Предыдущий шаг" wide onPress={()=>setStep(step-1)}/>}
        <Button primary wide label={last?'В профиль':'Дальше'} onPress={()=>{
          if(!last)setStep(step+1);
          else setProfilePage('profile');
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
  const profilePlan=savedInfo??state.confirmed;
  const meters=(mm:number)=>String(mm/1000).replace('.',',');
  const roomSize=(r:RoomInput)=>meters(r.widthMm)+' × '+meters(r.depthMm)+' м';
  function openEditor() {
    const next=session.beginPlacement();
    if(next){setDraft(next);setPage('editor');}
  }
  function editItem(id:string) {pick(id);openEditor();}
  function chooseTab(tab:MainTab) {
    if(tab===activeTab)return;
    Keyboard.dismiss();
    if(tab==='profile'){
      prevTab.current=activeTab;
      setProfilePage('profile');
      setProfileMessage('');
    }
    if(tab==='planner'&&!plannerStarted.current) {
      if(!session.getState().confirmed&&session.generate(demo).status!=='ready')return;
      openEditor();
      return;
    }
    setActiveTab(tab);
  }
  return <themeContext.Provider value={dark}><SafeAreaView edges={['top','left','right']} style={[styles.safe,home&&styles.homeSafe]}>
    <StatusBar barStyle={home||dark?'light-content':'dark-content'}/>
    <KeyboardAvoidingView style={styles.screenBody} behavior={Platform.OS==='ios'?'padding':undefined}>
    <View style={[styles.content,home&&styles.homeContent,page==='editor'&&styles.hidden]}>
      {home ? <>
        <View style={styles.hero}>
          <Text style={styles.wordmark}>ROOMVISION</Text>
          <Text style={[styles.title,styles.heroTitle]}>{savedPlan?'Моя спальня':'Спальня\nпо вашим меркам'}</Text>
          <Text style={styles.heroLead}>{savedPlan?'Сохранённая планировка':'Проверьте проход и стоимость мебели'}</Text>
          <RoomViewport home>{height=><Bedroom room={homeRoom} layout={homeLayout} orbitEnabled background={dark?palette.dark.scene:palette.light.scene} height={height} unit={preferences.unit} clearance={preferences.showClearance?homeClearance:undefined}/>}</RoomViewport>
          <View style={styles.between}><Text style={styles.heroMeta}>{savedPlan?'Мой проект':'Пример спальни'}</Text><Text style={styles.heroMeta}>{roomSize(homeRoom)}</Text></View>
        </View>
        <View style={styles.homeActions}>
          {(draft||workPage==='form')&&<Button label="Вернуться к редактированию" lime onPress={()=>chooseTab('planner')}/>}
          {savedPlan&&!draft&&workPage!=='form'&&<Button label="Продолжить проект" lime disabled={saving} onPress={openSaved}/>}
          <Button label="Открыть пример" lime={!savedPlan} disabled={!ready} onPress={()=>showRoom(demo)}/>
          <Button label="Ввести свои размеры" disabled={!ready} onPress={()=>editRoom(demo,false)}/>
        </View>
      </> : null}
      {activeTab==='planner'&&page!=='plan'&&page!=='editor'&&<Pressable accessibilityRole="button" accessibilityLabel="Назад" style={styles.navPill} onPress={back}><Text style={styles.navText}>‹ Назад</Text></Pressable>}
      {page==='form' && <>
        <View><Text style={styles.title}>Размеры спальни</Text><Text style={styles.caption}>Для планировки укажите размеры комнаты.</Text></View>
        <ScrollView ref={screenScroll} style={styles.formBody} contentContainerStyle={styles.formFields} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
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
        </ScrollView>
        <View style={styles.bottomActions}><Button label={formFromPlan?'Применить параметры':'Расставить мебель'} primary onPress={submit}/>
          {offerReplan&&<Button label="Подобрать новую расстановку" onPress={()=>showRoom(formRoom())}/>}
        </View>
      </>}
      {planning && plan && <>
        <View><Text style={styles.title}>Моя спальня</Text><Text style={styles.caption}>{roomSize(plan.room)} · {preview?'Предпросмотр':saved?'Мой проект':'Планировка'}</Text></View>
        <RoomViewport>{sceneHeight=><>
          {page==='sizes'||preview||projection==='plan'
            ? <TopView room={plan.room} layout={plan.layout} height={sceneHeight} clearance={preferences.showClearance?clearance:undefined} unit={preferences.unit} pick={page==='plan'&&!preview?editItem:undefined}/>
            : <Bedroom room={plan.room} layout={plan.layout} height={sceneHeight} unit={preferences.unit} orbitEnabled pick={page==='plan'&&!preview?editItem:undefined} clearance={preferences.showClearance?clearance:undefined}/>}
          {page==='plan'&&!preview&&<View style={styles.tabs}>{(['plan','3d'] as const).map(view=><Pressable key={view} accessibilityRole="tab" accessibilityState={{selected:projection===view}}
            onPress={()=>setProjection(view)} style={[styles.tab,projection===view&&styles.activeTab]}>
            <Text style={[styles.tabText,projection===view&&styles.activeTabText]}>{view==='plan'?'План':'Объём'}</Text></Pressable>)}</View>}
        </>}</RoomViewport>
        {page==='sizes'&&!preview&&bed ? <>
          <View style={styles.sizeSheet}><Text style={styles.section}>Размер кровати</Text>
            <Text style={styles.caption}>Сейчас в комнате · {furnitureSize(itemOf(bed))}</Text>
            {CATALOG.filter(item=>item.category==='bed').map(item=>{
              const actual=itemOf(bed);
              const installed=item.id===actual.id&&item.widthMm===actual.widthMm&&item.depthMm===actual.depthMm&&item.heightMm===actual.heightMm;
              return <Button key={item.id} label={(installed?'В комнате · ':'Примерить ')+furnitureSize(item)}
                disabled={installed} primary={!installed} onPress={()=>{
                  session.previewReplacement(bed.slotId,item.id);setNotice('');update();
                }}/>;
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
              <Button label={preview.canApply?'Отмена':'Оставить кровать '+(confirmedBed?furnitureSize(itemOf(confirmedBed)):'в комнате')}
                primary={!preview.canApply} onPress={()=>{session.cancelReplacement();setPage('plan');update();}}/>
            </View>
          </> : saved ? <View style={styles.bottomActions}><Button label="‹ На главную" onPress={()=>{setNotice('');setPage('home');}}/></View> : <View style={styles.bottomActions}>
            <Button label="Расставить мебель" primary onPress={openEditor}/>
            <View style={styles.row}><Button wide label="Примерить кровать" onPress={()=>{setNotice('');setPage('sizes');}}/><Button wide label="Параметры" onPress={()=>editRoom(plan.room,true)}/></View>
            <View style={styles.row}><Button wide label="Смета" onPress={()=>setPage('estimate')}/>
              <Button wide label={saving?'Сохраняем…':'Сохранить'} onPress={save} disabled={saving}/></View>
          </View>}
        </>}
      </>}
      {page==='estimate'&&plan&&<>
        <View><Text style={styles.title}>Смета спальни</Text><Text style={styles.caption}>Предварительные цены из демо-каталога</Text></View>
        <View style={styles.estimateHero}><Text style={styles.heroMeta}>Всего за мебель</Text><Text style={styles.total}>{rubles(plan.estimate.totalKopecks)}</Text>
          <Text style={styles.heroMeta}>{over?'Сверх бюджета':'Остаток бюджета'} {rubles(Math.abs(plan.estimate.remainingKopecks))}</Text></View>
        <ScrollView style={styles.formBody} contentContainerStyle={styles.itemList}>
          {plan.layout.map(piece=><FurnitureRow key={piece.slotId} item={itemOf(piece)} hint={piece.dimensions?'Свои размеры':undefined}/>)}
        </ScrollView>
        <View style={styles.between}><Text style={styles.caption}>Бюджет</Text><Text style={styles.label}>{rubles(plan.estimate.budgetKopecks)}</Text></View>
        <View style={styles.bottomActions}><Button label="‹ К планировке" onPress={back}/></View>
      </>}
      {!!notice&&page==='home'&&<Card tone="alert"><Text style={styles.error}>{notice}</Text></Card>}
      {page==='profile'&&<>
        {profilePage==='profile'?<>
          <Text style={styles.title}>{preferences.name||'Профиль'}</Text>
          {profilePlan ? <View style={styles.profileSummary}>
            <View><Text style={styles.section}>{savedInfo?'Сохранённая спальня':'Спальня в работе'}</Text>
              <Text style={styles.caption}>{savedInfo&&savedAt?'На устройстве · '+new Date(savedAt).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Текущая планировка'}</Text></View>
            <View style={styles.profileFacts}>
              {[
                ['Площадь',(profilePlan.room.widthMm*profilePlan.room.depthMm/1e6).toLocaleString('ru-RU',{maximumFractionDigits:2})+' м²'],
                ['Предметы',String(profilePlan.layout.length)],
                ['Стоимость',rubles(profilePlan.estimate.totalKopecks)],
                [profilePlan.estimate.remainingKopecks<0?'Сверх бюджета':'Остаток бюджета',rubles(Math.abs(profilePlan.estimate.remainingKopecks))],
              ].map(([label,value])=><View key={label} style={styles.fact}><Text style={styles.caption}>{label}</Text><Text style={styles.label}>{value}</Text></View>)}
            </View>
            <Text style={styles.caption}>{roomSize(profilePlan.room)} · стены {WALL_PAINTS.find(p=>p.color.toLowerCase()===(profilePlan.room.wallColor??WALL_PAINTS[0].color).toLowerCase())?.name.toLowerCase()??profilePlan.room.wallColor}</Text>
            <Button label={workPage==='form'||draft||!savedInfo?'Продолжить планировку':'Открыть спальню'} primary
              onPress={()=>workPage==='form'||draft||!savedInfo?chooseTab('planner'):openSaved()}/>
          </View>:<Card><Text style={styles.section}>Моя спальня</Text><Text style={styles.copy}>{ready?'Введите размеры, чтобы собрать свою планировку.':'Открываем сохранение…'}</Text>
            <Button label="Создать спальню" disabled={!ready} primary onPress={()=>editRoom(demo,false)}/></Card>}
          <ProfileRow icon="⚙" title="Настройки" subtitle="Тема, план комнаты и имя" onPress={()=>{setProfileMessage('');setNameInput(preferences.name);setSettingsSection('appearance');setProfilePage('settings');}}/>
          <ProfileRow icon="?" title="Как пользоваться" subtitle="Размеры, расстановка и смета" onPress={()=>{setGuide(0);setProfilePage('guide');}}/>
        </>:<>
          <Pressable accessibilityRole="button" accessibilityLabel="Назад в профиль" style={styles.navPill} onPress={back}><Text style={styles.navText}>‹ Профиль</Text></Pressable>
          {profilePage==='guide'?guideContent():<>
            <Text style={styles.title}>Настройки</Text>
            <View style={styles.row}>{([['appearance','Вид'],['room','План'],['name','Имя']] as const).map(([id,label])=>
              <Button key={id} label={label} selected={settingsSection===id} primary={settingsSection===id} wide onPress={()=>{Keyboard.dismiss();setProfileMessage('');setSettingsSection(id);}}/>)}</View>
            <ScrollView style={styles.formBody} contentContainerStyle={styles.formFields} keyboardShouldPersistTaps="handled">
              {settingsSection==='appearance'&&<Card><Text style={styles.section}>Оформление</Text>
                {([['system','Как в системе'],['light','Светлая'],['dark','Тёмная']] as const).map(([mode,label])=>
                  <Button key={mode} label={label} selected={preferences.theme===mode} primary={preferences.theme===mode} disabled={!preferencesReady||preferencesBusy}
                    onPress={()=>{if(mode!==preferences.theme)void savePreferences({...preferences,theme:mode});}}/>)}
                {preferences.theme==='system'&&<Text style={styles.caption}>Сейчас тема {dark?'тёмная':'светлая'}. Меняется вместе с устройством.</Text>}
              </Card>}
              {settingsSection==='name'&&<Card><Text style={styles.section}>Имя в профиле</Text>
                <TextInput accessibilityLabel="Имя" autoComplete="off" maxLength={40} style={styles.input} value={nameInput}
                  onChangeText={setNameInput} placeholder="Введите имя" placeholderTextColor={styles.caption.color} keyboardAppearance={dark?'dark':'light'} returnKeyType="done"/>
                <Button label="Сохранить имя" primary disabled={!preferencesReady||preferencesBusy||nameInput.trim()===preferences.name}
                  onPress={()=>{Keyboard.dismiss();void savePreferences({...preferences,name:nameInput.trim()});}}/>
              </Card>}
              {settingsSection==='room'&&<>
                <Card><Text style={styles.label}>Ширина прохода</Text>
                  <View style={styles.row}>{(['cm','mm'] as const).map(unit=><Button key={unit} label={unit==='cm'?'Сантиметры':'Миллиметры'}
                    selected={preferences.unit===unit} wide primary={preferences.unit===unit} disabled={!preferencesReady||preferencesBusy}
                    onPress={()=>{if(unit!==preferences.unit)void savePreferences({...preferences,unit});}}/>)}</View>
                  <Text style={styles.caption}>Минимальный проход · {distance(600,preferences.unit)}</Text>
                </Card>
                <Card><Text style={styles.label}>Вид при открытии комнаты</Text><View style={styles.row}>
                  {([['3d','Объём'],['plan','Сверху']] as const).map(([mode,label])=><Button key={mode} label={label} selected={preferences.projection===mode}
                    wide primary={preferences.projection===mode} disabled={!preferencesReady||preferencesBusy} onPress={()=>{if(mode!==preferences.projection)void savePreferences({...preferences,projection:mode});}}/>)}
                </View></Card>
                <Card><Text style={styles.label}>Отметка прохода в комнате</Text><View style={styles.row}>
                  {([true,false] as const).map(show=><Button key={String(show)} label={show?'Показывать':'Скрывать'} wide selected={preferences.showClearance===show}
                    primary={preferences.showClearance===show} disabled={!preferencesReady||preferencesBusy} onPress={()=>{if(show!==preferences.showClearance)void savePreferences({...preferences,showClearance:show});}}/>)}
                </View></Card>
              </>}
              {!!profileMessage&&<Text accessibilityLiveRegion="polite" style={profileMessage.startsWith('Не удалось')?styles.error:styles.copy}>{profileMessage}</Text>}
            </ScrollView>
          </>}
        </>}
      </>}
    </View>
    {workPage==='editor'&&plan&&draft&&<View style={[styles.content,activeTab!=='planner'&&styles.hidden]}
      importantForAccessibility={activeTab==='planner'?'auto':'no-hide-descendants'} accessibilityElementsHidden={activeTab!=='planner'}>
      <Editor backRef={editorBack} room={plan.room} initialSlot={selected} draft={draft} unit={preferences.unit} finish={()=>{setDraft(null);setPage('plan');update();}}/>
    </View>}
    </KeyboardAvoidingView>
    <SafeAreaView edges={['bottom']} style={styles.tabSafe}><BottomTabs active={activeTab} disabled={!ready||saving} onSelect={chooseTab}/></SafeAreaView>
  </SafeAreaView></themeContext.Provider>;
}
function ProfileRow({icon,title,subtitle,onPress}: {icon:string;title:string;subtitle:string;onPress:()=>void}) {
  const styles=useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
    style={({pressed})=>[styles.furniture,pressed&&{opacity:.78}]}>
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.menuIcon}><Text style={styles.label}>{icon}</Text></View>
    <View style={styles.flex}><Text style={styles.section}>{title}</Text><Text style={styles.caption}>{subtitle}</Text></View>
    <Text style={styles.section}>›</Text>
  </Pressable>;
}
export default function App() {return <SafeAreaProvider><RoomVision/></SafeAreaProvider>;}
const displayFace=Platform.select({ios:"Georgia",android:"serif",default:"serif"});
const palette={
  light:{
    page:'#F4EFE3',card:'#FFF9EC',text:'#19382D',muted:'#526759',line:'#DADBCB',soft:'#E4E9D7',
    button:'#183D31',buttonText:'#FFFFFF',selected:'#BCCA98',bright:'#DCE9B3',onBright:'#19382D',
    notice:'#E1ECC8',alert:'#FBEBDD',warning:'#95361D',sceneCard:'#F0EDE2',hero:'#102C24',scene:'#22483C',
  },
  dark:{
    page:'#14231D',card:'#20312A',text:'#F2EEE2',muted:'#BDCABA',line:'#405147',soft:'#304536',
    button:'#BDD4A6',buttonText:'#182B1F',selected:'#445B43',bright:'#CDDCA8',onBright:'#1B301E',
    notice:'#314632',alert:'#49352D',warning:'#FFB899',sceneCard:'#25392F',hero:'#0D211B',scene:'#1C392F',
  },
};
function makeStyles(dark:boolean) {
  const c=dark?palette.dark:palette.light;
  return StyleSheet.create({
  safe:{flex:1,backgroundColor:c.page},
  screenBody:{flex:1,minHeight:0,backgroundColor:c.page},
  hidden:{display:'none'},
  formBody:{flex:1,minHeight:0},
  formFields:{gap:10,paddingBottom:6},
  itemList:{paddingVertical:2},
  profileFacts:{flexDirection:'row',flexWrap:'wrap',gap:10},
  fact:{flexGrow:1,flexBasis:'44%',gap:2},
  profileSummary:{backgroundColor:c.card,borderRadius:12,padding:14,gap:10},
  viewport:{flex:1,minHeight:0},
  tabSafe:{backgroundColor:c.card},
  bottomBar:{flexDirection:'row',alignSelf:'center',width:'100%',maxWidth:540,backgroundColor:c.card,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:c.line},
  bottomTab:{flex:1,alignItems:'center',justifyContent:'center',gap:2,minHeight:58},
  tabIcon:{borderRadius:12,width:46,height:24,alignItems:'center',justifyContent:'center'},
  tabIconSelected:{backgroundColor:c.selected},
  bottomLabel:{fontSize:12,fontWeight:'600',color:c.muted},bottomLabelActive:{color:c.text},
  homeSafe:{backgroundColor:c.hero},
  content:{paddingHorizontal:16,paddingVertical:10,gap:8,alignSelf:'center',width:'100%',maxWidth:540,flex:1,minHeight:0},
  homeContent:{paddingHorizontal:0,paddingVertical:0,gap:0},
  hero:{backgroundColor:c.hero,padding:16,paddingBottom:12,gap:8,flex:1,minHeight:0},
  wordmark:{fontSize:11,fontWeight:'700',letterSpacing:2.4,color:'#DCE8AE'},
  heroTitle:{color:'#FFF9EC',fontSize:36,lineHeight:39},
  heroLead:{color:'#D4DECC',fontSize:14,lineHeight:19,marginBottom:5},
  heroScene:{borderRadius:16,backgroundColor:c.scene,overflow:'hidden'},
  heroMeta:{color:'#E4E9D7',fontSize:13,lineHeight:19},
  homeActions:{padding:12,gap:6},
  navPill:{alignSelf:'flex-start',minHeight:32,minWidth:44,paddingHorizontal:12,alignItems:'center',justifyContent:'center',backgroundColor:c.soft,borderRadius:6},
  navText:{color:c.text,fontSize:13,fontWeight:'600'},
  canvas:{backgroundColor:c.hero,borderRadius:14,overflow:'hidden',position:'relative'},
  tabs:{position:'absolute',top:9,left:9,flexDirection:'row',gap:5},
  tab:{backgroundColor:'#21463A',minHeight:38,minWidth:58,borderRadius:6,paddingHorizontal:10,justifyContent:'center',alignItems:'center'},
  activeTab:{backgroundColor:'#DEE9B3'},tabText:{color:'#F4EFE3',fontSize:13,fontWeight:'600'},activeTabText:{color:'#18392F'},
  stats:{flexDirection:'row',gap:18},
  statLabel:{fontSize:10,letterSpacing:1.2,color:c.muted,fontWeight:'700',marginBottom:5},
  warningAmount:{color:c.warning},
  estimateHero:{backgroundColor:c.hero,borderRadius:12,padding:18,gap:8},
  total:{fontFamily:displayFace,fontSize:44,color:'#FFF9EC',lineHeight:52},
  sizeSheet:{backgroundColor:c.card,padding:12,borderRadius:10,gap:6},
  bottomActions:{marginTop:'auto',gap:6},
  surface:{padding:14,backgroundColor:c.card,borderRadius:10,gap:10},
  rule:{height:1,backgroundColor:c.line},
  swatches:{flexDirection:'row',flexWrap:'wrap',gap:6},
  swatchOption:{minHeight:44,minWidth:65,borderWidth:1,borderColor:'transparent',borderRadius:6,padding:5,alignItems:'center',gap:3},
  currentPaint:{borderColor:c.text},
  swatch:{width:32,height:20,borderRadius:4,borderWidth:1,borderColor:'#AFA88F'},
  paintLabel:{fontSize:11,color:c.text},
  flex:{flex:1},row:{flexDirection:'row',flexWrap:'wrap',gap:8},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  title:{fontFamily:displayFace,fontSize:30,lineHeight:35,fontWeight:'400',letterSpacing:-1,color:c.text},
  section:{fontFamily:displayFace,fontSize:23,fontWeight:'400',color:c.text},label:{fontSize:15,fontWeight:'600',color:c.text},
  amount:{fontFamily:displayFace,fontSize:29,letterSpacing:-.7,fontWeight:'400',color:c.text},copy:{fontSize:16,lineHeight:22,color:c.muted},
  caption:{fontSize:13,lineHeight:18,color:c.muted},error:{fontSize:14,lineHeight:20,color:c.warning},
  card:{backgroundColor:c.card,borderRadius:10,padding:14,gap:6,borderWidth:1,borderColor:c.line},
  sceneCard:{backgroundColor:c.sceneCard,borderColor:c.line},
  greenCard:{backgroundColor:c.notice,borderColor:c.line},
  alertCard:{backgroundColor:c.alert,borderColor:c.line},
  field:{minWidth:120,flexBasis:0,flexGrow:1,backgroundColor:c.card,borderRadius:7,paddingHorizontal:12,paddingTop:8,paddingBottom:5,borderWidth:1,borderColor:c.line},
  input:{paddingVertical:6,minHeight:42,fontSize:18,fontWeight:'600',color:c.text},
  inputError:{borderBottomWidth:1,borderBottomColor:c.warning},
  button:{backgroundColor:c.soft,borderRadius:7,paddingHorizontal:12,minHeight:44,justifyContent:'center',alignItems:'center'},
  limeButton:{backgroundColor:c.bright},onLime:{color:c.onBright},primary:{backgroundColor:c.button},buttonText:{fontSize:15,fontWeight:'700',color:c.text},
  link:{backgroundColor:'transparent'},wide:{flex:1},onPrimary:{color:c.buttonText},
  furniture:{minHeight:60,paddingVertical:10,
    flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:1,borderBottomColor:c.line},
  furnitureActive:{borderColor:'#648773',backgroundColor:c.notice},
  menuIcon:{width:42,height:42,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:c.soft},
  opening:{minHeight:45,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  progress:{flexDirection:'row',gap:7},progressStep:{height:3,flex:1,borderRadius:3,backgroundColor:c.line},
  progressActive:{backgroundColor:c.button},
});
}
const lightStyles=makeStyles(false), darkStyles=makeStyles(true);
