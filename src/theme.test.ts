import { describe, expect, it } from 'vitest'
import { lightGrayRamp, lightTintAlpha, palettes, theme, type ColorScheme, type Palette } from './theme'

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** `ink` at a two-hex-digit alpha over an opaque `ground`, as an opaque hex color. */
function tint(ink: string, alpha: string, ground: string) {
  const a = parseInt(alpha, 16) / 255
  return '#' + [1, 3, 5].map((i) => {
    const mixed = parseInt(ink.slice(i, i + 2), 16) * a + parseInt(ground.slice(i, i + 2), 16) * (1 - a)
    return Math.round(mixed).toString(16).padStart(2, '0')
  }).join('')
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const semantic = ['projected', 'incoming', 'outgoing', 'warning', 'error'] as const

/** Text/ground pairs from the design-system contrast table, named for the failure message. */
function textPairs(p: Palette): [string, string, string][] {
  return [
    ['body text on page ground', p.text, p.background],
    ['secondary text on page ground', p.secondary, p.background],
    ['secondary text on raised surface', p.secondary, p.raised],
    ['clay links on page ground', p.accent, p.background],
    ['clay links on raised surface', p.accent, p.raised],
    ['onAccent on the clay CSS fill', p.onAccent, p.accent],
    ['primary text on overlay', p.text, p.overlay],
    ['secondary text on overlay', p.secondary, p.overlay],
    ['overlay clay ink on overlay', p.accentInk, p.overlay],
    ['overlay clay ink on Menu hover', p.accentInk, p.raised],
    ['muted text on page ground', p.muted, p.background],
    ['placeholder and chevron on surface', p.muted, p.surface],
    ...semantic.flatMap((token): [string, string, string][] => [
      [`${token} on page ground`, p[token], p.background],
      [`${token} on surface`, p[token], p.surface],
    ]),
  ]
}

describe.each<ColorScheme>(['dark', 'light'])('%s palette', (scheme) => {
  it.each(textPairs(palettes[scheme]))('%s meets AA', (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('light palette', () => {
  const p = palettes.light
  it('keeps muted text readable on overlays, unlike the dark palette', () => {
    expect(contrast(p.muted, p.overlay)).toBeGreaterThanOrEqual(4.5)
  })

  // Light-variant badges, alerts and buttons put the token ink over a faint tint of itself.
  it.each(semantic.flatMap((token) => [[token, 'background'], [token, 'surface']] as const))(
    '%s ink on its hovered light tint over %s meets AA',
    (token, ground) => {
      expect(contrast(p[token], tint(p[token], lightTintAlpha.hover, p[ground]))).toBeGreaterThanOrEqual(4.5)
    },
  )

  // Light Mantine labels SegmentedControl, Table and Menu text with gray 6 to 9 on gray 0 to 2.
  it.each([6, 7, 8, 9])('gray %i reads on the light gray surfaces', (shade) => {
    const ramp = lightGrayRamp(p)
    for (const ground of ramp.slice(0, 3)) expect(contrast(ramp[shade], ground)).toBeGreaterThanOrEqual(4.5)
  })
})

// Filled controls use the shared clay ramp in both schemes, with dark onAccent ink.
it.each([5, 6])('dark ink on clay fill shade %i meets AA', (shade) => {
  expect(contrast(palettes.dark.onAccent, theme.colors.clay[shade])).toBeGreaterThanOrEqual(4.5)
})
