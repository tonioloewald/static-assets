#!/usr/bin/env bun
/*
 * bestiary.ts — write assets/tonio/creatures/bestiary.json, the catalogue tosijs-3d's
 * bestiary page reads.
 *
 *   bun bin/bestiary.ts
 *
 * The hand-kept half (name, reference sheet number, body plan, tags) is the `creatures`
 * table in assets/tonio/creatures/metadata.json; the rest is read off the folders: which
 * files exist, their sizes, each mesh's triangle count, and for a rigged mesh its joints
 * and clips (from the glTF, with each animation's extras: speed in m/s, once: 1 for a
 * clip played once). Paths are relative to the CDN root (cdn.tosijs.net/<path>).
 * Only files the folder's publish rules ship are listed as downloads; the full-detail
 * mesh is reported (its triangles) but not linked.
 */
import { readdirSync, readFileSync, statSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..', 'assets')
const DIR = join(ROOT, 'tonio', 'creatures')
const BASE = 'tonio/creatures'

type Glb = { triangles: number; joints: number; clips: { name: string; seconds: number; speed?: number; once?: boolean }[] }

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
    const clip: Glb['clips'][number] = { name: a.name, seconds: Math.round(seconds * 1000) / 1000 }
    if (a.extras?.speed) clip.speed = a.extras.speed
    if (a.extras?.once) clip.once = true
    return clip
  })
  return { triangles, joints, clips }
}

const meta = JSON.parse(readFileSync(join(DIR, 'metadata.json'), 'utf8'))
const ns = JSON.parse(readFileSync(join(ROOT, 'tonio', 'metadata.json'), 'utf8'))
const table: Record<string, { name: string; sheet: number; plan: string; tags: string[] }> = meta.creatures

const entries = []
for (const slug of readdirSync(DIR).filter((d) => !d.startsWith('_') && statSync(join(DIR, d)).isDirectory()).sort()) {
  const t = table[slug]
  if (!t) throw new Error(`${slug} has no entry in the creatures table (metadata.json)`)
  const f = (name: string) => join(DIR, slug, name)
  const file = (name: string) => (existsSync(f(name)) ? { path: `${BASE}/${slug}/${name}`, bytes: statSync(f(name)).size } : null)
  const meshes: Record<string, unknown> = {}
  for (const lod of ['10k', '3k']) {
    const m = file(`${slug}-${lod}.glb`)
    if (m) meshes[lod] = { ...m, triangles: readGlb(f(`${slug}-${lod}.glb`)).triangles }
  }
  const full = existsSync(f(`${slug}-full.glb`)) ? { triangles: readGlb(f(`${slug}-full.glb`)).triangles, bytes: statSync(f(`${slug}-full.glb`)).size } : null
  let rigged: Record<string, unknown> | null = null
  for (const lod of ['10k', '3k']) {
    const name = `rigged/${slug}-rigged-${lod}.glb`
    const r = file(name)
    if (!r) continue
    const g = readGlb(f(name))
    rigged ??= { joints: g.joints, clips: g.clips }
    rigged[lod] = { ...r, triangles: g.triangles }
  }
  const references = readdirSync(join(DIR, slug)).filter((n) => /-reference(-v\d+)?\.jpg$/.test(n)).sort().map((n) => `${BASE}/${slug}/${n}`)
  entries.push({
    slug,
    name: t.name,
    sheet: t.sheet,
    plan: t.plan,
    tags: t.tags,
    reference: references[0] ?? null,
    references,
    thumb: file(`${slug}-10k-thumb.png`)?.path ?? null,
    meshes,
    full,
    rigged,
  })
}
entries.sort((a, b) => a.sheet - b.sheet)
const out = {
  title: "Tonio's bestiary",
  credit: ns.credit,
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  attribution: 'Tonio Loewald, CC BY 4.0',
  cdn: 'https://cdn.tosijs.net/',
  generated: new Date().toISOString().slice(0, 10),
  creatures: entries,
}
writeFileSync(join(DIR, 'bestiary.json'), JSON.stringify(out, null, 2) + '\n')
const meshed = entries.filter((e) => Object.keys(e.meshes).length).length
const rigged = entries.filter((e) => e.rigged).length
console.log(`bestiary.json: ${entries.length} creatures, ${meshed} with meshes, ${rigged} rigged`)
