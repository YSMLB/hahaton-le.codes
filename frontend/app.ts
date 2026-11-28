import { CATALOG, createRoomVision } from '../backend/index.ts'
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
  let view: ReturnType<typeof createRoomScene> | undefined
  let failed = false
  function colors() {
    return screens.isDark()
      ? { bg: '#1D2526', card: '#303A3B', text: '#F6F0E5', sub: '#C5CECA', accent: '#BED7CA', on: '#172C23', alert: '#F9B392' }
      : { bg: '#FAF8F1', card: '#E9EEE5', text: '#192F25', sub: '#475C50', accent: '#254E3D', on: '#FFFFFF', alert: '#933E21' }
  }
  function label(s: string, size = 15, bold = false, color = colors().text) {
    return UIText(s).style({fontSize:size, fontWeight:bold ? 700 : 400, color})
  }
  function button(text: string, id: string, act: () => void, primary = false) {
    const p = colors()
    return UIButton(label(text, 14, true, primary ? p.on : p.text))
      .named(id).style({paddingHorizontal:10, minHeight:44, justifyContent:'center', alignItems:'center',
        borderRadius:11, backgroundColor:primary ? p.accent : p.card}).onClick(act)
  }
  function leave() {
    app.cancelReplacement()
    message = ''
    screens.home()
  }
  function openPlan() {
    message = ''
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
    UIScreen(UIColumn(label('Предварительная смета мебели',28,true), label('Демо-каталог',14), ...rows,
      label('Итого   ' + money(e.totalKopecks),25,true), label('Бюджет   ' + money(e.budgetKopecks)),
      label((e.remainingKopecks < 0 ? 'Сверх бюджета   ' : 'Осталось   ') + money(Math.abs(e.remainingKopecks))),
      button('К планировке','estimate-back',openPlan,true)).style({gap:12,padding:18}))
      .style({paddingTop:'comfort-top',backgroundColor:colors().bg}).named('estimate-screen').onBack(openPlan).open()
  }
  function refresh() {
    const state = app.getState()
    const plan = state.preview?.plan ?? state.confirmed
    if (!plan) { screens.home(); return }
    const p = colors()
    const clear = plan.clearances[0]
    const active = plan.layout.find(item => item.slotId === selected) ?? plan.layout[0]
    const item = CATALOG.find(c => c.id === active.catalogItemId)!
    const toggle = () => { screens.toggleTheme(); refresh() }
    const top = UIRow(button('‹ Главная','home',leave),label('Моя спальня',19,true),
      button(screens.isDark() ? 'Тема: тёмная' : 'Тема: светлая','plan-theme',toggle)).style({alignItems:'center',justifyContent:'space-between',gap:4})
    const sum = label(money(plan.estimate.totalKopecks) + '  ·  проход ' + clear.actualMm / 10 + ' см',20,true)
    const balance = plan.estimate.remainingKopecks
    const info = label((balance < 0 ? 'Сверх бюджета ' : 'В бюджете · остаток ') + money(Math.abs(balance)),14,false,balance < 0 ? p.alert : p.sub)
    const note = label(message,14,true)
    const row = (...children: ReturnType<typeof button>[]) => UIRow(...children).style({gap:6})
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
        const c = CATALOG.find(entry=>entry.id === slot.catalogItemId)!
        return button(c.name.split(' ')[0],'select-'+slot.slotId,()=>{selected=slot.slotId;message='';refresh()},active.slotId===slot.slotId)
      })
      const edit = [button('Переставить','move',()=>openPlacement(app,active.slotId,screens.isDark(),openPlan),true)]
      if (item.category === 'bed') edit.push(button('Сменить размер','replace',()=>{
        const other = CATALOG.find(c=>c.category==='bed' && c.id!==item.id)!
        app.previewReplacement(active.slotId,other.id); message='';refresh()
      }))
      panel = UIColumn(sum,info,row(...tabs),label(item.name+'  ·  '+money(item.priceKopecks),14),row(...edit),
        row(button('Параметры','edit-room',screens.parameters),button('Смета','estimate',estimate),button('Сохранить','save',()=>{
          message = app.saveProject().status==='saved' ? 'Проект сохранён на устройстве' : 'Не удалось сохранить. Попробуйте ещё раз.'
          refresh()
        })),...(message ? [note] : []))
    }
    panel.style({gap:6,padding:12,borderRadius:16,backgroundColor:p.bg})
    if (!failed) {
      try {
        if (!view) {
          view = createRoomScene(id => { if (!app.getState().preview) { selected=id;message='';refresh() } })
          view.scene.onBack(back)
        }
        view.setDark(screens.isDark())
        view.render(plan.room,plan.layout,CATALOG,clear)
        view.scene.widgets(UIWidget(top).style({top:'comfort-top',left:10,right:10,padding:6,backgroundColor:p.bg,borderRadius:14}),
          UIWidget(panel).style({bottom:'comfort-bottom',left:10,right:10}))
        return
      } catch { failed = true }
    }
    UIScreen(UIColumn(top,label('Не удалось открыть 3D',22,true),button('Повторить','retry-scene',openPlan),panel)
      .style({gap:12,padding:12})).style({backgroundColor:p.bg,paddingTop:'comfort-top'}).onBack(back).open()
  }
  screens.home()
}
