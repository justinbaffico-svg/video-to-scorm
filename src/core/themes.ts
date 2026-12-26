export type PlayerThemeId =
  | 'midnight-studio'
  | 'load-path'
  | 'clean-daylight'
  | 'executive-navy'
  | 'forest-canopy'
  | 'warm-sandstone'
  | 'cozy-dusk'
  | 'cozy-dawn'
  | 'high-contrast'
  | 'arcade-cabinet'
  | 'synthwave-drive'
  | 'silver-screen'
  | 'blueprint-lab'
  | 'comic-pop'
  | 'chalkboard';

export type ThemeCategory = 'standard' | 'fun';

export interface PlayerThemePalette {
  pageBg: string;
  surfaceBg: string;
  accent: string;
  accentSecondary: string;
  text: string;
}

export interface PlayerThemeFonts {
  displayName: string;
  headingLabel: string;
  bodyLabel: string;
  headingStack: string;
  bodyStack: string;
  sampleHeading: string;
  sampleBody: string;
}

export interface PlayerThemeMeta {
  id: PlayerThemeId;
  name: string;
  category: ThemeCategory;
  badge?: string;
  kicker?: string;
  tagline: string;
  isLight: boolean;
  palette: PlayerThemePalette;
  swatches: [string, string, string, string, string];
  fonts: PlayerThemeFonts;
  confettiColors: string[];
}

export const DEFAULT_PLAYER_THEME: PlayerThemeId = 'midnight-studio';

