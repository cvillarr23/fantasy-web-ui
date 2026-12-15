import type { ComboboxChevronProps, CSSVariablesResolver, InputProps, MantineColorsTuple, MantineThemeOverride } from '@mantine/core'

/** The single source of truth for product colors, per color scheme. See docs/design-system.md. */
const dark = {
  background: '#17130f',
  surface: '#221c16',
  raised: '#2e261f',
  border: '#4d4237',
  text: '#f7f0e6',
  secondary: '#c7bba9',
  muted: '#9a8e80',
  accent: '#c47f56',
  accentInk: '#cd926f',
  overlay: '#382f26',
  overlayBorder: '#6b5c4c',
  disabled: '#3d342b',
  disabledText: '#9a8e80',
  onAccent: '#14151c',
  projected: '#8cc8ff',
  incoming: '#6ee7c0',
  outgoing: '#ffbb82',
  warning: '#fcd479',
  error: '#ff9aa9',
}
export type ColorScheme = 'dark' | 'light'
export type Palette = typeof dark

export const palettes: Record<ColorScheme, Palette> = {
  dark,
  // Warm paper ground. Semantic tokens are darker inks of the dark hues so text meets AA on paper.
  light: {
    background: '#faf6f0',
    surface: '#fffdf9',
    raised: '#f0e8dc',
    border: '#c9bba8',
    text: '#1f1a14',
    secondary: '#4f4539',
    muted: '#6b5f51',
    accent: '#8f4d2b',
    accentInk: '#8a4a28',
    overlay: '#fffdf9',
    overlayBorder: '#b5a590',
    disabled: '#e7dfd3',
    disabledText: '#857869',
    onAccent: '#fffaf4',
    projected: '#1d5f9e',
    incoming: '#0b6b4e',
    outgoing: '#a14d12',
    warning: '#7d5a00',
    error: '#b3263e',
  },
}
function shades(hex: string): MantineColorsTuple {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return [0.7, 0.6, 0.45, 0.3, 0.15, 0, -0.1, -0.2, -0.3, -0.4].map(
    (amount) =>
      '#' +
      rgb
        .map((v) =>
          Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount))
            .toString(16)
            .padStart(2, '0'),
        )
        .join(''),
  ) as unknown as MantineColorsTuple
}
// Overlay text uses the overlay clay ink; the primary fill stays the original clay.
const overlayStyles = {
  backgroundColor: 'var(--overlay)',
  borderColor: 'var(--overlay-border)',
  color: 'var(--text-h)',
  '--accent': 'var(--accent-ink)',
  '--mantine-color-anchor': 'var(--accent-ink)',
  '--mantine-color-clay-text': 'var(--accent-ink)',
  '--mantine-color-clay-outline': 'var(--accent-ink)',
}

// Keep this module free of runtime framework imports so Storybook can share the palette.
// Mantine's color ramps come from the dark palette in both schemes: filled controls keep the
// same clay and pastel fills, so automatic contrast always picks the dark onAccent ink.
const palette = palettes.dark
export const theme = {
  primaryColor: 'clay',
  primaryShade: 5,
  autoContrast: true,
  // Clay and its hover shade need dark text to meet normal-text contrast.
  luminanceThreshold: 0.179,
  black: palette.onAccent,
  defaultRadius: 'md',
  fontFamily: 'Inter, system-ui, sans-serif',
  colors: {
    gray: shades(palette.secondary),
    blue: shades(palette.projected),
    teal: shades(palette.incoming),
    green: shades(palette.incoming),
    red: shades(palette.error),
    yellow: shades(palette.warning),
    orange: shades(palette.outgoing),
    clay: shades(palette.accent),
    // Mantine uses this ramp for inputs, tables, menus and other neutral controls.
    dark: [
      palette.text, palette.secondary, palette.disabledText, palette.overlayBorder,
      palette.border, palette.disabled, palette.overlay, palette.raised,
      palette.surface, palette.background,
    ],
  },
  components: {
    Button: { defaultProps: { size: 'sm' } },
    Input: {
      vars: (_theme: unknown, { variant }: InputProps) => ({
        wrapper: variant === 'unstyled' ? {} : { '--input-bg': 'var(--surface)' },
      }),
    },
    ComboboxChevron: {
      vars: (_theme: unknown, { color, error }: ComboboxChevronProps) => ({
        chevron: color ? {} : { '--combobox-chevron-color': error ? 'var(--error)' : 'var(--muted)' },
      }),
    },
    ComboboxOption: {
      // Mantine uses its white token for keyboard-highlighted option text.
      // Scope the replacement to options so every Combobox consumer shares the ink.
      defaultProps: { styles: { option: { '--mantine-color-white': palette.onAccent } } },
    },
    Tooltip: {
      styles: {
        tooltip: { ...overlayStyles, border: '1px solid var(--overlay-border)' },
      },
    },
    Popover: {
      styles: { dropdown: overlayStyles },
    },
    Combobox: { styles: { dropdown: overlayStyles } },
    Select: { styles: { dropdown: overlayStyles } },
    MultiSelect: { styles: { dropdown: overlayStyles } },
    Autocomplete: { styles: { dropdown: overlayStyles } },
    Menu: { styles: { dropdown: { ...overlayStyles, '--menu-item-hover': 'var(--raised)' } } },
    Table: { defaultProps: { striped: true, highlightOnHover: true, verticalSpacing: 'sm' } },
  },
} satisfies MantineThemeOverride
/** Mantine color names whose text, outline and light-variant ink follow the scheme's token. */
const semanticInk: Record<string, keyof Palette> = {
  gray: 'secondary',
  blue: 'projected',
  teal: 'incoming',
  green: 'incoming',
  red: 'error',
  yellow: 'warning',
  orange: 'outgoing',
  clay: 'accent',
}

