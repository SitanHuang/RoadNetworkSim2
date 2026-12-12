import test from 'node:test'
import assert from 'node:assert/strict'
import { Graph, turn, green } from '../src/core/routes.ts'
import { emptyCity } from '../src/core/model.ts'

function crossroads() {
  const city = emptyCity()
  city.nodes = [[0,0],[100,0],[200,0],[100,100],[100,-100]].map(([x,y],id) =>
    ({id,x,y,control:'free',cycle:80,split:0.6,offset:0,banned:[]}))
  for (const [a,b] of [[0,1],[1,2],[1,3],[3,2],[4,1]]) {
    city.roads.push({id:city.next++,a,b,points:[city.nodes[a],city.nodes[b]],name:'',
      speed:40,lanes:1,oneWay:true,closed:false,bridge:false,kind:'street'})
  }
  return city
}
test('one-way links, turns and closures constrain the entire path', () => {
  const c = crossroads()
  let g = new Graph(c)
  assert.equal(g.route(2,0), undefined)
  assert.deepEqual(g.route(0,2), [1,2])
  assert.equal(turn(g.edges.get(1),g.edges.get(3)), 'right')
  c.nodes[1].banned.push([1,2])
  g = new Graph(c)
  assert.deepEqual(g.route(0,2), [1,3,4])
  assert.deepEqual(g.route(4,2), [5,2])
  c.roads[3].closed = true
  assert.equal(new Graph(c).route(0,2), undefined)
})
test('live delays change route choice and a mid-trip change respects approach bans', () => {
  const c = crossroads()
  const g = new Graph(c)
  g.edges.get(2).delay = 90
  assert.deepEqual(g.route(0,2), [1,3,4])
  c.nodes[1].banned.push([1,3])
  assert.deepEqual(new Graph(c).route(1,2,0,1),[2])
})
test('opposing signal groups alternate and respect offsets', () => {
  const c = crossroads()
  Object.assign(c.nodes[1],{control:'signal',priority:1,offset:10})
  const g = new Graph(c)
  assert.ok(green(g.edges.get(1),10))
  assert.ok(!green(g.edges.get(5),10))
  assert.ok(green(g.edges.get(5),50))
  assert.ok(!green(g.edges.get(1),50))
})
