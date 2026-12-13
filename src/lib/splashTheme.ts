import { readFileSync } from 'fs'
import { resolve } from 'path'

export const SPLASH_THEME_NAMES = ['default', 'ironclad', 'void', 'slipstream', 'topo', 'violet'] as const
export const SPLASH_THEME_MODES = ['light', 'dark'] as const

type SplashMode = (typeof SPLASH_THEME_MODES)[number]
type Rgb = [number, number, number]

const TOKENS = ['themewhite', 'themewhite2', 'themeblue1', 'themeblue2', 'themeblue3'] as const

type Tokens = Record<(typeof TOKENS)[number], Rgb>

export function splashThemeIds(): string[] {
  const ids: string[] = []
  for (const name of SPLASH_THEME_NAMES) for (const mode of SPLASH_THEME_MODES) ids.push(`${name}-${mode}`)
  return ids
}

function fail(message: string): never {
  throw new Error(`splashTheme: ${message}`)
}

function parseRgb(raw: string, id: string, token: string): Rgb {
  const value = raw.trim()
  if (value.indexOf('%') >= 0) fail(`${id} --color-${token} uses a percentage: ${value}`)
  if (value.indexOf('var(') >= 0) fail(`${id} --color-${token} points at another var: ${value}`)
  const nums = value.match(/-?\d*\.?\d+/g)
  if (!nums || nums.length < 3) fail(`${id} --color-${token} is not an rgb value: ${value}`)
  const channels = nums.slice(0, 3).map(n => {
    const parsed = Number(n)
    if (!Number.isFinite(parsed)) fail(`${id} --color-${token} has a bad channel: ${value}`)
    return Math.max(0, Math.min(255, Math.round(parsed)))
  })
  return channels as Rgb
}

function readTokens(css: string, id: string): Tokens {
  const block = css.match(new RegExp(`\\[data-theme="${id}"\\]\\s*\\{([^}]*)\\}`))
  if (!block) fail(`App.css has no [data-theme="${id}"] block`)
  const body = block![1]
  const out = {} as Tokens
  for (const token of TOKENS) {
    const hit = body.match(new RegExp(`--color-${token}\\s*:\\s*([^;}]+)`))
    if (!hit) fail(`${id} has no --color-${token}`)
    out[token] = parseRgb(hit![1], id, token)
  }
  return out
}

const rgb = (c: Rgb) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`
const rgba = (c: Rgb, a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`

function ruleVars(id: string, t: Tokens): Record<string, string> {
  const mode = id.slice(id.lastIndexOf('-') + 1) as SplashMode
  const ink = mode === 'dark' ? t.themeblue1 : t.themeblue3
  return {
    '--sp-bg': rgb(t.themewhite2),
    '--sp-meta': rgb(t.themewhite),
    '--sp-ink': rgb(ink),
    '--sp-accent': rgb(t.themeblue2),
    '--sp-dim': rgb(t.themeblue1),
    '--sp-ink-65': rgba(ink, 0.65),
    '--sp-ink-10': rgba(ink, 0.1),
  }
}

function rule(id: string, t: Tokens): string {
  const vars = Object.entries(ruleVars(id, t))
    .map(([name, value]) => `${name}: ${value}`)
    .join('; ')
  return `.splash[data-splash-theme="${id}"] { ${vars} }`
}

function readMetaColors(source: string): Record<string, Rgb> {
  const block = source.match(/META_COLORS[^=]*=\s*\{([\s\S]*?)\}/)
  if (!block) fail('ThemeContext.tsx has no META_COLORS object')
  const body = block![1]
  const out: Record<string, Rgb> = {}
  for (const id of splashThemeIds()) {
    const hit = body.match(new RegExp(`'${id}'\\s*:\\s*'([^']+)'`))
    if (!hit) fail(`META_COLORS has no '${id}'`)
    out[id] = parseRgb(hit![1], id, 'META_COLORS')
  }
  return out
}

function assertMetaPairing(id: string, t: Tokens, meta: Rgb): void {
  const css = t.themewhite
  if (css[0] !== meta[0] || css[1] !== meta[1] || css[2] !== meta[2]) {
    fail(
      `${id} META_COLORS ${rgb(meta)} does not match App.css --color-themewhite ${rgb(css)}`
    )
  }
}

export function splashThemeCss(
  cssPath = resolve('src', 'App.css'),
  themeContextPath = resolve('src', 'Utilities', 'ThemeContext.tsx')
): string {
  let css: string
  let themeContext: string
  try {
    css = readFileSync(cssPath, 'utf8')
  } catch (e) {
    fail(`cannot read ${cssPath}: ${(e as Error).message}`)
  }
  try {
    themeContext = readFileSync(themeContextPath, 'utf8')
  } catch (e) {
    fail(`cannot read ${themeContextPath}: ${(e as Error).message}`)
  }
  const metaColors = readMetaColors(themeContext)
  return splashThemeIds()
    .map(id => {
      const tokens = readTokens(css, id)
      assertMetaPairing(id, tokens, metaColors[id])
      return rule(id, tokens)
    })
    .join('\n')
}

const FALLBACK_ID = 'default-light'

function channels(raw: string, id: string, token: string): [number, number, number, number] {
  const c = parseRgb(raw, id, token)
  const nums = raw.trim().match(/-?\d*\.?\d+/g) || []
  const alpha = nums.length >= 4 ? Number(nums[3]) : 1
  if (!Number.isFinite(alpha)) fail(`${id} ${token} has a bad alpha: ${raw}`)
  return [c[0], c[1], c[2], alpha]
}

function sameColor(a: string, b: string, token: string): boolean {
  const x = channels(a, FALLBACK_ID, token)
  const y = channels(b, FALLBACK_ID, token)
  return x[0] === y[0] && x[1] === y[1] && x[2] === y[2] && Math.abs(x[3] - y[3]) < 0.005
}

function readFallbackVars(html: string): Record<string, string> {
  const block = html.match(/\.splash\s*\{([^}]*)\}/)
  if (!block) fail('index.html has no .splash rule')
  const out: Record<string, string> = {}
  for (const hit of block![1].matchAll(/(--sp-[\w-]+)\s*:\s*([^;}]+)/g)) out[hit[1]] = hit[2].trim()
  return out
}

export function assertSplashFallback(html: string, cssPath = resolve('src', 'App.css')): void {
  let css: string
  try {
    css = readFileSync(cssPath, 'utf8')
  } catch (e) {
    fail(`cannot read ${cssPath}: ${(e as Error).message}`)
  }
  const expected = ruleVars(FALLBACK_ID, readTokens(css, FALLBACK_ID))
  const actual = readFallbackVars(html)
  for (const [name, value] of Object.entries(expected)) {
    if (!(name in actual)) fail(`index.html .splash has no ${name} fallback`)
    if (!sameColor(actual[name], value, name)) {
      fail(`index.html .splash ${name} is ${actual[name]}, App.css ${FALLBACK_ID} gives ${value}`)
    }
  }
  const meta = html.match(/<meta\s+name="theme-color"\s+content="([^"]*)"\s*\/?>/)
  if (!meta) fail('index.html has no theme-color meta')
  if (!sameColor(meta![1], expected['--sp-meta'], 'theme-color')) {
    fail(`index.html theme-color is ${meta![1]}, ${FALLBACK_ID} --color-themewhite gives ${expected['--sp-meta']}`)
  }
}
