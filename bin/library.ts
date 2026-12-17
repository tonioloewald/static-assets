#!/usr/bin/env bun
/*
 * library.ts — write catalogue.json for each section of Tonio's library
 * (assets/tonio/creatures, bipeds, props): what the tosijs-3d content library reads.
 *
 *   bun bin/library.ts
 *
 * The hand-kept half of each entry (name, plan or kind, tags, license, made_for, note)
 * is the `entries` table in the section's metadata.json; the rest is read off the
 * folders: the reference sheets, every mesh <slug>-<N>k.glb with its triangle count
 * (the one nearest 10k is the preview), the original (-full.glb or -2M.glb: reported,
 * not linked, too big for the CDN), and for a rigged mesh its joints and clips (each
 * glTF animation's extras: speed in m/s, once: 1 for a clip played once). Paths are
 * relative to the CDN root (cdn.tosijs.net/<path>). Each main reference sheet gets a
 * 320 px <slug>-reference-thumb.jpg for lists (made with macOS sips when missing or
 * older than the sheet): the sheets themselves are about 600 kB each.
 *
 * Each mesh carries `v`, the first 10 hex digits of its sha256. The CDN tells browsers
 * to keep every file for a year (Cache-Control immutable), and a rig is replaced at the
 * same name when it improves, so a reader fetches a mesh as <path>?v=<v>: a new mesh is
 * a new address. The catalogue itself is read with fetch's cache: 'no-cache'.
 */
