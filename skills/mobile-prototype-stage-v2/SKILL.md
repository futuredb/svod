---
name: mobile-prototype-stage-v2
description: Build or adapt mobile-first service prototypes with a desktop design shell and scenario controls; add a presentation wrapper only on explicit user request.
metadata:
  short-description: Mobile prototype demo-stage builder v2
---

# Mobile Prototype Stage

Use this skill when the user wants a clickable service prototype, product concept, or demo stand where the phone-sized experience is the primary product surface and the desktop version shows it in a frameless design shell with scenario controls.

The core pattern:

- On mobile, render only the product interface. It should feel like the user opened the real app or web flow on a phone.
- In desktop editing mode, keep the product interface at a realistic mobile size inside a scene, but do not wrap the overall desktop scene in an outer card/frame and do not add phone frame, device chrome, notch, speaker bar, or bezel. Add scenario controls beside it when they help demonstrate variants, states, profiles, or business logic.
- Always include system status and navigation bars inside the mobile interface. They are part of the prototype surface, not optional decoration. Platform can be set to `ios` or `android`, with `light` or `dark` appearance.
- Store demo variability in scenario data rather than scattering it through component code.


## Локальная редакция для работы над макетами

Используй assets/starter/index.html как рабочую оболочку и assets/system-bars и assets/controls как локальные источники оформления. Папка prototype/ уже содержит рабочую копию. Переноси текст, состояния, изображения и сценарии из текущего брифа, Figma или Pixso. Для проверки пройди сценарий с телефона и десктопа, проверь обе платформы, тему, габариты, радиус и обратные переходы. В поставке используется режим редактирования. Дополнительная презентационная оболочка потребует полной версии скилла.

## Product Shape

Prefer this structure for new or refactored prototypes:

- `src/scenarios/` for scenario data, profiles, copy variants, amounts, feature flags, and named states.
- `src/prototype/` or `src/shell/` for reusable shell components such as `MobileSurface`, `DesktopStage`, and `ScenarioPanel`.
- `src/pages/` for the actual product flow.
- `public/assets/` for visible product assets, brand marks, images, icons, sounds, or exported design pieces.

Do not turn the first screen into a marketing landing page unless the user explicitly asks for a landing page. The first screen should be the usable prototype.

## Reusable Stage Components

Preserve the stage shell as reusable components instead of rebuilding it ad hoc for each prototype. At minimum, keep these pieces consistent across projects:

- `MobileSurface`: owns the scene pixel size, configurable scene radius (iOS 60px, Android 50px by default), shadow, overflow, background, and mobile/desktop responsive behavior.
- `SystemStatusBar`: always rendered at the top of the mobile surface, with iOS/Android and light/dark variants.
- `SystemNavigationBar`: always rendered at the bottom of the mobile surface, with iOS/Android and light/dark variants. Android button navigation and gesture navigation are mutually exclusive states of the same component.
- `ScenarioControls`: the desktop-only settings area outside the mobile surface. It contains only controls, without a panel background, title, hint text, or helper copy. Use the fixed control layout defined below.
- `StateButton`: the shared button style for scenario/state switches. All state buttons should reuse the same sizing, border, radius, typography, black/white/gray palette, and active state treatment.
- `CursorPresentationMode` (only when presentation is requested): the required desktop-only scene pointer overlay and button-activation feedback. It owns the normal/dot cursor modes, the fixed `6px` white dot, and the three-ring click effect.

When adapting an existing project, first look for these components or their equivalents and update them in place. If the project does not have them, create small reusable components/classes/tokens before adding new variants. Do not let status bars, nav bars, settings controls, state button styles, or cursor presentation behavior drift between screens or scenarios.

## Responsive Behavior

Use a clear breakpoint, usually around tablet width:

- Below the breakpoint, the page should be full-viewport and app-like. Hide demo controls, decorative desktop framing, and explanatory text.
- Above the breakpoint, center the mobile surface inside a composed environment. Always expose scene size as an explicit pixel setting, even when using defaults. Use `width: 393px` and `height: 852px` as the default demo scene size; allow the user or scenario config to override both values in pixels. Use `min-height: 852px` only when the prototype needs natural content flow. Keep the mobile UI at that stable realistic size instead of stretching it. Apply the configurable border radius (iOS 60px, Android 50px by default) and soft shadow to this mobile-sized scene surface itself; a good default is `box-shadow: 0 28px 68px rgba(25, 33, 29, 0.1)`. In editing mode, keep it visually frameless: no phone mockup border, no hardware frame, no fake device top bar, and no notch.
- Put scenario controls outside the mobile surface. They are for demo operators, not end users.

The desktop composition should use `#F2F2F7` as the default neutral stage background unless the product brand clearly calls for a different environment. It may use subtle background atmosphere, product props, or a brand-appropriate environment, but the mobile interface must remain the visual subject. Do not add a large outer scene card, outer frame, or outer rounded panel behind the mobile surface and controls. Radius and shadow belong to the mobile-sized scene surface, not to a surrounding desktop container.

## Scenario Controls

