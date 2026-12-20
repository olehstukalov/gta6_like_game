export class Input {
  keys = new Set<string>()
  edge = new Set<string>()
  mouseDX = 0
  mouseDY = 0
  buttons = new Set<number>()
  buttonEdge = new Set<number>()
  wheel = 0
  locked = false
  enabled = true
  onLockChange: ((locked: boolean) => void) | null = null
  onEscape: (() => void) | null = null
  onAnyKey: ((e: KeyboardEvent) => boolean) | null = null
  onKeyUp: ((e: KeyboardEvent) => void) | null = null
  private wantLocked = false
  private exiting = false
  private requesting = false
  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    window.addEventListener('keydown', (e) => {
      if (this.onAnyKey && this.onAnyKey(e)) {
        e.preventDefault()
        return
      }
      if (e.code === 'Tab') e.preventDefault()
      if (e.code === 'Space' && document.activeElement === document.body) e.preventDefault()
      if (!this.enabled) return
      if (e.repeat) return
      this.keys.add(e.code)
      this.edge.add(e.code)
    })
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code)
      this.onKeyUp?.(e)
    })
    window.addEventListener('blur', () => {
      this.keys.clear()
      this.buttons.clear()
    })
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return
      this.buttons.add(e.button)
      this.buttonEdge.add(e.button)
    })
    window.addEventListener('mouseup', (e) => this.buttons.delete(e.button))
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return
      if (this.locked) {
        this.mouseDX += e.movementX
        this.mouseDY += e.movementY
      }
    })
    window.addEventListener(
      'wheel',
      (e) => {
        this.wheel += e.deltaY
      },
      { passive: true },
    )
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas
      const asked = this.requesting
      this.requesting = false
      if (this.locked) {
        if (!this.wantLocked) {
          this.exiting = true
          document.exitPointerLock()
          return
        }
        this.onLockChange?.(true)
        return
      }
      const own = this.exiting
      this.exiting = false
      if (asked && !own) return
      if (own || !this.wantLocked) {
        if (own && this.wantLocked) this.request()
        return
      }
      this.wantLocked = false
      this.onLockChange?.(false)
    })
    document.addEventListener('pointerlockerror', () => {
      this.requesting = false
    })
  }

  private request(): void {
    this.requesting = true
    window.setTimeout(() => {
      this.requesting = false
    }, 800)
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined
      p?.catch?.(() => undefined)
    } catch {
      /* ignored */
    }
  }

  lock(): void {
    this.wantLocked = true
    if (!this.locked && !this.exiting && !this.requesting) this.request()
  }

  unlock(): void {
    this.wantLocked = false
    if (document.pointerLockElement) {
      this.exiting = true
      document.exitPointerLock()
    }
  }

  down(code: string): boolean {
    return this.keys.has(code)
  }

  pressed(code: string): boolean {
    return this.edge.has(code)
  }

  mouseDown(b: number): boolean {
    return this.buttons.has(b)
  }

  mousePressed(b: number): boolean {
    return this.buttonEdge.has(b)
  }

  endFrame(): void {
    this.edge.clear()
    this.buttonEdge.clear()
    this.mouseDX = 0
    this.mouseDY = 0
    this.wheel = 0
  }

  clear(): void {
    this.keys.clear()
    this.edge.clear()
    this.buttons.clear()
    this.buttonEdge.clear()
    this.mouseDX = 0
    this.mouseDY = 0
  }
}
