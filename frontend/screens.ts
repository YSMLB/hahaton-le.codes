import { WALL_PAINTS, createRoomVision, exampleBedroom, generateLayout, type FieldError, type RoomInput, type Wall } from '../backend/index.ts'
import { floorSketch, roomDrawing } from './roomDrawing.ts'

const walls: Wall[] = ['north','east','south','west']
const wallName = {north:'Север',east:'Восток',south:'Юг',west:'Запад'}
const scheme = {
  light: {bg:'#F4EFE3',card:'#FFF9EC',text:'#22342B',muted:'#52665B',accent:'#183B2E',onAccent:'#FFFFFF',sub:'#E6EDE2',error:'#93401F'},
  dark: {bg:'#17201C',card:'#252F29',text:'#F4F1E6',muted:'#BDC8C0',accent:'#B6DABD',onAccent:'#19261E',sub:'#334039',error:'#FFB792'},
}
type Section = 'door'|'window'
type Piece = ReturnType<typeof UIColumn>|ReturnType<typeof UIRow>|ReturnType<typeof UIText>|ReturnType<typeof UIButton>|ReturnType<typeof UIImage>|ReturnType<typeof UIInput>
const money = (kopecks:number) => String(kopecks / 100).replace(/\B(?=(\d{3})+(?!\d))/g,' ') + ' ₽'
const fmt = (n:number) => String(n).replace('.',',')

function roomValues(room:RoomInput): Record<string,string> {
  return {widthMm:fmt(room.widthMm/1000),depthMm:fmt(room.depthMm/1000),heightMm:fmt(room.heightMm/1000),
    budgetKopecks:fmt(room.budgetKopecks/100),'door.widthMm':fmt(room.door.widthMm/10),'door.offsetMm':fmt(room.door.offsetMm/10),
    'window.widthMm':fmt(room.window.widthMm/10),'window.heightMm':fmt(room.window.heightMm/10),
    'window.offsetMm':fmt(room.window.offsetMm/10),'window.sillHeightMm':fmt(room.window.sillHeightMm/10)}
}