Add controls only for variables that matter to the story. Common controls:

- persona/profile
- amount, plan, quantity, or selected option
- success, loading, error, empty, and edge states
- payment method, delivery method, rating, status, role, or permission level
- copy tone, locale, or theme variant

Keep controls compact and operational. The control panel should contain the switching controls themselves, not a title/header area, eyebrow row, helper icon, explanatory hint, or instructional copy. Do not place a shared card, panel background, tinted group surface, or extra container behind the controls; let the controls sit directly on the desktop scene. Avoid explanatory cards that describe how to use the prototype.

Scenario controls are demo-operator controls, not product UI. Never render them as a mobile menu, settings list, onboarding step, or full-height list inside the `MobileSurface`. On phone-sized viewports, hide `ScenarioControls` completely. On desktop, place them outside the mobile surface, beside the scene, using the fixed compact layout below.

Use this fixed `ScenarioControls` layout unless the user explicitly asks to change the settings UI. Treat the panel as a locked shell: a prototype may change only the scenario/state button labels and which scenario/state is active. Do not change, remove, rename, restyle, or reorder the fixed iOS/Android platform controls, the light/dark theme control, the cursor presentation control, or the scene-size controls. Do not change the button metrics, radius, shadows, typography, palette, or active-state design between prototypes.

- Panel root: `display: grid`, `gap: 6px`, `width: 176px`, no background, no border, no shadow, no padding wrapper.
- Main `StateButton`: `width: 100%`, `min-height: 35px`, `padding: 0 23px`, `border: 0`, `border-radius: 11px`, `background: #fff`, `color: var(--text)`, `box-shadow: 0 6px 11px rgba(31, 31, 38, 0.1)`, Inter Medium, `font-size: 12px`, `font-weight: 500`, `display: flex`, `align-items: center`, `justify-content: center`.
- Active `StateButton`: `background: var(--black)`, `color: #fff`; do not add a checkmark or secondary icon to selected scenario/state buttons unless the user explicitly asks.
- Platform/theme row: `display: grid`, `grid-template-columns: 67px 67px 35px`, `gap: 4px`, `margin-top: 18px`. Include iOS, Android, and light/dark theme controls only. Do not show an Android nav-mode toggle in the settings panel.
- Compact row buttons: `min-height: 35px`, `padding: 0 11px`, `border-radius: 11px`, `font-size: 12px`, centered content.
- Icon buttons: `35px` square visual footprint, same 11px radius and shadow as other controls. The light/dark theme toggle has two visual states: light mode is a white button using `assets/controls/theme-mode-light.svg`; dark mode is a black button using `assets/controls/theme-mode-dark.svg`. Switching theme must update both the system-bar artwork and this button state.
- Scene size row: always present, `display: grid`, `grid-template-columns: 1fr 1fr`, `gap: 4px`, `margin-top: 18px`.
- Scene size labels: show only `px`, position it inside the input at the right side, Inter Medium, `font-size: 12px`, `font-weight: 500`, muted gray with reduced opacity.
- Scene size inputs: `width: 100%`, `min-height: 35px`, `border: 0`, `border-radius: 11px`, white background, `box-shadow: 0 6px 11px rgba(31, 31, 38, 0.1)`, left-aligned text, Inter Medium, `font-size: 12px`, `font-weight: 500`, with right padding for the `px` suffix.
- Cursor presentation control: present only in desktop presentation settings, in its own row under a `Курсор` section before the preview button, aligned right. Do not render it in ordinary scene editing or clean preview. Use a full-width button with minimum 35px height, 11px radius, a 19px icon, and the persistent visible label `Скрывать курсор`. Default mode uses `assets/controls/cursor-mode-visible.svg`; enabled mode uses `assets/controls/cursor-mode-dot.svg`. Ensure high contrast in the dark presentation sidebar: inactive dark-gray button with white text/icon and a visible gray border; active light button with dark text/icon. Expose the toggle state through `aria-pressed`. Do not resize or restyle the existing platform/theme row or scene-size controls to fit this control.

Use switches, segmented controls, sliders, steppers, selects, and icon buttons only when the user explicitly asks for additional settings; otherwise keep the locked shell unchanged. Any added controls must map into this same sizing system. Style scenario controls only in black, white, and gray. Use black or dark gray for selected states, light gray/white for unselected states, and avoid colored highlights such as green in the control panel. Use one shared `StateButton` style for every scenario/state switch so button height, padding, border, radius, typography, and active state remain identical across states.

## System Status And Navigation Bars

Every generated prototype should include system status and navigation bars inside the mobile surface:

