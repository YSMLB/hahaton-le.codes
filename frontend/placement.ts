import { CATALOG, type createRoomVision, type Opening, type PlacedItem } from '../backend/index.ts'

export function openPlacement(app: ReturnType<typeof createRoomVision>, slotId: string, dark: boolean, onExit: () => void) {
  const plan = app.getState().confirmed
  const draft = app.beginPlacement()
  if (!plan || !draft) { onExit(); return }
  const { room } = plan
  const paper = dark ? '#1D2924' : '#F8F6EF'
  const ink = dark ? '#F1F1E8' : '#20362C'
  const accent = dark ? '#ADE1BE' : '#315E46'
  const contrast = dark ? '#183323' : '#FFFFFF'
  const muted = dark ? '#B4C3B7' : '#536659'
  const error = dark ? '#FFC2A1' : '#8F3928'
  const scale = Math.min(Math.min(device.width || 390, 520) - 52, 448) / room.widthMm
  const fit = Math.min(scale, Math.min(390, Math.max(145, (device.height || 844) * 0.43)) / room.depthMm)
  const boardWidth = room.widthMm * fit
  const boardHeight = room.depthMm * fit
  const captions: Record<string,string> = { bed: 'Кровать', wardrobe: 'Шкаф', desk: 'Стол' }
  const fills: Record<string,string> = { bed: '#A9C2AA', wardrobe: '#C8AA88', desk: '#DCCCB5' }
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
    const model = CATALOG.find(item => item.id === p.catalogItemId)!
    const sideways = p.rotationDeg % 180 !== 0
    return { width: sideways ? model.depthMm : model.widthMm, depth: sideways ? model.widthMm : model.depthMm, model }
  }
  const status = text('', 15), dimensions = text('', 15), issue = text('', 14, error)
  const shapes = new Map<string, ReturnType<typeof UIButton>>()
  const tabs = new Map<string, ReturnType<typeof UIButton>>()
  const apply = action('Применить', 'apply-move', () => { if (draft.apply()) onExit() }, true)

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
  const boardParts = plan.layout.map(item => {
    const { model } = size(item)
    const button = UIButton(text(captions[model.category].slice(0,1), 15, '#222F25'))
      .named('drag-' + item.slotId).style({ position: 'absolute', borderRadius: 4, alignItems:'center', justifyContent:'center' })
      .onTouchStart(ev => {
        selected = item.slotId
        const start = draft.state().layout.find(part => part.slotId === selected)!
        const { width, depth } = size(start)
        const startX = ev.clientX, startY = ev.clientY
        refresh()
        const move = (point: {clientX:number; clientY:number}) => {
          const x = start.xMm + Math.round((point.clientX - startX) / fit / 10) * 10
          const z = start.zMm + Math.round((point.clientY - startY) / fit / 10) * 10
          draft.move(start.slotId, Math.max(0, Math.min(x, room.widthMm - width)),
            Math.max(0, Math.min(z, room.depthMm - depth)))
          refresh()
        }
        ev.track({ claim:true, onMove: move, onEnd: move, onCancel: () => { draft.move(start.slotId, start.xMm, start.zMm); refresh() } })
      })
    shapes.set(item.slotId,button)
    return button
  })
  const board = UIColumn(marker(room.door, '#AD6742'), marker(room.window, '#48879B'), ...boardParts)
    .style({ width: boardWidth, height: boardHeight, backgroundColor: dark ? '#796E5C' : '#EBE2CF',
      borderColor: muted, borderWidth: 1, overflow: 'hidden', alignSelf:'center' })
  const selectors = plan.layout.map(item => {
    const tab = action(captions[size(item).model.category], 'pick-' + item.slotId, () => { selected = item.slotId; refresh() })
    tabs.set(item.slotId, tab)
    return tab
  })
  const cancel = () => { draft.cancel(); onExit() }
  const screen = UIScreen(UIScrollable(UIColumn(
    text('Расстановка', 28), text('Перетащите мебель пальцем. Вид сверху.', 16, muted), board,
    text('Голубая линия — окно, охристая — дверь.', 12, muted),
    UIRow(...selectors).style({ gap: 6, flexWrap:'wrap' }),
    dimensions, action('Повернуть на 90°', 'rotate', () => { draft.rotate(selected); refresh() }),
    status, issue, UIRow(action('Отмена', 'cancel-move', cancel), apply).style({ gap:8 }),
  ).style({ gap: 9, paddingHorizontal:18, paddingTop:'comfort-top', paddingBottom:'comfort-bottom', flexShrink:0 })).style({ flexGrow:1 }))
    .style({ backgroundColor:paper }).named('placement').onBack(cancel)
  refresh()
  screen.open()
}
