import { CATALOG, effectiveItem, createRoomVision } from '../backend/index.ts'
import { createRoomScene } from './scene/roomScene.ts'
import { createScreens } from './screens.ts'
import { openPlacement } from './placement.ts'

function money(value: number) {
  return String(value / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽'
}

export function startRoomVision() {
  const app = createRoomVision(localStorage)
  const screens = createScreens(app, () => {
    selected = 'bed'
    openPlan()
  })
  let selected = 'bed'
  let message = ''
  let planView=false
  let view: ReturnType<typeof createRoomScene> | undefined
  let failed = false
  function colors() {
    return screens.isDark()
      ? { bg: '#1D2526', card: '#303A3B', text: '#F6F0E5', sub: '#C5CECA', accent: '#BED7CA', on: '#172C23', alert: '#F9B392' }
      : { bg: '#F4EFE3', card: '#FFF9EC', text: '#192F25', sub: '#475C50', accent: '#254E3D', on: '#FFFFFF', alert: '#933E21' }
  }
  function label(s: string, size = 15, bold = false, color = colors().text) {
    return UIText(s).style({fontSize:size, fontWeight:bold ? 700 : 400, fontStyle:'normal',fontFamily:size>=22?'Georgia':'Arial', color})
  }
  function button(text: string, id: string, act: () => void, primary = false) {
    const p = colors()
    return UIButton(label(text, 14, true, primary ? p.on : p.text))
      .named(id).style({paddingHorizontal:10, minHeight:44, justifyContent:'center', alignItems:'center',
        borderRadius:8, backgroundColor:primary ? p.accent : p.card}).onClick(act)
  }
  function leave() {
    app.cancelReplacement()
    message = ''
    screens.home()
  }
  function openPlan(notice='') {
    message = notice
    failed = false
    refresh()
    if (!failed) view?.open()
  }
  function back() {
    if (app.getState().preview) { app.cancelReplacement(); refresh() }
    else leave()
  }
  function estimate() {
    const plan = app.getState().confirmed
    if (!plan) return
    const e = plan.estimate
    const rows = e.lines.map(line => UIRow(label(line.name), label(money(line.priceKopecks),16,true)).style({
      justifyContent:'space-between', padding:14, backgroundColor:colors().card, borderRadius:12 }))
    screens.rememberPlan(estimate)
    const body=UIColumn(label('Смета спальни',30),label('Предварительная смета мебели',14),
      UIColumn(label('Всего за мебель',14,false,'#DCE5D0'),label(money(e.totalKopecks),30,false,'#FFF9EC'),
        label((e.remainingKopecks<0?'Сверх бюджета ':'Осталось в бюджете ')+money(Math.abs(e.remainingKopecks)),14,false,'#DCE5D0'))
        .style({padding:18,gap:5,borderRadius:10,backgroundColor:'#102C24'}),...rows,
      UIRow(label('Бюджет'),label(money(e.budgetKopecks),16,true)).style({justifyContent:'space-between',padding:12}),
      button('К планировке','estimate-back',openPlan)).style({gap:12,padding:18})
    UIScreen(body.style({flex:1}),screens.nav('plan')).style({paddingTop:'comfort-top',paddingBottom:'comfort-bottom',backgroundColor:colors().bg})
      .named('estimate-screen').onBack(openPlan).open()
  }
  function refresh() {
    const state = app.getState()
    const plan = state.preview?.plan ?? state.confirmed
    if (!plan) { screens.home(); return }
    screens.rememberPlan(()=>{refresh();if(!failed)view?.open()})
    const p = colors()
    const clear = plan.clearances[0]
    const active = plan.layout.find(item => item.slotId === selected) ?? plan.layout[0]
    const item = effectiveItem(active)!
    const toggle = () => { screens.toggleTheme(); refresh() }
    const room=plan.room
    const dim=(mm:number)=>String(mm/1000).replace('.',',')
    const top=UIColumn(
      UIRow(button('‹','home',leave),label('Моя спальня',23),button(screens.isDark()?'Тема: тёмная':'Тема: светлая','plan-theme',toggle))
        .style({alignItems:'center',justifyContent:'space-between'}),
      label(dim(room.widthMm)+' × '+dim(room.depthMm)+' м · '+(state.preview?'Примерка':'План комнаты'),13,false,p.sub),
      UIRow(button('План','view-plan',()=>{planView=true;refresh()},planView),
        button('Объём','view-volume',()=>{planView=false;refresh()},!planView))
        .style({gap:6,backgroundColor:'#102C24',padding:8,borderRadius:10})
    ).style({gap:5})
    function metric(title:string,value:string,color=p.text) {
      return UIColumn(label(title,13,false,p.sub),label(value,24,false,color)).style({gap:3,flexBasis:0,flexGrow:1})
    }
    const sum=UIRow(metric('Проход',clear.actualMm/10+' см',clear.actualMm<clear.minimumMm?p.alert:p.text),
      metric('Смета',money(plan.estimate.totalKopecks))).style({gap:10,justifyContent:'space-between'})
    const balance = plan.estimate.remainingKopecks
    const info = label((balance < 0 ? 'Сверх бюджета ' : 'В бюджете · остаток ') + money(Math.abs(balance)),14,false,balance < 0 ? p.alert : p.sub)
    const note = label(message,14,true)
    const row=(...children:ReturnType<typeof button>[])=>UIRow(...children.map(child=>child.style({flexGrow:1,flexBasis:0}))).style({gap:6})
    let panel
    if (state.preview) {
      const preview = state.preview
      const actions = [button('Отмена','cancel',back)]
      if (preview.canApply) actions.push(button('Применить','apply',() => {
        app.applyReplacement(); message = 'Замена применена'; refresh()
      },true))
      panel = UIColumn(label('Примерка · ' + item.name,17,true),sum,info,
        label(preview.canApply ? 'Проход свободен' : preview.violations.map(v=>v.message).join('\n'),14,false,preview.canApply?p.sub:p.alert),
        row(...actions))
    } else {
      const tabs = plan.layout.map(slot => {
        const c = effectiveItem(slot)!
        return button(c.category==='tv'?'ТВ':c.name.split(' ')[0],'select-'+slot.slotId,()=>{selected=slot.slotId;message='';refresh()},active.slotId===slot.slotId).style({paddingHorizontal:2})
      })
      const edit = [button('Переставить','move',()=>openPlacement(app,active.slotId,screens.isDark,openPlan,()=>screens.nav('plan'),screens.rememberPlan,screens.stepMm),item.category!=='bed')]
      if (item.category === 'bed') edit.push(button('Сменить размер','replace',()=>{
        const other = CATALOG.find(c=>c.category==='bed' && c.id!==item.id)!
        app.previewReplacement(active.slotId,other.id); message='';refresh()
      },true))
      panel = UIColumn(sum,...((device.height||844)>700?[info]:[]),row(...tabs),row(...edit),
        row(button('Параметры','edit-room',screens.parameters),button('Смета','estimate',estimate),button('Сохранить','save',()=>{
          message = app.saveProject().status==='saved' ? 'Проект сохранён на устройстве' : 'Не удалось сохранить. Попробуйте ещё раз.'
          refresh()
        })),...(message ? [note] : []))
    }
    panel.style({gap:5,padding:10,backgroundColor:p.bg})
    if (!failed) {
      try {
        if (!view) {
          view = createRoomScene(id => { if (!app.getState().preview) { selected=id;message='';refresh() } })
          view.scene.onBack(back)
        }
        view.setPlanView(planView)
        view.setDark(screens.isDark())
        view.render(plan.room,plan.layout,CATALOG,clear)
        view.scene.widgets(UIWidget(top).style({top:0,left:0,right:0,paddingTop:'comfort-top',paddingHorizontal:12,backgroundColor:p.bg}).onLayout(box=>view?.setInset('top',box.height)),
          UIWidget(UIColumn(panel,screens.nav('plan'))).style({bottom:0,left:0,right:0,paddingBottom:'comfort-bottom',backgroundColor:p.bg}).onLayout(box=>view?.setInset('bottom',box.height)))
        return
      } catch { failed = true }
    }
    UIScreen(UIColumn(top,label('Не удалось открыть 3D',22,true),button('Повторить','retry-scene',openPlan),panel)
      .style({gap:12,padding:12})).style({backgroundColor:p.bg,paddingTop:'comfort-top'}).onBack(back).open()
  }
  screens.home()
}
