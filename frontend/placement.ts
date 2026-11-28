import { effectiveItem, type createRoomVision, type Opening, type PlacedItem } from '../backend/index.ts'

export function openPlacement(app: ReturnType<typeof createRoomVision>, slotId: string, getDark:()=>boolean, onExit: (message?:string) => void, nav:()=>ReturnType<typeof UIRow>, rememberPlan:(resume:()=>void)=>void, stepMm:()=>number) {
  const plan = app.getState().confirmed
  const draft = app.beginPlacement()
  if (!plan || !draft) { onExit(); return }
  const { room } = plan
  let dark=getDark()
  let paper='',ink='',accent='',contrast='',muted='',error=''
  function readTheme(){
    dark=getDark()
    paper=dark?'#1D2924':'#F8F6EF'
    ink=dark?'#F1F1E8':'#20362C'
    accent=dark?'#ADE1BE':'#315E46'
    contrast=dark?'#183323':'#FFFFFF'
    muted=dark?'#B4C3B7':'#536659'
    error=dark?'#FFC2A1':'#8F3928'
  }
  const scale = Math.min(Math.min(device.width || 390, 520) - 52, 448) / room.widthMm
  const fit = Math.min(scale, Math.min(360, Math.max(78, (device.height || 844) - 450)) / room.depthMm)
  const boardWidth = room.widthMm * fit
  const boardHeight = room.depthMm * fit
  const captions: Record<string,string> = { bed: 'Кровать', wardrobe: 'Шкаф', desk: 'Стол', chair:'Стул', tv:'ТВ' }
  const fills: Record<string,string> = { bed: '#A9C2AA', wardrobe: '#C8AA88', desk: '#DCCCB5', chair:'#99B4A5', tv:'#87A1AE' }
  let selected = plan.layout.some(p => p.slotId === slotId) ? slotId : plan.layout[0].slotId

  function text(value: string, size: number, color = ink) {
    return UIText(value).style({ fontSize: size, color })
  }
  function action(label: string, id: string, fn: () => void, primary = false) {
    return UIButton(text(label, 15, primary ? contrast : ink)).named(id)
      .style({ backgroundColor: primary ? accent : (dark ? '#34483D' : '#E4EAE0'), minHeight: 44,
        paddingHorizontal: 14, borderRadius: 12, justifyContent:'center', alignItems:'center' }).onClick(fn)
  }
  function marker(opening: Opening, color: string) {
    const horizontal = opening.wall === 'north' || opening.wall === 'south'
    const length = opening.widthMm * fit, start = opening.offsetMm * fit
    return UIColumn().style({ position:'absolute', backgroundColor: color,
      left: horizontal ? start : (opening.wall === 'east' ? boardWidth - 5 : 0),
      top: horizontal ? (opening.wall === 'south' ? boardHeight - 5 : 0) : start,
      width: horizontal ? length : 5, height: horizontal ? 5 : length })
  }

  function size(p: PlacedItem) {
    const model = effectiveItem(p)!
    const sideways = p.rotationDeg % 180 !== 0
    return { width: sideways ? model.depthMm : model.widthMm, depth: sideways ? model.widthMm : model.depthMm, model }
  }
  let status:ReturnType<typeof UIText>, dimensions:ReturnType<typeof UIText>, issue:ReturnType<typeof UIText>
  let apply:ReturnType<typeof UIButton>
  const shapes = new Map<string, ReturnType<typeof UIButton>>()
  const tabs = new Map<string, ReturnType<typeof UIButton>>()
  function save(){
    if(!draft!.apply())return
    const saved=app.saveProject()
    onExit(saved.status==='saved'?'Расстановка сохранена':'Расстановка применена. Не удалось сохранить на устройстве.')
  }
  function nudge(x:number,z:number) {
    const current=draft!.state().layout.find(slot=>slot.slotId===selected)!
    const {width,depth}=size(current)
    draft!.move(selected,Math.max(0,Math.min(current.xMm+x,room.widthMm-width)),
      Math.max(0,Math.min(current.zMm+z,room.depthMm-depth)))
    refresh()
  }

  function refresh() {
    const current = draft!.state()
    for (const item of current.layout) {
      const chosen = selected === item.slotId
      const { width, depth, model } = size(item)
      shapes.get(item.slotId)?.style({ left: item.xMm * fit, top: item.zMm * fit, width: width * fit,
        height: depth * fit, borderWidth: chosen ? 3 : 1, borderColor: chosen ? '#225238' : '#827C6C',
        zIndex: chosen ? 3 : 1, backgroundColor: fills[model.category] })
      tabs.get(item.slotId)?.style({ borderWidth: chosen ? 2 : 0, borderColor: accent })
      if (chosen) dimensions.text = captions[model.category] + ' · ' + item.rotationDeg + '° · ' +
        'X ' + item.xMm/10 + ' / Z ' + item.zMm/10 + ' см'
    }
    const gap = current.clearances[0]
    status.text = gap ? 'Проход у кровати ' + gap.actualMm / 10 + ' см · минимум ' + gap.minimumMm / 10 + ' см' : ''
    issue.text = current.violations[0]?.message ?? ''
    apply.style({ opacity: current.violations.length ? .42 : 1 })
  }
  function openEditor(){
    readTheme()
    status=text('',15); dimensions=text('',15); issue=text('',14,error); apply=action('Сохранить','apply-move',save,true)
    const layout=draft!.state().layout
    shapes.clear(); tabs.clear()
    const boardParts = layout.map(item => {
      const { model } = size(item)
      const button = UIButton(text(captions[model.category].slice(0,1), 15, '#222F25'))
        .named('drag-' + item.slotId).style({ position: 'absolute', borderRadius: 4, alignItems:'center', justifyContent:'center' })
        .onTouchStart(ev => {
          selected = item.slotId
          const start = draft!.state().layout.find(part => part.slotId === selected)!
          const { width, depth } = size(start)
          const startX = ev.clientX, startY = ev.clientY
          refresh()
          const move = (point: {clientX:number; clientY:number}) => {
            const x = start.xMm + Math.round((point.clientX - startX) / fit / 10) * 10
            const z = start.zMm + Math.round((point.clientY - startY) / fit / 10) * 10
            draft!.move(start.slotId, Math.max(0, Math.min(x, room.widthMm - width)),
              Math.max(0, Math.min(z, room.depthMm - depth)))
            refresh()
          }
          ev.track({ claim:true, onMove: move, onEnd: move, onCancel: () => { draft!.move(start.slotId, start.xMm, start.zMm); refresh() } })
        })
      shapes.set(item.slotId,button)
      return button
    })
    const board = UIColumn(marker(room.door, '#AD6742'), marker(room.window, '#48879B'), ...boardParts)
      .style({ width: boardWidth, height: boardHeight, backgroundColor: dark ? '#796E5C' : '#EBE2CF',
        borderColor: muted, borderWidth: 1, overflow: 'hidden', alignSelf:'center' })
    const selectors = layout.map(item => {
      const tab = action(captions[size(item).model.category], 'pick-' + item.slotId, () => { selected = item.slotId; refresh() })
      tabs.set(item.slotId, tab)
      return tab
    })
    const cancel = () => { draft!.cancel(); onExit() }
    const controls=UIRow(...([['←','left',-1,0],['↑','up',0,-1],['↓','down',0,1],['→','right',1,0]] as const)
      .map(([title,id,x,z])=>action(title,'step-'+id,()=>nudge(x*stepMm(),z*stepMm())).style({flex:1,paddingHorizontal:0})),
      action('↻ 90°','rotate',()=>{
        if(draft!.rotate(selected))refresh()
        else issue.text='В этом направлении предмет не помещается.'
      }).style({paddingHorizontal:8})).style({gap:4})
    const body=UIColumn(text('Расстановка',24),
      board,UIRow(...selectors.map(tab=>tab.style({flex:1,paddingHorizontal:1}))).style({gap:3}),dimensions,controls,
      UIRow(action('Размеры','resize-item',sizeEditor).style({flex:1}),action('Мебель','furniture-catalog',catalog).style({flex:1})).style({gap:6}),
      status,issue,UIRow(action('Отмена','cancel-move',cancel).style({flex:1}),apply.style({flex:1})).style({gap:8}))
      .style({gap:5,paddingHorizontal:12,flex:1})
    const screen=UIScreen(body,nav()).style({backgroundColor:paper,paddingTop:'comfort-top',paddingBottom:'comfort-bottom'}).named('placement').onBack(cancel)
    refresh()
    rememberPlan(openEditor)
    screen.open()
  }
  function sizeEditor(existingValues?:string[]){
    readTheme()
    const model=effectiveItem(draft!.state().layout.find(item=>item.slotId===selected)!)!
    const keys=['widthMm','depthMm','heightMm'] as const
    const names=['Ширина','Глубина','Высота']
    const inputs=keys.map((key,index)=>{
      const input=UIInput({type:'decimal',height:46,paddingHorizontal:12,fontSize:18,color:ink,backgroundColor:dark?'#34483D':'#FFF9EC'}).named('item-'+key)
      input.value=existingValues?.[index]??String(model[key]/10).replace('.',',')
      return input
    })
    const errorLabel=text('',14,error)
    const form=UIColumn(text('Размеры · '+captions[model.category],25),...inputs.map((input,i)=>
      UIColumn(text(names[i]+', см',14,muted),input).style({gap:3})),errorLabel).style({padding:14,gap:10})
    const done=action('Применить размеры','apply-size',()=>{
      const values=inputs.map(input=>{
        const value=input.value.trim().replace(',','.')
        return /^\d+(\.\d)?$/.test(value)?Math.round(Number(value)*10):NaN
      })
      if(values.some(value=>!Number.isSafeInteger(value)||value<=0)){errorLabel.text='Укажите положительные размеры с точностью до 0,1 см.';return}
      if(!draft!.resize(selected,{widthMm:values[0],depthMm:values[1],heightMm:values[2]})){
        errorLabel.text='Предмет таких размеров не помещается в комнате.';return
      }
      openEditor()
    },true)
    const screen=UIScreen(UIScrollable(form).style({flex:1}),UIRow(action('Назад','size-back',openEditor).style({flex:1}),done.style({flex:1}))
      .style({gap:6,padding:8}),nav()).style({backgroundColor:paper,paddingTop:'comfort-top',paddingBottom:'comfort-bottom'}).named('size-editor').onBack(openEditor)
    rememberPlan(()=>sizeEditor(inputs.map(input=>input.value)));screen.open()
  }
  function catalog(){
    readTheme()
    readTheme()
    status=text('',15); dimensions=text('',15); issue=text('',14,error); apply=action('Сохранить','apply-move',save,true)
    const layout=draft!.state().layout, feedback=text('',14,error)
    const rows=(['chair','tv'] as const).map(category=>{
      const existing=layout.find(p=>effectiveItem(p)?.category===category)
      const title=category==='chair'?'Стул':'Телевизор'
      return UIColumn(text(title,19),existing?
        UIRow(action('Настроить','edit-'+category,()=>{selected=existing.slotId;openEditor()}).style({flex:1}),
          action('Убрать','remove-'+category,()=>{
            draft!.remove(existing.slotId)
            if(selected===existing.slotId)selected=draft!.state().layout[0].slotId
            openEditor()
          }).style({flex:1})).style({gap:6}):
        action('Добавить','add-'+category,()=>{
          if(!draft!.add(category)){feedback.text='Для этого предмета нет подходящего места.';return}
          selected=draft!.state().layout.find(p=>effectiveItem(p)?.category===category)!.slotId
          openEditor()
        },true)).style({padding:12,gap:8,backgroundColor:dark?'#293B31':'#FFF9EC',borderRadius:10})
    })
    const screen=UIScreen(UIColumn(text('Мебель',26),...rows,feedback,action('К расстановке','catalog-back',openEditor))
      .style({flex:1,padding:14,gap:10}),nav()).style({backgroundColor:paper,paddingTop:'comfort-top',paddingBottom:'comfort-bottom'}).named('furniture').onBack(openEditor)
    rememberPlan(catalog);screen.open()
  }
  openEditor()
}
