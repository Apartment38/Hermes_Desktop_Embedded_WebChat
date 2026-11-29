# Web Chat — Hermes Desktop plugin

One pane, six AI webchats, each in a real browser session.

A **Web Chat** row appears in the main sidebar. It opens a full page in the
workspace pane with a native toolbar:

- provider dropdown (ChatGPT · Venice · Duck.ai · Google Gemini · Perplexity · Microsoft Copilot)
- back / forward / reload
- open the current page in your system browser
- overflow menu: home, reload bypassing cache, theme match, compact layout, zoom

## Default provider vs. last used

Settings live in **Capabilities ▸ Plugins ▸ Web Chat**, or the toolbar's
overflow menu (`Set as default`).

- **A default is set** → the pane always opens that provider. Picking another
  provider from the dropdown is a session override only; it does not change the
  preference.
- **No default** → the pane reopens whatever you used last.

Storage keys are namespaced by the app (`hermes.plugin.web-chat.*`):
`defaultProvider`, `lastProvider`, `disabledProviders`, `providersOpen`,
`compactMode`, `nativeSkin`, `zoom`.

## Sessions

Each page runs in an Electron `<webview>` on the persistent partition
`persist:hermes-webchat`, so a sign-in survives restarts and navigation, exactly
like a normal tab. Nothing is ever typed on your behalf — you log in inside the
page. Pages keep their state (scroll, open chat) while you switch providers;
the pane tears them down only when you leave Web Chat, and cookies persist
regardless.

## Hiding providers

The **Providers** section at the bottom of the settings page is a collapsible
list (its header shows how many are hidden, and it remembers whether you left it
open). Each of the six has a switch. Turning one off removes it from the pane's
provider menu and from the default picker — nothing else. Its cookies and
history stay on disk, so switching it back on resumes where it left off.

A hidden provider can't be the default: hiding the pinned one clears the pin,
and hiding the provider that is currently on screen moves the pane to the next
available one. The last remaining provider can't be switched off, so the menu is
never empty.

## How it is made to look native

Layers, most native first — each one degrades into the next:

1. **Native chrome.** The toolbar is built from the app's own `Button`,
   `Codicon`, `DropdownMenu` and theme variables, so it is the same UI language
   as the rest of Hermes.
2. **Guest re-skin.** On every `dom-ready` the plugin injects a stylesheet with
   `webview.insertCSS()` — a document stylesheet, so a provider's
   `style-src` CSP cannot block it. It reads the **live** Hermes variables
   (`--ui-bg-editor`, `--ui-text-*`, `--ui-stroke-*`, `--ui-accent`, the app
   font) and repaints background, text, borders, focus rings and scrollbars.
   Known provider CSS custom properties (ChatGPT's `--main-surface-*`,
   Gemini's `--gem-sys-color--*`, …) are remapped too; a wrong guess is inert.
   It also follows the app's theme live — switching skins re-injects within a
   few hundred ms.
3. **Compact layout.** A 430 px phone-width column plus a mobile user agent:
   the condensed layout that suits a sidebar-shaped pane, and the usual escape
   hatch when a provider's desktop sign-in flow refuses an embedded browser.
4. **Plain.** Turn both switches off for the untouched web app in a panel.

The user agent is a plain Chrome string (never `Electron/…`), which is what
Google's and Microsoft's sign-in pages sniff for before rejecting an embedded
browser.

## Sidebar icon

The row's glyph is custom: a chat bubble in front of a wireframe globe, drawn on
the same 16×16 grid and hairline weight as the codicons beside it.

A `sidebar.nav` contribution can only name a codicon, so the plugin registers an
invented name (`web-chat-globe`) and injects a small stylesheet that turns that
(empty) codicon into the real glyph: an SVG used as a CSS mask and painted in
`currentColor`. It therefore inherits the row's colour, hover and active state
exactly like its neighbours, and stays vector-crisp at any DPI. The bubble's
silhouette is widened into a knockout mask so the globe's lines stop short of
it — that gap is what reads as "in front" at 16 px.

## Notes and limits

- Links that leave the provider show an "Off <Provider> — back" chip in the
  toolbar; it returns to the provider home page.
- `allowpopups` is on so OAuth popups can open; those popups are plain Electron
  windows (they share the same cookie jar), not styled panes.
- One partition is shared by every Hermes profile on this machine.
- A provider redesign can break the tint (never navigation): switch
  **Match Hermes theme** off if a page ever looks wrong.
