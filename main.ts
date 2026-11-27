// Native integration preview. The Figma screens can reuse the same session and scene.
import { CATALOG, createRoomVision, exampleBedroom } from './src/index'
import { createRoomScene } from './scene/roomScene'

const app = createRoomVision(localStorage)
const initial = app.generate(exampleBedroom())
if (initial.status !== 'ready') throw new Error('Проверьте контрольную спальню в каталоге.')

let feedback: ReturnType<typeof UIText>

function button(label: string, name: string, action: () => void) {
  return UIButton(UIText(label).style({ fontSize: 14, color: '#FFFFFF' }))
    .style({ backgroundColor: '#315144', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 12 })
    .named(name).onClick(action)
}

function tryBed() {
  const plan = app.getState().confirmed
  const slot = plan?.layout.find(p => CATALOG.some(item => item.id === p.catalogItemId && item.category === 'bed'))
  if (!slot) return
  const other = CATALOG.find(item => item.category === 'bed' && item.id !== slot.catalogItemId)
  if (!other) return
  const result = app.previewReplacement(slot.slotId, other.id)
  if (result.status === 'preview') {
    refresh(result.canApply ? other.name : 'Применение недоступно. Минимальный проход 60 см.')
  }
}

const view = createRoomScene(slotId => {
  const state = app.getState()
  const plan = state.preview?.plan ?? state.confirmed
  const slot = plan?.layout.find(item => item.slotId === slotId)
  const item = CATALOG.find(entry => entry.id === slot?.catalogItemId)
  if (item?.category === 'bed') tryBed()
  else if (item) feedback.text = item.name + ' · ' + rubles(item.priceKopecks)
})

function rubles(kopecks: number) {
  return String(kopecks / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₽'
}

function refresh(message: string) {
  const state = app.getState()
  const plan = state.preview?.plan ?? state.confirmed
  if (!plan) return
  const clearance = plan.clearances[0]
  view.render(plan.room, plan.layout, CATALOG, clearance)
  const left = plan.estimate.remainingKopecks
  const caption = UIText('Смета ' + rubles(plan.estimate.totalKopecks) + ' · проход ' + (clearance.actualMm / 10) + ' см')
    .style({ fontSize: 16, color: '#202A26' })
  feedback = UIText(message + '\n' + (left < 0 ? 'Сверх бюджета ' : 'Остаток ') + rubles(Math.abs(left)))
    .style({ fontSize: 14, color: '#43564B' })
  const actions = state.preview
    ? [button('Отмена', 'cancel', () => { app.cancelReplacement(); refresh('Подтверждённый вариант') })]
    : [button('Примерить кровать', 'replace', tryBed)]
  if (state.preview?.canApply) {
    actions.push(button('Применить', 'apply', () => { app.applyReplacement(); refresh('Замена применена') }))
  }
  if (!state.preview) {
    actions.push(button('Сохранить', 'save', () => {
      refresh(app.saveProject().status === 'saved' ? 'Проект сохранён' : 'Не удалось записать проект')
    }))
    actions.push(button('Открыть', 'load', () => {
      const result = app.loadProject()
      refresh(result.status === 'loaded' ? 'Проект открыт' : result.status === 'empty' ? 'Сохранений пока нет' : 'Сохранение недоступно')
    }))
  }
  view.scene.widgets(UIWidget(caption, feedback, UIRow(...actions).style({ gap: 6 }))
    .style({ bottom: 'comfort-bottom', left: 8, right: 8, padding: 12, gap: 6, backgroundColor: '#FAF7F0', borderRadius: 12 }))
}

refresh('Контрольная спальня')
view.open()
