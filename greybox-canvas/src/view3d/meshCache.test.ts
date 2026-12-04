import { expect, test } from 'vitest'
import type { Shape } from '../model/types'
import { MeshCache } from './meshCache'

const shape = (id: string): Shape => ({
  id,
  role: 'block',
  position: [0, 0],
  rotation: 0,
  footprint: [
    [0, 0],
    [1, 0],
    [0, 1],
  ],
  height: 1,
  elevation: 0,
  color: '#fff',
})

const tracked = () => {
  const built: string[] = []
  const disposed: string[] = []
  let n = 0
  const cache = new MeshCache<string>(
    (sh) => {
      const tag = `${sh.id}#${++n}`
      built.push(tag)
      return tag
    },
    (tag) => disposed.push(tag),
  )
  return { cache, built, disposed }
}

test('the cache builds a shape once', () => {
  const { cache, built } = tracked()
  const a = shape('a')
  const b = shape('b')
  expect(cache.sync([a, b]).added).toEqual(['a#1', 'b#2'])
  const again = cache.sync([a, b])
  expect(built).toHaveLength(2)
  expect(again.kept).toEqual(['a#1', 'b#2'])
  expect(again.added).toEqual([])
  expect(again.removed).toEqual([])
})

test('the cache rebuilds only a shape that changed', () => {
  const { cache, built } = tracked()
  const a = shape('a')
  const b = shape('b')
  cache.sync([a, b])
  const changed = cache.sync([{ ...a, height: 5 }, b])
  expect(built).toHaveLength(3)
  expect(changed.added).toEqual(['a#3'])
  expect(changed.removed).toEqual(['a#1'])
  expect(changed.kept).toEqual(['b#2'])
})

test('the cache disposes what it drops', () => {
  const { cache, disposed } = tracked()
  const a = shape('a')
  const b = shape('b')
  cache.sync([a, b])
  cache.sync([b])
  expect(disposed).toEqual(['a#1'])
  cache.clear()
  expect(disposed).toEqual(['a#1', 'b#2'])
  expect(cache.sync([]).kept).toEqual([])
})
