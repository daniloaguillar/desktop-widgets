// Converte um tema (objeto de configurações) em variáveis CSS.
// Usado pelos widgets e pela pré-visualização da tela de configurações.
(function (g) {
  function rgba(hex, a) {
    let h = String(hex || '#000').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  const SHADOWS = {
    none: 'none',
    soft: '0 6px 18px rgba(0,0,0,.18)',
    strong: '0 10px 28px rgba(0,0,0,.38)',
  };

  function themeToVars(t) {
    let layer = 'none';
    if (t.bgType === 'solid') layer = t.bgColor;
    else if (t.bgType === 'gradient') layer = `linear-gradient(${t.gradientAngle}deg, ${t.bgColor}, ${t.bgColor2})`;
    else if (t.bgType === 'image' && t.bgImage) {
      const d = (t.imageDim || 0) / 100;
      const url = String(t.bgImage).replace(/"/g, '%22');
      layer = `linear-gradient(rgba(0,0,0,${d}), rgba(0,0,0,${d})), url("${url}") center / cover no-repeat`;
    } else if (t.bgType === 'image') layer = t.bgColor;

    return {
      '--bg-layer': layer,
      '--bg-opacity': t.bgType === 'none' ? 0 : t.bgOpacity / 100,
      '--backdrop-blur': (t.backdropBlur || 0) + 'px',
      '--bg-blur': (t.bgType === 'image' ? t.imageBlur || 0 : 0) + 'px',
      '--text': t.textColor,
      '--accent': t.accentColor,
      '--accent-2': t.accentColor2,
      '--radius': t.radius + 'px',
      '--pad': t.padding + 'px',
      '--border': t.borderWidth > 0 ? `${t.borderWidth}px solid ${rgba(t.borderColor, t.borderOpacity / 100)}` : '0 solid transparent',
      '--shadow': SHADOWS[t.shadow] || 'none',
      '--font': `"${t.fontFamily}", "Segoe UI", system-ui, sans-serif`,
      '--display-weight': t.displayWeight,
      '--label-transform': t.labelCase,
      '--text-shadow': t.textShadow ? '0 1px 3px rgba(0,0,0,.5)' : 'none',
    };
  }

  function applyVars(el, vars) {
    for (const k in vars) el.style.setProperty(k, vars[k]);
  }

  g.WidgetTheme = { themeToVars, applyVars, rgba };
})(window);