function tokenVariables(p: Palette) {
  return {
    '--bg': p.background,
    '--code-bg': p.surface,
    '--surface': p.surface,
    '--raised': p.raised,
    '--border': p.border,
    '--text': p.secondary,
    '--muted': p.muted,
    '--text-h': p.text,
    '--accent': p.accent,
    '--accent-ink': p.accentInk,
    '--on-accent': p.onAccent,
    '--overlay': p.overlay,
    '--overlay-border': p.overlayBorder,
    '--projected': p.projected,
    '--incoming': p.incoming,
    '--outgoing': p.outgoing,
    '--warn': p.warning,
    '--error': p.error,
    '--accent-bg': `${p.accent}18`,
    '--accent-border': `${p.accent}80`,
  }
}

function mantineNeutrals(p: Palette) {
  return {
    '--mantine-color-body': p.background,
    '--mantine-color-text': p.text,
    '--mantine-color-dimmed': p.secondary,
    '--mantine-color-anchor': p.accent,
    '--mantine-color-placeholder': p.muted,
    '--mantine-color-default': p.surface,
    '--mantine-color-default-hover': p.raised,
    '--mantine-color-default-color': p.text,
    '--mantine-color-default-border': p.border,
    '--mantine-color-disabled': p.disabled,
    '--mantine-color-disabled-color': p.disabledText,
    '--mantine-color-disabled-border': p.border,
  }
}

/** Light alpha of a semantic ink behind light-variant badges, alerts and buttons. */
export const lightTintAlpha = { rest: '14', hover: '1f' }

/** Light Mantine uses the pastel filled shade as text and its shade 1 behind light variants,
 * which are too pale and too dark on paper; use the token ink over a faint tint of itself. */
function lightSemanticInk(p: Palette) {
  return Object.fromEntries(
    Object.entries(semanticInk).flatMap(([name, token]) => [
      [`--mantine-color-${name}-text`, p[token]],
      [`--mantine-color-${name}-light`, `${p[token]}${lightTintAlpha.rest}`],
      [`--mantine-color-${name}-light-hover`, `${p[token]}${lightTintAlpha.hover}`],
      [`--mantine-color-${name}-light-color`, p[token]],
      [`--mantine-color-${name}-outline`, p[token]],
      [`--mantine-color-${name}-outline-hover`, `${p[token]}0d`],
    ]),
  )
}

/** Light Mantine draws neutral surfaces from the low gray shades and labels from the high ones,
 * so the light gray ramp runs from paper to body text. */
export function lightGrayRamp(p: Palette): MantineColorsTuple {
  return [
    '#f5efe6', p.raised, p.disabled, '#d9cdbd', p.border,
    p.overlayBorder, p.muted, p.secondary, '#3a3229', p.text,
  ] as unknown as MantineColorsTuple
}

function lightNeutrals(p: Palette) {
  return {
    ...Object.fromEntries(lightGrayRamp(p).map((value, shade) => [`--mantine-color-gray-${shade}`, value])),
    '--mantine-color-error': p.error,
  }
}

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    ...tokenVariables(palettes.light),
    ...mantineNeutrals(palettes.light),
    ...lightNeutrals(palettes.light),
    ...lightSemanticInk(palettes.light),
  },
  dark: { ...tokenVariables(palettes.dark), ...mantineNeutrals(palettes.dark) },
})