export const PLAYER_THEMES: readonly PlayerThemeMeta[] = [
  // =========================================================================
  // STANDARD THEMES (9)
  // =========================================================================
  {
    id: 'load-path',
    name: 'Load Path',
    category: 'standard',
    badge: 'Brand Pick',
    kicker: 'STRUCTURAL',
    tagline: 'Industrial safety orange, matte charcoal & galvanized steel built for field & structural training.',
    isLight: false,
    palette: {
      pageBg: '#111214',
      surfaceBg: '#1B1D21',
      accent: '#F15A22',
      accentSecondary: '#9CA3AF',
      text: '#F9FAFB',
    },
    swatches: ['#111214', '#26292E', '#F15A22', '#9CA3AF', '#F9FAFB'],
    fonts: {
      displayName: 'DIN Condensed + Helvetica Neue',
      headingLabel: 'DIN Condensed Bold',
      bodyLabel: 'Helvetica Neue / Segoe UI',
      headingStack: '"DIN Condensed", "Arial Narrow", "Impact", "Helvetica Neue", Arial, sans-serif',
      bodyStack: '"Helvetica Neue", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      sampleHeading: 'CONTINUOUS LOAD PATH',
      sampleBody: 'Watched 90% · Structural Training Ready',
    },
    confettiColors: ['#F15A22', '#FF7A45', '#D1D5DB', '#10B981', '#FACC15'],
  },
  {
    id: 'midnight-studio',
    name: 'Midnight Studio',
    category: 'standard',
    badge: 'Default',
    tagline: 'Clean dark slate cinema wrapper with electric cobalt accents and crisp modern sans typography.',
    isLight: false,
    palette: {
      pageBg: '#0B0F19',
      surfaceBg: '#111827',
      accent: '#3B82F6',
      accentSecondary: '#10B981',
      text: '#F8FAFC',
    },
    swatches: ['#0B0F19', '#111827', '#3B82F6', '#10B981', '#F8FAFC'],
    fonts: {
      displayName: 'SF Pro + System Sans',
      headingLabel: 'SF Pro Display / Segoe UI',
      bodyLabel: 'System Sans',
      headingStack: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      bodyStack: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      sampleHeading: 'Annual Safety Briefing',
      sampleBody: 'Watched 90% · Goal 90% · SCORM 1.2',
    },
    confettiColors: ['#3B82F6', '#60A5FA', '#10B981', '#38BDF8', '#FACC15'],
  },
  {
    id: 'clean-daylight',
    name: 'Clean Daylight',
    category: 'standard',
    tagline: 'Bright minimalist white & cool-grey frame with deep teal highlights for light LMS portals.',
    isLight: true,
    palette: {
      pageBg: '#E8EEF5',
      surfaceBg: '#FFFFFF',
      accent: '#0F766E',
      accentSecondary: '#0284C7',
      text: '#0F172A',
    },
    swatches: ['#E8EEF5', '#FFFFFF', '#0F766E', '#0284C7', '#0F172A'],
    fonts: {
      displayName: 'Avenir Next + Segoe UI',
      headingLabel: 'Avenir Next Demi',
      bodyLabel: 'Avenir Next / Segoe UI',
      headingStack: '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
      bodyStack: '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
      sampleHeading: 'New Hire Onboarding',
      sampleBody: 'Clear daylight readability for corporate portals',
    },
    confettiColors: ['#0F766E', '#14B8A6', '#0284C7', '#10B981', '#F59E0B'],
  },
  {
    id: 'executive-navy',
    name: 'Executive Navy',
    category: 'standard',
    tagline: 'Boardroom deep navy chrome paired with refined editorial serif titles and champagne gold accents.',
    isLight: false,
    palette: {
      pageBg: '#091324',
      surfaceBg: '#112240',
      accent: '#D4A853',
      accentSecondary: '#64748B',
      text: '#F8FAFC',
    },
    swatches: ['#091324', '#112240', '#D4A853', '#64748B', '#F8FAFC'],
    fonts: {
      displayName: 'Georgia Serif + System Sans',
      headingLabel: 'Georgia / Iowan Old Style',
      bodyLabel: 'Segoe UI / System Sans',
      headingStack: 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif',
      bodyStack: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      sampleHeading: 'Leadership & Ethics',
      sampleBody: 'Boardroom polish with warm gold status cues',
    },
    confettiColors: ['#D4A853', '#F3D27A', '#60A5FA', '#34D399', '#F8FAFC'],
  },
  {
    id: 'forest-canopy',
    name: 'Forest Canopy',
    category: 'standard',
    tagline: 'Calm evergreen dark palette with fresh emerald & sage indicators designed for long sessions.',
    isLight: false,
    palette: {
      pageBg: '#0B1712',
      surfaceBg: '#14261E',
      accent: '#22C55E',
      accentSecondary: '#86EFAC',
      text: '#ECFDF5',
    },
    swatches: ['#0B1712', '#14261E', '#22C55E', '#86EFAC', '#ECFDF5'],
    fonts: {
      displayName: 'Optima + Trebuchet MS',
      headingLabel: 'Optima / Candara',
      bodyLabel: 'Trebuchet MS / System Sans',
      headingStack: 'Optima, Candara, "Trebuchet MS", "Gill Sans", sans-serif',
      bodyStack: '"Trebuchet MS", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      sampleHeading: 'Sustainability Essentials',
      sampleBody: 'Low-glare evergreen frame for focused viewing',
    },
    confettiColors: ['#22C55E', '#86EFAC', '#34D399', '#FDE047', '#ECFDF5'],
  },
  {
    id: 'warm-sandstone',
    name: 'Warm Sandstone',
    category: 'standard',
    tagline: 'Editorial parchment surfaces, espresso typography, and terracotta accents with gallery warmth.',
    isLight: true,
    palette: {
      pageBg: '#ECE4D7',
      surfaceBg: '#FAF6F0',
      accent: '#B9532F',
      accentSecondary: '#B45309',
      text: '#292524',
    },
    swatches: ['#ECE4D7', '#FAF6F0', '#B9532F', '#B45309', '#292524'],
    fonts: {
      displayName: 'Palatino + Avenir Next',
      headingLabel: 'Palatino / Georgia',
      bodyLabel: 'Avenir Next / Segoe UI',
      headingStack: 'Palatino, "Palatino Linotype", Georgia, serif',
      bodyStack: '"Avenir Next", "Segoe UI", Helvetica, Arial, sans-serif',
      sampleHeading: 'Customer Craft Workshop',
      sampleBody: 'Warm gallery framing with terracotta controls',
    },
    confettiColors: ['#B9532F', '#F59E0B', '#10B981', '#EAB308', '#FB923C'],
  },
  {
    id: 'cozy-dusk',
    name: 'Cozy Dusk',
    category: 'standard',
    badge: 'Cozy',
    tagline: 'Muted plum evening frame with warm maize highlights and soft rounded corners for calm viewing.',
    isLight: false,
    palette: {
      pageBg: '#1D1829',
      surfaceBg: '#29223B',
      accent: '#E2B657',
      accentSecondary: '#A98BD0',
      text: '#F4EEE3',
    },
    swatches: ['#1D1829', '#29223B', '#E2B657', '#A98BD0', '#F4EEE3'],
    fonts: {
      displayName: 'Avenir Next + Segoe UI',
      headingLabel: 'Avenir Next Demi',
      bodyLabel: 'Avenir Next / Segoe UI',
      headingStack: '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
      bodyStack: '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
      sampleHeading: 'Welcome to the Team',
      sampleBody: 'Warm plum and maize for unhurried learning',
    },
    confettiColors: ['#E2B657', '#F4D58D', '#A98BD0', '#C9B3E8', '#8FBF8C'],
  },
  {
    id: 'cozy-dawn',
    name: 'Cozy Dawn',
    category: 'standard',
    tagline: 'Soft oat parchment with deep plum controls and golden maize touches, the light partner of Cozy Dusk.',
    isLight: true,
    palette: {
      pageBg: '#F1E9DC',
      surfaceBg: '#FFFAF0',
      accent: '#6A4C9C',
      accentSecondary: '#B8862B',
      text: '#2A2136',
    },
    swatches: ['#F1E9DC', '#FFFAF0', '#6A4C9C', '#B8862B', '#2A2136'],
    fonts: {
      displayName: 'Avenir Next + Segoe UI',
      headingLabel: 'Avenir Next Demi',
      bodyLabel: 'Avenir Next / Segoe UI',
      headingStack: '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
      bodyStack: '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
      sampleHeading: 'Morning Product Refresher',
      sampleBody: 'Gentle daylight framing with plum controls',
    },
    confettiColors: ['#6A4C9C', '#A98BD0', '#E2B657', '#B8862B', '#8FBF8C'],
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    category: 'standard',
    badge: 'Accessible',
    tagline: 'Pure black frame with white text, bright yellow controls and heavy focus rings for maximum legibility.',
    isLight: false,
    palette: {
      pageBg: '#000000',
      surfaceBg: '#0D0D0D',
      accent: '#FFD400',
      accentSecondary: '#00E5FF',
      text: '#FFFFFF',
    },
    swatches: ['#000000', '#0D0D0D', '#FFD400', '#00E5FF', '#FFFFFF'],
    fonts: {
      displayName: 'System Sans',
      headingLabel: 'SF Pro / Segoe UI Bold',
      bodyLabel: 'System Sans',
      headingStack: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      bodyStack: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      sampleHeading: 'Accessible Safety Briefing',
      sampleBody: 'Every label at 7:1 contrast or better',
    },
    confettiColors: ['#FFD400', '#00E5FF', '#FFFFFF', '#FF5CF0', '#7CFF6B'],
  },

  // =========================================================================
  // FUN THEMES (6)
  // =========================================================================
  {
    id: 'arcade-cabinet',
    name: 'Arcade Cabinet',
    category: 'fun',
    badge: 'Retro',
    kicker: '1UP · COIN-OP',
    tagline: '80s video game cabinet bezel, glowing neon marquee header, cyan-pink HUD & high-score energy!',
    isLight: false,
    palette: {
      pageBg: '#080514',
      surfaceBg: '#160D33',
      accent: '#FF2A85',
      accentSecondary: '#00F0FF',
      text: '#FFE600',
    },
    swatches: ['#080514', '#160D33', '#FF2A85', '#00F0FF', '#FFE600'],
    fonts: {
      displayName: 'Menlo / Courier Arcade',
      headingLabel: 'Menlo / Courier New Bold',
      bodyLabel: 'Menlo / Consolas Mono',
      headingStack: 'Menlo, "Courier New", Consolas, ui-monospace, monospace',
      bodyStack: 'Menlo, "Courier New", Consolas, ui-monospace, monospace',
      sampleHeading: 'STAGE 01: READY PLAYER',
      sampleBody: 'SCORE 90% · INSERT CREDITS · LMS 1UP',
    },
    confettiColors: ['#FF2A85', '#00F0FF', '#FFE600', '#39FF14', '#A855F7'],
  },
  {
    id: 'synthwave-drive',
    name: "Synthwave '84",
    category: 'fun',
    kicker: 'OUTRUN',
    tagline: 'Retro-futuristic neon dusk with hot-pink to tangerine sunset gradients and electric horizon glow.',
    isLight: false,
    palette: {
      pageBg: '#110624',
      surfaceBg: '#210B42',
      accent: '#FF4FD8',
      accentSecondary: '#FF9E2C',
      text: '#F0F9FF',
    },
    swatches: ['#110624', '#210B42', '#FF4FD8', '#FF9E2C', '#3DF5FF'],
    fonts: {
      displayName: 'Futura + Trebuchet MS',
      headingLabel: 'Futura / Century Gothic',
      bodyLabel: 'Trebuchet MS / Segoe UI',
      headingStack: 'Futura, "Century Gothic", "Trebuchet MS", sans-serif',
      bodyStack: '"Trebuchet MS", "Segoe UI", Roboto, sans-serif',
      sampleHeading: 'NIGHT DRIVE TRAINING',
      sampleBody: 'Neon sunset scrub bar & chrome accents',
    },
    confettiColors: ['#FF4FD8', '#FF9E2C', '#3DF5FF', '#A855F7', '#FDE047'],
  },
  {
    id: 'silver-screen',
    name: 'Silver Screen',
    category: 'fun',
    kicker: 'NOW SHOWING',
    tagline: 'Classic Hollywood movie palace wrapped in velvet crimson, gilded Art Deco brass, and marquee charm.',
    isLight: false,
    palette: {
      pageBg: '#12070A',
      surfaceBg: '#270E14',
      accent: '#E5B84B',
      accentSecondary: '#B91C1C',
      text: '#FDF6E3',
    },
    swatches: ['#12070A', '#270E14', '#E5B84B', '#B91C1C', '#FDF6E3'],
    fonts: {
      displayName: 'Didot Deco + Georgia',
      headingLabel: 'Didot / Bodoni / Georgia',
      bodyLabel: 'Georgia / System Sans',
      headingStack: 'Didot, "Bodoni MT", "Playfair Display", Georgia, serif',
      bodyStack: '"Avenir Next", "Segoe UI", Georgia, sans-serif',
      sampleHeading: 'FEATURE PRESENTATION',
      sampleBody: 'Matinee crimson & brushed gold cinema frame',
    },
    confettiColors: ['#E5B84B', '#FDF6E3', '#EF4444', '#F59E0B', '#34D399'],
  },
  {
    id: 'blueprint-lab',
    name: 'Blueprint Lab',
    category: 'fun',
    kicker: 'DWG-01',
    tagline: 'Cyanotype drafting table with crisp engineering gridlines, technical crop marks & drafting yellow.',
    isLight: false,
    palette: {
      pageBg: '#092347',
      surfaceBg: '#0E3366',
      accent: '#38BDF8',
      accentSecondary: '#FDE047',
      text: '#F0F9FF',
    },
    swatches: ['#092347', '#0E3366', '#38BDF8', '#FDE047', '#F0F9FF'],
    fonts: {
      displayName: 'SF Mono / Consolas',
      headingLabel: 'SF Mono / Consolas Bold',
      bodyLabel: 'SF Mono / Courier New',
      headingStack: '"SF Mono", Menlo, Consolas, "Courier New", ui-monospace, monospace',
      bodyStack: '"SF Mono", Menlo, Consolas, "Courier New", ui-monospace, monospace',
      sampleHeading: 'SPEC // REV 2.4',
      sampleBody: 'SCALE 1:1 · GRID VIEWPORT · VERIFIED',
    },
    confettiColors: ['#38BDF8', '#FDE047', '#F0F9FF', '#22D3EE', '#34D399'],
  },
  {
    id: 'comic-pop',
    name: 'Comic Pop',
    category: 'fun',
    kicker: 'POW!',
    tagline: 'Saturday-morning graphic novel frame with halftone backdrop, thick ink outlines & punchy primaries.',
    isLight: true,
    palette: {
      pageBg: '#FEF3C7',
      surfaceBg: '#FACC15',
      accent: '#EF4444',
      accentSecondary: '#2563EB',
      text: '#111827',
    },
    swatches: ['#FEF3C7', '#FACC15', '#EF4444', '#2563EB', '#111827'],
    fonts: {
      displayName: 'Chalkboard / Marker Comic',
      headingLabel: 'Marker Felt / Chalkboard SE',
      bodyLabel: 'Trebuchet MS Bold',
      headingStack: '"Chalkboard SE", "Marker Felt", "Comic Sans MS", "Trebuchet MS", sans-serif',
      bodyStack: '"Trebuchet MS", "Avenir Next", "Segoe UI", sans-serif',
      sampleHeading: 'TRAINING HEROES #1!',
      sampleBody: 'Bold ink frames & bright halftone action!',
    },
    confettiColors: ['#EF4444', '#FACC15', '#2563EB', '#10B981', '#F97316'],
  },
  {
    id: 'chalkboard',
    name: 'Chalkboard',
    category: 'fun',
    kicker: 'LESSON',
    tagline: 'Classroom slate green board with chalk yellow and pink accents, dashed chalk lines and a wooden tray frame.',
    isLight: false,
    palette: {
      pageBg: '#1E3A32',
      surfaceBg: '#27493F',
      accent: '#F4DF7A',
      accentSecondary: '#F2A6B8',
      text: '#F3F4EA',
    },
    swatches: ['#1E3A32', '#27493F', '#F4DF7A', '#F2A6B8', '#F3F4EA'],
    fonts: {
      displayName: 'Chalkboard SE + Trebuchet MS',
      headingLabel: 'Chalkboard SE / Bradley Hand',
      bodyLabel: 'Trebuchet MS / Avenir Next',
      headingStack: '"Chalkboard SE", "Bradley Hand", "Comic Sans MS", "Trebuchet MS", sans-serif',
      bodyStack: '"Trebuchet MS", "Avenir Next", "Segoe UI", sans-serif',
      sampleHeading: "Today's Lesson: Load Paths",
      sampleBody: 'Chalk notes on slate, ready for class',
    },
    confettiColors: ['#F4DF7A', '#F2A6B8', '#F3F4EA', '#A8E0B5', '#9CC9F0'],
  },
] as const;

