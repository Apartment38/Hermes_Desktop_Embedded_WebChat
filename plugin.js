/**
 * Web Chat — a native Hermes pane that hosts an AI web chat.
 *
 * One sidebar entry ("Web Chat") opens a real page in the workspace pane. Its
 * toolbar is built from the app's own UI kit, and the page itself runs in an
 * Electron <webview> on a persistent partition, so signing into ChatGPT /
 * Gemini / Copilot / Perplexity / Venice / Duck.ai works exactly like a browser
 * tab and survives restarts.
 *
 * Layered "native look" strategy (each layer degrades to the next):
 *   1. Native chrome — the toolbar is Hermes' own components, colours, and glyphs.
 *   2. Guest re-skin  — a CSS sheet is injected with `webview.insertCSS()` (not a
 *      <style> tag, so a provider CSP cannot block it) mapping the page's
 *      background / text / borders / accent onto the live Hermes theme
 *      variables. Best-effort provider variable remaps are included.
 *   3. Compact mode   — a mobile user agent + narrower layout for a tight pane.
 *   4. Plain mode     — both switches off, i.e. the untouched web app in a panel
 *      (PWA-style).
 *
 * Settings: Capabilities ▸ Plugins ▸ Web Chat, or the toolbar overflow menu.
 */

import {
  atom,
  Button,
  Codicon,
  DisclosureCaret,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  host,
  PALETTE_AREA,
  pluginSettingsHref,
  ROUTES_AREA,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SIDEBAR_NAV_AREA,
  Switch,
  useValue
} from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

/* -------------------------------------------------------------------------- */
/* Providers                                                                  */
/* -------------------------------------------------------------------------- */

const PROVIDERS = [
  {
    brand: '#10a37f',
    glyph: 'C',
    hosts: ['chatgpt.com', 'chat.openai.com', 'openai.com', 'oaistatic.com', 'oaiusercontent.com'],
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/'
  },
  {
    brand: '#8b5cf6',
    glyph: 'V',
    hosts: ['venice.ai'],
    id: 'venice',
    name: 'Venice',
    url: 'https://venice.ai/chat'
  },
  {
    brand: '#de5833',
    glyph: 'D',
    hosts: ['duck.ai', 'duckduckgo.com'],
    id: 'duck',
    name: 'Duck.ai',
    url: 'https://duck.ai/'
  },
  {
    brand: '#4285f4',
    glyph: 'G',
    hosts: ['gemini.google.com', 'google.com', 'gstatic.com', 'googleusercontent.com', 'googleapis.com'],
    id: 'gemini',
    name: 'Google Gemini',
    url: 'https://gemini.google.com/app'
  },
  {
    brand: '#20b8cd',
    glyph: 'P',
    hosts: ['perplexity.ai'],
    id: 'perplexity',
    name: 'Perplexity',
    url: 'https://www.perplexity.ai/'
  },
  {
    brand: '#0e7ad3',
    glyph: 'M',
    hosts: ['copilot.microsoft.com', 'copilot.com', 'microsoft.com', 'microsoftonline.com', 'live.com', 'msftconnecttest.com'],
    id: 'copilot',
    name: 'Microsoft Copilot',
    url: 'https://copilot.microsoft.com/'
  }
]

const DEFAULT_PROVIDER = PROVIDERS[0]

function resolveProvider(id) {
  return PROVIDERS.find(provider => provider.id === id) ?? DEFAULT_PROVIDER
}

/** Hosts a sign-in bounce may legitimately pass through; they are not "leaving". */
const AUTH_HOSTS = [
  'accounts.google.com',
  'appleid.apple.com',
  'challenges.cloudflare.com',
  'github.com',
  'hcaptcha.com',
  'login.live.com',
  'login.microsoftonline.com',
  'login.openai.com',
  'recaptcha.net',
  'signin.venice.ai'
]