- Default: render both the system status bar and the system navigation bar.
- Platform options: `ios` or `android`.
- Appearance options: `light` or `dark`.
- Use only the bundled SVG system-bar artwork from this skill. Do not redraw, approximate, generate, search for, or restyle the status/nav icons from memory or from another source.
- Bundled system-bar assets live in `assets/system-bars/` relative to this `SKILL.md`: `ios-status-light.svg`, `ios-status-dark.svg`, `android-status-light.svg`, `android-status-dark.svg`, `ios-nav-home-indicator-light.svg`, `ios-nav-home-indicator-dark.svg`, `android-nav-light.svg`, and `android-nav-dark.svg`.
- Strip only the SVG background surfaces (for example full-size `rect` fills) so status and navigation bars sit transparently over the mobile surface. Do not leave black, white, or gray rectangles behind the icons unless the product screen itself intentionally provides that background.
- Place system bars inside the mobile interface, aligned to the screen edge they belong to, not around the outside as a phone frame.
- Keep them minimal and recognizable. They should support realism without competing with the product UI.

Use this fixed system-bar design contract:

- `SystemStatusBar` container: `height: 60px`, `display: flex`, `align-items: center`, `justify-content: center`, transparent background.
- iOS status art: `width: 393px`, `height: 54px`; use `assets/system-bars/ios-status-light.svg` and `assets/system-bars/ios-status-dark.svg`, centered at the top.
- iOS dynamic island geometry must be identical in light and dark status assets and must not resize when changing theme, platform controls, or scene pixel size.
- Android status art: `width: 360px`, `height: 24px`; use `assets/system-bars/android-status-light.svg` and `assets/system-bars/android-status-dark.svg`, centered within the 60px status area.
- `SystemNavigationBar` container: absolute at bottom, `left: 0`, `right: 0`, `bottom: 0`, `height: 56px`, transparent background, centered content.
- iOS navigation art: `width: 375px`, `height: 32px`; use `assets/system-bars/ios-nav-home-indicator-light.svg` in light appearance and `assets/system-bars/ios-nav-home-indicator-dark.svg` in dark appearance.
- Android button navigation art: `width: 360px`, `height: 48px`; use `assets/system-bars/android-nav-light.svg` and `assets/system-bars/android-nav-dark.svg` only when the user explicitly asks for Android button navigation.
- Android gesture navigation is the default Android nav state. It uses the same home-indicator strip dimensions as iOS navigation. It is a mode of `SystemNavigationBar`, not an additional second navbar. Do not expose an Android nav-mode toggle in `ScenarioControls` unless the user explicitly asks for that control.
- Do not use a combined light/dark nav sprite, wide SVG with multiple home indicators, shifted `viewBox`, or unclipped `<image>` workaround for the home indicator. Each rendered nav state must point to exactly one single-indicator SVG, so the bottom bar can never show two strips at once.
- Light/dark appearance swaps only icon artwork or color; it must not change the mobile surface size, bar container size, bar position, or surrounding layout.

Status bar guidance:

- Render it at the top edge of the mobile interface.
- Use platform-appropriate time, signal, Wi-Fi, and battery indicators.
- For iOS, use the familiar centered/dynamic-safe-area feel only when it matches the requested platform realism, but do not add a notch or device frame unless the user explicitly asks for device chrome.
- For Android, use a Material/Android-style top system status treatment with compact right-aligned system indicators.
- Keep iOS and Android status SVGs separate. iOS status bars are typically wider/taller (for example `375x44`), while Android status bars are more compact (for example `360x24`). Do not swap their light/dark assets or reuse one platform's status bar for the other.
- In `light` appearance, use dark indicators on a light or transparent surface; in `dark` appearance, use light indicators on a dark or transparent surface.
- Account for status bar height in the product layout so content does not collide with it.

For iOS, follow the feel of Apple Human Interface Guidelines tab/navigation bars: simple monochrome symbols, enough hit area, clear selected state when there are multiple destinations, and light or dark material-like background treatment.

For Android, follow Material/Android navigation patterns: use a Material-style navigation bar or bottom app bar treatment, with simple icon destinations, clear active state, and light or dark surface colors. If supporting both classic Android navigation buttons and a gesture bar, expose them as mutually exclusive modes: the prototype should show either the Android back/home/overview buttons or the gesture handle, never both at the same time. The gesture handle may use the same simple iOS-like home indicator artwork when the user asks for Android navigation to be replaced by a strip.

If the navigation bar is only decorative, keep it inert. If it represents actual app destinations, make it clickable and bind it to scenario state.

## Interaction Quality

Build the important flow end to end. Make the product interface clickable, not just visually similar.

Use animation when it clarifies state or gives the demo life, but respect `prefers-reduced-motion`. Keep keyboard, safe-area, and viewport behavior believable on mobile.

For complex 3D, physics, payments, maps, calendars, or other established domains, prefer proven libraries already present in the project or commonly used in the stack.

### Mobile Full-Screen Product

Below 768px, show only the live product interface edge-to-edge at full viewport width and `100dvh` height. Hide all operator controls from display and keyboard focus: presentation entry, toolbar, settings, preview exit, zoom. Reserve no toolbar space. Hide presentation backgrounds, device frames, hands, and the 3D canvas; remove scene transforms, radius, and shadow. Apply this in every mode, including when resizing from desktop presentation or preview. Preserve product state and desktop presentation settings so widening the viewport restores the previous desktop mode. Verify initial mobile load and resizing from both desktop presentation modes.



