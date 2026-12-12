import { addInnerDistricts } from './beijing-districts.ts'
import type { City } from '../core/model.ts'
import { addRoad } from '../core/network.ts'
import { applyRoadEdit } from './road-corridors.ts'
import { groupRing, populatedBeijing } from './beijing-urban.ts'
import { installBeijingMetro } from './beijing-metro.ts'
import { completeRing } from './second-ring.ts'

function streets(city: City) {
  const node = (id: number) => city.nodes.find((n) => n.id === id)!
  function street(name: string, x: number, y: number, endX: number, endY: number, lanes = 2) {
    const sections = addRoad(
      city,
      [
        { x, y },
        { x: endX, y: endY },
      ],
      lanes === 1 ? 'street' : 'avenue',
      { name, lanes },
    )
    return [node(sections[0].a), node(sections.at(-1)!.b)]
  }
  function boundary(name: string) {
    return { name, inbound: 500, outbound: 250, through: 960 }
  }
  street('平安里西大街', 14600, 10575, 16800, 10575)
  street('阜成门内大街', 14200, 11700, 16800, 11700)[0].gateway = boundary('阜成路')
  street('复兴门内大街', 14200, 13425, 17550, 13425, 3)[0].gateway = boundary('复兴路')
  street('西长安街', 17550, 13425, 18300, 13425, 3)
  street('宣武门西大街', 14600, 14475, 17550, 14475)
  street('前门西大街', 17550, 14475, 18825, 14475)
  street('前门东大街', 18825, 14475, 20625, 14475)
  street('崇文门东大街', 20625, 14475, 21900, 14475)
  street('广安门内大街', 14000, 15525, 17550, 15525, 3)[0].gateway = boundary('广安路')
  street('骡马市大街', 17550, 15525, 18825, 15525)
  street('珠市口东大街', 18825, 15525, 20625, 15525)
  street('广渠门内大街', 20625, 15525, 23850, 15525, 3)[1].gateway = boundary('广渠路')
  street('西二环辅路', 15600, 10575, 15600, 14475)
  street('西单北大街', 17550, 11700, 17550, 13425)
  street('宣武门内大街', 17550, 13425, 17550, 14475)
  street('菜市口大街', 17550, 14475, 17550, 17850, 3)[1].gateway = boundary('开阳路')
  street('前门大街', 18825, 13425, 18825, 16050)
  street('东单北大街', 20625, 10575, 20625, 13200)
  street('崇文门内大街', 20625, 13650, 20625, 14475)
  street('崇文门外大街', 20625, 14475, 20625, 15525)
  street('天坛路', 20625, 15525, 20625, 17850, 3)[1].gateway = boundary('蒲黄榆路')
  street('北京站东街', 21975, 13950, 21900, 14025, 1)
  street('北京站东街', 21900, 14025, 21900, 15525, 1)
  for (const id of [67, 414, 610, 618, 477]) node(id).control = 'auto'

  street('月坛北街', 14600, 12525, 15300, 12525, 1)
  street('南礼士路', 14925, 10575, 14925, 14475, 1)
  street('金融大街', 16200, 10575, 16200, 14475)
  street('太平桥大街', 16800, 11700, 16800, 13425, 1)
  street('辟才胡同', 15600, 12525, 18300, 12525, 1)
  street('灯市口大街', 19650, 12525, 21450, 12525, 1)
  street('王府井大街', 20025, 11625, 20025, 13200, 1)
  street('大木仓胡同', 16200, 13050, 17550, 13050, 1)
  street('新文化街', 15600, 13950, 17550, 13950, 1)
  street('闹市口大街', 16800, 13425, 16800, 14475)
  street('西绒线胡同', 17550, 13950, 18825, 13950, 1)
  street('新华南街', 18150, 13425, 18150, 15525)
  street('台基厂大街', 19650, 14025, 19650, 14475, 1)
  street('东交民巷', 18825, 14025, 20625, 14025, 1)
  street('北京站街', 21450, 13425, 21450, 14475)
  street('广安门南街', 15525, 14475, 15525, 16050)
  street('长椿街', 16200, 14475, 16200, 16350)
  street('宣武门外西街', 16800, 14475, 16800, 15525, 1)
  street('白纸坊东街', 15525, 16050, 17550, 16050)
  street('牛街', 16800, 15525, 16800, 16050, 1)
  street('枣林前街', 15225, 15000, 17550, 15000, 1)
  street('大栅栏街', 17550, 14925, 18825, 14925, 1)
  street('陶然亭路', 17550, 16050, 18825, 16050, 1)
  street('前门东路', 19350, 14475, 19350, 15525, 1)
  street('祈年大街', 20025, 14475, 20025, 15525)
  street('鲜鱼口街', 18825, 15075, 20625, 15075, 1)
  street('天坛北路', 18825, 16050, 20625, 16050)
  street('花市大街', 20625, 14925, 21900, 14925, 1)
  street('幸福大街', 21225, 14475, 21225, 16200)
  street('夕照寺街', 21900, 15525, 21900, 16200, 1)
  street('广渠门南小街', 22500, 15150, 22500, 16200, 1)
  street('体育馆路', 20625, 16200, 22500, 16200)
  street('开阳里街', 16200, 17400, 18450, 17400, 1)
  street('右安门内大街', 16200, 16350, 16200, 17400)
  street('蒲方路', 19725, 17400, 21900, 17400)
  street('芳古路', 21225, 16200, 21225, 17400, 1)
  street('天坛西门', 19275, 16050, 19275, 16425, 1)
}

export function innerBeijing() {
  const city = populatedBeijing()
  city.name = 'Beijing · Inner city'
  for (const node of city.nodes) {
    if (node.gateway) node.gateway.through *= 2
  }
  streets(city)
  completeRing(city)
  groupRing(city)
  // The axis runs from Xidan to Dongdan in this layout.
  const avenue = city.roads.filter(
    (r) =>
      r.kind === 'avenue' && r.points.every((p) => p.y === 13425 && p.x >= 17550 && p.x <= 20625),
  )
  for (const r of avenue) r.name = r.points.every((p) => p.x <= 18825) ? '西长安街' : '东长安街'
  applyRoadEdit(city, new Set(avenue.map((r) => r.id)), {}, { name: '长安街' })
  addInnerDistricts(city)
  installBeijingMetro(city)
  return city
}