import { readdirSync, readFileSync, statSync, existsSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..', 'assets')
const SECTIONS = { creatures: "Tonio's bestiary", bipeds: "Tonio's bipeds", props: "Tonio's props" } as const
const CC_BY = { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' }
const CC0 = { license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }

type Clip = { name: string; seconds: number; speed?: number; once?: boolean }
type Glb = { triangles: number; joints: number; clips: Clip[] }

/** A file's version for its URL: the first 10 hex digits of its sha256. */
const version = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 10)

function readGlb(path: string): Glb {
  const buf = readFileSync(path)
  const len = buf.readUInt32LE(12)
  const g = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'))
  let triangles = 0
  for (const m of g.meshes ?? [])
    for (const p of m.primitives ?? []) {
      const acc = p.indices !== undefined ? g.accessors[p.indices] : g.accessors[p.attributes.POSITION]
      triangles += Math.floor(acc.count / 3)
    }
  const joints = (g.skins ?? []).reduce((n: number, s: { joints: number[] }) => Math.max(n, s.joints.length), 0)
  const clips = (g.animations ?? []).map((a: { name: string; extras?: Record<string, number>; samplers: { input: number }[] }) => {
    const seconds = Math.max(...a.samplers.map((s) => g.accessors[s.input].max?.[0] ?? 0))
    const clip: Clip = { name: a.name, seconds: Math.round(seconds * 1000) / 1000 }
    if (a.extras?.speed) clip.speed = a.extras.speed
    if (a.extras?.once) clip.once = true
    return clip
  })
  return { triangles, joints, clips }
}

const ns = JSON.parse(readFileSync(join(ROOT, 'tonio', 'metadata.json'), 'utf8'))
for (const [section, title] of Object.entries(SECTIONS)) {
  const dir = join(ROOT, 'tonio', section)
  const base = `tonio/${section}`
  const meta = JSON.parse(readFileSync(join(dir, 'metadata.json'), 'utf8'))
  const table: Record<string, Record<string, unknown>> = meta.entries
  const entries = []
  for (const slug of readdirSync(dir).filter((d) => !d.startsWith('_') && statSync(join(dir, d)).isDirectory()).sort()) {
    const t = table[slug]
    if (!t) throw new Error(`${section}/${slug} has no entry in its metadata.json`)
    const here = (...p: string[]) => join(dir, slug, ...p)
    const names = readdirSync(here())
    const meshes = names
      .filter((n) => new RegExp(`^${slug}-.*?(\\d+)k\\.glb$`).test(n))
      .map((n) => {
        const g = readGlb(here(n))
        // a mesh can carry its own rig (PoD's are skinned in place): say so, with its clips
        return { path: `${base}/${slug}/${n}`, v: version(here(n)), bytes: statSync(here(n)).size, triangles: g.triangles, ...(g.joints ? { joints: g.joints, clips: g.clips } : {}) }
      })
      .sort((a, b) => a.triangles - b.triangles)
    const original = names.find((n) => n === `${slug}-full.glb` || /-2M\.glb$/.test(n))
    let rigged: Record<string, unknown> | null = null
    if (existsSync(here('rigged')))
      for (const n of readdirSync(here('rigged')).filter((n) => /rigged.*\.glb$/.test(n) && !/full/.test(n)).sort()) {
        const g = readGlb(here('rigged', n))
        rigged ??= { joints: g.joints, clips: g.clips, meshes: [] }
        ;(rigged.meshes as unknown[]).push({ path: `${base}/${slug}/rigged/${n}`, v: version(here('rigged', n)), bytes: statSync(here('rigged', n)).size, triangles: g.triangles })
      }
    const references = names.filter((n) => /-reference(-[\w-]+)?\.(jpe?g)$/.test(n) && !n.endsWith('-thumb.jpg')).sort().map((n) => `${base}/${slug}/${n}`)
    const main = names.find((n) => n === `${slug}-reference.jpg` || n === `${slug}-reference.jpeg`) ?? references[0]?.split('/').pop()
    let thumb: string | null = null
    if (main) {
      const t = `${slug}-reference-thumb.jpg`
      if (!existsSync(here(t)) || statSync(here(t)).mtimeMs < statSync(here(main)).mtimeMs)
        spawnSync('sips', ['-Z', '320', '-s', 'format', 'jpeg', '-s', 'formatOptions', '70', here(main), '--out', here(t)], { stdio: 'ignore' })
      if (existsSync(here(t))) thumb = `${base}/${slug}/${t}`
    }
    const preview = meshes.length ? meshes.reduce((a, b) => (Math.abs(b.triangles - 10000) < Math.abs(a.triangles - 10000) ? b : a)).path : null
    const { license, ...rest } = t as { license?: string }
    entries.push({
      slug,
      ...rest,
      ...(license === 'CC0 1.0' ? CC0 : CC_BY),
      reference: references.find((r) => r.endsWith(`${slug}-reference.jpeg`) || r.endsWith(`${slug}-reference.jpg`)) ?? references[0] ?? null,
      references,
      thumb,
      // each sheet's and the thumbnail's version: the CDN serves them immutable for a year, so a
      // sheet replaced at the same name was shown from the browser's cache (the cat's v2 sheet)
      versions: Object.fromEntries([...references, ...(thumb ? [thumb] : [])].map((p) => [p, version(join(ROOT, p))])),
      preview,
      meshes,
      original: original ? { triangles: readGlb(here(original)).triangles, bytes: statSync(here(original)).size } : null,
      rigged,
    })
  }
  // the bestiary in its sheets' order (the order they were made), the rest by name
  entries.sort((a, b) =>
    section === 'creatures'
      ? ((a as { sheet?: number }).sheet ?? 999) - ((b as { sheet?: number }).sheet ?? 999) || a.slug.localeCompare(b.slug)
      : String((a as { name?: string }).name).localeCompare(String((b as { name?: string }).name)),
  )
  writeFileSync(
    join(dir, 'catalogue.json'),
    JSON.stringify({ title, credit: ns.credit, attribution: `${ns.credit}: CC BY 4.0 unless an entry says otherwise`, cdn: 'https://cdn.tosijs.net/', generated: new Date().toISOString().slice(0, 10), entries }, null, 2) + '\n',
  )
  const meshed = entries.filter((e) => e.meshes.length || e.original).length
  const skinned = entries.filter((e) => e.rigged || e.meshes.some((m) => 'joints' in m)).length
  console.log(`${section}/catalogue.json: ${entries.length} entries, ${meshed} with meshes, ${skinned} rigged`)
}
