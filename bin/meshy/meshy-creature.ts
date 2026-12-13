// Image → textured mesh (Meshy 7.5 + Meshy 7 texture), then remeshes to the given face
// counts, downloading every GLB. Task ids are written to tasks.json as soon as they exist,
// so a rerun resumes instead of paying for a second task.
//   bun meshy-creature.ts <image.png> <slug> <outDir> [faces... | none]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const API = 'https://api.meshy.ai/openapi/v2'
const key = process.env.MESHY_API_KEY
if (!key) throw new Error('MESHY_API_KEY is not set')
const [image, slug, outDir, ...facesArg] = process.argv.slice(2)
if (!image || !slug || !outDir) throw new Error('usage: <image> <slug> <outDir> [faces...]')
// faces: the remeshes' triangle counts (default 10000 3000); 'none' skips remeshing (5 credits each)
const faces = facesArg[0] === 'none' ? [] : (facesArg.length ? facesArg : ['10000', '3000']).map(Number)
mkdirSync(outDir, { recursive: true })
const statePath = join(outDir, 'tasks.json')
const state: Record<string, string> = existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, 'utf8'))
  : {}
const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2))
const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a)

async function create(endpoint: string, body: object): Promise<string> {
  for (;;) {
    const r = await fetch(`${API}/${endpoint}`, { method: 'POST', headers, body: JSON.stringify(body) })
    const j: any = await r.json().catch(() => ({}))
    if (r.status === 429) {
      // too many requests or too many tasks running: no task was created, so waiting is safe
      const after = Number(r.headers.get('Retry-After')) || 20
      log(endpoint, '429', j.code ?? '', `waiting ${after}s`)
      await Bun.sleep(after * 1000)
      continue
    }
    if (!r.ok) throw new Error(`${endpoint} ${r.status} ${j.code ?? ''} ${j.message ?? ''}`)
    return j.id ?? j.result
  }
}

async function wait(id: string, label: string): Promise<any> {
  let last = -1
  for (;;) {
    const r = await fetch(`${API}/tasks/${id}`, { headers })
    const t: any = await r.json()
    if (!r.ok) throw new Error(`task ${id} ${r.status} ${t.code ?? ''} ${t.message ?? ''}`)
    if (t.progress !== last) log(label, t.status, `${t.progress ?? 0}%`), (last = t.progress)
    if (t.status === 'SUCCEEDED') return t
    if (t.status === 'FAILED' || t.status === 'CANCELED')
      throw new Error(`${label} ${t.status}: ${t.task_error?.type ?? ''} ${t.task_error?.message ?? ''}`)
    const after = Number(r.headers.get('Retry-After')) || 5
    await Bun.sleep(Math.max(after, 5) * 1000)
  }
}

function triangles(glb: Uint8Array): number {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const len = dv.getUint32(12, true)
  const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + len)))
  let n = 0
  for (const m of gltf.meshes ?? [])
    for (const p of m.primitives ?? [])
      n += (p.indices !== undefined ? gltf.accessors[p.indices].count : gltf.accessors[p.attributes.POSITION].count) / 3
  return n
}

async function download(t: any, name: string) {
  const url = t.output?.model_urls?.glb
  if (!url) throw new Error(`no glb on ${t.id}`)
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
  const path = join(outDir, `${name}.glb`)
  await Bun.write(path, bytes)
  if (t.output?.thumbnail_url)
    await Bun.write(join(outDir, `${name}-thumb.png`), await (await fetch(t.output.thumbnail_url)).arrayBuffer())
  log('saved', path, `${(bytes.length / 1e6).toFixed(1)} MB`, `${triangles(bytes)} triangles`)
}

// 1. the textured mesh
if (!state.mesh) {
  const b64 = Buffer.from(readFileSync(image)).toString('base64')
  const mime = image.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
  state.mesh = await create('image-to-3d', {
    image_url: `data:${mime};base64,${b64}`,
    ai_model: 'meshy-7.5',
    texture_model: 'meshy-7',
    target_formats: ['glb'],
  })
  save()
  log('image-to-3d task', state.mesh)
}
const mesh = await wait(state.mesh, 'mesh')
await download(mesh, slug)

// 2. the remeshes, side by side
await Promise.all(
  faces.map(async (n) => {
    const k = `remesh${n}`
    if (!state[k]) {
      state[k] = await create('remesh', { input_task_id: state.mesh, topology: 'triangle', target_polycount: n, target_formats: ['glb'] })
      save()
      log(`remesh ${n} task`, state[k])
    }
    const t = await wait(state[k], `remesh ${n}`)
    await download(t, `${slug}-${n >= 1000 ? `${n / 1000}k` : n}`)
  })
)
log('done')
