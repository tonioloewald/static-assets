import { describe, expect, test } from 'bun:test'
import { byteRange, onRequest, ranged } from '../functions/_middleware'

// Pages answers a ranged GET with 200 and the whole file (board #3532), so the
// middleware slices it. These pin the slicing; the live check is a curl with
// `Range: bytes=0-1` against a preview deployment.

const FILE = new Uint8Array(Array.from({ length: 100 }, (_, i) => i))
const asset = (headers: Record<string, string> = {}) =>
  new Response(FILE.slice(), {
    status: 200,
    headers: { 'Content-Type': 'video/mp4', ETag: '"abc"', 'Cache-Control': 'public, max-age=31536000, immutable', ...headers },
  })
const get = (headers: Record<string, string> = {}, method = 'GET') =>
  new Request('https://cdn.tosijs.net/tosijs-product/x.mp4', { method, headers })

describe('byteRange', () => {
  test('the three single-range forms', () => {
    expect(byteRange('bytes=0-1', 100)).toEqual({ start: 0, end: 1 })
    expect(byteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 })
    expect(byteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
  })
  test('an end past the file is clamped; a suffix longer than the file is all of it', () => {
    expect(byteRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 })
    expect(byteRange('bytes=-500', 100)).toEqual({ start: 0, end: 99 })
  })
  test('unsatisfiable: a start at or past the end, or an empty suffix', () => {
    expect(byteRange('bytes=100-', 100)).toBe('unsatisfiable')
    expect(byteRange('bytes=-0', 100)).toBe('unsatisfiable')
  })
  test('anything else is ignored (answered whole): several ranges, other units, backwards, junk', () => {
    expect(byteRange('bytes=0-1,5-6', 100)).toBeNull()
    expect(byteRange('items=0-1', 100)).toBeNull()
    expect(byteRange('bytes=5-2', 100)).toBeNull()
    expect(byteRange('bytes=-', 100)).toBeNull()
  })
})

describe('ranged', () => {
  test('a single range is a 206 with just those bytes, and the asset headers kept', async () => {
    const res = await ranged(get({ Range: 'bytes=10-14' }), asset())
    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 10-14/100')
    expect(res.headers.get('Content-Length')).toBe('5')
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect(res.headers.get('Cache-Control')).toContain('immutable')
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([10, 11, 12, 13, 14])
  })
  test('no Range: the whole file, now advertising Accept-Ranges', async () => {
    const res = await ranged(get(), asset())
    expect(res.status).toBe(200)
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect((await res.arrayBuffer()).byteLength).toBe(100)
  })
  test('HEAD advertises Accept-Ranges and is never sliced', async () => {
    const res = await ranged(get({ Range: 'bytes=0-1' }, 'HEAD'), asset())
    expect(res.status).toBe(200)
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
  })
  test('unsatisfiable is a 416 naming the size', async () => {
    const res = await ranged(get({ Range: 'bytes=500-' }), asset())
    expect(res.status).toBe(416)
    expect(res.headers.get('Content-Range')).toBe('bytes */100')
  })
  test('a stale If-Range gets the whole file; a matching one gets the range', async () => {
    expect((await ranged(get({ Range: 'bytes=0-1', 'If-Range': '"old"' }), asset())).status).toBe(200)
    expect((await ranged(get({ Range: 'bytes=0-1', 'If-Range': '"abc"' }), asset())).status).toBe(206)
  })
  test('compressed bodies, errors and 304s pass through untouched', async () => {
    const gz = asset({ 'Content-Encoding': 'gzip' })
    expect(await ranged(get({ Range: 'bytes=0-1' }), gz)).toBe(gz)
    const missing = new Response('nf', { status: 404 })
    expect(await ranged(get({ Range: 'bytes=0-1' }), missing)).toBe(missing)
    const notModified = new Response(null, { status: 304 })
    expect(await ranged(get({ Range: 'bytes=0-1' }), notModified)).toBe(notModified)
  })
})

describe('onRequest', () => {
  test('a ranged GET from an allowed origin is a 206 that still carries CORS', async () => {
    const res = await onRequest({
      request: get({ Range: 'bytes=0-1', Origin: 'https://product.tosijs.net' }),
      next: async () => asset(),
    })
    expect(res.status).toBe(206)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://product.tosijs.net')
    expect(res.headers.get('Vary')).toContain('Origin')
    expect(res.headers.get('Content-Range')).toBe('bytes 0-1/100')
  })
})
