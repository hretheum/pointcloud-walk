// Builds the next place along the boardwalk off the main thread: the world (with the deck cover mask) and the floating
// plants, returned as transferable buffers. The scene swaps them in during the rush, while the leshy is dissolved.
import { buildWorld, buildVeg, type VegParams } from './swamp-build'

interface Job { id: number; place: number; density: number; veg: VegParams }

const ctx = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(m: unknown, t: Transferable[]): void }
ctx.onmessage = (e) => {
  const { id, place, density, veg } = e.data
  const w = buildWorld(density, place)
  const v = buildVeg(veg, density, place)
  ctx.postMessage(
    { id, place, world: { data: w.data, count: w.count, deckMask: w.deckMask }, veg: { data: v.data, count: v.count, mask: v.mask } },
    [w.data.buffer, w.deckMask.buffer, v.data.buffer, v.mask.buffer],
  )
}
