import * as THREE from 'three'

export interface Theme {
  skyTop: string
  skyHorizon: string
  fog: string
  sun: string
  hemiSky: string
  hemiGround: string
  exposure: number
  textures: Record<string, string>
}

export const FALLBACK_THEME: Theme = {
  skyTop: '#8ec6ea',
  skyHorizon: '#f2d2a6',
  fog: '#c5d4de',
  sun: '#fff1cc',
  hemiSky: '#cfe6f5',
  hemiGround: '#6d8a4e',
  exposure: 1.05,
  textures: {},
}

export type TexKey = 'road' | 'sidewalk' | 'facade' | 'glass' | 'roof' | 'grass' | 'forest' | 'dirt' | 'charger' | 'deer' | 'luke' | 'hud'
const REPEATING: TexKey[] = ['road', 'sidewalk', 'facade', 'glass', 'roof', 'grass', 'forest', 'dirt']

interface Binding {
  mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial
  texTint: number
  fallback: number
}

class Art {
  theme: Theme = { ...FALLBACK_THEME }
  textures: Partial<Record<TexKey, THREE.Texture>> = {}
  themeLoaded = false
  anisotropy = 8
  private bindings = new Map<TexKey, Binding[]>()
  private themeListeners: Array<(t: Theme) => void> = []
  private texListeners: Array<(k: TexKey, t: THREE.Texture) => void> = []

  onTheme(cb: (t: Theme) => void): void {
    this.themeListeners.push(cb)
    if (this.themeLoaded) cb(this.theme)
  }

  onTexture(cb: (k: TexKey, t: THREE.Texture) => void): void {
    this.texListeners.push(cb)
    for (const k of Object.keys(this.textures) as TexKey[]) cb(k, this.textures[k]!)
  }

  material(key: TexKey, color: number, opts: { roughness?: number; metalness?: number; alphaTest?: number; transparent?: boolean; side?: THREE.Side; vertexColors?: boolean; emissive?: number; texTint?: number } = {}): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.9,
      metalness: opts.metalness ?? 0,
      alphaTest: opts.alphaTest ?? 0,
      transparent: opts.transparent ?? false,
      side: opts.side ?? THREE.FrontSide,
      vertexColors: opts.vertexColors ?? false,
      emissive: opts.emissive ?? 0x000000,
    })
    const list = this.bindings.get(key) ?? []
    list.push({ mat, texTint: opts.texTint ?? 0xffffff, fallback: color })
    this.bindings.set(key, list)
    const tex = this.textures[key]
    if (tex) {
      mat.map = tex
      mat.color.setHex(opts.texTint ?? 0xffffff)
      mat.needsUpdate = true
    }
    return mat
  }

  texture(key: TexKey): THREE.Texture | null {
    return this.textures[key] ?? null
  }

  async load(): Promise<void> {
    let theme: Theme | null = null
    try {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), 4000)
      const res = await fetch('/art/theme.json', { signal: ctl.signal, cache: 'no-cache' })
      clearTimeout(timer)
      if (res.ok) {
        const text = await res.text()
        theme = JSON.parse(text) as Theme
      }
    } catch {
      theme = null
    }
    if (theme && typeof theme === 'object') {
      this.theme = { ...FALLBACK_THEME, ...theme, textures: { ...(theme.textures ?? {}) } }
      this.themeLoaded = true
      for (const cb of this.themeListeners) cb(this.theme)
    }
    const loader = new THREE.TextureLoader()
    const entries = Object.entries(this.theme.textures) as Array<[TexKey, string]>
    await Promise.allSettled(
      entries.map(
        ([key, url]) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 20000)
            loader.load(
              url,
              (tex) => {
                clearTimeout(timer)
                tex.colorSpace = THREE.SRGBColorSpace
                tex.anisotropy = this.anisotropy
                if (REPEATING.includes(key)) {
                  tex.wrapS = THREE.RepeatWrapping
                  tex.wrapT = THREE.RepeatWrapping
                  tex.generateMipmaps = true
                  tex.minFilter = THREE.LinearMipmapLinearFilter
                } else {
                  tex.wrapS = THREE.ClampToEdgeWrapping
                  tex.wrapT = THREE.ClampToEdgeWrapping
                }
                this.textures[key] = tex
                for (const b of this.bindings.get(key) ?? []) {
                  b.mat.map = tex
                  b.mat.color.setHex(b.texTint)
                  b.mat.needsUpdate = true
                }
                for (const cb of this.texListeners) cb(key, tex)
                resolve()
              },
              undefined,
              () => {
                clearTimeout(timer)
                resolve()
              },
            )
          }),
      ),
    )
  }
}

export const art = new Art()

export function hexToNum(hex: string): number {
  return new THREE.Color(hex).getHex()
}
