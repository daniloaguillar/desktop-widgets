// Temas prontos. Todos editáveis depois na tela de configurações.

const DEFAULT_THEME = {
  bgType: 'solid',          // solid | gradient | image | none
  bgColor: '#16171b',
  bgColor2: '#2a2d36',
  gradientAngle: 135,
  bgImage: '',
  imageDim: 30,
  imageBlur: 0,
  bgOpacity: 82,
  backdropBlur: 0,          // desfoque do papel de parede atrás do cartão (px; 0 = desligado)
  textColor: '#f2f2f4',
  accentColor: '#7cc4ff',
  accentColor2: '#b39cff',
  textShadow: false,
  radius: 18,
  padding: 20,
  borderWidth: 1,
  borderColor: '#ffffff',
  borderOpacity: 9,
  shadow: 'none',           // none | soft | strong
  fontFamily: 'Segoe UI Variable Text',
  displayWeight: 300,
  labelCase: 'uppercase',   // uppercase | none
};

const t = (patch) => ({ ...DEFAULT_THEME, ...patch });

const PRESETS = [
  { id: 'grafite', name: 'Grafite', theme: t({}) },
  {
    id: 'papel', name: 'Papel',
    theme: t({ bgColor: '#f7f5f0', bgOpacity: 94, textColor: '#1f1f22', accentColor: '#3d6fa8', accentColor2: '#c0793f', borderColor: '#000000', borderOpacity: 6, shadow: 'soft' }),
  },
  {
    id: 'areia', name: 'Areia',
    theme: t({ bgColor: '#ebe3d5', bgOpacity: 92, textColor: '#3a3128', accentColor: '#b06f3a', accentColor2: '#7d8f6a', borderColor: '#000000', borderOpacity: 5, shadow: 'soft' }),
  },
  {
    id: 'salvia', name: 'Sálvia',
    theme: t({ bgColor: '#dde5d9', bgOpacity: 92, textColor: '#24302a', accentColor: '#4f7d5e', accentColor2: '#a0845c', borderColor: '#000000', borderOpacity: 5, shadow: 'soft' }),
  },
  {
    id: 'noite', name: 'Noite',
    theme: t({ bgType: 'gradient', bgColor: '#151b2b', bgColor2: '#243150', gradientAngle: 160, bgOpacity: 88, textColor: '#e9edf6', accentColor: '#8fb3ff', accentColor2: '#f0b37e', borderOpacity: 8 }),
  },
  {
    id: 'vidro', name: 'Vidro',
    theme: t({ bgColor: '#ffffff', bgOpacity: 12, textColor: '#ffffff', accentColor: '#ffffff', accentColor2: '#ffd59e', borderOpacity: 22, textShadow: true }),
  },
  {
    id: 'so-texto', name: 'Só texto',
    theme: t({ bgType: 'none', textColor: '#ffffff', accentColor: '#ffffff', accentColor2: '#ffd59e', borderWidth: 0, textShadow: true }),
  },
  {
    id: 'terminal', name: 'Terminal',
    theme: t({ bgColor: '#0d0f0c', bgOpacity: 90, textColor: '#cfe8c9', accentColor: '#7fd88f', accentColor2: '#e8c77f', fontFamily: 'Cascadia Mono', radius: 6, displayWeight: 400, labelCase: 'none', borderColor: '#7fd88f', borderOpacity: 18 }),
  },
];

module.exports = { DEFAULT_THEME, PRESETS };
