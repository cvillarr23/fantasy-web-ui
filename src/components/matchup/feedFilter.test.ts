import { expect, it } from 'vitest'
import { emptyFeedText, filterFeed, hasPlayTypes } from './feedFilter'
import { newCursors } from './feedFormat'
import { liveFeedFixture } from './liveFixtures'

const items = liveFeedFixture('sunday').items

it('keeps everything under All', () => {
  expect(filterFeed(items, 'all')).toHaveLength(items.length)
})

it('filters by side', () => {
  expect(filterFeed(items, 'mine').every((item) => item.side === 'mine')).toBe(true)
  expect(filterFeed(items, 'theirs').every((item) => item.side === 'theirs')).toBe(true)
  expect(filterFeed(items, 'mine').length + filterFeed(items, 'theirs').length).toBe(items.length)
})

it('keeps only scoring plays under Touchdowns, from either side', () => {
  const touchdowns = filterFeed(items, 'touchdowns')
  expect(touchdowns).toHaveLength(2)
  expect(touchdowns.every((item) => item.type === 'play' && item.scoring)).toBe(true)
  expect(new Set(touchdowns.map((item) => item.side))).toEqual(new Set(['mine', 'theirs']))
})

it('keeps only news under News', () => {
  expect(filterFeed(items, 'news').map((item) => item.type)).toEqual(['news'])
})

it('words the empty state by filter', () => {
  expect(emptyFeedText('all')).toBe('No plays or news yet.')
  expect(emptyFeedText('news')).toBe('Nothing matches this filter yet.')
})

it('finds the items that arrived since the last poll, and none on the first', () => {
  expect(newCursors(undefined, items).size).toBe(0)
  expect([...newCursors(items.slice(2), items)]).toEqual([items[0].cursor, items[1].cursor])
})

const playTypes = (list: typeof items) => list.map((item) => item.play_type)

it('filters plays by play type and leaves news out', () => {
  expect(playTypes(filterFeed(items, 'all', 'rushing'))).toEqual(['rush', 'rush'])
  expect(playTypes(filterFeed(items, 'all', 'receiving'))).toEqual(['reception'])
  expect(playTypes(filterFeed(items, 'all', 'passing'))).toEqual(['pass'])
  expect(playTypes(filterFeed(items, 'all', 'turnovers'))).toEqual(['turnover'])
  expect(filterFeed(items, 'all', 'any')).toHaveLength(items.length)
})

it('groups kicking and D/ST plays, and skips plays without a play type', () => {
  const extra = [
    { ...items[0], cursor: 'k', play_type: 'kick' as const },
    { ...items[0], cursor: 'd', play_type: 'defense' as const },
    { ...items[0], cursor: 'o', play_type: 'other' as const },
    { ...items[0], cursor: 'n', play_type: null },
  ]
  expect(filterFeed(extra, 'all', 'special').map((item) => item.cursor)).toEqual(['k', 'd'])
})

it('combines a play type with the side and touchdown filters', () => {
  expect(filterFeed(items, 'mine', 'rushing').every((item) => item.side === 'mine')).toBe(true)
  expect(filterFeed(items, 'touchdowns', 'rushing')).toHaveLength(1)
  expect(filterFeed(items, 'theirs', 'turnovers')).toEqual([])
  expect(filterFeed(items, 'news', 'rushing')).toEqual([])
})

it('knows whether core sent any play type', () => {
  expect(hasPlayTypes(items)).toBe(true)
  expect(hasPlayTypes(items.map((item) => ({ ...item, play_type: undefined })))).toBe(false)
})

it('words the empty state for each play type', () => {
  expect(emptyFeedText('all', 'rushing')).toBe('No rushing plays yet.')
  expect(emptyFeedText('all', 'receiving')).toBe('No receiving plays yet.')
  expect(emptyFeedText('all', 'passing')).toBe('No passing plays yet.')
  expect(emptyFeedText('all', 'turnovers')).toBe('No turnovers yet.')
  expect(emptyFeedText('all', 'special')).toBe('No kicking or D/ST plays yet.')
  expect(emptyFeedText('mine', 'rushing')).toBe('No rushing plays match this filter yet.')
})