function hostOf(url) {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

function isOnProvider(provider, url) {
  const host = hostOf(url)

  if (!host) {
    return true
  }

  if ([...provider.hosts, ...AUTH_HOSTS].some(suffix => host === suffix || host.endsWith(`.${suffix}`))) {
    return true
  }

  // Anything else is a page the provider handed off to; the toolbar offers a
  // way back rather than navigating the pane away silently.
  return false
}

/* -------------------------------------------------------------------------- */
/* Sidebar glyph                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The sidebar row's icon is a chat bubble in front of a wireframe globe.
 *
 * `SIDEBAR_NAV_AREA` only carries a *codicon name*, so there is no supported
 * way to hand the sidebar a React element. Instead the row is registered with
 * an invented name (`web-chat-globe`) and this stylesheet turns that empty
 * codicon into the glyph: a CSS mask painted in `currentColor`, so it inherits
 * the row's colour, active state and opacity exactly like its neighbours, and
 * stays vector-crisp at any DPI.
 *
 * The glyph itself is authored on the same 16×16 grid, at the same hairline
 * weight, as the codicons beside it: a filled-outline idiom, so it is drawn
 * with strokes here and masked rather than filled as path data. The globe sits
 * back-left, the bubble front-right, with a knockout mask widening the bubble
 * silhouette so the globe's lines stop short of it — that gap is what reads as
 * "in front" at 16 px, where a simple overdraw would just merge into a blob.
 */
const NAV_GLYPH_BUBBLE =
  'M 8.9 8.6 L 13.85 8.6 A 1.15 1.15 0 0 1 15 9.75 L 15 11.6 ' +
  'A 1.15 1.15 0 0 1 13.85 12.75 L 11.15 12.75 L 8.9 14.3 L 8.9 12.75 ' +
  'A 1.15 1.15 0 0 1 7.75 11.6 L 7.75 9.75 A 1.15 1.15 0 0 1 8.9 8.6 Z'

const NAV_GLYPH_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">' +
  '<mask id="bc" maskUnits="userSpaceOnUse" x="0" y="0" width="16" height="16">' +
  '<rect x="0" y="0" width="16" height="16" fill="white"/>' +
  `<path d="${NAV_GLYPH_BUBBLE}" fill="black" stroke="black" stroke-width="1.95" stroke-linejoin="round"/>` +
  '</mask>' +
  '<g mask="url(#bc)" fill="none" stroke="white" stroke-linecap="round">' +
  '<circle cx="5.9" cy="5.9" r="4.2" stroke-width="1.05"/>' +
  '<ellipse cx="5.9" cy="5.9" rx="1.76" ry="4.2" stroke-width="0.8"/>' +
  '<path d="M 1.9 5.9 L 9.9 5.9" stroke-width="0.8"/>' +
  '</g>' +
  `<path d="${NAV_GLYPH_BUBBLE}" fill="none" stroke="white" stroke-width="1.05" stroke-linejoin="round" stroke-linecap="round"/>` +
  '</svg>'

const NAV_GLYPH_STYLE_ID = 'hermes-webchat-sidebar-glyph'

function installSidebarGlyph() {
  const url = `url("data:image/svg+xml,${encodeURIComponent(NAV_GLYPH_SVG)}")`
  const css = `
.codicon-web-chat-globe {
  width: 16px;
  height: 16px;
  font-size: 0 !important;
  line-height: 0;
  background-color: currentColor;
  -webkit-mask-image: ${url};
  mask-image: ${url};
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  -webkit-mask-position: 50% 50%;
  mask-position: 50% 50%;
  -webkit-mask-size: 16px 16px;
  mask-size: 16px 16px;
}
`

  let tag = document.getElementById(NAV_GLYPH_STYLE_ID)

  if (!tag) {
    tag = document.createElement('style')
    tag.id = NAV_GLYPH_STYLE_ID
    document.head.append(tag)
  }

  // Idempotent: a hot reload replaces the text, it never stacks sheets.
  tag.textContent = css
}

/* -------------------------------------------------------------------------- */
/* Persistent state                                                           */
/* -------------------------------------------------------------------------- */

const PARTITION = 'persist:hermes-webchat'

const KEYS = {
  compact: 'compactMode',
  defaultProvider: 'defaultProvider',
  disabled: 'disabledProviders',
  lastProvider: 'lastProvider',
  providersOpen: 'providersOpen',
  skin: 'nativeSkin',
  zoom: 'zoom'
}

const $default = atom('')
const $last = atom('')
const $active = atom(DEFAULT_PROVIDER.id)
const $compact = atom(false)
const $disabled = atom([])
const $providersOpen = atom(false)
const $skin = atom(true)
const $zoom = atom(1)

let store = null
let ctxRef = null

/** Providers the user has left switched on, in menu order. */
function enabledProviders() {
  const off = $disabled.get()

  return PROVIDERS.filter(provider => !off.includes(provider.id))
}

function hydrate() {
  if (!store) {
    return
  }

  const known = id => PROVIDERS.some(provider => provider.id === id)
  const raw = store.get(KEYS.disabled, [])
  // At least one provider stays enabled, or the pane has nothing to open.
  const disabled = (Array.isArray(raw) ? raw.filter(known) : []).slice(0, PROVIDERS.length - 1)

  $disabled.set(disabled)

  if (disabled.length !== (Array.isArray(raw) ? raw.length : 0)) {
    store.set(KEYS.disabled, disabled)
  }

  const usable = id => Boolean(id) && known(id) && !disabled.includes(id)

  const saved = String(store.get(KEYS.defaultProvider, '') || '')
  const last = String(store.get(KEYS.lastProvider, '') || '')

  // A preference that points at a hidden provider is dropped rather than kept
  // around to confuse the next launch.
  $default.set(usable(saved) ? saved : '')
  $last.set(usable(last) ? last : '')

  if (saved && !usable(saved)) {
    store.remove(KEYS.defaultProvider)
  }

  if (last && !usable(last)) {
    store.set(KEYS.lastProvider, '')
  }

  $compact.set(store.get(KEYS.compact, false) === true)
  $providersOpen.set(store.get(KEYS.providersOpen, false) === true)
  $skin.set(store.get(KEYS.skin, true) !== false)

  const zoom = Number(store.get(KEYS.zoom, 1))

  $zoom.set(Number.isFinite(zoom) && zoom >= 0.6 && zoom <= 1.6 ? zoom : 1)
  $active.set($default.get() || $last.get() || enabledProviders()[0].id)
}

function setProviderEnabled(id, on) {
  const provider = resolveProvider(id)
  const rest = $disabled.get().filter(entry => entry !== provider.id)

  if (on) {
    $disabled.set(rest)

    if (store) {
      store.set(KEYS.disabled, rest)
    }

    return
  }

  const remaining = PROVIDERS.filter(entry => entry.id !== provider.id && !rest.includes(entry.id))

  // Refuse to hide the last one: the pane would have nowhere to go.
  if (remaining.length === 0) {
    return
  }

  const next = [...rest, provider.id]

  $disabled.set(next)

  if (store) {
    store.set(KEYS.disabled, next)
  }

  if ($default.get() === provider.id) {
    $default.set('')

    if (store) {
      store.remove(KEYS.defaultProvider)
    }
  }

  if ($last.get() === provider.id) {
    $last.set('')

    if (store) {
      store.set(KEYS.lastProvider, '')
    }
  }

  // Hiding the provider that is on screen moves the pane instead of stranding
  // it on a page the menu no longer offers.
  if ($active.get() === provider.id) {
    $active.set($default.get() || $last.get() || remaining[0].id)
  }
}

function chooseProvider(id) {
  const provider = resolveProvider(id)

  $active.set(provider.id)

  // A pinned default always wins on load, so the "last chosen" slot only
  // matters when nothing is pinned — no point overwriting it otherwise.
  if (!$default.get() && store) {
    $last.set(provider.id)
    store.set(KEYS.lastProvider, provider.id)
  }
}

function setDefaultProvider(id) {
  const provider = id ? resolveProvider(id) : null

  $default.set(provider ? provider.id : '')

  if (store) {
    if (provider) {
      store.set(KEYS.defaultProvider, provider.id)
    } else {
      store.remove(KEYS.defaultProvider)
    }
  }

  if (provider) {
    $active.set(provider.id)
  } else {
    // Unpinning leaves the pane where it is, and remembers that as the last one.
    $last.set($active.get())

    if (store) {
      store.set(KEYS.lastProvider, $active.get())
    }
  }
}

function setCompact(on) {
  $compact.set(Boolean(on))

  if (store) {
    store.set(KEYS.compact, Boolean(on))
  }
}

function setProvidersOpen(on) {
  $providersOpen.set(Boolean(on))

  if (store) {
    store.set(KEYS.providersOpen, Boolean(on))
  }
}

function setSkin(on) {
  $skin.set(Boolean(on))

  if (store) {
    store.set(KEYS.skin, Boolean(on))
  }
}

function setZoom(level) {
  const next = Math.min(1.6, Math.max(0.6, Math.round(level * 100) / 100))

  $zoom.set(next)

  if (store) {
    store.set(KEYS.zoom, next)
  }
}

/* -------------------------------------------------------------------------- */
/* User agents                                                                */
/* -------------------------------------------------------------------------- */

function chromeMajor() {
  const match = /Chrome\/(\d+)/.exec(navigator.userAgent)

  return match ? match[1] : '145'
}

function platformToken() {
  const ua = navigator.userAgent

  if (/Windows/.test(ua)) {
    return 'Windows NT 10.0; Win64; x64'
  }

  if (/Mac OS X|Macintosh/.test(ua)) {
    return 'Macintosh; Intel Mac OS X 10_15_7'
  }

  return 'X11; Linux x86_64'
}

/** A plain Chrome UA: no "Electron" or app token, which is what Google's and
 *  Microsoft's sign-in pages sniff for before refusing an embedded browser. */
function desktopUserAgent() {
  return `Mozilla/5.0 (${platformToken()}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor()}.0.0.0 Safari/537.36`
}

/** The mobile web app — a condensed layout that fits a narrow pane, and the
 *  other escape hatch when a provider's desktop sign-in flow balks. */
function mobileUserAgent() {
  return `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor()}.0.0.0 Mobile Safari/537.36`
}

/* -------------------------------------------------------------------------- */
/* Theme bridge — Hermes variables → guest stylesheet                         */
/* -------------------------------------------------------------------------- */

function readPalette() {
  const root = document.documentElement
  const styles = getComputedStyle(root)
  const read = (name, fallback) => {
    const value = styles.getPropertyValue(name).trim()

    return value || fallback
  }
  const dark = root.classList.contains('dark') || /dark/.test(root.dataset.theme || '')

  return {
    accent: read('--ui-accent', read('--theme-primary', '#c9a227')),
    bg: read('--ui-bg-editor', dark ? '#141414' : '#ffffff'),
    chrome: read('--ui-bg-chrome', dark ? '#0f0f0f' : '#f7f7f7'),
    dark,
    elevated: read('--ui-bg-elevated', dark ? '#1c1c1c' : '#f2f2f2'),
    fg: read('--ui-text-primary', dark ? '#ececec' : '#161616'),
    fg2: read('--ui-text-secondary', dark ? '#b4b4b4' : '#4a4a4a'),
    fg3: read('--ui-text-tertiary', dark ? '#8a8a8a' : '#6b6b6b'),
    fg4: read('--ui-text-quaternary', dark ? '#5c5c5c' : '#9a9a9a'),
    font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
    input: read('--ui-bg-input', dark ? '#191919' : '#fcfcfc'),
    line: read('--ui-stroke-secondary', dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)'),
    lineSoft: read('--ui-stroke-tertiary', dark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)')
  }
}

/** Provider CSS custom properties, where they are known. A wrong guess is inert
 *  (the name simply does not exist on that page), so this is safe to ship. */
function providerVariables(provider, p) {
  switch (provider.id) {
    case 'chatgpt':
      return `
        --main-surface-primary: ${p.bg};
        --main-surface-secondary: ${p.chrome};
        --main-surface-tertiary: ${p.elevated};
        --sidebar-surface-primary: ${p.chrome};
        --sidebar-surface-secondary: ${p.chrome};
        --sidebar-surface-tertiary: ${p.elevated};
        --text-primary: ${p.fg};
        --text-secondary: ${p.fg2};
        --text-tertiary: ${p.fg3};
        --border-light: ${p.lineSoft};
        --border-default: ${p.line};
        --border-heavy: ${p.line};
        --theme-user-msg-bg: ${p.elevated};
        --composer-surface-primary: ${p.chrome};`
    case 'gemini':
      return `
        --gem-sys-color--surface: ${p.bg};
        --gem-sys-color--surface-container: ${p.chrome};
        --gem-sys-color--surface-container-low: ${p.chrome};
        --gem-sys-color--surface-container-high: ${p.elevated};
        --gem-sys-color--on-surface: ${p.fg};
        --gem-sys-color--on-surface-variant: ${p.fg2};
        --gem-sys-color--outline: ${p.line};
        --gem-sys-color--outline-variant: ${p.lineSoft};`
    case 'perplexity':
      return `
        --bg-base: ${p.bg};
        --bg-100: ${p.bg};
        --bg-150: ${p.chrome};
        --bg-200: ${p.elevated};
        --text-main: ${p.fg};
        --text-textMain: ${p.fg};
        --text-textOff: ${p.fg3};
        --border-main: ${p.line};
        --border-light: ${p.lineSoft};`
    case 'copilot':
      return `
        --cib-color-theme-background: ${p.bg};
        --cib-color-theme-background-card: ${p.chrome};
        --cib-color-theme-foreground: ${p.fg};
        --cib-color-theme-foreground-neutral: ${p.fg2};
        --cib-color-theme-stroke: ${p.line};`
    case 'venice':
      return `
        --bg-primary: ${p.bg};
        --bg-secondary: ${p.chrome};
        --bg-tertiary: ${p.elevated};
        --text-primary: ${p.fg};
        --text-secondary: ${p.fg2};
        --border-primary: ${p.line};`
    case 'duck':
      return `
        --ds-color-theme-background: ${p.bg};
        --ds-color-theme-surface: ${p.chrome};
        --ds-color-theme-text-primary: ${p.fg};
        --ds-color-theme-text-secondary: ${p.fg2};
        --ds-color-theme-border: ${p.line};`
    default:
      return ''
  }
}

/**
 * The injected sheet. Deliberately conservative: it repaints surfaces, text,
 * borders, focus rings and scrollbars, but never hides or re-flows the app —
 * a provider redesign can't break navigation, only the tint.
 */
function buildSkin(provider, p, compact) {
  return `
:root {
  color-scheme: ${p.dark ? 'dark' : 'light'};
  --hermes-bg: ${p.bg};
  --hermes-chrome: ${p.chrome};
  --hermes-elevated: ${p.elevated};
  --hermes-text: ${p.fg};
  --hermes-text-dim: ${p.fg2};
  --hermes-line: ${p.line};
  --hermes-accent: ${p.accent};
  ${providerVariables(provider, p)}
}

html, body {
  background-color: ${p.bg} !important;
  color: ${p.fg} !important;
}

body {
  font-family: ${p.font} !important;
}

::selection {
  background: color-mix(in srgb, ${p.accent} 32%, transparent) !important;
}

/* Native scrollbars instead of the provider's floating pills. */
* {
  scrollbar-width: thin;
  scrollbar-color: ${p.line} transparent;
}

*::-webkit-scrollbar {
  width: 10px;
  height: 10px;
  background: transparent;
}

*::-webkit-scrollbar-track {
  background: transparent;
}

*::-webkit-scrollbar-thumb {
  background-color: ${p.line};
  background-clip: content-box;
  border: 2px solid transparent;
  border-radius: 999px;
}

*::-webkit-scrollbar-thumb:hover {
  background-color: ${p.lineSoft === p.line ? p.fg3 : p.fg3};
  background-clip: content-box;
}

*::-webkit-scrollbar-corner {
  background: transparent;
}

/* Text inputs and textareas inherit the app's reading colours. */
textarea, input[type='text'], input[type='search'], [contenteditable='true'] {
  caret-color: ${p.accent} !important;
}

:focus-visible {
  outline-color: color-mix(in srgb, ${p.accent} 65%, transparent) !important;
}

/* Compact mode pulls the page's own gutters in; desktop leaves them alone. */
${compact ? `
body { font-size: 93% !important; }
` : ''}

/* Never let an injected sheet end up as a visible artefact. */
#hermes-webchat-style { display: none !important; }
`
}

/* -------------------------------------------------------------------------- */
/* Toolbar pieces                                                             */
/* -------------------------------------------------------------------------- */

function ProviderMark({ provider, size = 14 }) {
  return jsx('span', {
    'aria-hidden': true,
    style: {
      background: `color-mix(in srgb, ${provider.brand} 18%, transparent)`,
      borderRadius: 3,
      color: provider.brand,
      display: 'grid',
      flexShrink: 0,
      fontSize: Math.max(9, Math.round(size * 0.64)),
      fontWeight: 600,
      height: size,
      lineHeight: 1,
      placeItems: 'center',
      width: size
    },
    children: provider.glyph
  })
}

const TOOLBAR_STYLE = {
  alignItems: 'center',
  background: 'var(--ui-bg-chrome)',
  borderBottom: '1px solid var(--ui-stroke-tertiary)',
  display: 'flex',
  flexShrink: 0,
  gap: 2,
  minHeight: 38,
  padding: '0 6px'
}

const GLYPH_SIZE = '0.8125rem'

function ToolbarButton({ disabled, icon, label, onClick, spinning }) {
  return jsx(Button, {
    'aria-label': label,
    disabled,
    onClick,
    size: 'icon-xs',
    title: label,
    variant: 'ghost',
    children: jsx(Codicon, { name: icon, size: GLYPH_SIZE, spinning })
  })
}

/* -------------------------------------------------------------------------- */
/* The page                                                                   */
/* -------------------------------------------------------------------------- */

const VIEW_INITIAL = { back: false, error: null, forward: false, loading: true, url: '' }

function WebChatPage() {
  const activeId = useValue($active)
  const compact = useValue($compact)
  const skin = useValue($skin)
  const zoom = useValue($zoom)
  const pinned = useValue($default)
  const provider = resolveProvider(activeId)

  const hostRef = useRef(null)
  const guestsRef = useRef(new Map())
  const optionsRef = useRef({ compact, skin, zoom })
  const [view, setView] = useState(VIEW_INITIAL)

  // "Always load the default if one is set" is re-applied on every ENTRY into
  // the page: a manual switch from the dropdown is a session override, not a
  // change of preference, and the atom outlives this component.
  const enteredRef = useRef(false)

  if (!enteredRef.current) {
    enteredRef.current = true

    const pinnedOnEntry = $default.get()

    if (pinnedOnEntry && pinnedOnEntry !== $active.get()) {
      $active.set(pinnedOnEntry)
    }
  }

  optionsRef.current = { compact, skin, zoom }

  const patchView = value => setView(current => ({ ...current, ...value }))

  const currentGuest = () => guestsRef.current.get(activeId) || null

  /* -- guest lifecycle ---------------------------------------------------- */

  useEffect(() => {
    const hostEl = hostRef.current

    if (!hostEl) {
      return
    }

    let guest = guestsRef.current.get(provider.id)

    // A UA switch can't be hot-applied to a live guest: rebuild that one.
    if (guest && guest.compact !== compact) {
      guest.teardown()
      guestsRef.current.delete(provider.id)
      guest = null
    }

    if (!guest) {
      guest = spawnGuest({ compact, provider, onView: patchView, hostEl, optionsRef })
      guestsRef.current.set(provider.id, guest)
    }

    for (const [id, entry] of guestsRef.current) {
      entry.wrap.style.display = id === provider.id ? 'block' : 'none'
    }

    // A different provider (or a fresh guest) starts from a clean slate.
    setView(current => ({ ...VIEW_INITIAL, url: current.url || provider.url }))

    return undefined
  }, [compact, provider.id])

  // Unmount: drop every guest (cookies live on, the DOM does not).
  useEffect(() => {
    const guests = guestsRef.current

    return () => {
      for (const guest of guests.values()) {
        guest.teardown()
      }

      guests.clear()
    }
  }, [])

  // Re-skin and re-zoom live when either changes, without reloading the page.
  useEffect(() => {
    for (const guest of guestsRef.current.values()) {
      void guest.reapply({ skin, zoom })
    }
  }, [skin, zoom])

  // Follow the app's theme when it changes under us (skin switch, glass on/off).
  useEffect(() => {
    let timer = null
    const target = document.documentElement
    const observer = new MutationObserver(() => {
      if (timer) {
        clearTimeout(timer)
      }

      timer = setTimeout(() => {
        for (const guest of guestsRef.current.values()) {
          void guest.reapply(optionsRef.current)
        }
      }, 250)
    })

    observer.observe(target, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] })

    return () => {
      if (timer) {
        clearTimeout(timer)
      }
      observer.disconnect()
    }
  }, [])

  /* -- actions ------------------------------------------------------------ */

  const guest = currentGuest()
  const go = action => {
    const live = currentGuest()

    if (!live) {
      return
    }

    try {
      action(live.el)
    } catch {
      /* webview not attached yet */
    }
  }
  const reloadHome = () => {
    chooseProvider(provider.id)
    go(element => {
      element.loadURL(provider.url)
    })
  }
  const openExternal = () => {
    void ctxRef?.os?.openExternal(view.url || provider.url)
  }

  const offsite = view.url && !isOnProvider(provider, view.url)

  return jsxs('div', {
    style: {
      background: 'var(--ui-bg-editor)',
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      minHeight: 0
    },
    children: [
      jsxs('div', {
        style: TOOLBAR_STYLE,
        children: [
          jsxs(DropdownMenu, {
            children: [
              jsx(DropdownMenuTrigger, {
                asChild: true,
                children: jsxs(Button, {
                  'aria-label': 'Choose provider',
                  size: 'sm',
                  style: { gap: 6, height: 26, maxWidth: 260, paddingLeft: 6, paddingRight: 6 },
                  variant: 'ghost',
                  children: [
                    jsx(ProviderMark, { provider, size: 15 }),
                    jsx('span', {
                      style: {
                        color: 'var(--ui-text-primary)',
                        fontSize: 12,
                        fontWeight: 500,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      },
                      children: provider.name
                    }),
                    view.loading
                      ? jsx(Codicon, { name: 'loading', size: '0.7rem', spinning: true, style: { opacity: 0.6 } })
                      : jsx(Codicon, { name: 'chevron-down', size: '0.7rem', style: { opacity: 0.6 } })
                  ]
                })
              }),
              jsx(DropdownMenuContent, {
                align: 'start',
                style: { minWidth: 220 },
                children: [
                  ...enabledProviders().map(entry =>
                    jsxs(
                      DropdownMenuItem,
                      {
                        onSelect: () => chooseProvider(entry.id),
                        children: [
                          jsx(ProviderMark, { provider: entry }),
                          jsx('span', { style: { flex: 1 }, children: entry.name }),
                          pinned === entry.id
                            ? jsx(Codicon, { name: 'pin', size: '0.7rem', style: { opacity: 0.8 } })
                            : activeId === entry.id
                              ? jsx(Codicon, { name: 'check', size: '0.75rem', style: { opacity: 0.8 } })
                              : null
                        ]
                      },
                      entry.id
                    )
                  ),
                  jsx(DropdownMenuSeparator, {}),
                  jsx(DropdownMenuItem, {
                    onSelect: () => setDefaultProvider(pinned === provider.id ? '' : provider.id),
                    children: [
                      jsx(Codicon, { name: 'pin', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: pinned === provider.id ? 'Clear default' : 'Set as default' })
                    ]
                  })
                ]
              })
            ]
          }),
          jsx('span', {
            style: {
              borderLeft: '1px solid var(--ui-stroke-tertiary)',
              height: 16,
              marginLeft: 4,
              marginRight: 2,
              opacity: 0.7
            }
          }),
          jsx(ToolbarButton, { disabled: !view.back, icon: 'arrow-left', label: 'Back', onClick: () => go(el => el.goBack()) }),
          jsx(ToolbarButton, {
            disabled: !view.forward,
            icon: 'arrow-right',
            label: 'Forward',
            onClick: () => go(el => el.goForward())
          }),
          jsx(ToolbarButton, { icon: 'refresh', label: 'Reload', onClick: () => go(el => el.reload()), spinning: view.loading }),
          jsx('div', { style: { flex: 1, minWidth: 0 } }),
          offsite
            ? jsxs('button', {
                onClick: reloadHome,
                style: {
                  alignItems: 'center',
                  background: 'var(--ui-bg-quaternary)',
                  border: 'none',
                  borderRadius: 3,
                  color: 'var(--ui-text-secondary)',
                  cursor: 'pointer',
                  display: 'flex',
                  fontSize: 11,
                  gap: 4,
                  maxWidth: 260,
                  overflow: 'hidden',
                  padding: '3px 7px',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                },
                title: view.url,
                children: [
                  jsx(Codicon, { name: 'globe', size: '0.7rem' }),
                  jsx('span', {
                    style: { overflow: 'hidden', textOverflow: 'ellipsis' },
                    children: `Off ${provider.name} — back`
                  })
                ]
              })
            : null,
          jsx(ToolbarButton, { icon: 'link-external', label: 'Open in browser', onClick: openExternal }),
          jsxs(DropdownMenu, {
            children: [
              jsx(DropdownMenuTrigger, {
                asChild: true,
                children: jsx(Button, {
                  'aria-label': 'Web Chat options',
                  size: 'icon-xs',
                  variant: 'ghost',
                  children: jsx(Codicon, { name: 'ellipsis', size: GLYPH_SIZE })
                })
              }),
              jsx(DropdownMenuContent, {
                align: 'end',
                style: { minWidth: 240 },
                children: [
                  jsxs(DropdownMenuItem, {
                    onSelect: reloadHome,
                    children: [
                      jsx(Codicon, { name: 'home', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: `${provider.name} home` })
                    ]
                  }),
                  jsxs(DropdownMenuItem, {
                    onSelect: () => go(el => el.reloadIgnoringCache()),
                    children: [
                      jsx(Codicon, { name: 'refresh', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: 'Reload, bypassing cache' })
                    ]
                  }),
                  jsx(DropdownMenuSeparator, {}),
                  jsxs(DropdownMenuItem, {
                    onSelect: () => setSkin(!skin),
                    children: [
                      jsx(Codicon, { name: 'symbol-color', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: 'Match Hermes theme' }),
                      jsx(Codicon, { name: 'check', size: '0.75rem', style: { opacity: skin ? 0.9 : 0 } })
                    ]
                  }),
                  jsxs(DropdownMenuItem, {
                    onSelect: () => setCompact(!compact),
                    children: [
                      jsx(Codicon, { name: 'device-mobile', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: 'Compact (mobile) layout' }),
                      jsx(Codicon, { name: 'check', size: '0.75rem', style: { opacity: compact ? 0.9 : 0 } })
                    ]
                  }),
                  jsx(DropdownMenuSeparator, {}),
                  jsxs(DropdownMenuItem, {
                    onSelect: () => setZoom(zoom - 0.1),
                    children: [
                      jsx(Codicon, { name: 'zoom-out', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: 'Smaller' }),
                      jsx('span', { style: { color: 'var(--ui-text-quaternary)' }, children: `${Math.round(zoom * 100)}%` })
                    ]
                  }),
                  jsxs(DropdownMenuItem, {
                    onSelect: () => setZoom(zoom + 0.1),
                    children: [
                      jsx(Codicon, { name: 'zoom-in', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: 'Larger' }),
                      jsx('span', { style: { color: 'var(--ui-text-quaternary)' }, children: `${Math.round(zoom * 100)}%` })
                    ]
                  }),
                  jsx(DropdownMenuItem, {
                    onSelect: () => setZoom(1),
                    children: [
                      jsx(Codicon, { name: 'screen-normal', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: 'Reset zoom' })
                    ]
                  }),
                  jsx(DropdownMenuSeparator, {}),
                  jsx(DropdownMenuItem, {
                    onSelect: () => host.navigate(pluginSettingsHref('web-chat:settings')),
                    children: [
                      jsx(Codicon, { name: 'settings-gear', size: '0.75rem' }),
                      jsx('span', { style: { flex: 1 }, children: 'Web Chat settings…' })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      }),
      view.error
        ? jsxs('div', {
            style: {
              alignItems: 'center',
              background: 'var(--ui-bg-editor)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              justifyContent: 'center',
              minHeight: 0,
              flex: 1,
              padding: 24,
              textAlign: 'center'
            },
            children: [
              jsx(Codicon, { name: 'warning', size: '1.4rem', style: { color: 'var(--ui-text-quaternary)' } }),
              jsxs('div', {
                style: { color: 'var(--ui-text-primary)', fontSize: 13, fontWeight: 500 },
                children: [`${provider.name} did not load`]
              }),
              jsxs('div', {
                style: { color: 'var(--ui-text-tertiary)', fontSize: 12, maxWidth: 420 },
                children: [view.error.description || 'The page could not be reached.', view.error.code ? ` (${view.error.code})` : ''].join('')
              }),
              jsxs('div', {
                style: { display: 'flex', gap: 6, marginTop: 4 },
                children: [
                  jsx(Button, {
                    onClick: () => go(el => el.reload()),
                    size: 'sm',
                    variant: 'secondary',
                    children: 'Try again'
                  }),
                  jsx(Button, { onClick: openExternal, size: 'sm', variant: 'outline', children: 'Open in browser' })
                ]
              })
            ]
          })
        : null,
      jsx('div', {
        ref: hostRef,
        style: {
          background: 'var(--ui-bg-editor)',
          display: view.error ? 'none' : 'block',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          position: 'relative'
        }
      })
    ]
  })
}

/* -------------------------------------------------------------------------- */
/* Guest (Electron <webview>)                                                 */
/* -------------------------------------------------------------------------- */

function spawnGuest({ provider, compact, hostEl, onView, optionsRef }) {
  const wrap = document.createElement('div')

  // Compact is a real narrow viewport, not just a mobile UA string: most
  // providers pick their condensed layout from viewport width, so the column
  // is what actually produces the sidebar-shaped page.
  wrap.style.cssText = compact
    ? 'position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);width:min(430px,100%);display:block;box-shadow:0 0 0 1px var(--ui-stroke-tertiary);'
    : 'position:absolute;inset:0;display:block;'

  const element = document.createElement('webview')

  // A real guest frame on its own persistent cookie jar: sign-ins survive
  // restarts, and the provider's X-Frame-Options / CSP frame-ancestors never
  // apply because this is not an iframe.
  element.setAttribute('partition', PARTITION)
  element.setAttribute('src', provider.url)
  element.setAttribute('useragent', compact ? mobileUserAgent() : desktopUserAgent())
  element.setAttribute('allowpopups', '')
  element.setAttribute('webpreferences', 'contextIsolation=yes,nodeIntegration=no,sandbox=yes')
  element.style.cssText = 'display:flex;width:100%;height:100%;border:0;background:var(--ui-bg-editor);'
  wrap.appendChild(element)
  hostEl.appendChild(wrap)

  let cssKey = null
  let disposed = false

  const guest = {
    compact,
    el: element,
    provider,
    wrap,

    async reapply({ skin, zoom }) {
      if (disposed) {
        return
      }

      try {
        element.setZoomFactor(zoom)
      } catch {
        /* not attached yet */
      }

      if (cssKey) {
        try {
          await element.removeInsertedCSS(cssKey)
        } catch {
          /* page navigated */
        }

        cssKey = null
      }

      if (!skin) {
        return
      }

      try {
        // insertCSS lands as a document stylesheet, so a strict style-src CSP
        // cannot reject it.
        cssKey = await element.insertCSS(buildSkin(provider, readPalette(), guest.compact))
      } catch {
        cssKey = null
      }
    },

    teardown() {
      disposed = true

      try {
        wrap.remove()
      } catch {
        /* already detached */
      }
    }
  }

  const safe = fn => {
    try {
      return fn()
    } catch {
      return undefined
    }
  }

  element.addEventListener('dom-ready', () => {
    void guest.reapply(optionsRef.current)

    // Focus the page so typing lands in the chat — but never steal focus from
    // the composer when this guest finished loading in the background.
    if (wrap.style.display !== 'none' && document.hasFocus()) {
      safe(() => element.focus())
    }
  })

  element.addEventListener('did-start-loading', () => onView({ error: null, loading: true }))

  element.addEventListener('did-stop-loading', () => {
    onView({
      back: Boolean(safe(() => element.canGoBack())),
      forward: Boolean(safe(() => element.canGoForward())),
      loading: false
    })
  })

  element.addEventListener('did-navigate', event => {
    onView({
      back: Boolean(safe(() => element.canGoBack())),
      error: null,
      forward: Boolean(safe(() => element.canGoForward())),
      url: event.url
    })
  })

  element.addEventListener('did-navigate-in-page', event => {
    onView({
      back: Boolean(safe(() => element.canGoBack())),
      forward: Boolean(safe(() => element.canGoForward())),
      url: event.url
    })
  })

  element.addEventListener('did-fail-load', event => {
    // -3 is an aborted load (a redirect or a cancel), and sub-frame failures
    // (ads, trackers) must not replace a healthy page.
    if (event.isMainFrame === false || event.errorCode === -3) {
      return
    }

    onView({
      error: { code: event.errorCode, description: event.errorDescription, url: event.validatedURL },
      loading: false
    })
  })

  element.addEventListener('render-process-gone', () => {
    onView({ error: { code: 'crashed', description: 'The page stopped responding. Reload to try again.' }, loading: false })
  })

  return guest
}

/* -------------------------------------------------------------------------- */
/* Settings page                                                              */
/* -------------------------------------------------------------------------- */

const LABEL_STYLE = { color: 'var(--ui-text-primary)', fontSize: 12, fontWeight: 500 }
const HINT_STYLE = { color: 'var(--ui-text-tertiary)', fontSize: 11, lineHeight: 1.45, marginTop: 2 }

/** Right-hand hint on the collapsible Providers header. */
function providersSummary(disabled) {
  if (disabled.length === 0) {
    return 'all enabled'
  }

  return disabled.length === 1 ? '1 hidden' : `${disabled.length} hidden`
}

function Field({ children, hint, label }) {
  return jsxs('div', {
    style: {
      alignItems: 'flex-start',
      borderBottom: '1px solid var(--ui-stroke-tertiary)',
      display: 'flex',
      gap: 16,
      justifyContent: 'space-between',
      padding: '12px 0'
    },
    children: [
      jsxs('div', {
        style: { minWidth: 0 },
        children: [
          jsx('div', { style: LABEL_STYLE, children: label }),
          hint ? jsx('div', { style: HINT_STYLE, children: hint }) : null
        ]
      }),
      jsx('div', { style: { flexShrink: 0 }, children })
    ]
  })
}

function ProviderToggleRow({ provider }) {
  const disabled = useValue($disabled)
  const enabled = !disabled.includes(provider.id)
  const lastOne = enabled && PROVIDERS.length - disabled.length <= 1

  return jsxs('div', {
    style: {
      alignItems: 'center',
      borderBottom: '1px solid var(--ui-stroke-tertiary)',
      display: 'flex',
      gap: 10,
      padding: '8px 0'
    },
    children: [
      jsx(ProviderMark, { provider, size: 16 }),
      jsxs('div', {
        style: { flex: 1, minWidth: 0 },
        children: [
          jsx('div', { style: LABEL_STYLE, children: provider.name }),
          enabled ? null : jsx('div', { style: HINT_STYLE, children: 'Hidden from the provider menu' })
        ]
      }),
      jsx(Switch, {
        checked: enabled,
        disabled: lastOne,
        onCheckedChange: value => setProviderEnabled(provider.id, value)
      })
    ]
  })
}

function WebChatSettings() {
  const pinned = useValue($default)
  const compact = useValue($compact)
  const disabled = useValue($disabled)
  const providersOpen = useValue($providersOpen)
  const skin = useValue($skin)
  const zoom = useValue($zoom)
  const available = PROVIDERS.filter(provider => !disabled.includes(provider.id))

  return jsxs('div', {
    style: { display: 'flex', flexDirection: 'column', maxWidth: 720 },
    children: [
      jsxs('div', {
        style: {
          alignItems: 'center',
          display: 'flex',
          gap: 8,
          marginBottom: 4
        },
        children: [
          jsx('span', { style: { color: 'var(--ui-text-primary)', fontSize: 14, fontWeight: 600 }, children: 'Web Chat' }),
          jsx('span', { style: { color: 'var(--ui-text-quaternary)', fontSize: 11 }, children: 'AI webchat in a pane' })
        ]
      }),
      jsx('p', {
        style: { ...HINT_STYLE, marginBottom: 8, marginTop: 0 },
        children:
          'Six providers in one pane, each in its own real browser session. Sign in once and the session is kept on disk. Hide the ones you do not use below.'
      }),
      jsx(Field, {
        hint: pinned
          ? `${resolveProvider(pinned).name} loads every time. Clear it to go back to remembering your last choice.`
          : 'None — the pane reopens whatever you used last.',
        label: 'Default provider',
        children: jsxs(Select, {
          onValueChange: value => setDefaultProvider(value === 'none' ? '' : value),
          value: pinned || 'none',
          children: [
            jsx(SelectTrigger, { style: { height: 28, minWidth: 190 }, children: jsx(SelectValue, {}) }),
            jsxs(SelectContent, {
              children: [
                jsx(SelectItem, { value: 'none', children: 'Remember last used' }),
                ...available.map(entry => jsx(SelectItem, { value: entry.id, children: entry.name }, entry.id))
              ]
            })
          ]
        })
      }),
      jsx(Field, {
        hint: 'Repaints the provider page with the live Hermes palette, font, scrollbars and accent. Turn off for the untouched web app.',
        label: 'Match Hermes theme',
        children: jsx(Switch, { checked: skin, onCheckedChange: value => setSkin(value) })
      }),
      jsx(Field, {
        hint: 'A narrow, phone-width column plus the mobile web app — the condensed layout for a sidebar-style pane.',
        label: 'Compact layout',
        children: jsx(Switch, { checked: compact, onCheckedChange: value => setCompact(value) })
      }),
      jsx(Field, {
        hint: 'Page scale inside the pane. Zoom is per plugin, not per provider.',
        label: 'Zoom',
        children: jsxs('div', {
          style: { alignItems: 'center', display: 'flex', gap: 4 },
          children: [
            jsx(Button, {
              'aria-label': 'Zoom out',
              onClick: () => setZoom(zoom - 0.1),
              size: 'icon-xs',
              variant: 'outline',
              children: jsx(Codicon, { name: 'zoom-out', size: '0.75rem' })
            }),
            jsx('span', {
              style: { color: 'var(--ui-text-secondary)', fontSize: 12, minWidth: 46, textAlign: 'center' },
              children: `${Math.round(zoom * 100)}%`
            }),
            jsx(Button, {
              'aria-label': 'Zoom in',
              onClick: () => setZoom(zoom + 0.1),
              size: 'icon-xs',
              variant: 'outline',
              children: jsx(Codicon, { name: 'zoom-in', size: '0.75rem' })
            })
          ]
        })
      }),
      jsxs('div', {
        style: { borderTop: '1px solid var(--ui-stroke-tertiary)', marginTop: 16, paddingTop: 8 },
        children: [
          jsxs(Button, {
            'aria-expanded': providersOpen,
            onClick: () => setProvidersOpen(!providersOpen),
            size: 'sm',
            style: { display: 'flex', gap: 6, justifyContent: 'flex-start', paddingLeft: 2, paddingRight: 4, width: '100%' },
            variant: 'ghost',
            children: [
              jsx(DisclosureCaret, { open: providersOpen, size: '0.75rem' }),
              jsx('span', {
                style: { color: 'var(--ui-text-primary)', fontSize: 12, fontWeight: 500 },
                children: 'Providers'
              }),
              jsx('span', {
                style: { color: 'var(--ui-text-quaternary)', fontSize: 11 },
                children: `· ${providersSummary(disabled)}`
              })
            ]
          }),
          providersOpen
            ? jsxs('div', {
                style: { paddingTop: 4 },
                children: [
                  jsx('div', {
                    style: { ...HINT_STYLE, marginBottom: 2 },
                    children:
                      'Turn one off to hide it from the pane’s provider menu. Its session is kept, and at least one provider always stays on.'
                  }),
                  ...PROVIDERS.map(entry => jsx(ProviderToggleRow, { provider: entry }, entry.id))
                ]
              })
            : null
        ]
      }),
      jsx('div', {
        style: { display: 'flex', gap: 8, paddingTop: 16 },
        children: [
          jsx(Button, {
            onClick: () => host.navigate('/web-chat'),
            size: 'sm',
            variant: 'secondary',
            children: 'Open Web Chat'
          }),
          pinned
            ? jsxs(Button, {
                onClick: () => setDefaultProvider(''),
                size: 'sm',
                variant: 'outline',
                children: ['Clear default provider']
              })
            : null
        ]
      }),
      jsx('p', {
        style: { ...HINT_STYLE, marginTop: 20 },
        children:
          'Sessions live in the app’s persistent “web-chat” profile. Copied links open in your default browser; the pane keeps its own history per provider.'
      })
    ]
  })
}

/* -------------------------------------------------------------------------- */
/* Plugin                                                                     */
/* -------------------------------------------------------------------------- */

export default {
  id: 'web-chat',
  name: 'Web Chat',
  description: 'AI webchat pane: ChatGPT, Venice, Duck.ai, Gemini, Perplexity, Copilot',
  register(ctx) {
    ctxRef = ctx
    store = ctx.storage

    hydrate()
    installSidebarGlyph()

    ctx.register({
      area: ROUTES_AREA,
      data: { path: '/web-chat' },
      id: 'page',
      render: () => jsx(WebChatPage, {}),
      title: 'Web Chat'
    })

    ctx.register({
      area: SIDEBAR_NAV_AREA,
      data: { codicon: 'web-chat-globe', label: 'Web Chat', path: '/web-chat' },
      id: 'nav',
      order: 45
    })

    ctx.register({
      area: PALETTE_AREA,
      data: {
        id: 'webchat.open',
        keywords: ['ai', 'chat', 'chatgpt', 'gemini', 'copilot', 'perplexity', 'venice', 'duck', 'web'],
        label: 'Open Web Chat',
        run: () => host.navigate('/web-chat')
      },
      id: 'open'
    })

    ctx.registerSettingsPage({
      // No `icon`: the Settings rail then uses the same default "plug" glyph as
      // every other plugin entry, instead of a one-off browser mark.
      id: 'settings',
      order: 60,
      render: () => jsx(WebChatSettings, {}),
      title: 'Web Chat'
    })
  }
}