export function createScreens(app: ReturnType<typeof createRoomVision>, onPlan:()=>void) {
  let dark = false
  let stepMm=100
  theme({colorScheme:'system'})
  try {
    const saved=Number(localStorage.getItem('roomvision.step-mm'))
    if([10,50,100].includes(saved))stepMm=saved
  } catch {}
  try { dark = localStorage.getItem('roomvision.theme') === 'dark' } catch {}
  const colors = () => dark ? scheme.dark : scheme.light
  function toggleTheme() {
    dark = !dark
    try { localStorage.setItem('roomvision.theme',dark ? 'dark' : 'light') } catch {}
  }
  const demo = exampleBedroom()
  const sample = generateLayout(demo)
  const savedReader = createRoomVision(localStorage)
  let draft = roomValues(demo)
  let editing=false
  let wallColor:string=WALL_PAINTS[0].color
  let sides = {door:demo.door.wall, window:demo.window.wall}
  let errors:FieldError[]=[]
  let section:Section|undefined
  function label(value:string,size=16,weight:400|600|700=400,color=colors().text) {
    return UIText(value).style({fontSize:size,fontWeight:weight,fontStyle:'normal',fontFamily:size>=24?'Georgia':'Arial',color})
  }
  function button(title:string,id:string,click:()=>void,primary=false) {
    const c=colors()
    return UIButton(label(title,15,600,primary?c.onAccent:c.text))
      .style({minHeight:44,paddingHorizontal:12,paddingVertical:10,backgroundColor:primary?c.accent:c.sub,borderRadius:8,alignItems:'center',justifyContent:'center'})
      .named(id).onClick(click)
  }
  function card(...items:Piece[]) {
    return UIColumn(...items).style({backgroundColor:colors().card,padding:16,gap:8,borderRadius:16})
  }
  type Tab='home'|'plan'|'profile'
  let resumePlan:(()=>void)|undefined
  function rememberPlan(resume:()=>void){resumePlan=resume}
  function openCurrentPlan() {
    if(resumePlan){resumePlan();return}
    app.cancelReplacement()
    if(!app.getState().confirmed && app.loadProject().status!=='loaded'){example();return}
    onPlan()
  }
  function nav(active:Tab) {
    const tabs:[Tab,string,()=>void][]=[['home','Основное',home],['plan','Планировка',openCurrentPlan],['profile','Профиль',profile]]
    return UIRow(...tabs.map(([tab,text,go])=>button(text,'nav-'+tab,()=>{if(active!==tab)go()},active===tab)
      .style({flexGrow:1,flexBasis:0,paddingHorizontal:2,paddingVertical:5,minHeight:44})))
      .style({gap:4,flexShrink:0,paddingVertical:5,paddingHorizontal:10,backgroundColor:colors().bg})
  }
  function page(title:string,id:string,back:(()=>void)|undefined,items:Piece[],refresh:()=>void) {
    const c=colors(), compact=(device.height||844)<710
    const isHome=id==='home'
    const tab:Tab=id==='profile'||id==='settings'?'profile':id==='parameters'||id==='layout-conflict'||id==='no-layout'?'plan':'home'
    const header=UIRow(...(back?[button('‹','back',back)]:[]),label(title,19,700),
      button(dark?'Тема: тёмная':'Тема: светлая','theme',()=>{toggleTheme();refresh()}))
      .style({alignItems:'center',justifyContent:'space-between',gap:6,paddingHorizontal:12,paddingVertical:4})
    const pinned=id==='parameters'?items[items.length-1]:undefined
    const content=UIColumn(...(pinned?items.slice(0,-1):items)).style({padding:isHome?0:compact?10:16,gap:isHome?0:compact?5:9})
    const keyboardPage=id==='parameters'||id==='settings'
    const body=keyboardPage?UIScrollable(content).style({flex:1}):content.style({flex:1})
    const screen=UIScreen(...(isHome?[]:[header]),body,...(pinned?[UIColumn(pinned).style({paddingHorizontal:12,paddingVertical:3})]:[]),nav(tab)).named(id)
      .style({backgroundColor:c.bg,paddingTop:'comfort-top',paddingBottom:'comfort-bottom'})
    if(back)screen.onBack(back)
    if(tab==='plan')rememberPlan(()=>screen.open())
    screen.open()
  }
  let profileName=''
  try {profileName=localStorage.getItem('roomvision.profile-name')??''} catch {}
  function profile(){
    const saved=savedReader.loadProject()
    const items:Piece[]=[label(profileName||'Мой профиль',28,600)]
    if(saved.status==='loaded'){
      const plan=savedReader.getState().confirmed!
      items.push(card(label('Сохранённая спальня',18,600),label(fmt(plan.room.widthMm/1000)+' × '+fmt(plan.room.depthMm/1000)+' м · '+fmt(Math.round(plan.room.widthMm*plan.room.depthMm/10000)/100)+' м²'),
        label('Предметов: '+plan.layout.length+' · '+money(plan.estimate.totalKopecks)),
        label('Сохранено '+new Date(saved.project.updatedAt).toLocaleDateString('ru-RU'),14,400,colors().muted),
        button('Открыть проект','profile-project',()=>{if(app.loadProject().status==='loaded')onPlan()})))
    }else items.push(card(label(saved.status==='unavailable'?'Не удалось открыть сохранение':'Сохранённых комнат пока нет',17,600)))
    items.push(button('Настройки','settings',()=>settings()),button('Как пользоваться','profile-guide',()=>guide(0,profile)))
    page('Профиль','profile',home,items,profile)
  }
  function settings(note='',nameDraft=profileName){
    const input=UIInput({color:colors().text,backgroundColor:colors().card,height:44,paddingHorizontal:12,fontSize:17})
      .named('profile-name')
    input.value=nameDraft
    page('Настройки','settings',profile,[label('Имя в профиле',16,600),input,
      button('Сохранить имя','save-profile',()=>{
        const value=input.value.trim().slice(0,40)
        try{localStorage.setItem('roomvision.profile-name',value);profileName=value;settings('Имя сохранено')}
        catch{settings('Не удалось сохранить имя')}
      },true),
      label('Оформление приложения',17,600),
      UIRow(...(['light','dark'] as const).map(mode=>button(mode==='dark'?'Тёмное':'Светлое','set-'+mode,()=>{
        if(dark!==(mode==='dark'))toggleTheme()
        settings('',input.value)
      },dark===(mode==='dark')).style({flex:1}))).style({gap:8}),
      label('Шаг стрелок при расстановке',17,600),
      UIRow(...[10,50,100].map(mm=>button(mm/10+' см','step-size-'+mm,()=>{
        try{localStorage.setItem('roomvision.step-mm',String(mm));stepMm=mm;settings('',input.value)}
        catch{settings('Не удалось сохранить шаг.',input.value)}
      },stepMm===mm).style({flex:1}))).style({gap:8}),
      ...(note?[label(note,14)]:[])],()=>settings('',input.value))
  }
  function populate(room:RoomInput) {
    wallColor=room.wallColor??WALL_PAINTS[0].color;draft=roomValues(room); sides={door:room.door.wall,window:room.window.wall}; errors=[];section=undefined
  }
  function example() {
    if(app.generate(demo).status==='ready'){populate(demo);onPlan()}
  }
  function home() {
    const saved=savedReader.loadProject()
    const plan=saved.status==='loaded'?savedReader.getState().confirmed:null
    const compact=(device.height||844)<710
    const preview=plan??(sample.status==='ready'?sample.plan:null)
    const darkText='#F5EFE0', mint='#DDE9AF'
    const hero:Piece[]=[
      UIRow(label('ROOMVISION',12,600,mint),button(dark?'Тема: тёмная':'Тема: светлая','theme',()=>{toggleTheme();home()}))
        .style({alignItems:'center',justifyContent:'space-between'}),
      label(plan?'Моя спальня':'Спальня\nпо вашим меркам',32,400,darkText)]
    if(preview){
      hero.push(UIColumn(roomDrawing(preview.room,preview.layout,preview.clearances[0],true,Math.max(88,Math.min(290,(device.height||844)-(plan?510:470))))).style({padding:8,borderRadius:12,backgroundColor:'#22483C'}),
        UIRow(label(plan?'Моя спальня':'Пример спальни',15,600,darkText),
          label(fmt(preview.room.widthMm/1000)+' × '+fmt(preview.room.depthMm/1000)+' м',14,400,mint))
          .style({justifyContent:'space-between'}))
    }
    const items:Piece[]=[UIColumn(...hero).style({padding:compact?10:16,paddingVertical:compact?6:14,gap:compact?4:8,backgroundColor:'#102C24'})]
    if(plan)items.push(button('Продолжить проект','continue',()=>{if(app.loadProject().status==='loaded'){populate(plan.room);onPlan()}else home()},true))
    if(saved.status==='unavailable')items.push(card(label('Не удалось открыть сохранённую спальню',16,600,colors().error),button('Повторить','retry-load',home)))
    items.push(UIButton(label('Открыть пример',15,600,'#183B2E')).named('example').style({minHeight:44,alignItems:'center',justifyContent:'center',backgroundColor:'#DFEAB3',borderRadius:8}).onClick(example),button('Ввести свои размеры','new',()=>{editing=false;populate(demo);form()}),
      button('Как пользоваться','guide',()=>guide(0)))
    page('RoomVision','home',undefined,[items[0],UIColumn(...items.slice(1)).style({padding:compact?6:12,gap:compact?3:6})],home)
  }
  const guideSteps=[
    ['Задайте размеры','Укажите ширину и длину спальни. Выберите стену двери и окна и задайте отступ от угла.'],
    ['Расставьте мебель','Выберите предмет в комнате. Сдвиньте его или поверните и проверьте ширину прохода перед применением.'],
    ['Проверьте смету','Откройте смету, чтобы увидеть цену каждого предмета. «Сохранить» записывает подтверждённый проект на устройстве.'],
  ]
  function guide(step:number,back:()=>void=home) {
    const [title,text]=guideSteps[step]
    const items:Piece[]=[label('Шаг '+(step+1)+' из 3',14,600,colors().muted),label(title,28,700)]
    if(step===0)items.push(card(UIImage(floorSketch(demo)).style({height:104,width:'100%',objectFit:'contain'}),label('3,2 × 3,8 м · дверь 80 см',16,600)))
    if(step===1&&sample.status==='ready')items.push(card(roomDrawing(demo,sample.plan.layout),label('Проход у кровати · 70 см',16,600)))
    if(step===2&&sample.status==='ready')items.push(card(label('Предварительная смета',20,600),...sample.plan.estimate.lines.map(line=>label(line.name+' · '+money(line.priceKopecks),15)),label('Итого '+money(sample.plan.estimate.totalKopecks),21,700)))
    items.push(card(label(text,17)),button(step===2?'Попробовать на примере':'Дальше','guide-next',()=>step===2?example():guide(step+1,back),true))
    if(step>0)items.push(button('Предыдущий шаг','guide-back',()=>guide(step-1,back)))
    page('Как пользоваться','guide-screen',back,items,()=>guide(step,back))
  }
  let sketch:ReturnType<typeof UIImage>|undefined
  function field(key:string,name:string) {
    const input=UIInput({type:'decimal',color:colors().text,backgroundColor:colors().card,
      borderRadius:10,paddingHorizontal:12,height:44,fontSize:18}).named('input-'+key)
    input.value=draft[key]
    input.onChange(value=>{draft[key]=value;if(sketch)sketch.src=floorSketch(readRoom())})
    const error=errors.find(e=>e.field===key)
    const group=UIColumn(label(name,14,600,colors().muted),input,
      ...(error?[label(error.message,13,400,colors().error)]:[])).style({flexGrow:1,flexBasis:0,gap:4})
    return group
  }
  function scaled(key:string,factor:number) {
    const value=draft[key].trim().replace(/\s/g,'').replace(',','.')
    if(!/^-?\d+(\.\d+)?$/.test(value))return NaN
    const num=Number(value)*factor
    const rounded=Math.round(num)
    return Math.abs(num-rounded)<1e-7 ? rounded : NaN
  }
  function readRoom():RoomInput {
    return {wallColor,widthMm:scaled('widthMm',1000),depthMm:scaled('depthMm',1000),heightMm:scaled('heightMm',1000),
      budgetKopecks:scaled('budgetKopecks',100),door:{wall:sides.door,widthMm:scaled('door.widthMm',10),offsetMm:scaled('door.offsetMm',10)},
      window:{wall:sides.window,widthMm:scaled('window.widthMm',10),offsetMm:scaled('window.offsetMm',10),heightMm:scaled('window.heightMm',10),sillHeightMm:scaled('window.sillHeightMm',10)}}
  }
  function opening(which:Section) {
    const title=which==='door'?'Дверь':'Окно'
    const summary=wallName[sides[which]]+' · ширина '+draft[which+'.widthMm']+' см'
    const items:Piece[]=[button(title+' · '+summary,'edit-'+which,()=>{section=section===which?undefined:which;form()})]
    if(section===which) {
      items.push(UIRow(...walls.map(w=>button(wallName[w],'wall-'+w,()=>{sides[which]=w;form()},w===sides[which]))).style({gap:4,flexWrap:'wrap'}),
        UIRow(field(which+'.widthMm','Ширина, см'),field(which+'.offsetMm','Отступ, см')).style({gap:8}),
        label(['east','west'].includes(sides[which])?'Отступ от верхнего угла':'Отступ от левого угла',13,400,colors().muted))
      if(which==='window')items.push(UIRow(field('window.heightMm','Высота, см'),field('window.sillHeightMm','Подоконник, см')).style({gap:8}))
    }
    return UIColumn(...items).style({gap:6})
  }
  function submit(regenerate=false) {
    const result=editing&&!regenerate?app.updateRoom(readRoom()):app.generate(readRoom())
    if(result.status==='ready'){errors=[];onPlan();return}
    if(result.status==='invalid_input'){
      errors=result.errors
      const item=errors[0]?.field.split('.')[0]
      if(item==='door'||item==='window')section=item
      form();return
    }
    if(result.status==='layout_conflict'){
      const conflict=()=>page('Расстановка','layout-conflict',form,[
        label('Мебель не помещается',24,600),...result.violations.map(v=>label(v.message)),
        button('Вернуться к параметрам','adjust',form),button('Подобрать новую расстановку','regenerate',()=>submit(true),true)],conflict)
      conflict();return
    }
    const empty=()=>page('Моя спальня','no-layout',form,[label('Пока не помещается',28,700),
      label(result.reason),button('Изменить параметры','adjust',form,true)],empty)
    empty()
  }
  function form() {
    sketch=UIImage(floorSketch(readRoom())).style({height:104,width:'100%',objectFit:'contain'})
    page('Параметры спальни','parameters',editing?onPlan:home,[
      label('Размеры комнаты',26,700),
      UIRow(field('widthMm','Ширина, м'),field('depthMm','Длина, м')).style({gap:10}),
      UIRow(field('heightMm','Высота, м'),field('budgetKopecks','Бюджет, ₽')).style({gap:10}),
            label('Проёмы',20,600),opening('door'),opening('window'),
      label('Цвет стен',20,600),
      UIRow(...WALL_PAINTS.map(p=>UIButton(label((p.color===wallColor?'✓ ':'')+p.name,13,600,'#162B23'))
        .named('paint-'+p.color.slice(1)).style({backgroundColor:p.color,borderRadius:8,padding:9,minHeight:44,
          alignItems:'center',justifyContent:'center',borderWidth:p.color===wallColor?2:0,borderColor:'#183B2E'})
        .onClick(()=>{wallColor=p.color;form()}))).style({flexWrap:'wrap',gap:7}),
      card(sketch,label('Север сверху · дверь охристая, окно голубое',13,400,colors().muted)),
      button(editing?'Применить изменения':'Расставить мебель','generate',()=>submit(),true)],form)
  }
  function parameters() {
    const plan=app.getState().confirmed
    editing=!!plan
    if(plan)populate(plan.room)
    form()
  }
  return {home,parameters,stepMm:()=>stepMm,rememberPlan,nav,isDark:()=>dark,toggleTheme}
}