const THEME_MAP = new Map<PlayerThemeId, PlayerThemeMeta>(
  PLAYER_THEMES.map((t) => [t.id, t])
);

export function isValidPlayerTheme(value: unknown): value is PlayerThemeId {
  return typeof value === 'string' && THEME_MAP.has(value as PlayerThemeId);
}

export function getPlayerTheme(id?: string): PlayerThemeMeta {
  if (id && THEME_MAP.has(id as PlayerThemeId)) {
    return THEME_MAP.get(id as PlayerThemeId)!;
  }
  return THEME_MAP.get(DEFAULT_PLAYER_THEME)!;
}

/**
 * Generates self-contained theme CSS variables & visual wrapper flourishes
 * bundled directly inside the exported SCORM package's player.css.
 */
export function getPlayerThemeCss(id: PlayerThemeId): string {
  const theme = getPlayerTheme(id);
  const headingFont = theme.fonts.headingStack;
  const bodyFont = theme.fonts.bodyStack;

  switch (theme.id) {
    case 'load-path':
      return `/* Theme: Load Path (Industrial Orange, Black & Galvanized Steel) */
:root {
  --p-bg: #111214;
  --p-text: #f9fafb;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: linear-gradient(180deg, #22252a 0%, #17191d 100%);
  --p-header-border: #3a3f47;
  --p-header-text: #ffffff;
  --p-title-size: 19px;
  --p-title-tracking: 0.05em;
  --p-title-transform: uppercase;
  --p-kicker-bg: #f15a22;
  --p-kicker-text: #111214;
  --p-kicker-border: #ff7a45;
  --p-pill-bg: rgba(241, 90, 34, 0.16);
  --p-pill-text: #fdba74;
  --p-pill-border: rgba(241, 90, 34, 0.52);
  --p-pill-dot: #f15a22;
  --p-done-bg: rgba(16, 185, 129, 0.18);
  --p-done-text: #6ee7b7;
  --p-done-border: rgba(16, 185, 129, 0.48);
  --p-done-dot: #10b981;
  --p-exit-bg: #2b2f36;
  --p-exit-text: #f3f4f6;
  --p-exit-border: #525864;
  --p-exit-hover-bg: #f15a22;
  --p-exit-hover-text: #111214;
  --p-exit-hover-border: #ff7a45;
  --p-exit-radius: 4px;
  --p-stage-bg: #0c0d0f;
  --p-stage-pad: 12px;
  --p-video-radius: 4px;
  --p-video-border: 2px solid #3a3f47;
  --p-video-shadow: 0 12px 34px rgba(0, 0, 0, 0.72), inset 0 0 0 1px rgba(255, 255, 255, 0.05);
  --p-play-bg: rgba(17, 18, 20, 0.88);
  --p-play-border: 2px solid #f15a22;
  --p-play-color: #ffffff;
  --p-play-hover-bg: #f15a22;
  --p-play-hover-color: #111214;
  --p-play-radius: 10px;
  --p-controls-scrim: linear-gradient(to top, rgba(12, 13, 15, 0.96) 0%, rgba(17, 18, 20, 0.76) 62%, transparent 100%);
  --p-track-bg: rgba(156, 163, 175, 0.28);
  --p-viewed-bg: rgba(241, 90, 34, 0.42);
  --p-current-bg: #f15a22;
  --p-completed-bg: #10b981;
  --p-goal-color: #facc15;
  --p-thumb-bg: #ffffff;
  --p-ctrl-text: #f3f4f6;
  --p-ctrl-hover-bg: rgba(241, 90, 34, 0.22);
  --p-ctrl-active: #f15a22;
  --p-volume-accent: #f15a22;
  --p-time-text: #d1d5db;
  --p-time-sep: #6b7280;
  --p-badge-bg: rgba(58, 63, 71, 0.7);
  --p-badge-text: #d1d5db;
  --p-badge-border: rgba(156, 163, 175, 0.32);
  --p-select-bg: #1b1d21;
  --p-select-text: #f3f4f6;
  --p-select-border: #525864;
  --p-toast-bg: rgba(17, 18, 20, 0.96);
  --p-toast-border: #f15a22;
  --p-toast-text: #fed7aa;
  --p-exited-bg: #1b1d21;
  --p-exited-border: #f15a22;
  --p-exited-text: #f9fafb;
  --p-exited-muted: #9ca3af;
}
.player-shell[data-theme="load-path"] .top-bar {
  border-top: 4px solid #f15a22;
  box-shadow: 0 2px 14px rgba(0, 0, 0, 0.45);
}
.player-shell[data-theme="load-path"] .stage-wrap {
  background:
    repeating-linear-gradient(
      -45deg,
      rgba(255, 255, 255, 0.018) 0px,
      rgba(255, 255, 255, 0.018) 6px,
      transparent 6px,
      transparent 12px
    ),
    #0d0e11;
}
.player-shell[data-theme="load-path"] .video-container::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: linear-gradient(90deg, #f15a22 0%, #f15a22 18%, transparent 18%, transparent 82%, #f15a22 82%, #f15a22 100%);
  z-index: 6;
  pointer-events: none;
}
.player-shell[data-theme="load-path"] .status-pill {
  border-radius: 4px;
  text-transform: uppercase;
  font-size: 11px;
  letter-spacing: 0.04em;
}
.player-shell[data-theme="load-path"] .scrub-badge {
  border-radius: 4px;
}
`;

    case 'clean-daylight':
      return `/* Theme: Clean Daylight */
:root {
  --p-bg: #e8eef5;
  --p-text: #0f172a;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #ffffff;
  --p-header-border: #cbd5e1;
  --p-header-text: #0f172a;
  --p-title-size: 15.5px;
  --p-pill-bg: #f0fdfa;
  --p-pill-text: #0f766e;
  --p-pill-border: #99f6e4;
  --p-pill-dot: #0d9488;
  --p-done-bg: #ecfdf5;
  --p-done-text: #047857;
  --p-done-border: #6ee7b7;
  --p-done-dot: #10b981;
  --p-exit-bg: #f1f5f9;
  --p-exit-text: #0f172a;
  --p-exit-border: #cbd5e1;
  --p-exit-hover-bg: #0f766e;
  --p-exit-hover-text: #ffffff;
  --p-exit-hover-border: #0f766e;
  --p-stage-bg: #e8eef5;
  --p-stage-pad: 16px;
  --p-video-radius: 12px;
  --p-video-border: 1px solid #cbd5e1;
  --p-video-shadow: 0 14px 36px rgba(15, 23, 42, 0.14);
  --p-play-bg: rgba(255, 255, 255, 0.94);
  --p-play-border: 2px solid #0f766e;
  --p-play-color: #0f766e;
  --p-play-hover-bg: #0f766e;
  --p-play-hover-color: #ffffff;
  --p-current-bg: #14b8a6;
  --p-viewed-bg: rgba(20, 184, 166, 0.45);
  --p-completed-bg: #10b981;
  --p-goal-color: #fbbf24;
  --p-ctrl-active: #5eead4;
  --p-volume-accent: #14b8a6;
  --p-exited-backdrop: rgba(226, 232, 240, 0.94);
  --p-exited-bg: #ffffff;
  --p-exited-border: #cbd5e1;
  --p-exited-text: #0f172a;
  --p-exited-muted: #475569;
  --p-exited-icon-bg: #ccfbf1;
  --p-exited-icon-color: #0f766e;
}
.player-shell[data-theme="clean-daylight"] .top-bar {
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}
`;

    case 'executive-navy':
      return `/* Theme: Executive Navy */
:root {
  --p-bg: #091324;
  --p-text: #f8fafc;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: linear-gradient(180deg, #15294c 0%, #0e1e38 100%);
  --p-header-border: rgba(212, 168, 83, 0.35);
  --p-header-text: #fefce8;
  --p-title-size: 16.5px;
  --p-title-tracking: 0.01em;
  --p-pill-bg: rgba(212, 168, 83, 0.14);
  --p-pill-text: #f3d27a;
  --p-pill-border: rgba(212, 168, 83, 0.42);
  --p-pill-dot: #d4a853;
  --p-done-bg: rgba(16, 185, 129, 0.18);
  --p-done-text: #6ee7b7;
  --p-done-border: rgba(16, 185, 129, 0.45);
  --p-done-dot: #10b981;
  --p-exit-bg: rgba(212, 168, 83, 0.1);
  --p-exit-text: #f8fafc;
  --p-exit-border: rgba(212, 168, 83, 0.38);
  --p-exit-hover-bg: #d4a853;
  --p-exit-hover-text: #091324;
  --p-exit-hover-border: #d4a853;
  --p-stage-bg: #060e1b;
  --p-stage-pad: 12px;
  --p-video-radius: 6px;
  --p-video-border: 1px solid rgba(212, 168, 83, 0.28);
  --p-video-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
  --p-play-bg: rgba(17, 34, 64, 0.88);
  --p-play-border: 2px solid #d4a853;
  --p-play-color: #f3d27a;
  --p-play-hover-bg: #d4a853;
  --p-play-hover-color: #091324;
  --p-viewed-bg: rgba(212, 168, 83, 0.4);
  --p-current-bg: #d4a853;
  --p-completed-bg: #10b981;
  --p-goal-color: #fde68a;
  --p-ctrl-active: #d4a853;
  --p-volume-accent: #d4a853;
  --p-exited-bg: #112240;
  --p-exited-border: rgba(212, 168, 83, 0.4);
}
.player-shell[data-theme="executive-navy"] .top-bar {
  border-top: 2px solid #d4a853;
}
`;

    case 'forest-canopy':
      return `/* Theme: Forest Canopy */
:root {
  --p-bg: #0b1712;
  --p-text: #ecfdf5;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #13251d;
  --p-header-border: rgba(134, 239, 172, 0.18);
  --p-header-text: #ecfdf5;
  --p-title-size: 16px;
  --p-pill-bg: rgba(34, 197, 94, 0.14);
  --p-pill-text: #86efac;
  --p-pill-border: rgba(34, 197, 94, 0.36);
  --p-pill-dot: #22c55e;
  --p-done-bg: rgba(52, 211, 153, 0.22);
  --p-done-text: #a7f3d0;
  --p-done-border: rgba(52, 211, 153, 0.5);
  --p-done-dot: #34d399;
  --p-exit-bg: rgba(134, 239, 172, 0.08);
  --p-exit-text: #d1fae5;
  --p-exit-border: rgba(134, 239, 172, 0.25);
  --p-exit-hover-bg: #22c55e;
  --p-exit-hover-text: #062816;
  --p-exit-hover-border: #22c55e;
  --p-exit-radius: 999px;
  --p-stage-bg: #08120e;
  --p-stage-pad: 12px;
  --p-video-radius: 12px;
  --p-video-border: 1px solid rgba(134, 239, 172, 0.18);
  --p-video-shadow: 0 14px 32px rgba(0, 0, 0, 0.5);
  --p-play-bg: rgba(20, 38, 30, 0.88);
  --p-play-border: 2px solid #4ade80;
  --p-play-color: #ecfdf5;
  --p-play-hover-bg: #22c55e;
  --p-play-hover-color: #062816;
  --p-viewed-bg: rgba(74, 222, 128, 0.38);
  --p-current-bg: #22c55e;
  --p-completed-bg: #34d399;
  --p-goal-color: #fde047;
  --p-ctrl-active: #4ade80;
  --p-volume-accent: #22c55e;
  --p-exited-bg: #14261e;
  --p-exited-border: rgba(74, 222, 128, 0.35);
}
`;

    case 'warm-sandstone':
      return `/* Theme: Warm Sandstone */
:root {
  --p-bg: #ece4d7;
  --p-text: #292524;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #faf6f0;
  --p-header-border: #d6ccc0;
  --p-header-text: #292524;
  --p-title-size: 16.5px;
  --p-pill-bg: #fff7ed;
  --p-pill-text: #9a3412;
  --p-pill-border: #fdba74;
  --p-pill-dot: #b9532f;
  --p-done-bg: #ecfdf5;
  --p-done-text: #065f46;
  --p-done-border: #6ee7b7;
  --p-done-dot: #10b981;
  --p-exit-bg: #f5efe6;
  --p-exit-text: #292524;
  --p-exit-border: #c8bdb0;
  --p-exit-hover-bg: #b9532f;
  --p-exit-hover-text: #fffbeb;
  --p-exit-hover-border: #b9532f;
  --p-stage-bg: #e7ddd0;
  --p-stage-pad: 16px;
  --p-video-radius: 10px;
  --p-video-border: 2px solid #d6c9b8;
  --p-video-shadow: 0 14px 36px rgba(41, 37, 36, 0.16);
  --p-play-bg: rgba(250, 246, 240, 0.94);
  --p-play-border: 2px solid #b9532f;
  --p-play-color: #b9532f;
  --p-play-hover-bg: #b9532f;
  --p-play-hover-color: #ffffff;
  --p-viewed-bg: rgba(251, 146, 60, 0.45);
  --p-current-bg: #e06d44;
  --p-completed-bg: #10b981;
  --p-goal-color: #facc15;
  --p-ctrl-active: #fb923c;
  --p-volume-accent: #e06d44;
  --p-exited-backdrop: rgba(236, 228, 215, 0.94);
  --p-exited-bg: #faf6f0;
  --p-exited-border: #d6c9b8;
  --p-exited-text: #292524;
  --p-exited-muted: #57534e;
  --p-exited-icon-bg: #ffedd5;
  --p-exited-icon-color: #b9532f;
}
`;

    case 'arcade-cabinet':
      return `/* Theme: Arcade Cabinet (80s Coin-Op CRT) */
:root {
  --p-bg: #080514;
  --p-text: #fef08a;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: linear-gradient(180deg, #25114d 0%, #14092d 100%);
  --p-header-border: #ff2a85;
  --p-header-text: #ffe600;
  --p-title-size: 14.5px;
  --p-title-tracking: 0.08em;
  --p-title-transform: uppercase;
  --p-kicker-bg: #ff2a85;
  --p-kicker-text: #ffffff;
  --p-kicker-border: #00f0ff;
  --p-pill-bg: rgba(0, 240, 255, 0.12);
  --p-pill-text: #00f0ff;
  --p-pill-border: #00f0ff;
  --p-pill-dot: #ff2a85;
  --p-done-bg: rgba(57, 255, 20, 0.16);
  --p-done-text: #39ff14;
  --p-done-border: #39ff14;
  --p-done-dot: #39ff14;
  --p-exit-bg: #1e1042;
  --p-exit-text: #ffe600;
  --p-exit-border: #ff2a85;
  --p-exit-hover-bg: #ff2a85;
  --p-exit-hover-text: #ffffff;
  --p-exit-hover-border: #ffe600;
  --p-exit-radius: 2px;
  --p-stage-bg: #0a0618;
  --p-stage-pad: 18px;
  --p-video-radius: 6px;
  --p-video-border: 3px solid #00f0ff;
  --p-video-shadow: 0 0 0 6px #180d36, 0 0 0 8px #ff2a85, 0 0 32px rgba(255, 42, 133, 0.45);
  --p-play-bg: rgba(22, 13, 51, 0.92);
  --p-play-border: 3px solid #ffe600;
  --p-play-color: #ffe600;
  --p-play-hover-bg: #ff2a85;
  --p-play-hover-color: #ffffff;
  --p-play-radius: 8px;
  --p-controls-scrim: linear-gradient(to top, rgba(8, 5, 20, 0.96) 0%, rgba(22, 13, 51, 0.82) 66%, transparent 100%);
  --p-track-bg: rgba(255, 255, 255, 0.22);
  --p-viewed-bg: rgba(0, 240, 255, 0.48);
  --p-current-bg: linear-gradient(90deg, #ff2a85 0%, #00f0ff 100%);
  --p-completed-bg: linear-gradient(90deg, #00f0ff 0%, #39ff14 100%);
  --p-goal-color: #ffe600;
  --p-thumb-bg: #ffe600;
  --p-ctrl-text: #ffffff;
  --p-ctrl-hover-bg: rgba(0, 240, 255, 0.2);
  --p-ctrl-active: #00f0ff;
  --p-volume-accent: #ff2a85;
  --p-time-text: #00f0ff;
  --p-time-sep: #ff2a85;
  --p-badge-bg: rgba(255, 42, 133, 0.22);
  --p-badge-text: #ffe600;
  --p-badge-border: rgba(255, 230, 0, 0.45);
  --p-select-bg: #160d33;
  --p-select-text: #00f0ff;
  --p-select-border: #ff2a85;
  --p-toast-bg: #160d33;
  --p-toast-border: #ffe600;
  --p-toast-text: #ffe600;
  --p-exited-bg: #160d33;
  --p-exited-border: #00f0ff;
  --p-exited-text: #ffe600;
  --p-exited-muted: #c4b5fd;
  --p-exited-icon-bg: rgba(57, 255, 20, 0.2);
  --p-exited-icon-color: #39ff14;
}
.player-shell[data-theme="arcade-cabinet"] .top-bar {
  background-image:
    repeating-linear-gradient(
      0deg,
      rgba(0, 0, 0, 0.22) 0px,
      rgba(0, 0, 0, 0.22) 2px,
      transparent 2px,
      transparent 4px
    ),
    linear-gradient(180deg, #2b135c 0%, #150a31 100%);
  border-top: 3px solid #00f0ff;
  border-bottom: 3px solid #ff2a85;
  box-shadow: 0 4px 20px rgba(255, 42, 133, 0.35);
}
.player-shell[data-theme="arcade-cabinet"] .course-title {
  text-shadow: 0 0 10px rgba(255, 230, 0, 0.55), 2px 2px 0 #ff2a85;
}
.player-shell[data-theme="arcade-cabinet"] .status-pill,
.player-shell[data-theme="arcade-cabinet"] .scrub-badge,
.player-shell[data-theme="arcade-cabinet"] .theme-kicker {
  border-radius: 2px;
  text-transform: uppercase;
  font-size: 11px;
  letter-spacing: 0.06em;
}
.player-shell[data-theme="arcade-cabinet"] .stage-wrap {
  background:
    radial-gradient(circle at 20px 20px, rgba(0, 240, 255, 0.45) 3px, transparent 4px),
    radial-gradient(circle at calc(100% - 20px) 20px, rgba(0, 240, 255, 0.45) 3px, transparent 4px),
    radial-gradient(circle at 20px calc(100% - 20px), rgba(255, 42, 133, 0.5) 3px, transparent 4px),
    radial-gradient(circle at calc(100% - 20px) calc(100% - 20px), rgba(255, 42, 133, 0.5) 3px, transparent 4px),
    linear-gradient(90deg, #1b0d3a 0%, #090514 8%, #090514 92%, #1b0d3a 100%);
}
.player-shell[data-theme="arcade-cabinet"] .timeline-track {
  border-radius: 2px;
  height: 7px;
}
.player-shell[data-theme="arcade-cabinet"] .timeline-current,
.player-shell[data-theme="arcade-cabinet"] .timeline-viewed,
.player-shell[data-theme="arcade-cabinet"] .timeline-buffered {
  border-radius: 2px;
}
`;

    case 'synthwave-drive':
      return `/* Theme: Synthwave '84 */
:root {
  --p-bg: #110624;
  --p-text: #f0f9ff;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: linear-gradient(90deg, #1b0938 0%, #2d1154 55%, #3d1259 100%);
  --p-header-border: rgba(255, 79, 216, 0.55);
  --p-header-text: #ffffff;
  --p-title-size: 16px;
  --p-title-tracking: 0.08em;
  --p-title-transform: uppercase;
  --p-kicker-bg: linear-gradient(90deg, #ff4fd8, #ff9e2c);
  --p-kicker-text: #110624;
  --p-kicker-border: transparent;
  --p-pill-bg: rgba(255, 79, 216, 0.16);
  --p-pill-text: #f9a8d4;
  --p-pill-border: rgba(255, 79, 216, 0.5);
  --p-pill-dot: #ff4fd8;
  --p-done-bg: rgba(61, 245, 255, 0.18);
  --p-done-text: #67e8f9;
  --p-done-border: rgba(61, 245, 255, 0.55);
  --p-done-dot: #3df5ff;
  --p-exit-bg: rgba(61, 245, 255, 0.1);
  --p-exit-text: #e0f2fe;
  --p-exit-border: rgba(61, 245, 255, 0.45);
  --p-exit-hover-bg: #ff4fd8;
  --p-exit-hover-text: #ffffff;
  --p-exit-hover-border: #ff9e2c;
  --p-stage-bg: #110624;
  --p-stage-pad: 14px;
  --p-video-radius: 10px;
  --p-video-border: 2px solid rgba(255, 79, 216, 0.65);
  --p-video-shadow: 0 0 28px rgba(255, 79, 216, 0.28), 0 0 48px rgba(61, 245, 255, 0.14);
  --p-play-bg: linear-gradient(135deg, rgba(255, 79, 216, 0.9), rgba(255, 158, 44, 0.9));
  --p-play-border: 2px solid #3df5ff;
  --p-play-color: #ffffff;
  --p-play-hover-bg: linear-gradient(135deg, #3df5ff, #ff4fd8);
  --p-play-hover-color: #110624;
  --p-viewed-bg: rgba(61, 245, 255, 0.36);
  --p-current-bg: linear-gradient(90deg, #ff4fd8 0%, #ff9e2c 100%);
  --p-completed-bg: linear-gradient(90deg, #3df5ff 0%, #34d399 100%);
  --p-goal-color: #3df5ff;
  --p-thumb-bg: #3df5ff;
  --p-ctrl-active: #3df5ff;
  --p-volume-accent: #ff4fd8;
  --p-exited-bg: #210b42;
  --p-exited-border: #ff4fd8;
}
.player-shell[data-theme="synthwave-drive"] .stage-wrap {
  background:
    linear-gradient(180deg, #110624 0%, #1d093c 65%, #341152 100%);
}
.player-shell[data-theme="synthwave-drive"] .course-title {
  text-shadow: 0 0 12px rgba(255, 79, 216, 0.55);
}
`;

    case 'silver-screen':
      return `/* Theme: Silver Screen (Classic Cinema Palace) */
:root {
  --p-bg: #12070a;
  --p-text: #fdf6e3;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: linear-gradient(180deg, #311118 0%, #1d090d 100%);
  --p-header-border: #e5b84b;
  --p-header-text: #fdf6e3;
  --p-title-size: 17px;
  --p-title-tracking: 0.1em;
  --p-title-transform: uppercase;
  --p-kicker-bg: transparent;
  --p-kicker-text: #e5b84b;
  --p-kicker-border: #e5b84b;
  --p-pill-bg: rgba(229, 184, 75, 0.14);
  --p-pill-text: #f3d27a;
  --p-pill-border: rgba(229, 184, 75, 0.45);
  --p-pill-dot: #e5b84b;
  --p-done-bg: rgba(16, 185, 129, 0.18);
  --p-done-text: #a7f3d0;
  --p-done-border: rgba(16, 185, 129, 0.5);
  --p-done-dot: #34d399;
  --p-exit-bg: rgba(229, 184, 75, 0.1);
  --p-exit-text: #fdf6e3;
  --p-exit-border: rgba(229, 184, 75, 0.5);
  --p-exit-hover-bg: #e5b84b;
  --p-exit-hover-text: #1c080c;
  --p-exit-hover-border: #e5b84b;
  --p-exit-radius: 3px;
  --p-stage-bg: #14070a;
  --p-stage-pad: 18px;
  --p-video-radius: 3px;
  --p-video-border: 2px solid #e5b84b;
  --p-video-shadow: 0 0 0 5px #290d14, 0 0 0 6px rgba(229, 184, 75, 0.45), 0 18px 40px rgba(0, 0, 0, 0.72);
  --p-play-bg: rgba(39, 14, 20, 0.9);
  --p-play-border: 2px solid #e5b84b;
  --p-play-color: #e5b84b;
  --p-play-hover-bg: #e5b84b;
  --p-play-hover-color: #1a080c;
  --p-viewed-bg: rgba(229, 184, 75, 0.36);
  --p-current-bg: #e5b84b;
  --p-completed-bg: #10b981;
  --p-goal-color: #fdf6e3;
  --p-ctrl-active: #e5b84b;
  --p-volume-accent: #e5b84b;
  --p-exited-bg: #270e14;
  --p-exited-border: #e5b84b;
}
.player-shell[data-theme="silver-screen"] .stage-wrap {
  background: radial-gradient(ellipse at center, #2d0f16 0%, #120609 78%);
}
.player-shell[data-theme="silver-screen"] .top-bar {
  border-top: 2px solid rgba(229, 184, 75, 0.55);
  border-bottom: 2px double #e5b84b;
}
`;

    case 'blueprint-lab':
      return `/* Theme: Blueprint Lab (Cyanotype Engineering Table) */
:root {
  --p-bg: #092347;
  --p-text: #f0f9ff;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #0e3366;
  --p-header-border: rgba(186, 230, 253, 0.42);
  --p-header-text: #f0f9ff;
  --p-title-size: 14px;
  --p-title-tracking: 0.06em;
  --p-title-transform: uppercase;
  --p-kicker-bg: rgba(56, 189, 248, 0.18);
  --p-kicker-text: #fde047;
  --p-kicker-border: rgba(253, 224, 71, 0.65);
  --p-pill-bg: rgba(56, 189, 248, 0.16);
  --p-pill-text: #bae6fd;
  --p-pill-border: rgba(186, 230, 253, 0.48);
  --p-pill-dot: #38bdf8;
  --p-done-bg: rgba(253, 224, 71, 0.18);
  --p-done-text: #fef08a;
  --p-done-border: #fde047;
  --p-done-dot: #fde047;
  --p-exit-bg: rgba(240, 249, 255, 0.08);
  --p-exit-text: #f0f9ff;
  --p-exit-border: rgba(186, 230, 253, 0.5);
  --p-exit-hover-bg: #38bdf8;
  --p-exit-hover-text: #092347;
  --p-exit-hover-border: #f0f9ff;
  --p-exit-radius: 2px;
  --p-stage-bg: #092347;
  --p-stage-pad: 18px;
  --p-video-radius: 0px;
  --p-video-border: 1.5px dashed rgba(186, 230, 253, 0.65);
  --p-video-shadow: 0 0 0 1px rgba(56, 189, 248, 0.25), 0 12px 30px rgba(3, 14, 30, 0.55);
  --p-play-bg: rgba(9, 35, 71, 0.9);
  --p-play-border: 2px solid #f0f9ff;
  --p-play-color: #fde047;
  --p-play-hover-bg: #38bdf8;
  --p-play-hover-color: #092347;
  --p-play-radius: 4px;
  --p-viewed-bg: rgba(56, 189, 248, 0.42);
  --p-current-bg: #38bdf8;
  --p-completed-bg: #fde047;
  --p-goal-color: #fde047;
  --p-thumb-bg: #fde047;
  --p-ctrl-active: #fde047;
  --p-volume-accent: #38bdf8;
  --p-exited-bg: #0e3366;
  --p-exited-border: #7dd3fc;
}
.player-shell[data-theme="blueprint-lab"] .stage-wrap {
  background-color: #092347;
  background-image:
    linear-gradient(rgba(186, 230, 253, 0.11) 1px, transparent 1px),
    linear-gradient(90deg, rgba(186, 230, 253, 0.11) 1px, transparent 1px),
    linear-gradient(rgba(186, 230, 253, 0.05) 1px, transparent 1px),
    linear-gradient(90deg, rgba(186, 230, 253, 0.05) 1px, transparent 1px);
  background-size: 64px 64px, 64px 64px, 16px 16px, 16px 16px;
}
.player-shell[data-theme="blueprint-lab"] .status-pill,
.player-shell[data-theme="blueprint-lab"] .scrub-badge,
.player-shell[data-theme="blueprint-lab"] .theme-kicker {
  border-radius: 2px;
}
`;

    case 'comic-pop':
      return `/* Theme: Comic Pop (Graphic Novel & Halftone) */
:root {
  --p-bg: #fef3c7;
  --p-text: #111827;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #facc15;
  --p-header-border: #111827;
  --p-header-text: #111827;
  --p-title-size: 16.5px;
  --p-title-tracking: 0.03em;
  --p-title-transform: uppercase;
  --p-kicker-bg: #ef4444;
  --p-kicker-text: #ffffff;
  --p-kicker-border: #111827;
  --p-pill-bg: #ffffff;
  --p-pill-text: #111827;
  --p-pill-border: #111827;
  --p-pill-dot: #2563eb;
  --p-done-bg: #4ade80;
  --p-done-text: #052e16;
  --p-done-border: #111827;
  --p-done-dot: #111827;
  --p-exit-bg: #ef4444;
  --p-exit-text: #ffffff;
  --p-exit-border: #111827;
  --p-exit-hover-bg: #2563eb;
  --p-exit-hover-text: #ffffff;
  --p-exit-hover-border: #111827;
  --p-exit-radius: 6px;
  --p-stage-bg: #fef3c7;
  --p-stage-pad: 18px;
  --p-video-radius: 8px;
  --p-video-border: 3px solid #111827;
  --p-video-shadow: 6px 6px 0 #111827;
  --p-play-bg: #facc15;
  --p-play-border: 3px solid #111827;
  --p-play-color: #111827;
  --p-play-hover-bg: #ef4444;
  --p-play-hover-color: #ffffff;
  --p-viewed-bg: rgba(37, 99, 235, 0.55);
  --p-current-bg: #ef4444;
  --p-completed-bg: #22c55e;
  --p-goal-color: #facc15;
  --p-thumb-bg: #facc15;
  --p-ctrl-active: #facc15;
  --p-volume-accent: #facc15;
  --p-exited-backdrop: rgba(254, 243, 199, 0.94);
  --p-exited-bg: #ffffff;
  --p-exited-border: #111827;
  --p-exited-text: #111827;
  --p-exited-muted: #374151;
  --p-exited-icon-bg: #facc15;
  --p-exited-icon-color: #111827;
}
.player-shell[data-theme="comic-pop"] .top-bar {
  border-bottom: 3px solid #111827;
}
.player-shell[data-theme="comic-pop"] .status-pill,
.player-shell[data-theme="comic-pop"] .exit-btn,
.player-shell[data-theme="comic-pop"] .theme-kicker,
.player-shell[data-theme="comic-pop"] .big-play-btn,
.player-shell[data-theme="comic-pop"] .exited-card {
  border-width: 2px;
  box-shadow: 3px 3px 0 #111827;
}
.player-shell[data-theme="comic-pop"] .stage-wrap {
  background-color: #fef3c7;
  background-image: radial-gradient(rgba(17, 24, 39, 0.14) 1.5px, transparent 1.5px);
  background-size: 14px 14px;
}
`;

    case 'cozy-dusk':
      return `/* Theme: Cozy Dusk (Muted Plum & Maize, Delightfully Cozy) */
:root {
  --p-bg: #1d1829;
  --p-text: #f4eee3;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #29223b;
  --p-header-border: rgba(169, 139, 208, 0.28);
  --p-header-text: #f4eee3;
  --p-title-size: 16px;
  --p-title-tracking: 0.01em;
  --p-title-transform: none;
  --p-kicker-bg: rgba(226, 182, 87, 0.16);
  --p-kicker-text: #f4d58d;
  --p-kicker-border: rgba(226, 182, 87, 0.5);
  --p-pill-bg: rgba(169, 139, 208, 0.18);
  --p-pill-text: #ddd0f0;
  --p-pill-border: rgba(169, 139, 208, 0.45);
  --p-pill-dot: #e2b657;
  --p-done-bg: rgba(143, 191, 140, 0.18);
  --p-done-text: #c3e3bf;
  --p-done-border: rgba(143, 191, 140, 0.5);
  --p-done-dot: #8fbf8c;
  --p-exit-bg: rgba(244, 238, 227, 0.06);
  --p-exit-text: #f4eee3;
  --p-exit-border: rgba(169, 139, 208, 0.42);
  --p-exit-hover-bg: #e2b657;
  --p-exit-hover-text: #1d1829;
  --p-exit-hover-border: #e2b657;
  --p-exit-radius: 10px;
  --p-stage-bg: #181422;
  --p-stage-pad: 14px;
  --p-video-radius: 14px;
  --p-video-border: 1px solid rgba(169, 139, 208, 0.28);
  --p-video-shadow: 0 16px 40px rgba(8, 5, 14, 0.6);
  --p-play-bg: rgba(41, 34, 59, 0.9);
  --p-play-border: 2px solid #e2b657;
  --p-play-color: #f4d58d;
  --p-play-hover-bg: #e2b657;
  --p-play-hover-color: #1d1829;
  --p-play-radius: 50%;
  --p-controls-scrim: linear-gradient(to top, rgba(19, 15, 28, 0.96) 0%, rgba(29, 24, 41, 0.74) 60%, transparent 100%);
  --p-track-bg: rgba(244, 238, 227, 0.2);
  --p-buffered-bg: rgba(244, 238, 227, 0.26);
  --p-viewed-bg: rgba(169, 139, 208, 0.5);
  --p-current-bg: #e2b657;
  --p-completed-bg: #8fbf8c;
  --p-goal-color: #f4d58d;
  --p-thumb-bg: #f4eee3;
  --p-ctrl-text: #f4eee3;
  --p-ctrl-hover-bg: rgba(169, 139, 208, 0.22);
  --p-ctrl-active: #e2b657;
  --p-volume-accent: #e2b657;
  --p-time-text: #ddd5e6;
  --p-time-sep: #9d90b4;
  --p-badge-bg: rgba(169, 139, 208, 0.16);
  --p-badge-text: #d6c8ea;
  --p-badge-border: rgba(169, 139, 208, 0.36);
  --p-select-bg: #29223b;
  --p-select-text: #f4eee3;
  --p-select-border: rgba(169, 139, 208, 0.45);
  --p-toast-bg: rgba(29, 24, 41, 0.96);
  --p-toast-border: #e2b657;
  --p-toast-text: #f4d58d;
  --p-exited-backdrop: rgba(17, 13, 25, 0.96);
  --p-exited-bg: #29223b;
  --p-exited-border: rgba(226, 182, 87, 0.45);
  --p-exited-text: #f4eee3;
  --p-exited-muted: #cbc0db;
  --p-exited-icon-bg: rgba(226, 182, 87, 0.18);
  --p-exited-icon-color: #e2b657;
}
.player-shell[data-theme="cozy-dusk"] .top-bar {
  box-shadow: inset 0 -1px 0 rgba(226, 182, 87, 0.14), 0 4px 18px rgba(8, 5, 14, 0.35);
}
.player-shell[data-theme="cozy-dusk"] .stage-wrap {
  background:
    radial-gradient(ellipse at 50% 0%, rgba(169, 139, 208, 0.12) 0%, transparent 60%),
    radial-gradient(ellipse at 50% 100%, rgba(226, 182, 87, 0.06) 0%, transparent 55%),
    #181422;
}
.player-shell[data-theme="cozy-dusk"] .scrub-badge,
.player-shell[data-theme="cozy-dusk"] .theme-kicker {
  border-radius: 8px;
}
.player-shell[data-theme="cozy-dusk"] .exited-card {
  border-radius: 18px;
}
`;

    case 'cozy-dawn':
      return `/* Theme: Cozy Dawn (Oat Parchment, Plum & Maize, Delightfully Cozy) */
:root {
  --p-bg: #f1e9dc;
  --p-text: #2a2136;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #fffaf0;
  --p-header-border: #e2d5c2;
  --p-header-text: #2a2136;
  --p-title-size: 16px;
  --p-title-tracking: 0.01em;
  --p-title-transform: none;
  --p-kicker-bg: #f1eaf8;
  --p-kicker-text: #553a82;
  --p-kicker-border: #cdb9e6;
  --p-pill-bg: #f3ecfa;
  --p-pill-text: #553a82;
  --p-pill-border: #cdb9e6;
  --p-pill-dot: #6a4c9c;
  --p-done-bg: #eaf3e6;
  --p-done-text: #2f5a2b;
  --p-done-border: #a9cba2;
  --p-done-dot: #5e9457;
  --p-exit-bg: #f7f0e4;
  --p-exit-text: #2a2136;
  --p-exit-border: #d9cbb6;
  --p-exit-hover-bg: #6a4c9c;
  --p-exit-hover-text: #fffaf0;
  --p-exit-hover-border: #6a4c9c;
  --p-exit-radius: 10px;
  --p-stage-bg: #ede3d3;
  --p-stage-pad: 16px;
  --p-video-radius: 14px;
  --p-video-border: 1px solid #dccdb8;
  --p-video-shadow: 0 16px 38px rgba(42, 33, 54, 0.14);
  --p-play-bg: rgba(255, 250, 240, 0.94);
  --p-play-border: 2px solid #6a4c9c;
  --p-play-color: #6a4c9c;
  --p-play-hover-bg: #6a4c9c;
  --p-play-hover-color: #fffaf0;
  --p-play-radius: 50%;
  --p-controls-scrim: linear-gradient(to top, rgba(32, 24, 44, 0.94) 0%, rgba(42, 33, 54, 0.68) 60%, transparent 100%);
  --p-track-bg: rgba(255, 250, 240, 0.24);
  --p-buffered-bg: rgba(255, 250, 240, 0.3);
  --p-viewed-bg: rgba(185, 160, 224, 0.55);
  --p-current-bg: #e2b657;
  --p-completed-bg: #8fbf8c;
  --p-goal-color: #f4d58d;
  --p-thumb-bg: #fffaf0;
  --p-ctrl-text: #fbf6ec;
  --p-ctrl-hover-bg: rgba(255, 250, 240, 0.16);
  --p-ctrl-active: #e9c46a;
  --p-volume-accent: #a98bd0;
  --p-time-text: #ede4f5;
  --p-time-sep: #b9abcc;
  --p-badge-bg: rgba(255, 250, 240, 0.12);
  --p-badge-text: #ece2f5;
  --p-badge-border: rgba(255, 250, 240, 0.24);
  --p-select-bg: rgba(42, 33, 54, 0.9);
  --p-select-text: #fbf6ec;
  --p-select-border: rgba(255, 250, 240, 0.28);
  --p-toast-bg: rgba(42, 33, 54, 0.95);
  --p-toast-border: #e2b657;
  --p-toast-text: #f4d58d;
  --p-exited-backdrop: rgba(241, 233, 220, 0.95);
  --p-exited-bg: #fffaf0;
  --p-exited-border: #dccdb8;
  --p-exited-text: #2a2136;
  --p-exited-muted: #5a4e66;
  --p-exited-icon-bg: #eee4f8;
  --p-exited-icon-color: #6a4c9c;
}
.player-shell[data-theme="cozy-dawn"] .top-bar {
  box-shadow: inset 0 -2px 0 rgba(184, 134, 43, 0.22), 0 2px 12px rgba(42, 33, 54, 0.06);
}
.player-shell[data-theme="cozy-dawn"] .stage-wrap {
  background:
    radial-gradient(ellipse at 50% 0%, rgba(184, 134, 43, 0.1) 0%, transparent 60%),
    #ede3d3;
}
.player-shell[data-theme="cozy-dawn"] .scrub-badge,
.player-shell[data-theme="cozy-dawn"] .theme-kicker {
  border-radius: 8px;
}
.player-shell[data-theme="cozy-dawn"] .exited-card {
  border-radius: 18px;
  box-shadow: 0 18px 40px rgba(42, 33, 54, 0.12);
}
`;

    case 'high-contrast':
      return `/* Theme: High Contrast (Maximum Legibility, 7:1 or better) */
:root {
  --p-bg: #000000;
  --p-text: #ffffff;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #000000;
  --p-header-border: #ffffff;
  --p-header-text: #ffffff;
  --p-title-size: 17px;
  --p-title-tracking: 0.01em;
  --p-title-transform: none;
  --p-kicker-bg: #ffd400;
  --p-kicker-text: #000000;
  --p-kicker-border: #ffffff;
  --p-pill-bg: #000000;
  --p-pill-text: #ffd400;
  --p-pill-border: #ffd400;
  --p-pill-dot: #ffd400;
  --p-done-bg: #000000;
  --p-done-text: #00e5ff;
  --p-done-border: #00e5ff;
  --p-done-dot: #00e5ff;
  --p-exit-bg: #000000;
  --p-exit-text: #ffffff;
  --p-exit-border: #ffffff;
  --p-exit-hover-bg: #ffd400;
  --p-exit-hover-text: #000000;
  --p-exit-hover-border: #ffd400;
  --p-exit-radius: 4px;
  --p-stage-bg: #000000;
  --p-stage-pad: 10px;
  --p-video-radius: 0px;
  --p-video-border: 3px solid #ffffff;
  --p-video-shadow: none;
  --p-play-bg: #000000;
  --p-play-border: 3px solid #ffd400;
  --p-play-color: #ffd400;
  --p-play-hover-bg: #ffd400;
  --p-play-hover-color: #000000;
  --p-play-radius: 50%;
  --p-controls-scrim: linear-gradient(to top, #000000 0%, #000000 80%, rgba(0, 0, 0, 0.7) 100%);
  --p-track-bg: #595959;
  --p-buffered-bg: #8c8c8c;
  --p-viewed-bg: #00b8cc;
  --p-current-bg: #ffd400;
  --p-completed-bg: #00e5ff;
  --p-goal-color: #ff5cf0;
  --p-thumb-bg: #ffffff;
  --p-ctrl-text: #ffffff;
  --p-ctrl-hover-bg: #333333;
  --p-ctrl-active: #ffd400;
  --p-volume-accent: #ffd400;
  --p-time-text: #ffffff;
  --p-time-sep: #ffffff;
  --p-badge-bg: #000000;
  --p-badge-text: #ffffff;
  --p-badge-border: #ffffff;
  --p-select-bg: #000000;
  --p-select-text: #ffffff;
  --p-select-border: #ffffff;
  --p-toast-bg: #000000;
  --p-toast-border: #ffd400;
  --p-toast-text: #ffd400;
  --p-exited-backdrop: #000000;
  --p-exited-bg: #000000;
  --p-exited-border: #ffffff;
  --p-exited-text: #ffffff;
  --p-exited-muted: #e6e6e6;
  --p-exited-icon-bg: #ffd400;
  --p-exited-icon-color: #000000;
}
.player-shell[data-theme="high-contrast"] .top-bar {
  border-bottom: 3px solid #ffffff;
}
.player-shell[data-theme="high-contrast"] .theme-kicker,
.player-shell[data-theme="high-contrast"] .status-pill,
.player-shell[data-theme="high-contrast"] .exit-btn,
.player-shell[data-theme="high-contrast"] .scrub-badge,
.player-shell[data-theme="high-contrast"] .speed-select,
.player-shell[data-theme="high-contrast"] .exited-card {
  border-width: 2px;
  border-style: solid;
}
.player-shell[data-theme="high-contrast"] .exit-btn,
.player-shell[data-theme="high-contrast"] .status-pill,
.player-shell[data-theme="high-contrast"] .scrub-badge,
.player-shell[data-theme="high-contrast"] .speed-select,
.player-shell[data-theme="high-contrast"] .time-display {
  font-weight: 700;
}
.player-shell[data-theme="high-contrast"] .big-play-btn,
.player-shell[data-theme="high-contrast"] .resume-banner {
  backdrop-filter: none;
}
.player-shell[data-theme="high-contrast"] .resume-banner {
  background: #000000;
  border: 2px solid #ffffff;
  color: #ffffff;
  font-weight: 600;
}
.player-shell[data-theme="high-contrast"] .banner-link {
  color: #ffd400;
  font-weight: 700;
}
.player-shell[data-theme="high-contrast"] .timeline-tooltip {
  background: #000000;
  color: #ffffff;
  border: 2px solid #ffffff;
}
.player-shell[data-theme="high-contrast"] .timeline-track {
  height: 8px;
  outline: 1px solid #ffffff;
}
.player-shell[data-theme="high-contrast"] .timeline-thumb {
  width: 16px;
  height: 16px;
  border: 3px solid #000000;
  box-shadow: 0 0 0 2px #ffffff;
}
.player-shell[data-theme="high-contrast"] .timeline-goal-marker {
  width: 4px;
}
.player-shell[data-theme="high-contrast"] .ctrl-btn:hover {
  outline: 2px solid #ffffff;
  outline-offset: 1px;
}
.player-shell[data-theme="high-contrast"] button:focus-visible,
.player-shell[data-theme="high-contrast"] select:focus-visible,
.player-shell[data-theme="high-contrast"] input:focus-visible,
.player-shell[data-theme="high-contrast"] .timeline:focus-visible,
.player-shell[data-theme="high-contrast"] [tabindex]:focus-visible {
  outline: 4px solid #ffd400;
  outline-offset: 3px;
  box-shadow: 0 0 0 7px #000000;
}
`;

    case 'chalkboard':
      return `/* Theme: Chalkboard (Classroom Slate, Chalk Yellow & Pink) */
:root {
  --p-bg: #1e3a32;
  --p-text: #f3f4ea;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #27493f;
  --p-header-border: #8b6a45;
  --p-header-text: #f3f4ea;
  --p-title-size: 18px;
  --p-title-tracking: 0.02em;
  --p-title-transform: none;
  --p-kicker-bg: transparent;
  --p-kicker-text: #f4df7a;
  --p-kicker-border: #f4df7a;
  --p-pill-bg: rgba(244, 223, 122, 0.12);
  --p-pill-text: #f7e9a6;
  --p-pill-border: rgba(244, 223, 122, 0.55);
  --p-pill-dot: #f4df7a;
  --p-done-bg: rgba(242, 166, 184, 0.16);
  --p-done-text: #f8cfd9;
  --p-done-border: rgba(242, 166, 184, 0.6);
  --p-done-dot: #f2a6b8;
  --p-exit-bg: rgba(243, 244, 234, 0.06);
  --p-exit-text: #f3f4ea;
  --p-exit-border: rgba(243, 244, 234, 0.5);
  --p-exit-hover-bg: #f4df7a;
  --p-exit-hover-text: #1e3a32;
  --p-exit-hover-border: #f4df7a;
  --p-exit-radius: 6px;
  --p-stage-bg: #1e3a32;
  --p-stage-pad: 18px;
  --p-video-radius: 6px;
  --p-video-border: 4px solid #8b6a45;
  --p-video-shadow: 0 0 0 2px #5e4329, 0 14px 34px rgba(5, 15, 12, 0.6);
  --p-play-bg: rgba(30, 58, 50, 0.9);
  --p-play-border: 2px dashed #f3f4ea;
  --p-play-color: #f4df7a;
  --p-play-hover-bg: #f4df7a;
  --p-play-hover-color: #1e3a32;
  --p-play-radius: 50%;
  --p-controls-scrim: linear-gradient(to top, rgba(20, 40, 34, 0.96) 0%, rgba(30, 58, 50, 0.76) 62%, transparent 100%);
  --p-track-bg: rgba(243, 244, 234, 0.22);
  --p-buffered-bg: rgba(243, 244, 234, 0.3);
  --p-viewed-bg: rgba(242, 166, 184, 0.5);
  --p-current-bg: #f4df7a;
  --p-completed-bg: #a8e0b5;
  --p-goal-color: #f2a6b8;
  --p-thumb-bg: #f3f4ea;
  --p-ctrl-text: #f3f4ea;
  --p-ctrl-hover-bg: rgba(243, 244, 234, 0.14);
  --p-ctrl-active: #f4df7a;
  --p-volume-accent: #f4df7a;
  --p-time-text: #e4e7d6;
  --p-time-sep: #a9bdb2;
  --p-badge-bg: rgba(243, 244, 234, 0.08);
  --p-badge-text: #e4e7d6;
  --p-badge-border: rgba(243, 244, 234, 0.4);
  --p-select-bg: #27493f;
  --p-select-text: #f3f4ea;
  --p-select-border: rgba(243, 244, 234, 0.45);
  --p-toast-bg: rgba(30, 58, 50, 0.96);
  --p-toast-border: #f2a6b8;
  --p-toast-text: #f8cfd9;
  --p-exited-backdrop: rgba(18, 36, 31, 0.96);
  --p-exited-bg: #27493f;
  --p-exited-border: #f4df7a;
  --p-exited-text: #f3f4ea;
  --p-exited-muted: #cdd7cb;
  --p-exited-icon-bg: rgba(244, 223, 122, 0.18);
  --p-exited-icon-color: #f4df7a;
}
.player-shell[data-theme="chalkboard"] .top-bar {
  border-bottom: 5px solid #8b6a45;
  box-shadow: inset 0 -2px 0 #a7845a, 0 4px 14px rgba(5, 15, 12, 0.45);
}
.player-shell[data-theme="chalkboard"] .course-title {
  text-shadow: 0 0 1px rgba(243, 244, 234, 0.55), 0 0 6px rgba(243, 244, 234, 0.16);
}
.player-shell[data-theme="chalkboard"] .theme-kicker,
.player-shell[data-theme="chalkboard"] .status-pill,
.player-shell[data-theme="chalkboard"] .exit-btn,
.player-shell[data-theme="chalkboard"] .scrub-badge,
.player-shell[data-theme="chalkboard"] .exited-card {
  border-style: dashed;
  border-width: 1.5px;
}
.player-shell[data-theme="chalkboard"] .stage-wrap {
  background-color: #1e3a32;
  background-image:
    radial-gradient(ellipse at 18% 28%, rgba(243, 244, 234, 0.07) 0%, transparent 42%),
    radial-gradient(ellipse at 78% 72%, rgba(243, 244, 234, 0.05) 0%, transparent 48%),
    radial-gradient(ellipse at 60% 15%, rgba(244, 223, 122, 0.04) 0%, transparent 35%),
    radial-gradient(rgba(243, 244, 234, 0.05) 1px, transparent 1.4px);
  background-size: auto, auto, auto, 7px 7px;
}
.player-shell[data-theme="chalkboard"] .timeline-track {
  background-image: repeating-linear-gradient(90deg, rgba(243, 244, 234, 0.18) 0px, rgba(243, 244, 234, 0.18) 6px, transparent 6px, transparent 10px);
}
`;

    case 'midnight-studio':
    default:
      return `/* Theme: Midnight Studio (Default) */
:root {
  --p-bg: #0b0f19;
  --p-text: #f8fafc;
  --p-font-heading: ${headingFont};
  --p-font-body: ${bodyFont};
  --p-header-bg: #111827;
  --p-header-border: rgba(255, 255, 255, 0.08);
  --p-header-text: #f1f5f9;
  --p-pill-bg: rgba(59, 130, 246, 0.14);
  --p-pill-text: #93c5fd;
  --p-pill-border: rgba(59, 130, 246, 0.32);
  --p-pill-dot: #60a5fa;
  --p-done-bg: rgba(16, 185, 129, 0.18);
  --p-done-text: #6ee7b7;
  --p-done-border: rgba(16, 185, 129, 0.4);
  --p-done-dot: #10b981;
  --p-stage-bg: #05070c;
  --p-stage-pad: 0px;
  --p-video-radius: 0px;
  --p-video-border: none;
  --p-video-shadow: none;
  --p-current-bg: #3b82f6;
  --p-completed-bg: #10b981;
}
`;
  }
}
