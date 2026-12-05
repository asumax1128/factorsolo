const { useState, useEffect, useRef, useCallback, useMemo } = React;

const COLORS = {
  // ver.7：明るいノート（生成り）の色に統一
  forest: '#F5F2EC',
  forestDeep: '#EDE7DC',
  paper: '#FFFFFF',
  paperDark: '#EFEAE0',
  amber: '#E8A33D',
  leaf: '#52B788',
  leafDeep: '#2D6A4F',
  coral: '#E76F51',
  bark: '#8C5E3C',
  ink: '#1D2633',
  inkSoft: '#6F7785',
  sky: '#0E86C6',
  tile: '#F4F7FF',
};

const { LOGO_DATA_URI, BGM_MUSIC_URI, RESULT_MUSIC_URI, SUCCESS_SOUND_URI, LEVELUP_VOICE_URI, COMBO_FANFARE_URI, CLEAR_FANFARE_URI, TIMEOUT_FANFARE_URI, SPEED_PRAISE_URI } = window.__FXF_ASSETS;

const BGM_LOOP = { start: 318209 / 44100, len: 5729755 / 44100, total: 6047964 / 44100 };

const RESULT_LOOP = { start: 873715 / 44100, len: 643426 / 44100, total: 1517141 / 44100 };

function setBgmLoop(p, L = BGM_LOOP) {
  try {
    const d = p.buffer.duration;
    const pad = d - L.total;
    const delay = pad > 0.002 ? Math.min(pad, 1105 / 44100) : 0;
    const ls = L.start + delay;
    p.loop = true;
    p.setLoopPoints(ls, Math.min(d, ls + L.len));
  } catch (e) {}
}

const ResultBgm = (() => {
  let p = null, loading = null, want = false, timer = null, muted = false;
  const ensure = () => loading || (loading = (async () => {
    const buf = await decodeDataUriToAudioBuffer(RESULT_MUSIC_URI);
    const pl = new Tone.Player().toDestination();
    pl.volume.value = -12;
    pl.buffer = new Tone.ToneAudioBuffer(buf);
    setBgmLoop(pl, RESULT_LOOP);
    p = pl;
  })().catch(e => { loading = null; }));
  const go = () => { if (!want || !p) return; try { p.mute = muted; if (p.state !== 'started') p.start(undefined, 0); } catch (e) {} };
  return {
    preload() { try { ensure(); } catch (e) {} },
    start(m, delay = 2000) {
      want = true; muted = !!m; clearTimeout(timer);
      try { if (Tone.getContext().state !== 'running') Tone.start().catch(() => {}); } catch (e) {}
      const ld = ensure();
      timer = setTimeout(() => { ld && ld.then(go); }, delay);
    },
    stop() { want = false; clearTimeout(timer); try { if (p && p.state === 'started') p.stop(); } catch (e) {} },
    mute(m) { muted = !!m; if (p) p.mute = muted; },
  };
})();

function useResultBgm(show, muted) {
  useEffect(() => { if (!show) return; ResultBgm.start(muted); return () => ResultBgm.stop(); }, [!!show]);
  useEffect(() => { if (show) ResultBgm.mute(muted); }, [muted]);
}

const MENU_DIFF_LS = 'fxs_menu_diff_v1';

const UI_MUTE_LS = 'fxs_ui_mute_v1';

let UI_MUTE = (() => { try { return localStorage.getItem(UI_MUTE_LS) === '1'; } catch (e) { return false; } })();

function setUiMute(v) { UI_MUTE = !!v; if (window.GameAudio) window.GameAudio.setMenuMuted(UI_MUTE); try { localStorage.setItem(UI_MUTE_LS, v ? '1' : '0'); } catch (e) {} }

function useGameMute() {
  const [muted, setMuted] = useState(() => window.GameAudio ? window.GameAudio.isMuted() : true);
  useEffect(() => {
    if (!window.GameAudio) { try { Tone.getDestination().mute = true; } catch (_) {} return; }
    window.GameAudio.sync();
    return window.GameAudio.subscribe(setMuted);
  }, []);
  const change = useCallback(v => {
    if (!window.GameAudio) return;
    window.GameAudio.setMuted(typeof v === 'function' ? v(window.GameAudio.isMuted()) : v);
  }, []);
  return [muted, change];
}

function uiCtx() { try { const c = Tone.getContext().rawContext; if (c && c.state === 'suspended') c.resume().catch(() => {}); return c; } catch (e) { return null; } }

function uiTone(c, f, t, d, type, v, f2) {
  const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  o.connect(g); g.connect(window.GameAudio.menuOutput(c)); o.start(t0); o.stop(t0 + d + 0.05);
}

function uiSnd(kind) {
  if (UI_MUTE || !window.GameAudio || window.GameAudio.isMuted()) return;
  const c = uiCtx(); if (!c || c.state !== 'running') return;
  try {
    if (kind === 'cur') uiTone(c, 1320, 0, 0.035, 'square', 0.05);
    else if (kind === 'ok') { uiTone(c, 988, 0, 0.06, 'square', 0.07); uiTone(c, 1480, 0.06, 0.09, 'square', 0.07); }
    else if (kind === 'back') uiTone(c, 660, 0, 0.08, 'square', 0.06, 440);
    else if (kind === 'swirl') { for (let i = 0; i < 10; i++) uiTone(c, 300 + i * 90, i * 0.05, 0.08, 'square', 0.05); }
  } catch (e) {}
}

function useMenuCursor() {
  const off = useRef(null);
  useEffect(() => () => { if (off.current) off.current(); }, []);
  return useCallback(root => {
    if (off.current) { off.current(); off.current = null; }
    if (!root) return;
    let cur = null;
    const move = e => {
      if (e.__v7m) return; e.__v7m = 1;   // ウィンドウが重なっていても1回だけ
      const el = e.target && e.target.closest ? e.target.closest('.v7-cur') : null;
      if (!el || !root.contains(el) || el === cur) return;
      if (cur) cur.classList.remove('on');
      cur = el; el.classList.add('on'); uiSnd('cur');
    };
    const click = e => {
      if (e.__v7c) return; e.__v7c = 1;
      const el = e.target && e.target.closest ? e.target.closest('.v7-cur,[data-snd]') : null;
      if (!el || !root.contains(el) || el.disabled) return;
      const k = el.getAttribute('data-snd') || 'ok';
      if (k !== 'none') uiSnd(k);
    };
    root.addEventListener('pointerover', move); root.addEventListener('focusin', move); root.addEventListener('pointerdown', move);
    root.addEventListener('click', click);
    off.current = () => { root.removeEventListener('pointerover', move); root.removeEventListener('focusin', move); root.removeEventListener('pointerdown', move); root.removeEventListener('click', click); };
  }, []);
}

let WIPE_BUSY = null;

function v7Wipe(cb, o = {}) {
  const close = o.close || 480, hold = o.hold || 160, open = o.open || 260;
  if (WIPE_BUSY) { try { WIPE_BUSY.remove(); } catch (e) {} }
  uiSnd('swirl');
  const w = document.createElement('div');
  w.style.cssText = 'position:fixed;inset:0;z-index:200;pointer-events:none;';
  document.body.appendChild(w); WIPE_BUSY = w;
  const t0 = performance.now();
  let fired = false;
  const step = t => {
    if (WIPE_BUSY !== w) return;
    const k = Math.min(1, (t - t0) / close), a = Math.round(360 * k);
    w.style.background = k >= 1 ? '#000' : `conic-gradient(from 0deg, #000 0deg ${a}deg, transparent ${a}deg 360deg)`;
    if (k < 1) { requestAnimationFrame(step); return; }
    if (!fired) {
      fired = true;
      try { cb && cb(); } catch (e) { console.error(e); }
      setTimeout(() => {
        if (WIPE_BUSY !== w) return;
        w.style.transition = `opacity ${open}ms ease`; w.style.opacity = '0';
        setTimeout(() => { w.remove(); if (WIPE_BUSY === w) WIPE_BUSY = null; }, open + 40);
      }, hold);
    }
  };
  requestAnimationFrame(step);
}

function V7Modal({ title, onClose, children, wide, hideClose }) {
  const ref = useMenuCursor();
  return (
    <div className="v7-modal" onClick={() => { uiSnd('back'); onClose(); }} ref={ref}>
      <div className="v7-modal-win v7-open" onClick={e => e.stopPropagation()} style={wide ? { maxWidth: '64rem' } : null}>
        <div className="v7-modal-head"><h3>{title}</h3>{!hideClose && <button className="v7-pill" data-snd="back" onClick={onClose}>とじる</button>}</div>
        {children}
      </div>
    </div>
  );
}

const V7_ICON = {
  stats: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  skin: 'M12 3l3 3 4-1-1 4 3 3-4 1-1 4-4-2-4 2-1-4-4-1 3-3-1-4 4 1z',
  vs: 'M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 17.5L21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4M5 21l-2-2',
  cal: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  star: 'M12 2l3 6 6 1-4.5 4 1 6.5L12 17l-5.5 2.5 1-6.5L3 9l6-1z',
  book: 'M4 19V5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM8 7h7',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9a2.5 2.5 0 015 .5c0 2-2.5 2-2.5 4M12 17h.01',
  cup: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM17 6h3v2a3 3 0 01-3 3M7 6H4v2a3 3 0 003 3',
  wifi: 'M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 19.5h.01',
  door: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  snd: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
};

function V7Icon({ name }) { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={V7_ICON[name]} /></svg>; }

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { [a, b] = [b, a % b]; }
  return a || 1;
}

function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

function randSign() { return Math.random() < 0.5 ? 1 : -1; }

function randNonZero(min, max) { let v = 0; while (v === 0) v = randInt(min, max); return v; }

function factorKey(f) {
  if (f.type === 'linear') return `L${f.a}_${f.b}`;
  if (f.type === 'quadratic') return `Q${f.A}_${f.B}_${f.C}`;
  return `C${f.k}`;
}

function toCoeffs(f) {
  if (f.type === 'linear') return [f.a, f.b];
  if (f.type === 'quadratic') return [f.A, f.B, f.C];
  return [f.k];
}

function multiply(f1, f2) {
  const c1 = toCoeffs(f1);
  const c2 = toCoeffs(f2);
  const raw = new Array(c1.length + c2.length - 1).fill(0);
  for (let i = 0; i < c1.length; i++) {
    for (let j = 0; j < c2.length; j++) raw[i + j] += c1[i] * c2[j];
  }
  // raw は次数の高い順。x4〜x0 の5項に正規化する(最大で2次×2次=4次まで対応)。
  const padded = [0, 0, 0, 0, 0];
  for (let i = 0; i < raw.length; i++) {
    const degree = raw.length - 1 - i;
    if (degree <= 4) padded[4 - degree] = raw[i];
  }
  return { x4: padded[0], x3: padded[1], x2: padded[2], x1: padded[3], x0: padded[4] };
}

function polyEqual(p1, p2) {
  return p1.x4 === p2.x4 && p1.x3 === p2.x3 && p1.x2 === p2.x2 && p1.x1 === p2.x1 && p1.x0 === p2.x0;
}

function formatLinear(f) {
  const coef = f.a === 1 ? 'x' : `${f.a}x`;
  const cst = f.b > 0 ? `+${f.b}` : f.b < 0 ? `${f.b}` : '';
  return `(${coef}${cst})`;
}

function formatQuadraticFactor(f) {
  const terms = [];
  if (f.A !== 0) terms.push({ pow: 2, coef: f.A });
  if (f.B !== 0) terms.push({ pow: 1, coef: f.B });
  if (f.C !== 0) terms.push({ pow: 0, coef: f.C });
  const inner = terms.map((t, i) => {
    const sign = t.coef < 0 ? '-' : (i === 0 ? '' : '+');
    const abs = Math.abs(t.coef);
    const coefStr = (t.pow !== 0 && abs === 1) ? '' : `${abs}`;
    const varStr = t.pow === 2 ? 'x²' : t.pow === 1 ? 'x' : '';
    return i === 0 ? `${sign}${coefStr}${varStr}` : ` ${sign} ${coefStr}${varStr}`;
  }).join('');
  return `(${inner})`;
}

function formatFactorTile(f) {
  if (f.type === 'quadratic') return formatQuadraticFactor(f);
  if (f.type === 'linear') return formatLinear(f);
  return `${f.k}`;
}

const POW_SYMBOL = { 4: 'x⁴', 3: 'x³', 2: 'x²', 1: 'x', 0: '' };

const MATH_SUP = { '²': '2', '³': '3', '⁴': '4' };

function mathTokens(text) {
  const s = String(text == null ? '' : text), toks = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ') { i++; continue; }
    if (/[0-9]/.test(ch)) { let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++; toks.push({ t: 'n', v: s.slice(i, j) }); i = j; continue; }
    if (ch === 'x') { toks.push({ t: 'v', v: 'x' }); i++; continue; }
    if (MATH_SUP[ch]) { toks.push({ t: 'sup', v: MATH_SUP[ch] }); i++; continue; }
    if (ch === '+' || ch === '-' || ch === '−' || ch === '±' || ch === '∓') {
      const prev = toks[toks.length - 1];
      const binary = !!prev && !(prev.t === 'open' || prev.t === 'arrow' || prev.t === 'op' || prev.t === 'rel');
      toks.push({ t: 'op', v: ch === '-' ? '−' : ch, binary }); i++; continue;
    }
    if (ch === '(' || ch === '（') { toks.push({ t: 'open', v: '(' }); i++; continue; }
    if (ch === ')' || ch === '）') { toks.push({ t: 'close', v: ')' }); i++; continue; }
    if (ch === '/') { toks.push({ t: 'slash', v: '/' }); i++; continue; }
    if (ch === '→') { toks.push({ t: 'arrow', v: '→' }); i++; continue; }
    if (ch === '=' || ch === '×' || ch === '·' || ch === '÷') { toks.push({ t: 'rel', v: ch }); i++; continue; }
    toks.push({ t: 'c', v: ch }); i++;
  }
  return toks;
}

function MathText({ text }) {
  const toks = mathTokens(text);
  let key = 0, mw = 0;
  const mo = (v, sp, cls) => <mo key={key++} className={cls} stretchy="false" lspace={sp} rspace={sp}>{v}</mo>;
  // 並びを組み立てる。括弧の中身は入れ子の mrow、指数は直前のかたまりに付ける、数字/数字 は分数。
  const build = (from, depth) => {
    const out = [];
    let i = from;
    while (i < toks.length) {
      const k = toks[i];
      if (k.t === 'close') { if (depth > 0) break; out.push(mo(')', '0em', 'fxm-par')); mw += 0.39; i++; continue; }
      if (k.t === 'open') {
        const inner = build(i + 1, depth + 1); mw += 0.78;
        out.push(<mrow key={key++} className="fxm-grp">{mo('(', '0em', 'fxm-par')}<mrow>{inner.out}</mrow>{mo(')', '0em', 'fxm-par')}</mrow>);
        i = inner.next; continue;
      }
      if (k.t === 'n') {
        const sl = toks[i + 1], den = toks[i + 2];
        if (sl && sl.t === 'slash' && den && den.t === 'n') {
          out.push(<mfrac key={key++} className="fxm-frac"><mn>{k.v}</mn><mn>{den.v}</mn></mfrac>); mw += 0.5 * Math.max(k.v.length, den.v.length) * 0.75 + 0.3; i += 3; continue;
        }
        out.push(<mn key={key++}>{k.v}</mn>); mw += 0.5 * k.v.length; i++; continue;
      }
      if (k.t === 'v') { out.push(<mi key={key++} className="fxm-v" mathvariant="normal">x</mi>); mw += 0.58; i++; continue; }
      if (k.t === 'sup') {
        const base = out.pop() || <mrow key={key++} />;
        out.push(<msup key={key++}>{base}<mn className="fxm-exp">{k.v}</mn></msup>); mw += 0.37; i++; continue;
      }
      if (k.t === 'op') { out.push(mo(k.v, k.binary ? '0.2222em' : '0em', k.binary ? 'fxm-bin' : 'fxm-sign')); mw += k.binary ? 1.22 : 0.78; i++; continue; }
      if (k.t === 'arrow') { out.push(mo('→', '0.2778em', 'fxm-to')); mw += 1.4; i++; continue; }
      if (k.t === 'rel') { out.push(mo(k.v, '0.2778em', 'fxm-rel')); mw += 1.3; i++; continue; }
      if (k.t === 'slash') { out.push(mo('/', '0em', 'fxm-par')); mw += 0.5; i++; continue; }
      out.push(/[a-zA-Z]/.test(k.v) ? <mi key={key++} mathvariant="normal">{k.v}</mi> : <mtext key={key++}>{k.v}</mtext>); mw += 0.55; i++;
    }
    return { out, next: i < toks.length ? i + 1 : i };
  };
  const { out } = build(0, 0);
  return <span className="fxm fxm-ml" style={{ '--mw': (mw * 1.03).toFixed(2) }}><math display="inline"><mrow>{out}</mrow></math></span>;
}

function MathTextLegacy({ text }) {
  const s = String(text == null ? '' : text);
  const out = [];
  let i = 0, key = 0, mw = 0; // mw: rough width in em (KaTeX metrics). Presentation hint only: read by ui-next/play-frame.css to fit long formulas.
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ') { i++; continue; }
    if (/[0-9]/.test(ch)) {
      let j = i; while (j < s.length && /[0-9]/.test(s[j])) j++;
      out.push(<span key={key++}>{s.slice(i, j)}</span>); mw += 0.5 * (j - i); i = j; continue;
    }
    if (ch === 'x') { out.push(<span key={key++} className="fxm-v">x</span>); mw += 0.58; i++; continue; }
    if (MATH_SUP[ch]) { out.push(<sup key={key++} className="fxm-sup">{MATH_SUP[ch]}</sup>); mw += 0.37; i++; continue; }
    if (ch === '+' || ch === '-' || ch === '±' || ch === '∓') {
      const before = s.slice(0, i).trim();
      const binary = before.length > 0 && !before.endsWith('(') && !before.endsWith('→');
      const sym = ch === '-' ? '−' : ch;
      out.push(<span key={key++} className={binary ? 'fxm-op' : undefined}>{sym}</span>); mw += binary ? 1.22 : 0.78; i++; continue;
    }
    if (ch === '→') { out.push(<span key={key++} className="fxm-arrow">→</span>); mw += 1.4; i++; continue; }
    out.push(<span key={key++}>{ch}</span>); mw += (ch === '(' || ch === ')') ? 0.39 : 0.55; i++;
  }
  return <span className="fxm" style={{ '--mw': (mw * 1.03).toFixed(2) }}>{out}</span>;
}

function formatPoly(poly) {
  const terms = [];
  [4, 3, 2, 1, 0].forEach(pow => {
    const key = `x${pow}`;
    if (poly[key] !== 0) terms.push({ pow, coef: poly[key] });
  });
  if (terms.length === 0) return '0';
  return terms.map((t, i) => {
    const sign = t.coef < 0 ? '-' : (i === 0 ? '' : '+');
    const abs = Math.abs(t.coef);
    const coefStr = (t.pow !== 0 && abs === 1) ? '' : `${abs}`;
    const varStr = POW_SYMBOL[t.pow];
    return i === 0 ? `${sign}${coefStr}${varStr}` : ` ${sign} ${coefStr}${varStr}`;
  }).join('');
}

function coprime(a, b) { return gcd(Math.abs(a), Math.abs(b)) === 1; }

function genL1() {
  let b, c;
  do {
    b = randInt(1, 9);
    c = randInt(1, 9);
  } while (!coprime(b, c));
  const a = randInt(2, 9);          // a ≠ 1
  const sign = randSign();          // ± の2通り
  const f1 = { type: 'const', k: a };
  const f2 = { type: 'linear', a: b, b: sign * c };
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

function genL2() {
  let b, c;
  do {
    b = randInt(1, 9);
    c = randInt(1, 9);
  } while (!coprime(b, c));
  const a = randInt(1, 9);          // a = 1 も許容
  const sign = randSign();
  const f1 = { type: 'linear', a, b: 0 };            // ax
  const f2 = { type: 'linear', a: b, b: sign * c };  // bx ± c
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

function genL3() {
  let a, b;
  do {
    a = randNonZero(-9, 9);
    b = randNonZero(-9, 9);
  } while (a === -b);
  const f1 = { type: 'linear', a: 1, b: a };
  const f2 = { type: 'linear', a: 1, b };
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

function genL4() {
  let a, b;
  do {
    a = randInt(1, 9);
    b = randInt(1, 9);
  } while (!coprime(a, b));
  const f1 = { type: 'linear', a, b };
  const f2 = { type: 'linear', a, b: -b };
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

function genL5() {
  let c, b, d;
  do {
    c = randInt(2, 9);
    b = randNonZero(-5, 5);
    d = randNonZero(-5, 5);
  } while (!coprime(c, d));
  const f1 = { type: 'linear', a: 1, b };
  const f2 = { type: 'linear', a: c, b: d };
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

function genL6() {
  let c, b, d;
  do {
    c = randInt(2, 9);
    b = randNonZero(-9, 9);
    d = randNonZero(-9, 9);
  } while (!coprime(c, d) || !(Math.abs(b) >= 6 || Math.abs(d) >= 6));
  const f1 = { type: 'linear', a: 1, b };
  const f2 = { type: 'linear', a: c, b: d };
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

function genL7() {
  let a, b;
  do {
    a = randInt(1, 5);
    b = randInt(1, 5);
  } while (!coprime(a, b));
  const isSum = Math.random() < 0.5;        // + なら和、- なら差
  const s = isSum ? 1 : -1;
  const linear = { type: 'linear', a, b: s * b };                       // ax ± b
  const quad = { type: 'quadratic', A: a * a, B: -s * a * b, C: b * b }; // a²x² ∓ abx + b²
  return { factors: [linear, quad], poly: multiply(linear, quad) };
}

function genL8() {
  let a, c, b, d;
  do {
    a = randInt(2, 4);
    c = randInt(2, 4);
    b = randNonZero(-4, 4);
    d = randNonZero(-4, 4);
  } while (!coprime(a, b) || !coprime(c, d) || !(a < c || (a === c && b <= d)));
  const f1 = { type: 'linear', a, b };
  const f2 = { type: 'linear', a: c, b: d };
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

function genL9() {
  let a, c, b, d;
  do {
    a = randInt(2, 9);
    c = randInt(2, 9);
    b = randNonZero(-9, 9);
    d = randNonZero(-9, 9);
  } while (
    !coprime(a, b) || !coprime(c, d) ||
    !(a < c || (a === c && b <= d)) ||
    !(a >= 5 || c >= 5 || Math.abs(b) >= 5 || Math.abs(d) >= 5)
  );
  const f1 = { type: 'linear', a, b };
  const f2 = { type: 'linear', a: c, b: d };
  return { factors: [f1, f2], poly: multiply(f1, f2) };
}

const GENERATORS = { 1: genL1, 2: genL2, 3: genL3, 4: genL4, 5: genL5, 6: genL6, 7: genL7, 8: genL8, 9: genL9 };

const LEVEL_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const LEVEL_POINTS = { 1: 10, 2: 12, 3: 14, 4: 16, 5: 18, 6: 20, 7: 30, 8: 40, 9: 50 };

const LEVEL_INFO = {
  1: { name: '共通因数', desc: '数だけをくくり出す', example: '6x+15 → 3(2x+5)', color: '#8FD3F4' },
  2: { name: '共通因数', desc: 'x を含めてくくり出す', example: '6x²+4x → 2x(3x+2)', color: '#6BAEE8' },
  3: { name: '基本の因数分解', desc: 'x²+(a+b)x+ab の形', example: 'x²+5x+6 → (x+2)(x+3)', color: '#5E9BE0' },
  4: { name: '2乗の差', desc: '(ax)²-b² の形', example: '4x²-9 → (2x+3)(2x-3)', color: '#7C93DD' },
  5: { name: 'たすきがけ', desc: '(x+b)(cx+d) の形。数値は小さめ', example: '2x²+7x+3 → (x+3)(2x+1)', color: '#8B6FCE' },
  6: { name: 'たすきがけ', desc: '(x+b)(cx+d) の形。数値が大きい', example: '2x²+19x+9 → (x+9)(2x+1)', color: '#7A4FC2' },
  7: { name: '3乗の和・差', desc: 'a³x³±b³ の形', example: 'x³+8 → (x+2)(x²-2x+4)', color: '#B5487E' },
  8: { name: 'たすきがけ', desc: '(ax+b)(cx+d) の形。数値は小さめ', example: '6x²+7x+2 → (2x+1)(3x+2)', color: '#5B2A86' },
  9: { name: 'たすきがけ', desc: '(ax+b)(cx+d) の形。数値が大きい最難関', example: '18x²+27x-5 → (6x-1)(3x+5)', color: '#3D1B63' },
};

const FIXED_PHASE_LAST_Q = 27;

const RANDOM_PHASE_FIRST_Q = 28;

const INITIAL_WEIGHTS = { 1: 8, 2: 8, 3: 8, 4: 8, 5: 10, 6: 10, 7: 12, 8: 16, 9: 20 };

const WEIGHT_DELTA = { 1: -1, 2: -1, 3: -1, 4: -1, 5: +2, 6: +2, 7: -2, 8: +2 };

const FINAL_STEP = 6;

const FINAL_FIXED_WEIGHTS = { 1: 2, 2: 2, 3: 2, 4: 2, 5: 22, 6: 22, 7: 2, 8: 30, 9: 16 };

function getLevelWeights(questionNumber) {
  const steps = Math.max(0, Math.floor((questionNumber - RANDOM_PHASE_FIRST_Q) / 3));

  if (steps >= FINAL_STEP) return { ...FINAL_FIXED_WEIGHTS };

  const w = {};
  [1, 2, 3, 4].forEach(lv => { w[lv] = Math.max(0, INITIAL_WEIGHTS[lv] + WEIGHT_DELTA[lv] * steps); });
  w[5] = INITIAL_WEIGHTS[5] + WEIGHT_DELTA[5] * steps;
  w[6] = INITIAL_WEIGHTS[6] + WEIGHT_DELTA[6] * steps;
  w[7] = Math.max(0, INITIAL_WEIGHTS[7] + WEIGHT_DELTA[7] * steps);
  w[8] = INITIAL_WEIGHTS[8] + WEIGHT_DELTA[8] * steps;

  // Lv.9は「他の8レベルを引いた残り全部」を引き受ける(常に合計100%になる)
  const usedSum = [1, 2, 3, 4, 5, 6, 7, 8].reduce((s, lv) => s + w[lv], 0);
  w[9] = Math.max(0, 100 - usedSum);
  return w;
}

function pickLevelForQuestion(questionNumber) {
  if (questionNumber <= FIXED_PHASE_LAST_Q) {
    // 1〜3問目=Lv.1、4〜6問目=Lv.2 … 25〜27問目=Lv.9
    return Math.min(9, Math.floor((questionNumber - 1) / 3) + 1);
  }
  const w = getLevelWeights(questionNumber);
  let r = Math.random() * 100;
  for (const lv of LEVEL_IDS) {
    if (r < w[lv]) return lv;
    r -= w[lv];
  }
  return 9; // 丸め誤差対策のフォールバック
}

const DIFFICULTY_CONFIG = {
  easy: { label: 'イージー', clearCount: 15, color: '#52B788', tileCount: 6 },
  normal: { label: 'ノーマル', clearCount: 30, color: '#E8A33D', tileCount: 9 },
  hard: { label: 'ハード', clearCount: 50, color: '#E76F51', tileCount: 9 },
};

const RANKING_STORAGE_KEY = 'fxs_ranking_v1';

const STORAGE_AVAILABLE = (() => {
  try {
    const k = '__fxf_probe__';
    localStorage.setItem(k, '1');
    const ok = localStorage.getItem(k) === '1';
    localStorage.removeItem(k);
    return ok;
  } catch (e) {
    return false;
  }
})();

function loadRankingFromStorage() {
  try {
    const raw = localStorage.getItem(RANKING_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // 想定外のデータが混ざっていても壊れないように最低限の検証をする
    return parsed
      .filter(e => e && typeof e.score === 'number')
      .sort(compareEntries)
      .slice(0, 3);
  } catch (e) {
    return [];
  }
}

function saveRankingToStorage(ranking) {
  try {
    localStorage.setItem(RANKING_STORAGE_KEY, JSON.stringify(ranking));
  } catch (e) { /* プライベートモード等で保存できない場合は無視 */ }
}

/* 接続先と緊急停止スイッチは config.js（リポジトリ直下）に1か所だけ置く。読めなければ書き込みは止める側に倒す。 */
const GAS_ENDPOINT_URL = (typeof RANKING_ENDPOINT_URL === 'string') ? RANKING_ENDPOINT_URL : '';
const RANKING_WRITE_ON = (typeof PUBLIC_RANKING_WRITE_ENABLED !== 'undefined') && PUBLIC_RANKING_WRITE_ENABLED === true;

const NET_RANKING_DIFF_ORDER = ['hard', 'normal', 'easy'];

function compareEntries(a, b) {
  return (b.score - a.score) || (b.caught - a.caught);
}

function dedupeByName(sortedRows) {
  const seen = new Set();
  return sortedRows.filter(r => {
    const key = String(r.name).trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function withRanks(sortedRows) {
  let lastRank = 0;
  return sortedRows.map((r, i) => {
    const prev = sortedRows[i - 1];
    const sameAsPrev = prev && prev.score === r.score && prev.caught === r.caught;
    const rank = sameAsPrev ? lastRank : i + 1; // 同点同組数なら前の人と同じ順位
    lastRank = rank;
    return { ...r, rank };
  });
}

const MEDALS = ['🥇', '🥈', '🥉'];

function aggregateTotalRanking(allRecords) {
  const byDiff = { hard: [], normal: [], easy: [] };
  if (!Array.isArray(allRecords)) return byDiff;

  const groups = {}; // key: "難易度:名前"
  allRecords.forEach(r => {
    const difficulty = ['easy', 'normal', 'hard'].includes(r.difficulty) ? r.difficulty : 'normal';
    const name = String(r.name || '').trim();
    const score = Number(r.score);
    const caught = Number(r.caught);
    if (!name || !isFinite(score) || score <= 0) return;
    const key = `${difficulty}:${name}`;
    if (!groups[key]) groups[key] = { name, difficulty, totalScore: 0, playCount: 0, totalCaught: 0 };
    groups[key].totalScore += score;
    groups[key].totalCaught += isFinite(caught) ? caught : 0;
    groups[key].playCount += 1;
  });

  Object.values(groups).forEach(g => {
    // 平均点は小数点第1位で四捨五入
    g.avgScore = Math.round((g.totalScore / g.playCount) * 10) / 10;
    byDiff[g.difficulty].push(g);
  });
  Object.keys(byDiff).forEach(k => {
    byDiff[k].sort((a, b) => b.totalScore - a.totalScore); // 合計得点が高い順
  });
  return byDiff;
}

async function fetchNetRanking() {
  let res;
  try {
    try { res = await fetch(GAS_ENDPOINT_URL); }
    catch (e1) { await new Promise(r => setTimeout(r, 1500)); res = await fetch(GAS_ENDPOINT_URL); } // 1回だけやり直す
  } catch (e) {
    // ネットワーク断、またはGASの公開設定が「全員」以外でCORSに弾かれた場合
    throw new Error('ランキングのサーバーに接続できません（ゲームはそのまま遊べます。いちばん下の「📶 接続チェック」で原因を確かめられます）');
  }
  if (!res.ok) throw new Error(`サーバー応答エラー (HTTP ${res.status})`);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    // GAS側でエラーが起きるとJSONではなくHTMLのエラーページが返ってくる。
    // その場合はここに来るので、GASを疑うべきだと分かるメッセージにする。
    throw new Error('サーバーの返事が読み取れません(GAS側でエラーが出ている可能性)');
  }
  if (!data.ok) throw new Error(data.error || 'サーバーエラー');
  // 新GAS: 難易度別に分かれた形式 { hard: [], normal: [], easy: [] }
  // 全期間のランキング：GASが返す全プレイ記録(allRecords)から、難易度ごとにベスト記録TOP20を作る
  if (Array.isArray(data.allRecords)) {
    const byDiff = { hard: [], normal: [], easy: [] };
    data.allRecords.forEach(r => {
      const difficulty = ['easy', 'normal', 'hard'].includes(r.difficulty) ? r.difficulty : 'normal';
      const score = Number(r.score), caught = Number(r.caught);
      if (!String(r.name || '').trim() || !isFinite(score) || score <= 0) return;
      byDiff[difficulty].push({ name: String(r.name), score, caught: isFinite(caught) ? caught : 0, difficulty });
    });
    Object.keys(byDiff).forEach(k => { byDiff[k] = dedupeByName(byDiff[k].sort(compareEntries)).slice(0, 20); });
    let totalByDiff = { hard: [], normal: [], easy: [] };
    try { totalByDiff = aggregateTotalRanking(data.allRecords); } catch (e) { console.error('[factor-hunt] 総得点ランキングの集計に失敗:', e); }
    return { byDiff, totalByDiff };
  }
  if (data.rankingByDifficulty) {
    const byDiff = data.rankingByDifficulty;
    // サーバー側でも並び替えているが、念のためクライアントでも同じ規則で整える
    Object.keys(byDiff).forEach(k => {
      if (!Array.isArray(byDiff[k])) { byDiff[k] = []; return; }
      byDiff[k] = dedupeByName(byDiff[k].sort(compareEntries));
    });
    // allRecords(全プレイ生データ)があれば総得点ランキングも同時に集計する。
    // ここで失敗しても「みんなのランキング」までは道連れにしない。
    let totalByDiff = { hard: [], normal: [], easy: [] };
    try {
      totalByDiff = aggregateTotalRanking(data.allRecords);
    } catch (e) {
      console.error('[factor-hunt] 総得点ランキングの集計に失敗:', e);
    }
    return { byDiff, totalByDiff };
  }
  // 旧GAS(全体TOP10の一覧のみ)への後方互換: クライアント側で難易度別に振り分ける
  const byDiff = { hard: [], normal: [], easy: [] };
  (Array.isArray(data.ranking) ? data.ranking : []).forEach(r => {
    (byDiff[r.difficulty] || byDiff.normal).push(r);
  });
  Object.keys(byDiff).forEach(k => { byDiff[k] = dedupeByName(byDiff[k].sort(compareEntries)); });
  // 旧GASにはallRecordsが無いため、総得点ランキングは空(取得不可)になる
  return { byDiff, totalByDiff: { hard: [], normal: [], easy: [] } };
}

/* 登録は検証つき（src/ranking-client.js）：得点・正解数・難易度・名前の検査、30秒に1回の連投制限、
   緊急停止スイッチ、source:'public' の付与。失敗は Error（.code と日本語の .message）で返る。 */
const validateName = n => window.FxsRanking.validateName(n);
function submitNetScore(entry) {
  return window.FxsRanking.submit(entry, { enabled: RANKING_WRITE_ON, url: GAS_ENDPOINT_URL });
}

function flipSign(f) {
  if (f.type === 'const') return { type: 'const', k: -f.k };
  // quadratic は中央の項(±nx)の符号を間違えるのが典型的なミスなのでそこを反転する
  if (f.type === 'quadratic') return { type: 'quadratic', A: f.A, B: -f.B, C: f.C };
  return { type: 'linear', a: f.a, b: -f.b };
}

function shiftConst(f) {
  const d = randSign();
  if (f.type === 'const') return { type: 'const', k: f.k + d };
  if (f.type === 'quadratic') return { type: 'quadratic', A: f.A, B: f.B, C: f.C + d };
  return { type: 'linear', a: f.a, b: f.b + d };
}

function foreignFactor(level) {
  const { factors } = GENERATORS[level]();
  return factors[randInt(0, 1)];
}

function genDummies(level, correctFactors) {
  const dummies = [];
  const pushUnique = (f) => {
    const key = factorKey(f);
    if (!correctFactors.some(cf => factorKey(cf) === key) && !dummies.some(d => factorKey(d) === key)) {
      dummies.push(f);
    }
  };
  for (let i = 0; i < randInt(1, 2); i++) pushUnique(flipSign(correctFactors[randInt(0, 1)]));
  for (let i = 0; i < randInt(1, 2); i++) pushUnique(shiftConst(correctFactors[randInt(0, 1)]));
  for (let i = 0; i < randInt(1, 2); i++) pushUnique(foreignFactor(level));
  // 盤面のマス数は有限なので、ダミーが多すぎないよう上限を設ける(最終的な枚数はbuildBoard側でtileCountに切り詰める)
  return dummies.slice(0, 5);
}

function buildBoard(level, seenSet, tileCount = 9) {
  let factors, poly, sig;
  let outerAttempt = 0;
  do {
    ({ factors, poly } = GENERATORS[level]());
    sig = `${level}:${poly.x4},${poly.x3},${poly.x2},${poly.x1},${poly.x0}`;
    outerAttempt++;
  } while (seenSet && seenSet.has(sig) && outerAttempt < 60);
  if (seenSet) seenSet.add(sig);

  let tiles = [];
  let attempt = 0;
  while (true) {
    attempt++;
    const dummies = genDummies(level, factors);
    let pool = [...factors, ...dummies];
    let guard = 0;
    while (pool.length < tileCount && guard < 200) {
      guard++;
      const f = foreignFactor(level);
      const key = factorKey(f);
      if (!pool.some(p => factorKey(p) === key)) pool.push(f);
    }
    // 正解ペア2枚は pool の先頭にあるので、slice しても必ず盤面に残る
    pool = pool.slice(0, tileCount);
    tiles = pool.map((f, idx) => ({ id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2)}`, factor: f }));
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    let matchCount = 0;
    for (let i = 0; i < tiles.length && matchCount <= 1; i++) {
      for (let j = i + 1; j < tiles.length; j++) {
        if (polyEqual(multiply(tiles[i].factor, tiles[j].factor), poly)) {
          matchCount++;
          if (matchCount > 1) break;
        }
      }
    }
    if (matchCount === 1) break;
    if (attempt > 40) break;
  }
  return { tiles, poly, factors };
}

const REVERSE_STAGE_LEVELS = [5, 6, 8, 9];

const REVERSE_STAGE_MIN_CORRECT = 30;

const REVERSE_STAGE_CHANCE = 0.03;

const REVERSE_STAGE_POINTS = 50;

const QUESTION_TIMEOUT_MS = 20000;

const JUDGE_TIERS = [
  { max: 2000, label: 'Perfect', recover: 25, color: '#FFD54A' },
  { max: 3000, label: 'Excellent', recover: 20, color: '#8BE38F' },
  { max: 5000, label: 'Great', recover: 15, color: '#6BD4E8' },
  { max: 10000, label: 'Good', recover: 10, color: '#8FB8FF' },
  { max: 15000, label: 'OK', recover: 5, color: '#C9C9C9' },
  { max: 20000, label: 'Fair', recover: 2, color: '#FF9F1C' },
];

const JUDGE_BAD = { label: 'Bad', recover: 0, color: '#FF5C5C' };

function getJudgment(elapsedMs) {
  for (const tier of JUDGE_TIERS) {
    if (elapsedMs <= tier.max) return tier;
  }
  return JUDGE_BAD; // 20秒超は本来タイムアップ処理に回るのでここには来ない想定の保険
}

const DIFFICULTY_MISS_PENALTY = { easy: 20, normal: 25, hard: 30 };

const DIFFICULTY_TIMEOUT_EXTRA = { easy: 0, normal: 5, hard: 10 };

function buildReverseQuestion() {
  const level = REVERSE_STAGE_LEVELS[randInt(0, REVERSE_STAGE_LEVELS.length - 1)];
  const { factors, poly } = GENERATORS[level]();
  const correctText = formatPoly(poly);

  // ダミーの展開結果: 符号ミス・定数ズレなど「ありがちな展開間違い」を元に作る
  const candidates = [];
  const pushUnique = (text) => {
    if (text && text !== correctText && !candidates.includes(text)) candidates.push(text);
  };
  pushUnique(formatPoly(multiply(flipSign(factors[0]), factors[1])));
  pushUnique(formatPoly(multiply(factors[0], flipSign(factors[1]))));
  pushUnique(formatPoly(multiply(shiftConst(factors[0]), factors[1])));
  pushUnique(formatPoly(multiply(factors[0], shiftConst(factors[1]))));
  // それでも3つ揃わない場合は、同じレベルの別問題の展開結果で埋める
  let guard = 0;
  while (candidates.length < 3 && guard < 30) {
    guard++;
    pushUnique(formatPoly(GENERATORS[level]().poly));
  }

  const allTexts = [correctText, ...candidates.slice(0, 3)];
  for (let i = allTexts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allTexts[i], allTexts[j]] = [allTexts[j], allTexts[i]];
  }
  const choices = allTexts.map((text, idx) => ({
    id: `rc_${idx}_${Math.random().toString(36).slice(2)}`,
    text,
    correct: text === correctText,
  }));
  return { level, factors, poly, choices };
}

const __audioBufferCache = new Map();

async function decodeDataUriToAudioBuffer(dataUri) {
  if (__audioBufferCache.has(dataUri)) return __audioBufferCache.get(dataUri);
  const base64 = dataUri.split(',')[1];
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);

  const ctx = Tone.getContext();
  let bufferPromise;
  if (typeof ctx.decodeAudioData === 'function') {
    bufferPromise = ctx.decodeAudioData(bytes.buffer);
  } else {
    const native = ctx.rawContext || ctx._context || ctx;
    bufferPromise = native.decodeAudioData(bytes.buffer);
  }
  const buffer = await bufferPromise;
  __audioBufferCache.set(dataUri, buffer);
  return buffer;
}

function soloDropTarget(grid, clientX, clientY, selectedId) { return boardDropTarget(grid, clientX, clientY, selectedId, 'data-tile-id'); }

function boardDropTarget(grid, clientX, clientY, selectedId, attr) {
  if (!grid) return null;
  const g = grid.getBoundingClientRect();
  if (clientX < g.left || clientX > g.right || clientY < g.top || clientY > g.bottom) return null;
  let best = null, bestD = Infinity, direct = null;
  grid.querySelectorAll('[' + attr + ']').forEach(el => {
    const id = el.getAttribute(attr);
    let l, t, w, h;
    if (id === selectedId || el.style.translate) {
      // 指に付いて動いているタイル：盤面の中の元の枠（レイアウト上の位置）で測る
      if (el.offsetParent !== grid) return;
      w = el.offsetWidth; h = el.offsetHeight; l = g.left + grid.clientLeft + el.offsetLeft; t = g.top + grid.clientTop + el.offsetTop;
    } else {
      // 置いてあるタイル：画面上の枠（光っていても大きさは変えないので、そのまま測れる）
      const r = el.getBoundingClientRect();
      w = r.width; h = r.height; l = r.left; t = r.top;
    }
    if (clientX >= l && clientX <= l + w && clientY >= t && clientY <= t + h) direct = id;
    const d = Math.hypot(clientX - (l + w / 2), clientY - (t + h / 2));   // 境目ちょうどは中心が近いほう
    if (d < bestD) { bestD = d; best = id; }
  });
  const id = direct || best;
  return id && id !== selectedId ? id : null;
}

const BoardDragFx = (() => {
  let d = null, flight = null;
  const ACC = 'data-bb-held', TGT = 'data-bb-target';
  const tileOf = t => (t && t.closest ? t.closest('[data-btile],[data-tile-id]') : null);
  const setTarget = el => { if (!d || d.target === el) return; if (d.target) d.target.removeAttribute(TGT); d.target = el || null; if (el) el.setAttribute(TGT, ''); };
  const place = (x, y) => {
    if (!d) return;
    d.dx = x - d.sx; d.dy = y - d.sy;
    d.el.style.translate = d.dx + 'px ' + d.dy + 'px';
    if (d.line) { const len = Math.hypot(d.dx, d.dy); d.line.style.width = len + 'px'; d.line.style.rotate = Math.atan2(d.dy, d.dx) + 'rad'; d.line.style.opacity = len > 12 ? 1 : 0; }
    const id = boardDropTarget(d.grid, x, y, d.id, d.attr);
    setTarget(id ? d.grid.querySelector('[' + d.attr + '="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]') : null);
  };
  const clear = (animate) => {
    if (!d) return;
    const cur = d; d = null;
    if (cur.watch) cancelAnimationFrame(cur.watch);
    if (cur.target) cur.target.removeAttribute(TGT);
    try { cur.el.releasePointerCapture && cur.pid != null && cur.el.hasPointerCapture && cur.el.hasPointerCapture(cur.pid) && cur.el.releasePointerCapture(cur.pid); } catch (err) {}
    cur.el.style.translate = ''; cur.el.style.zIndex = '';
    cur.el.removeAttribute(ACC);
    document.documentElement.classList.remove('bb-dragging');
    const done = () => { if (cur.fx && cur.fx.parentNode) cur.fx.parentNode.removeChild(cur.fx); if (cur.el.style.opacity === '0') cur.el.style.opacity = ''; if (flight === cur) flight = null; };
    // 相手のいない所で離した・中断したとき：元の位置へ戻る短い動き（見た目だけ）。
    // 本物のタイルはすぐ元の枠に戻して触れる状態にし（透明にするだけ）、戻る動きは写しに任せる。こうすると戻る途中でもすぐつかみ直せる。
    if (animate && !cur.hit && cur.el.isConnected && cur.fx.isConnected && cur.el.animate && (Math.abs(cur.dx) + Math.abs(cur.dy) > 4)) {
      try {
        const g = cur.el.cloneNode(true), f = cur.el.querySelector('.fxm'), gf = g.querySelector('.fxm');
        ['data-btile', 'data-tile-id', 'data-f', 'data-drop-target', 'data-flash', ACC, TGT].forEach(a => g.removeAttribute(a));
        g.className += ' bb-ghost';
        if (f && gf) gf.style.fontSize = getComputedStyle(f).fontSize;
        Object.assign(g.style, { position: 'absolute', left: cur.el.offsetLeft + 'px', top: cur.el.offsetTop + 'px', width: cur.el.offsetWidth + 'px', height: cur.el.offsetHeight + 'px', margin: '0', translate: '', zIndex: '', pointerEvents: 'none', transform: 'none' });
        cur.fx.appendChild(g); cur.el.style.opacity = '0'; flight = cur; cur.done = done;
        const an = g.animate([{ translate: cur.dx + 'px ' + cur.dy + 'px', rotate: '-2.5deg', scale: '1.06' }, { translate: '0px 0px', rotate: '0deg', scale: '1' }], { duration: 150, easing: 'cubic-bezier(.2,.9,.3,1.12)' });
        an.onfinish = an.oncancel = done; return;
      } catch (err) {}
    }
    done();
  };
  const begin = (e, el) => {
    if (d) clear(false);
    if (flight && flight.done) flight.done();   // 戻る動きの途中でつかみ直したら、前の動きはすぐ片づける
    const grid = el && el.parentElement; if (!el || !grid || e.button > 0) return;
    const attr = el.hasAttribute('data-btile') ? 'data-btile' : 'data-tile-id';
    const fx = document.createElement('div'); fx.className = 'bb-fx'; fx.setAttribute('aria-hidden', 'true');
    const l = el.offsetLeft, t = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight;
    fx.innerHTML = '<i class="bb-ph" style="left:' + l + 'px;top:' + t + 'px;width:' + w + 'px;height:' + h + 'px"></i><i class="bb-link" style="left:' + (l + w / 2) + 'px;top:' + (t + h / 2) + 'px"></i>';
    grid.appendChild(fx);
    d = { el, grid, attr, id: el.getAttribute(attr), sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, cx: l + w / 2, cy: t + h / 2, pid: e.pointerId, fx, line: fx.querySelector('.bb-link'), target: null, battle: attr === 'data-btile' };
    el.setAttribute(ACC, e.pointerType === 'touch' ? 'touch' : 'pointer');   // タッチ以外は、つかんだタイルを当たり判定から外す（CSS）。タッチの流れには触れない
    document.documentElement.classList.add('bb-dragging');
    // マウス・ペンは盤の外へ出ても追えるようにキャプチャする。タッチはブラウザが最初に触れた要素へ暗黙にキャプチャするので、何もしない（明示キャプチャはタッチの流れに触れない）
    try { if (e.pointerId != null && e.pointerType !== 'touch' && el.setPointerCapture) el.setPointerCapture(e.pointerId); } catch (err) {}
    // 盤面が入れ替わった・操作不可になった（次の問題、相手の正解、FREEZE など）ときは見た目も片づける
    const tick = () => { if (!d) return; if (!d.ending && (!d.el.isConnected || (d.battle && !BB_DRAG.on))) { clear(false); return; } d.watch = requestAnimationFrame(tick); };
    d.watch = requestAnimationFrame(tick);
  };
  const pt = e => { const t = e.touches && e.touches[0] ? e.touches[0] : e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : e; return { x: t.clientX, y: t.clientY }; };
  const onMove = e => { if (!d) return; if (e.pointerId != null && d.pid != null && e.pointerId !== d.pid) return; const p = pt(e); place(p.x, p.y); };
  const onUp = e => {
    if (!d || d.ending) return;
    if (e.pointerId != null && d.pid != null && e.pointerId !== d.pid) return;
    const p = pt(e), cur = d;
    cur.ending = true;
    const id = boardDropTarget(cur.grid, p.x, p.y, cur.id, cur.attr);
    cur.hit = !!id;   // 相手のタイルで離した：判定の演出（光る・ゆれる）に任せて、戻る動きは付けない
    // つかんだタイルは指の下に重なっているので、離す瞬間にいったん元の枠へ戻す（BattleBoard は「離した点の真下のタイル」を見る）。
    // 当たり判定の設定(pointer-events)は変えない。
    cur.el.style.translate = '';
    // 共有盤：成立するタイル（真上、またはすき間の近いほう）の中心で離したことにする（スナップ）
    if (cur.battle && id) {
      const tgt = cur.grid.querySelector('[data-btile="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      // （真下かどうかでは決めず、成立先が決まっていれば必ずその中心に読み替える）
      if (tgt) {
        const r = tgt.getBoundingClientRect(), nx = r.left + r.width / 2, ny = r.top + r.height / 2;
        try {
          if (e.changedTouches) Object.defineProperty(e, 'changedTouches', { configurable: true, value: [{ clientX: nx, clientY: ny }] });
          else { Object.defineProperty(e, 'clientX', { configurable: true, value: nx }); Object.defineProperty(e, 'clientY', { configurable: true, value: ny }); }
        } catch (err) {}
      }
    }
    // 判定(BattleBoard / ソロ盤の処理)はこのあと同じイベントで走る。正解演出がタイルの見た目を写し取るので、
    // 「つかんでいる」「相手」の印はここで外しておく（位置と重なり順だけ、片づけの瞬間まで保つ）。
    if (cur.target) { cur.target.removeAttribute(TGT); cur.target = null; }
    cur.el.removeAttribute(ACC);
    setTimeout(() => { if (d === cur) clear(true); }, 0);
  };
  const onCancel = () => { if (d) clear(true); };
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('touchmove', onMove, { capture: true, passive: true });
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('touchend', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('touchcancel', onCancel, true);
    window.addEventListener('blur', onCancel);
    // 共有盤(BattleBoard)は自分で pointerdown を受ける。受け付けたとき(BB_DRAG.on)だけ見た目を始める。
    window.addEventListener('pointerdown', e => { const el = tileOf(e.target); if (el && el.hasAttribute('data-btile') && BB_DRAG.on && !(d && d.el === el)) begin(e, el); });
  }
  return { begin, cancel: () => clear(false), active: () => !!d };
})();

function FactorHunt() {
  useEffect(()=>()=>CombatFX.cancel(),[]);
  const [screen, setScreen] = useState('menu'); // menu | playing | gameover
  const [unlockedLevel, setUnlockedLevel] = useState(1); // 到達したレベル(1〜4)。この範囲から毎問ランダムに出題
  const [questionLevel, setQuestionLevel] = useState(1); // 今出ている問題のレベル
  const [topMessage, setTopMessage] = useState(null); // {text, kind:'levelup'|'combo'} 常に固定高さの領域に表示する
  const [board, setBoard] = useState([]);
  const [poly, setPoly] = useState({ x4: 0, x3: 0, x2: 0, x1: 0, x0: 0 });
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [combo, setCombo] = useState(0);
  const [life, setLife] = useState(100); // 体力ゲージ(0〜100%)。0%でゲームオーバー
  const [elapsedSeconds, setElapsedSeconds] = useState(0); // ゲーム開始からの経過時間(カウントアップ)
  const [judgePopup, setJudgePopup] = useState(null); // {label, color} 音ゲー風の判定ポップアップ(Perfect〜Bad)
  const [timeWarning, setTimeWarning] = useState(false); // 残り5秒(=経過15秒以上)で赤く点滅させる警告フラグ
  const warnedQuestionRef = useRef(null); // 警告音を1問につき1回だけ鳴らすためのマーカー
  const [lastLifeChange, setLastLifeChange] = useState(null); // {amount:number} 体力の増減表示(+15 / -20 など)
  const [selectedId, setSelectedId] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const [dropId, setDropId] = useState(null); // Ver.6.22: いま指を離したら成立するタイル(ドラッグ中の予告表示用)
  const [flashMap, setFlashMap] = useState({});
  const [resolving, setResolving] = useState(false);
  const [lastGain, setLastGain] = useState(null);
  const [caught, setCaught] = useState(0);
  const [muted, setMuted] = useGameMute();
  const [playerName, setPlayerName] = useState('');
  const [soloExp, setSoloExp] = useState(null); // このプレイでもらった経験値 {before, after}
  const soloMaxCombo = useRef(0); // 1回のプレイの最大コンボ（結果表示用）
  const runLogRef = useRef([]); // 結果画面の表示専用：全問題（通常＋展開ボーナス・時間切れ含む）の結果
  const [runSummary, setRunSummary] = useState(null); // 表示専用スナップショット（終了処理の直前に取得）
  const splitsRef = useRef([]);  // ゴースト用：何秒の時点で何問解いたか
  const ghostKey = 'fxs_solo_ghost_v1';
  const [ghost, setGhost] = useState(null); // 自分の過去ベスト {score, splits}
  const [ranking, setRanking] = useState(() => loadRankingFromStorage()); // 起動時に前回までのランキングを復元
  const [netRanking, setNetRanking] = useState({ hard: [], normal: [], easy: [] }); // ネットランキング(難易度別)
  const [totalRanking, setTotalRanking] = useState({ hard: [], normal: [], easy: [] }); // みんなの総得点ランキング(難易度別)
  const [netStatus, setNetStatus] = useState('idle'); // idle | loading | ok | error
  const [netError, setNetError] = useState(''); // 取得失敗時のエラー内容(原因切り分け用)
  const [pendingNetEntry, setPendingNetEntry] = useState(null); // 名前未入力のまま終了した時の送信待ちスコア
  const [countdown, setCountdown] = useState(3); // 難易度選択後の「3・2・1・スタート！」カウントダウン
  const [netSubmitState, setNetSubmitState] = useState('none'); // none | pending(名前待ち) | sending | sent | error | closed(緊急停止中)
  const [netSubmitMsg, setNetSubmitMsg] = useState(''); // 登録できなかった理由（画面に出す）
  const [rankedIn, setRankedIn] = useState(false);
  const [cleared, setCleared] = useState(false); // 難易度ごとの目標問題数に到達したクリア達成フラグ
  const [difficulty, setDifficulty] = useState('normal'); // easy | normal | hard
  // ver.7 メニュー：選んでいる難易度（スタートで開始）・開いているウィンドウ・ランキングのタブ・メニューの音
  const [menuDiff, setMenuDiff] = useState(() => { const d = loadLS(MENU_DIFF_LS, 'normal'); return DIFFICULTY_CONFIG[d] ? d : 'normal'; });
  const [menuWin, setMenuWin] = useState(null);
  const [rankTab, setRankTab] = useState('best');
  const [uiMuted, setUiMuted] = useState(UI_MUTE);
  const menuRef = useMenuCursor();
  const [tutorialStep, setTutorialStep] = useState(0);
  const [clearTimeBonus, setClearTimeBonus] = useState(0); // クリア時に加算したタイムボーナス(解いた問題数×15秒 - 実経過秒数)

  /* --- 逆引き「展開」ボーナスステージ --- */
  const [isReverseStage, setIsReverseStage] = useState(false); // 今の問題が逆引き展開ボーナスか
  const [reverseFactorsText, setReverseFactorsText] = useState(''); // お題として出す「因数分解された式」の表示文字列
  const [reverseChoices, setReverseChoices] = useState([]); // 4択の選択肢 [{id, text, correct}]
  const [reverseFlash, setReverseFlash] = useState(false); // 突入した瞬間のフラッシュ演出トリガー
  const [reverseChoiceState, setReverseChoiceState] = useState({}); // {choiceId: 'correct'|'wrong'} タップ後の色分け用

  const gridRef = useRef(null);
  const seenProblemsRef = useRef(new Set()); // 1ゲーム内で既に出た問題を記録し、重複を避ける
  const difficultyRef = useRef('normal'); // nextQuestion(useCallback)から最新の難易度を参照するためのref
  const questionStartTimeRef = useRef(Date.now()); // 今の問題が表示され始めた時刻(回答スピード判定用)
  const topMessageTimeoutRef = useRef(null); // メッセージ表示エリアを消すタイマー
  const tileRefs = useRef({});
  const buzzSynthRef = useRef(null);
  const countSynthRef = useRef(null); // カウントダウンのビープ音(F1のスタートシグナル風)
  const mutedRef = useRef(false);
  const bgmPlayerRef = useRef(null);
  const successPlayerRef = useRef(null);
  const levelupVoicePlayerRef = useRef(null);
  const comboPlayerRef = useRef(null);
  const speedPraisePlayerRef = useRef(null);
  // クリア/時間切れの効果音は画面遷移(screen変更)をまたいで鳴らす必要があるため、
  // 'playing'画面にひもづく上のプレイヤー群とは別に、アプリ生存期間ずっと保持するプレイヤーを用意する
  const clearFanfarePlayerRef = useRef(null);
  const timeoutFanfarePlayerRef = useRef(null);

  // コンボ倍率: 連続正解 1回ごとに +0.1 (0連続=x1.0, 1連続後の次の正解=x1.1 ...)
  const multiplier = 1 + combo * 0.1;
  useComboFx(combo, muted);

  /* --- ランキングが更新されたら localStorage に保存する。
     setStateのupdater内の副作用として書くより、更新経路が増えても
     漏れなく保存されるこの形のほうが安全。 --- */
  useEffect(() => {
    if (ranking.length > 0) saveRankingToStorage(ranking);
  }, [ranking]);

  /* --- ネットランキング: メニュー画面を開くたびに最新TOP10を取得 --- */
  const loadNetRanking = useCallback(async () => {
    if (!GAS_ENDPOINT_URL) return;
    setNetStatus('loading');
    try {
      const { byDiff, totalByDiff } = await fetchNetRanking();
      setNetRanking(byDiff);
      setTotalRanking(totalByDiff);
      setNetError('');
      setNetStatus('ok');
    } catch (e) {
      // 原因を切り分けられるよう、エラーの内容を画面にも出す
      console.error('[factor-hunt] ネットランキング取得失敗:', e);
      setNetError(String((e && e.message) || e));
      setNetStatus('error');
    }
  }, []);
  useEffect(() => {
    if (screen === 'menu' && menuWin === 'rank') loadNetRanking(); // 通信するのはランキングを開いたときだけ
  }, [screen, menuWin, loadNetRanking]);

  /* --- ゲームオーバー画面: 名前を入力してから送信待ちスコアをネットランキングに送る --- */
  const submitPendingScore = useCallback(async () => {
    const name = playerName.trim();
    if (!name || !pendingNetEntry) return;
    setNetSubmitState('sending'); setNetSubmitMsg('');
    try {
      await submitNetScore({ name, ...pendingNetEntry });
      setNetSubmitState('sent');
      setPendingNetEntry(null);
    } catch (e) {
      console.error('[factor-hunt] スコア送信失敗:', e);
      setNetSubmitMsg(String((e && e.message) || ''));
      setNetSubmitState(e && e.code === 'DISABLED' ? 'closed' : 'error');
    }
  }, [playerName, pendingNetEntry]);

  /* --- プレイ中: 効果音シンセ + アップロードされたBGM(ループ再生) --- */
  useEffect(() => {
    if (screen !== 'playing') return;
    let cancelled = false;
    let bgmStarted = false;
    let buzz, countSynth, bgmPlayer, successPlayer, levelupVoicePlayer, comboPlayer, speedPraisePlayer;

    const tryStartBgm = () => {
      if (cancelled || bgmStarted || !bgmPlayer || !bgmPlayer.buffer || !bgmPlayer.buffer.loaded) return;
      if (Tone.getContext().state !== 'running') return;
      try {
        bgmPlayer.start(undefined, 0); // ループ時もイントロ(0秒)から
        bgmStarted = true;
      } catch (e) { console.warn('[factor-hunt] BGM再生開始に失敗:', e); }
    };

    const setup = async () => {
      if (Tone.getContext().state !== 'running') {
        try { await Tone.start(); } catch (e) { console.warn('[factor-hunt] Tone.start失敗:', e); }
      }
      if (cancelled) return;

      Tone.getDestination().volume.value = 0;
      if (window.GameAudio) window.GameAudio.sync();
      else Tone.getDestination().mute = true;

      buzz = new Tone.Synth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.001, decay: 0.18, sustain: 0, release: 0.05 },
      }).toDestination();
      buzz.volume.value = -6;

      // カウントダウン用。F1のスタートシグナルのような、硬く短いビープ音。
      countSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'square' },
        envelope: { attack: 0.002, decay: 0.08, sustain: 0.35, release: 0.12 },
      }).toDestination();
      countSynth.volume.value = -9;

      bgmPlayer = new Tone.Player().toDestination();
      bgmPlayer.loop = true;
      bgmPlayer.volume.value = -6;
      bgmPlayer.mute = mutedRef.current;

      successPlayer = new Tone.Player().toDestination();
      successPlayer.volume.value = -2;
      successPlayer.mute = mutedRef.current;

      levelupVoicePlayer = new Tone.Player().toDestination();
      levelupVoicePlayer.volume.value = 0;
      levelupVoicePlayer.mute = mutedRef.current;

      comboPlayer = new Tone.Player().toDestination();
      comboPlayer.volume.value = 0;
      comboPlayer.mute = mutedRef.current;

      speedPraisePlayer = new Tone.Player().toDestination();
      speedPraisePlayer.volume.value = 0;
      speedPraisePlayer.mute = mutedRef.current;

      if (cancelled) {
        buzz.dispose(); countSynth.dispose(); bgmPlayer.dispose(); successPlayer.dispose();
        levelupVoicePlayer.dispose(); comboPlayer.dispose(); speedPraisePlayer.dispose();
        return;
      }

      buzzSynthRef.current = buzz;
      countSynthRef.current = countSynth;
      bgmPlayerRef.current = bgmPlayer;
      successPlayerRef.current = successPlayer;
      levelupVoicePlayerRef.current = levelupVoicePlayer;
      comboPlayerRef.current = comboPlayer;
      speedPraisePlayerRef.current = speedPraisePlayer;

      try {
        const audioBuffer = await decodeDataUriToAudioBuffer(BGM_MUSIC_URI);
        if (cancelled) return;
        bgmPlayer.buffer = new Tone.ToneAudioBuffer(audioBuffer);
        setBgmLoop(bgmPlayer);
        console.log('[factor-hunt] BGM読み込み成功、長さ:', audioBuffer.duration.toFixed(1), '秒');
        tryStartBgm();
      } catch (e) {
        console.error('[factor-hunt] BGMの読み込みに失敗しました:', e);
      }

      try {
        const successBuffer = await decodeDataUriToAudioBuffer(SUCCESS_SOUND_URI);
        if (cancelled) return;
        successPlayer.buffer = new Tone.ToneAudioBuffer(successBuffer);
      } catch (e) {
        console.error('[factor-hunt] 成功音の読み込みに失敗しました:', e);
      }

      try {
        const levelupBuffer = await decodeDataUriToAudioBuffer(LEVELUP_VOICE_URI);
        if (cancelled) return;
        levelupVoicePlayer.buffer = new Tone.ToneAudioBuffer(levelupBuffer);
      } catch (e) {
        console.error('[factor-hunt] レベルアップボイスの読み込みに失敗しました:', e);
      }

      try {
        const comboBuffer = await decodeDataUriToAudioBuffer(COMBO_FANFARE_URI);
        if (cancelled) return;
        comboPlayer.buffer = new Tone.ToneAudioBuffer(comboBuffer);
      } catch (e) {
        console.error('[factor-hunt] コンボ効果音の読み込みに失敗しました:', e);
      }

      try {
        const speedBuffer = await decodeDataUriToAudioBuffer(SPEED_PRAISE_URI);
        if (cancelled) return;
        speedPraisePlayer.buffer = new Tone.ToneAudioBuffer(speedBuffer);
      } catch (e) {
        console.error('[factor-hunt] スピード称賛ボイスの読み込みに失敗しました:', e);
      }
    };
    setup();

    window.addEventListener('pointerdown', tryStartBgm);
    window.addEventListener('touchstart', tryStartBgm);

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', tryStartBgm);
      window.removeEventListener('touchstart', tryStartBgm);
      if (buzzSynthRef.current) { buzzSynthRef.current.dispose(); buzzSynthRef.current = null; }
      if (countSynthRef.current) { countSynthRef.current.dispose(); countSynthRef.current = null; }
      if (bgmPlayerRef.current) {
        try { bgmPlayerRef.current.stop(); } catch (e) { /* ignore */ }
        bgmPlayerRef.current.dispose();
        bgmPlayerRef.current = null;
      }
      if (successPlayerRef.current) {
        try { successPlayerRef.current.stop(); } catch (e) { /* ignore */ }
        successPlayerRef.current.dispose();
        successPlayerRef.current = null;
      }
      if (levelupVoicePlayerRef.current) {
        try { levelupVoicePlayerRef.current.stop(); } catch (e) { /* ignore */ }
        levelupVoicePlayerRef.current.dispose();
        levelupVoicePlayerRef.current = null;
      }
      if (comboPlayerRef.current) {
        try { comboPlayerRef.current.stop(); } catch (e) { /* ignore */ }
        comboPlayerRef.current.dispose();
        comboPlayerRef.current = null;
      }
      if (speedPraisePlayerRef.current) {
        try { speedPraisePlayerRef.current.stop(); } catch (e) { /* ignore */ }
        speedPraisePlayerRef.current.dispose();
        speedPraisePlayerRef.current = null;
      }
    };
  }, [screen]);

  /* --- クリア/時間切れ効果音: ゲーム終了で画面が切り替わる瞬間に鳴るため、
     'playing'画面にひもづくeffectとは別に、マウント中ずっと生存させる --- */
  useEffect(() => {
    let cancelled = false;
    let clearFanfarePlayer, timeoutFanfarePlayer;

    const setup = async () => {
      clearFanfarePlayer = new Tone.Player().toDestination();
      clearFanfarePlayer.volume.value = 0;
      clearFanfarePlayer.mute = mutedRef.current;

      timeoutFanfarePlayer = new Tone.Player().toDestination();
      timeoutFanfarePlayer.volume.value = -2;
      timeoutFanfarePlayer.mute = mutedRef.current;

      if (cancelled) { clearFanfarePlayer.dispose(); timeoutFanfarePlayer.dispose(); return; }

      clearFanfarePlayerRef.current = clearFanfarePlayer;
      timeoutFanfarePlayerRef.current = timeoutFanfarePlayer;

      try {
        const buf = await decodeDataUriToAudioBuffer(CLEAR_FANFARE_URI);
        if (cancelled) return;
        clearFanfarePlayer.buffer = new Tone.ToneAudioBuffer(buf);
      } catch (e) {
        console.error('[factor-hunt] クリア効果音の読み込みに失敗しました:', e);
      }

      try {
        const buf = await decodeDataUriToAudioBuffer(TIMEOUT_FANFARE_URI);
        if (cancelled) return;
        timeoutFanfarePlayer.buffer = new Tone.ToneAudioBuffer(buf);
      } catch (e) {
        console.error('[factor-hunt] 時間切れ効果音の読み込みに失敗しました:', e);
      }
    };
    setup();

    return () => {
      cancelled = true;
      if (clearFanfarePlayerRef.current) {
        try { clearFanfarePlayerRef.current.stop(); } catch (e) { /* ignore */ }
        clearFanfarePlayerRef.current.dispose();
        clearFanfarePlayerRef.current = null;
      }
      if (timeoutFanfarePlayerRef.current) {
        try { timeoutFanfarePlayerRef.current.stop(); } catch (e) { /* ignore */ }
        timeoutFanfarePlayerRef.current.dispose();
        timeoutFanfarePlayerRef.current = null;
      }
    };
  }, []);


  useEffect(() => {
    if (screen !== 'playing') return;
    const player = bgmPlayerRef.current;
    if (!player) return;
    let rate = 1.0;
    if (life < 10) rate = 1.3;
    else if (life < 30) rate = 1.15;
    player.playbackRate = rate;
  }, [screen, life < 30, life < 10]);

  /* --- iOSでinputタップ時に自動ズームされたまま戻らなくなるのを防ぐ保険 --- */
  useEffect(() => {
    let meta = document.querySelector('meta[name="viewport"]');
    const hadMeta = !!meta;
    const prevContent = meta ? meta.getAttribute('content') : null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'viewport');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no');
    return () => {
      if (hadMeta) {
        if (prevContent !== null) meta.setAttribute('content', prevContent);
      } else if (meta.parentNode) {
        meta.parentNode.removeChild(meta);
      }
    };
  }, []);

  /* --- ページ内のどこでも良いので最初の1タップで確実にオーディオを許可しておく --- */
  useEffect(() => {
    const unlock = () => {
      if (Tone.getContext().state !== 'running') Tone.start().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);

  const playSuccessSound = (c = 0) => {
    if (mutedRef.current || !successPlayerRef.current) return;
    const player = successPlayerRef.current;
    if (!player.buffer || !player.buffer.loaded) return;
    try {
      if (player.state === 'started') player.stop();
      player.playbackRate = 1 + Math.min(c, 15) * 0.035; // コンボが続くほど音が高くなる
      player.start();
    } catch (e) { /* ignore */ }
  };

  const playLevelUpVoice = () => {
    if (mutedRef.current || !levelupVoicePlayerRef.current) return;
    const player = levelupVoicePlayerRef.current;
    if (!player.buffer || !player.buffer.loaded) return;
    try {
      if (player.state === 'started') player.stop();
      player.start();
    } catch (e) { /* ignore */ }
  };

  const playComboSound = () => {
    if (mutedRef.current || !comboPlayerRef.current) return;
    const player = comboPlayerRef.current;
    if (!player.buffer || !player.buffer.loaded) return;
    try {
      if (player.state === 'started') player.stop();
      player.start();
    } catch (e) { /* ignore */ }
  };

  const playClearFanfare = () => {
    if (mutedRef.current || !clearFanfarePlayerRef.current) return;
    const player = clearFanfarePlayerRef.current;
    if (!player.buffer || !player.buffer.loaded) return;
    try {
      if (player.state === 'started') player.stop();
      player.start();
    } catch (e) { /* ignore */ }
  };

  const playTimeoutFanfare = () => {
    if (mutedRef.current || !timeoutFanfarePlayerRef.current) return;
    const player = timeoutFanfarePlayerRef.current;
    if (!player.buffer || !player.buffer.loaded) return;
    try {
      if (player.state === 'started') player.stop();
      player.start();
    } catch (e) { /* ignore */ }
  };

  const playSpeedPraise = () => {
    if (mutedRef.current || !speedPraisePlayerRef.current) return;
    const player = speedPraisePlayerRef.current;
    if (!player.buffer || !player.buffer.loaded) return;
    try {
      if (player.state === 'started') player.stop();
      player.start();
    } catch (e) { /* ignore */ }
  };

  const playBuzz = () => {
    if (mutedRef.current || !buzzSynthRef.current) return;
    const now = Tone.now();
    buzzSynthRef.current.triggerAttackRelease('A2', 0.2, now);
    buzzSynthRef.current.triggerAttackRelease('Gb2', 0.2, now + 0.13);
  };

  /* --- カウントダウン音 (F1のスタートシグナル風) ---
     3・2・1 は同じ高さの短いビープを鳴らし、
     スタートの瞬間だけ高い和音を長めに鳴らして「GO」を強調する。 */
  const playCountBeep = () => {
    if (mutedRef.current || !countSynthRef.current) return;
    countSynthRef.current.triggerAttackRelease('A4', 0.18, Tone.now());
  };
  const playCountGo = () => {
    if (mutedRef.current || !countSynthRef.current) return;
    countSynthRef.current.triggerAttackRelease(['A5', 'E6'], 0.7, Tone.now());
  };

  useEffect(() => {
    mutedRef.current = muted;
    if (bgmPlayerRef.current) bgmPlayerRef.current.mute = muted;
    if (successPlayerRef.current) successPlayerRef.current.mute = muted;
    if (levelupVoicePlayerRef.current) levelupVoicePlayerRef.current.mute = muted;
    if (comboPlayerRef.current) comboPlayerRef.current.mute = muted;
    if (speedPraisePlayerRef.current) speedPraisePlayerRef.current.mute = muted;
    if (clearFanfarePlayerRef.current) clearFanfarePlayerRef.current.mute = muted;
    if (timeoutFanfarePlayerRef.current) timeoutFanfarePlayerRef.current.mute = muted;
  }, [muted]);
  // リザルト画面の曲
  useResultBgm(screen === 'gameover', muted);

  /* --- プレイ中は画面全体のスワイプ移動を常にブロック --- */
  const applyBodyScrollLock = () => {
    const html = document.documentElement;
    const body = document.body;
    html.style.touchAction = 'none';
    body.style.touchAction = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    body.style.position = 'fixed';
    body.style.width = '100%';
  };
  const releaseBodyScrollLock = () => {
    const html = document.documentElement;
    const body = document.body;
    html.style.touchAction = '';
    body.style.touchAction = '';
    body.style.overflow = '';
    body.style.overscrollBehavior = '';
    body.style.position = '';
    body.style.width = '';
  };

  useEffect(() => {
    if (screen !== 'playing') return;
    const blockScroll = (e) => { if (e.cancelable && !(e.target.closest && e.target.closest('.compat-play.fx-scroll'))) e.preventDefault(); };
    document.addEventListener('touchmove', blockScroll, { passive: false });

    // 自分のdiv(.game-lock)の外側、body/html 自体もスクロールできないようにする。
    // これをやらないと、タイル間の隙間などdiv側のCSSだけでは防ぎきれない
    // 場所からのスワイプでページごと動いてしまうことがある。
    // なお、画面遷移した「直後」の一瞬だけロックが間に合わない隙間ができるのを防ぐため、
    // 実際のロック適用自体は startGame() 側で画面遷移と同時に(同期的に)行っている。
    // ここでは念のためもう一度適用し、離脱時の解除を確実に行う。
    applyBodyScrollLock();

    return () => {
      document.removeEventListener('touchmove', blockScroll);
      releaseBodyScrollLock();
    };
  }, [screen]);

  const finishGame = useCallback((finalScore, finalCaught, nextScreen = 'gameover') => {
    setBest(b => Math.max(b, finalScore));
    // 経験値：解いた数×2＋5、クリアで＋20（ゲストはこの端末に保存）
    const gotExp = finalCaught > 0 ? 5 + finalCaught * 2 + (finalCaught >= DIFFICULTY_CONFIG[difficulty].clearCount ? 20 : 0) : 0;
    setSoloExp(null);
    if (gotExp) setSoloExp(addExp(gotExp));
    setRunSummary({ maxCombo: soloMaxCombo.current, log: runLogRef.current.slice() }); // 表示専用：リセット前の写し
    soloMaxCombo.current = 0;
    // 自分の過去ベストを更新したら、次からのゴーストにする
    try { const all = loadLS(ghostKey, {}) || {}; const b = all[difficulty]; if (finalScore > 0 && (!b || finalScore > b.score)) { all[difficulty] = { score: finalScore, caught: finalCaught, splits: splitsRef.current.slice() }; saveLS(ghostKey, all); } } catch (e) {}
    const name = (playerName.trim() || 'プレイヤー').slice(0, 10);
    const newEntry = { name, score: finalScore, caught: finalCaught, difficulty };
    let madeRanking = false;
    if (finalScore > 0) {
      setRanking(prev => {
        const top3 = [...prev, newEntry].sort(compareEntries).slice(0, 3);
        madeRanking = top3.includes(newEntry);
        return top3;
      });
    }
    setRankedIn(madeRanking);
    // ネットランキング: 名前が入力済みなら即送信、未入力ならゲームオーバー画面で
    // 名前を入力してもらってから送信する(pending状態にする)
    setNetSubmitMsg('');
    if (!RANKING_WRITE_ON && GAS_ENDPOINT_URL && finalScore > 0) {
      // 緊急停止中：書き込みは一切しない（閲覧は続く）
      setNetSubmitMsg('いま、ランキングへの登録はお休み中です（ゲームはそのまま遊べます）');
      setNetSubmitState('closed');
      setPendingNetEntry(null);
    } else if (GAS_ENDPOINT_URL && finalScore > 0) {
      const entry = { score: finalScore, caught: finalCaught, difficulty };
      setPendingNetEntry(entry);
      if (playerName.trim()) {
        setNetSubmitState('sending');
        submitNetScore({ name: playerName, ...entry })
          .then(() => {
            setNetSubmitState('sent');
            setPendingNetEntry(null);
          })
          .catch(e => { console.error('[factor-hunt] スコア送信失敗:', e); setNetSubmitMsg(String((e && e.message) || '')); setNetSubmitState(e && e.code === 'DISABLED' ? 'closed' : 'error'); });
      } else {
        setNetSubmitState('pending');
      }
    } else {
      setNetSubmitState('none');
      setPendingNetEntry(null);
    }
    releaseBodyScrollLock();
    setScreen(nextScreen);
  }, [playerName, difficulty, loadNetRanking]);

  /* --- ライフ(体力)ゲージ: 0.01秒ごとに0.01%ずつ自然減少(より滑らかにじわじわ減る演出) + 1問20秒の時間切れ判定 ---
     0%になったらこのeffectの先頭でゲームオーバーにする(旧timeLeft方式と同じ考え方)。
     時間切れの瞬間は、そのtickの自然減少(-0.01%)に加えて難易度別の追加減少を即座に適用し、
     問題を破棄して新しい問題を出す。(0.01秒×2000回=20秒で自然減少の合計は変わらず20%)
     表示(HP%)は小数点第1位までなので、内部値が細かくても見た目はチラつかない。
     残り5秒(=経過15秒以上)になったら timeWarning を立てて、画面の赤い点滅と警告音を出す。 */
  useEffect(() => {
    if (screen !== 'playing') return;
    if (life <= 0) {
      playTimeoutFanfare();
      finishGame(score, caught);
      return;
    }
    const t = setTimeout(() => {
      setElapsedSeconds(s => Math.round((s + 0.01) * 100) / 100);
      const questionElapsedMs = Date.now() - questionStartTimeRef.current;

      // タイムアップ5秒前(経過15秒〜20秒未満)の警告演出。1問につき警告音は1回だけ鳴らす。
      if (!resolving && questionElapsedMs >= QUESTION_TIMEOUT_MS - 5000 && questionElapsedMs < QUESTION_TIMEOUT_MS) {
        setTimeWarning(true);
        if (warnedQuestionRef.current !== questionStartTimeRef.current) {
          warnedQuestionRef.current = questionStartTimeRef.current;
          playBuzz();
        }
      } else if (timeWarning) {
        setTimeWarning(false);
      }

      if (!resolving && questionElapsedMs >= QUESTION_TIMEOUT_MS) {
        // 時間切れ(20秒): このtickの自然減少0.01% + 難易度別の追加減少をまとめて適用
        const extra = DIFFICULTY_TIMEOUT_EXTRA[difficulty] || 0;
        const penalty = 0.01 + extra;
        playBuzz();
        setCombo(0);
        runLogRef.current.push({ ok: false, timeout: true, ms: questionElapsedMs, lv: questionLevel, reverse: isReverseStage });
        setLife(l => Math.max(0, Math.round((l - penalty) * 100) / 100));
        setLastLifeChange({ amount: -penalty });
        setJudgePopup({ label: JUDGE_BAD.label, color: JUDGE_BAD.color });
        setTimeWarning(false);
        setResolving(true);
        setTimeout(() => {
          setFlashMap({});
          setReverseChoiceState({});
          setSelectedId(null);
          setResolving(false);
          setJudgePopup(null);
          nextQuestion(caught + 1); // 同じ問題番号(=正解数+1)の問題を出し直す
        }, 420);
        setTimeout(() => setLastLifeChange(null), 900);
      } else {
        setLife(l => Math.max(0, Math.round((l - 0.01) * 100) / 100));
      }
    }, 10);
    return () => clearTimeout(t);
  }, [screen, life, score, caught, difficulty, resolving, finishGame]);

  const startGame = async (diff) => {
    const chosenDifficulty = diff || difficulty;
    // 名前入力欄がフォーカスされたままスタートされた場合に備えて、
    // キーボードを閉じてスクロール位置・body固定を確実にリセットしておく
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    document.body.style.position = '';
    document.body.style.width = '';
    document.body.style.top = '';
    window.scrollTo(0, 0);

    try { await Tone.start(); } catch (e) { /* audio unlock best-effort */ }
    seenProblemsRef.current = new Set();
    splitsRef.current = []; runLogRef.current = []; setRunSummary(null);
    setGhost((loadLS(ghostKey, {}) || {})[chosenDifficulty] || null);
    difficultyRef.current = chosenDifficulty;
    setPendingNetEntry(null); // 前回の送信待ちスコアは破棄
    setNetSubmitState('none'); setNetSubmitMsg('');
    const { tiles, poly } = buildBoard(1, seenProblemsRef.current, DIFFICULTY_CONFIG[chosenDifficulty].tileCount);
    questionStartTimeRef.current = Date.now();
    setDifficulty(chosenDifficulty);
    setUnlockedLevel(1);
    setQuestionLevel(1);
    setBoard(tiles);
    setPoly(poly);
    setScore(0);
    setCombo(0);
    setCaught(0);
    setLife(100);
    setElapsedSeconds(0);
    setJudgePopup(null);
    setLastLifeChange(null);
    setTimeWarning(false);
    setSelectedId(null);
    setFlashMap({});
    setLastGain(null);
    if (topMessageTimeoutRef.current) clearTimeout(topMessageTimeoutRef.current);
    setTopMessage(null);
    setRankedIn(false);
    setCleared(false);
    setClearTimeBonus(0);
    applyBodyScrollLock();
    // いきなり始まらないよう、盤面を用意した上でカウントダウン画面へ。
    // タイマーは screen === 'playing' のときだけ動くので、時間は減らない。
    setCountdown(3);
    setScreen('countdown');
  };

  /* --- カウントダウン: 3 → 2 → 1 → スタート！ → プレイ開始 --- */
  useEffect(() => {
    if (screen !== 'countdown') return;
    // 数字が表示された瞬間にビープ、0(=スタート!)になったらGO音を鳴らす
    if (countdown > 0) playCountBeep();
    else playCountGo();
    const t = setTimeout(() => {
      if (countdown > 0) {
        setCountdown(c => c - 1);
      } else {
        // 「スタート！」の表示が終わったら本編へ。
        // 回答スピード判定の基準時刻はここでリセットする。
        questionStartTimeRef.current = Date.now();
        setScreen('playing');
      }
    }, countdown > 0 ? 600 : 400);
    return () => clearTimeout(t);
  }, [screen, countdown]);

  // unlockedLvl までの範囲からレベルを選んで次の問題を出す。
  // 全レベル解放後(=12問正解後)はスコアに応じた出現率で選ぶ。
  // questionNumber: これから出す問題が何問目か(1問目 = 1)
  const nextQuestion = useCallback((questionNumber) => {
    const correctCountSoFar = questionNumber - 1; // これまでに正解した数
    const triggerReverse = correctCountSoFar > REVERSE_STAGE_MIN_CORRECT && Math.random() < REVERSE_STAGE_CHANCE;

    if (triggerReverse) {
      const { level, factors, poly: rPoly, choices } = buildReverseQuestion();
      setIsReverseStage(true);
      setReverseFactorsText(factors.map(formatFactorTile).join(''));
      setBoard([]);
      setPoly(rPoly);
      setQuestionLevel(level);
      setReverseChoices(choices);
      setReverseChoiceState({});
      // 突入した瞬間のフラッシュ演出(数百msだけ発火させて消す)
      setReverseFlash(true);
      setTimeout(() => setReverseFlash(false), 550);
      questionStartTimeRef.current = Date.now();
      return;
    }

    setIsReverseStage(false);
    const lvl = pickLevelForQuestion(questionNumber);
    const { tiles, poly } = buildBoard(lvl, seenProblemsRef.current, DIFFICULTY_CONFIG[difficultyRef.current].tileCount);
    setBoard(tiles);
    setPoly(poly);
    setQuestionLevel(lvl);
    questionStartTimeRef.current = Date.now();
  }, []);

  // メッセージ表示エリアの内容を切り替える(高さは常に固定なのでレイアウトはズレない)
  const showTopMessage = (text, kind, duration) => {
    if (topMessageTimeoutRef.current) clearTimeout(topMessageTimeoutRef.current);
    setTopMessage({ text, kind });
    topMessageTimeoutRef.current = setTimeout(() => setTopMessage(null), duration);
  };

  const getCenter = (id) => {
    const el = tileRefs.current[id];
    const grid = gridRef.current;
    if (!el || !grid) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    const g = grid.getBoundingClientRect();
    return { x: r.left + r.width / 2 - g.left, y: r.top + r.height / 2 - g.top };
  };

  const cancelSelection = () => {
    setSelectedId(null);
    setDragging(false);
    setDropId(null);
  };

  const attemptMatch = (id1, id2) => {
    const t1 = board.find(t => t.id === id1);
    const t2 = board.find(t => t.id === id2);
    if (!t1 || !t2) { cancelSelection(); return; }
    const result = multiply(t1.factor, t2.factor);
    const isCorrect = polyEqual(result, poly);
    setResolving(true);
    setDragging(false);
    if (isCorrect) {
      playSuccessSound(combo);
      setFlashMap({ [id1]: 'correct', [id2]: 'correct' });
      const newCombo = combo + 1;
      soloMaxCombo.current = Math.max(soloMaxCombo.current, newCombo);
      const comboMult = 1 + combo * 0.1;
      // 基本得点はレベルごとに設定(Lv.9のたすきがけ発展・大が最高の40点)
      const basePoint = LEVEL_POINTS[questionLevel] || 10;
      const gain = Math.round(basePoint * comboMult);
      // 音ゲー風6段階判定: 出題からの経過時間で判定し、体力を回復する
      const elapsedMs = Date.now() - questionStartTimeRef.current;
      const judge = getJudgment(elapsedMs);
      CombatFX.merge(CombatFX.capture([tileRefs.current[id1],tileRefs.current[id2]]),timingVisual(judge).color); // タイルがお題に吸いこまれて弾ける
      runLogRef.current.push({ ok: true, ms: elapsedMs, j: judge.label, lv: questionLevel });
      splitsRef.current.push(Math.round(elapsedSeconds * 1000));
      if (judge.label === 'Perfect') FX.flash('#fff', 0.3, 160);
      // 体力は100%が上限。超過分は1%=1点としてスコアに変換する
      const rawLife = life + judge.recover;
      const overflowBonus = Math.max(0, Math.round(rawLife - 100));
      const newLife = Math.min(100, Math.round(rawLife * 100) / 100);
      const totalGain = gain + overflowBonus;
      setLastGain(totalGain);
      const newCaught = caught + 1;
      // 3問正解するごとに1レベルずつ解放(27問目=Lv.9でカンスト)
      const willLevelUp = newCaught % 3 === 0 && unlockedLevel < 9;
      const newUnlocked = willLevelUp ? unlockedLevel + 1 : unlockedLevel;
      const comboFanfare = newCombo % 5 === 0; // 5コンボごとにファンファーレ
      const newScore = score + totalGain;
      const isClear = newCaught >= DIFFICULTY_CONFIG[difficulty].clearCount; // 難易度ごとの目標問題数でクリア
      // クリア時のタイムボーナス: (解いた総問題数×15秒) − 実際の総経過時間(秒)
      const clearBonus = isClear ? Math.round(newCaught * 15 - elapsedSeconds) : 0;
      setTimeout(() => {
        setCombo(newCombo);
        setCaught(newCaught);
        setLife(newLife);
        setLastLifeChange({ amount: judge.recover });
        setJudgePopup({ label: judge.label, color: judge.color });
        if (willLevelUp) {
          setUnlockedLevel(newUnlocked);
          showTopMessage(`🎉 Lv.${newUnlocked}「${LEVEL_INFO[newUnlocked].name}」が解放されました！`, 'levelup', 1600);
        } else if (comboFanfare) {
          showTopMessage('ナイスコンボ！', 'combo', 1300);
        }
        if (willLevelUp) {
          playLevelUpVoice();
        }
        if (comboFanfare) {
          playComboSound();
        }
        if (judge.label === 'Perfect' || judge.label === 'Excellent') {
          playSpeedPraise();
        }
        setFlashMap({});
        setSelectedId(null);
        setResolving(false);
        if (isClear) {
          // クリア: (解いた問題数×15秒 − 実経過秒数)をタイムボーナスとして加算してゲーム終了
          playClearFanfare();
          setScore(s => s + totalGain + clearBonus);
          setCleared(true);
          setClearTimeBonus(clearBonus);
          finishGame(newScore + clearBonus, newCaught);
        } else {
          setScore(s => s + totalGain);
          nextQuestion(newCaught + 1); // 次に出すのは (正解数+1) 問目
        }
      }, 420);
      setTimeout(() => { setLastGain(null); setJudgePopup(null); setLastLifeChange(null); }, 900);
    } else {
      playBuzz();
      setFlashMap({ [id1]: 'wrong', [id2]: 'wrong' });
      FX.shake(gridRef.current); FX.flash('#ff2020', 0.18, 200);
      runLogRef.current.push({ ok: false, ms: Date.now() - questionStartTimeRef.current, lv: questionLevel });
      setCombo(0);
      const penalty = DIFFICULTY_MISS_PENALTY[difficulty] || 20;
      const newLife = Math.max(0, Math.round((life - penalty) * 100) / 100);
      setJudgePopup({ label: JUDGE_BAD.label, color: JUDGE_BAD.color });
      setLastLifeChange({ amount: -penalty });
      setTimeout(() => {
        setLife(newLife);
        setFlashMap({});
        setSelectedId(null);
        setResolving(false);
        nextQuestion(caught + 1); // 間違えた問題は破棄して次の問題へ(同じ問題番号=正解数+1の枠)
      }, 420);
      setTimeout(() => { setJudgePopup(null); setLastLifeChange(null); }, 900);
    }
  };

  /* --- 逆引き「展開」ボーナスステージの回答処理 (4択タップ) --- */
  const attemptReverseAnswer = (choiceId) => {
    if (resolving) return;
    const choice = reverseChoices.find(c => c.id === choiceId);
    if (!choice) return;
    setResolving(true);
    if (choice.correct) {
      playSuccessSound(combo);
      setReverseChoiceState({ [choiceId]: 'correct' });
      const newCombo = combo + 1;
      soloMaxCombo.current = Math.max(soloMaxCombo.current, newCombo);
      const comboMult = 1 + combo * 0.1;
      const gain = Math.round(REVERSE_STAGE_POINTS * comboMult); // 逆引きは一律50点にコンボ倍率を適用
      const elapsedMs = Date.now() - questionStartTimeRef.current;
      const judge = getJudgment(elapsedMs);
      runLogRef.current.push({ ok: true, ms: elapsedMs, j: judge.label, reverse: true });
      // 体力は100%が上限。超過分は1%=1点としてスコアに変換する
      const rawLife = life + judge.recover;
      const overflowBonus = Math.max(0, Math.round(rawLife - 100));
      const newLife = Math.min(100, Math.round(rawLife * 100) / 100);
      const totalGain = gain + overflowBonus;
      setLastGain(totalGain);
      const newCaught = caught + 1;
      const willLevelUp = newCaught % 3 === 0 && unlockedLevel < 9;
      const newUnlocked = willLevelUp ? unlockedLevel + 1 : unlockedLevel;
      const comboFanfare = newCombo % 5 === 0;
      const newScore = score + totalGain;
      const isClear = newCaught >= DIFFICULTY_CONFIG[difficulty].clearCount;
      const clearBonus = isClear ? Math.round(newCaught * 15 - elapsedSeconds) : 0;
      setTimeout(() => {
        setCombo(newCombo);
        setCaught(newCaught);
        setLife(newLife);
        setLastLifeChange({ amount: judge.recover });
        setJudgePopup({ label: judge.label, color: judge.color });
        if (willLevelUp) {
          setUnlockedLevel(newUnlocked);
          showTopMessage(`🎉 Lv.${newUnlocked}「${LEVEL_INFO[newUnlocked].name}」が解放されました！`, 'levelup', 1600);
        } else if (comboFanfare) {
          showTopMessage('ナイスコンボ！', 'combo', 1300);
        }
        if (willLevelUp) playLevelUpVoice();
        if (comboFanfare) playComboSound();
        if (judge.label === 'Perfect' || judge.label === 'Excellent') playSpeedPraise();
        setReverseChoiceState({});
        setResolving(false);
        if (isClear) {
          playClearFanfare();
          setScore(s => s + totalGain + clearBonus);
          setCleared(true);
          setClearTimeBonus(clearBonus);
          finishGame(newScore + clearBonus, newCaught);
        } else {
          setScore(s => s + totalGain);
          nextQuestion(newCaught + 1);
        }
      }, 420);
      setTimeout(() => { setLastGain(null); setJudgePopup(null); setLastLifeChange(null); }, 900);
    } else {
      playBuzz();
      setReverseChoiceState({ [choiceId]: 'wrong' });
      runLogRef.current.push({ ok: false, ms: Date.now() - questionStartTimeRef.current, reverse: true });
      setCombo(0);
      const penalty = DIFFICULTY_MISS_PENALTY[difficulty] || 20;
      const newLife = Math.max(0, Math.round((life - penalty) * 100) / 100);
      setJudgePopup({ label: JUDGE_BAD.label, color: JUDGE_BAD.color });
      setLastLifeChange({ amount: -penalty });
      setTimeout(() => {
        setLife(newLife);
        setReverseChoiceState({});
        setResolving(false);
        nextQuestion(caught + 1); // 間違えた問題は破棄して次の問題へ
      }, 420);
      setTimeout(() => { setJudgePopup(null); setLastLifeChange(null); }, 900);
    }
  };

  /* --- ポインター操作 --- */
  const onTilePointerDown = (e, id) => {
    if (resolving || screen !== 'playing') return;
    e.preventDefault();
    if (Tone.getContext().state !== 'running') {
      Tone.start().catch(() => {});
    }
    setSelectedId(id);
    setDragging(true);
    const c = getCenter(id);
    setDragPos(c);
    BoardDragFx.begin(e, tileRefs.current[id]);   // Ver.6.41: つかんだタイルを指に付けて動かす見た目（判定には関わらない）
  };

  useEffect(() => {
    if (!dragging) return;
    // pointermoveは高リフレッシュレート端末で毎秒120回以上発火し、そのたびに
    // 全体が再レンダーされてカクつく原因になる。rAFで1フレーム1回に間引く。
    let rafId = null;
    let pendingPos = null, pendingPoint = null;
    const onMove = (e) => {
      // ドラッグ中は必ずデフォルト動作(ページのスクロール/引っ張って更新)を止める。
      // これを呼ばないと、上→下スワイプがブラウザの pull-to-refresh と解釈され
      // ページごと再読み込みされてゲームが消えてしまう。
      if (e.cancelable) e.preventDefault();
      const grid = gridRef.current;
      if (!grid) return;
      const g = grid.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      pendingPos = { x: clientX - g.left, y: clientY - g.top };
      pendingPoint = { x: clientX, y: clientY };
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (pendingPos) setDragPos(pendingPos);
          if (pendingPoint) { const id = soloDropTarget(gridRef.current, pendingPoint.x, pendingPoint.y, selectedId); setDropId(prev => (prev === id ? prev : id)); }
        });
      }
    };
    // Ver.6.21: 共有盤面(BattleBoard)と同じ取りこぼし防止。1回のドラッグの終わりは1度だけ処理する
    // (pointerup と touchend の両方が届いても二重に判定しない)。
    let done = false;
    const onUp = (e) => {
      if (done) return; done = true;
      const clientX = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
      const clientY = e.changedTouches ? e.changedTouches[0].clientY : e.clientY;
      // Ver.6.22: 離した点がタイルの上でなくても、すき間の近いほうのタイルで成立させる(soloDropTarget)。
      const targetId = soloDropTarget(gridRef.current, clientX, clientY, selectedId);
      setDropId(null);
      if (targetId) {
        attemptMatch(selectedId, targetId);
        return;
      }
      cancelSelection();
    };
    // ブラウザやOSがドラッグを打ち切ったとき(通知・システムのジェスチャーなど)は、判定せずに選択と線を消す。
    const onCancel = () => { done = true; cancelSelection(); };
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('touchcancel', onCancel);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchcancel', onCancel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging, selectedId, board, poly, combo, caught, unlockedLevel, questionLevel]);

  const targetText = useMemo(() => (isReverseStage ? reverseFactorsText : formatPoly(poly)), [poly, isReverseStage, reverseFactorsText]);
  const wholeTime = Math.max(0, Math.floor(elapsedSeconds)); // ゲーム開始からの経過時間(カウントアップ)
  const mm = String(Math.floor(wholeTime / 60)).padStart(1, '0');
  const ss = String(wholeTime % 60).padStart(2, '0');

  /* ============================================================
     画面: メニュー
     ============================================================ */
  if (screen === 'menu') {
    const soloBest = ((loadLS(ghostKey, {}) || {})[menuDiff] || {}).score || 0;
    const goSolo = () => {
      try { Tone.start(); } catch (e) {}   // 音の許可はタップの瞬間に（iPad対策）
      v7Wipe(() => startGame(menuDiff));
    };
    const nameCheck = playerName.trim() ? validateName(playerName) : { ok: true };
    return (
      <div className="v7-menu" ref={menuRef}>
        <FontImport />
        <div className="v7-menu-in v7-open">
          <div className="v7-logo"><img src={LOGO_DATA_URI} alt="FACTOR × FACTOR" /></div>
          <div className="v7-col">
            <div className="v7-panel">
              <div className="v7-cap"><span>ソロで遊ぶ</span><span className="flex items-center gap-2">{soloBest > 0 && <span>ベスト {soloBest.toLocaleString()}点</span>}<button className="v7-link" onClick={() => setMenuWin('lv')}>レベル表</button></span></div>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value.slice(0, 10))}
                onBlur={() => window.scrollTo(0, 0)}
                placeholder="なまえ（省略可・10文字まで）"
                maxLength={10}
                className="v7-input mb-3"
                aria-invalid={!nameCheck.ok}
              />
              {!nameCheck.ok && <div className="text-xs font-bold mb-2" role="alert" style={{ color: COLORS.coral }}>{nameCheck.reason}</div>}
              <div className="v7-diff" role="group" aria-label="難易度">
                {['easy', 'normal', 'hard'].map(diff => {
                  const cfg = DIFFICULTY_CONFIG[diff];
                  return (
                    <button key={diff} className="v7-cur" aria-pressed={menuDiff === diff} style={{ '--c': `var(--v7-${diff})` }} onClick={() => { setMenuDiff(diff); saveLS(MENU_DIFF_LS, diff); }}>
                      {cfg.label}<small>{cfg.clearCount}問・ミス-{DIFFICULTY_MISS_PENALTY[diff]}%</small>
                    </button>
                  );
                })}
              </div>
              <button className="v7-go v7-cur" data-snd="none" onClick={goSolo}>スタート</button>
              <div className="flex gap-2 mt-3 justify-center">
                <button className="v7-pill v7-cur" data-menu-rank onClick={() => { uiSnd('ok'); setMenuWin('rank'); }}>ランキング</button>
                <button className="v7-pill v7-cur" data-menu-help onClick={() => { uiSnd('ok'); setScreen('tutorial'); }}>あそびかた</button>
              </div>
              {/* 名前未入力のままゲームを終えた場合、ここから登録できる */}
              {GAS_ENDPOINT_URL !== '' && pendingNetEntry && (netSubmitState === 'pending' || netSubmitState === 'error') && (
                <div className="rounded-xl p-3 mt-3" style={{ background: "#FBF3E8", border: "1px solid var(--v7-line)" }}>
                  <div className="text-xs font-bold mb-2 text-center" style={{ color: COLORS.ink }}>
                    {netSubmitState === 'error'
                      ? `⚠️ ${netSubmitMsg || '送信に失敗しました。もう一度試してね'}`
                      : `🌏 さっきの ${pendingNetEntry.score}点 が未登録です。なまえを入れて登録しよう！`}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={submitPendingScore}
                      disabled={!playerName.trim() || !nameCheck.ok}
                      className="flex-1 rounded-xl px-4 py-2 text-sm font-black shadow active:scale-95 transition-transform"
                      style={{ background: playerName.trim() && nameCheck.ok ? COLORS.sky : `${COLORS.sky}55`, color: '#fff', fontFamily: "'Zen Maru Gothic', sans-serif" }}
                    >
                      {playerName.trim() ? (netSubmitState === 'error' ? '再送信する' : 'この記録を登録する') : '上のなまえ欄を入力してね'}
                    </button>
                    <button
                      onClick={() => { setNetSubmitState('none'); setPendingNetEntry(null); }}
                      className="rounded-xl px-3 py-2 text-xs font-bold shrink-0"
                      style={{ background: COLORS.paper, color: COLORS.inkSoft }}
                    >
                      やめる
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>
          <div className="v7-col">
            <div className="v7-foot">
              <ConnCheck v7 />
              <button className="v7-pill v7-cur" data-snd="none" onClick={() => { const m = !uiMuted; setUiMute(m); setUiMuted(m); if (!m) setTimeout(() => uiSnd('ok'), 30); }} aria-label={uiMuted ? 'メニューの音：オフ' : 'メニューの音：オン'}><V7Icon name={uiMuted ? 'mute' : 'snd'} />{uiMuted ? 'メニュー音オフ' : 'メニュー音オン'}</button>
            </div>
          </div>
          <div className="v7-credit">© 2026 FACTOR × FACTOR | Created by Syusuke F.</div>
        </div>
        {menuWin === 'rank' && <V7Modal title="ランキング" wide onClose={() => setMenuWin(null)}>
          <div className="v7-tabs">
            {GAS_ENDPOINT_URL !== '' && <button className="v7-cur" aria-pressed={rankTab === 'best'} onClick={() => setRankTab('best')}>みんなのベスト</button>}
            {GAS_ENDPOINT_URL !== '' && <button className="v7-cur" aria-pressed={rankTab === 'total'} onClick={() => setRankTab('total')}>みんなの総得点</button>}
            <button className="v7-cur" aria-pressed={rankTab === 'local'} onClick={() => setRankTab('local')}>この端末 TOP3</button>
          </div>
          {rankTab === 'best' && (<>
          {GAS_ENDPOINT_URL !== '' && (
            <div className="mb-1">
              <div className="flex items-center justify-center gap-2 mb-2">
                <div className="text-xs font-bold text-center" style={{ color: COLORS.inkSoft }}>
                  🌎 みんなのランキング <br className="fxf-title-br" />（全期間）
                </div>
                <button onClick={loadNetRanking} className="text-[10px] font-bold rounded-full px-2 py-0.5" style={{ background: COLORS.paperDark, color: COLORS.inkSoft }}>↻ 更新</button>
              </div>
              {netStatus === 'loading' && (
                <div className="text-xs text-center py-2" style={{ color: COLORS.inkSoft }}>読み込み中…</div>
              )}
              {netStatus === 'error' && (
                <div className="text-xs text-center py-2" style={{ color: COLORS.coral }}>
                  読み込みに失敗しました。通信環境を確認して「↻ 更新」を押してね。
                  {netError && <div className="text-[10px] mt-1 font-mono" style={{ color: COLORS.inkSoft, wordBreak: 'break-all' }}>({netError})</div>}
                </div>
              )}
              {netStatus === 'ok' && NET_RANKING_DIFF_ORDER.every(k => (netRanking[k] || []).length === 0) && (
                <div className="text-xs text-center py-2" style={{ color: COLORS.inkSoft }}>まだ記録がありません。全国1位を目指そう！</div>
              )}
              {netStatus === 'ok' && !NET_RANKING_DIFF_ORDER.every(k => (netRanking[k] || []).length === 0) && (
                /* スマホ縦: 1列(上からハード→ノーマル→イージー)
                   タブレット・PC・大きめスマホの横画面(768px以上): 3列(左からイージー→ノーマル→ハード)
                   DOM順はハード→ノーマル→イージーのまま、横並び時だけorderで並べ替える */
                <div className="fxf-net-grid">
                  {NET_RANKING_DIFF_ORDER.map(diffKey => {
                    const rows = withRanks((netRanking[diffKey] || []).slice(0, 20));
                    if (rows.length === 0) return null;
                    const diffCfg = DIFFICULTY_CONFIG[diffKey];
                    return (
                      <div key={diffKey} className={"fxf-net-col fxf-net-col-" + diffKey}>
                        <div className="text-[11px] font-black rounded-full px-3 py-1 mb-1 text-center" style={{ background: diffCfg.color, color: '#fff', fontFamily: "'Zen Maru Gothic', sans-serif" }}>
                          {diffCfg.label} TOP20
                        </div>
                        <div className="flex flex-col gap-1">
                          {rows.map((r, i) => (
                            <div key={i} className="flex items-center gap-1.5 text-sm rounded-lg px-1.5 py-1.5" style={{ background: r.rank === 1 ? `${COLORS.amber}26` : 'transparent' }}>
                              {r.rank <= 3 ? (
                                <span className="text-lg leading-none w-6 text-center shrink-0">{MEDALS[r.rank - 1]}</span>
                              ) : (
                                <span className="font-mono font-black w-6 text-right shrink-0" style={{ color: COLORS.inkSoft }}>{r.rank}.</span>
                              )}
                              <span className="fxf-name" style={{ color: COLORS.ink, fontFamily: "'Zen Maru Gothic', sans-serif" }}>{r.name}</span>
                              <span className="font-mono font-black shrink-0" style={{ color: COLORS.leafDeep }}>{r.score}点</span>
                              <span className="text-xs font-bold shrink-0" style={{ color: COLORS.inkSoft }}>{r.caught}組</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          </>)}
          {rankTab === 'total' && (<>
          {/* みんなの総得点ランキング: GASの全プレイ履歴をプレイヤー名×難易度で集計したもの。
              ローカルストレージは使わず、常にGASの最新データから計算し直す。 */}
          {GAS_ENDPOINT_URL !== '' && (
            <div className="mb-1">
              <div className="flex items-center justify-center gap-2 mb-2">
                <div className="text-xs font-bold text-center" style={{ color: COLORS.inkSoft }}>🏅 みんなの総得点ランキング</div>
                <button onClick={loadNetRanking} className="text-[10px] font-bold rounded-full px-2 py-0.5" style={{ background: COLORS.paperDark, color: COLORS.inkSoft }}>↻ 更新</button>
              </div>
              <div className="text-[10px] text-center mb-2" style={{ color: COLORS.inkSoft }}>これまでの全プレイの合計点数ランキング(プレイ回数・平均点つき)</div>
              {netStatus === 'loading' && (
                <div className="text-xs text-center py-2" style={{ color: COLORS.inkSoft }}>読み込み中…</div>
              )}
              {netStatus === 'error' && (
                <div className="text-xs text-center py-2" style={{ color: COLORS.coral }}>
                  読み込みに失敗しました。通信環境を確認して「↻ 更新」を押してね。
                  {netError && <div className="text-[10px] mt-1 font-mono" style={{ color: COLORS.inkSoft, wordBreak: 'break-all' }}>({netError})</div>}
                </div>
              )}
              {netStatus === 'ok' && NET_RANKING_DIFF_ORDER.every(k => (totalRanking[k] || []).length === 0) && (
                <div className="text-xs text-center py-2" style={{ color: COLORS.inkSoft }}>まだ記録がありません。プレイして最初の1位を目指そう！</div>
              )}
              {netStatus === 'ok' && !NET_RANKING_DIFF_ORDER.every(k => (totalRanking[k] || []).length === 0) && (
                /* スマホ縦: 1列(上からハード→ノーマル→イージー)
                   タブレット・PC・横画面(768px以上): 3列(左からイージー→ノーマル→ハード)
                   既存の「みんなのランキング」と全く同じ並び替えの仕組み(fxf-net-grid)を再利用している */
                <div className="fxf-net-grid">
                  {NET_RANKING_DIFF_ORDER.map(diffKey => {
                    const rows = withRanks(
                      (totalRanking[diffKey] || []).slice(0, 20).map(r => ({ ...r, score: r.totalScore, caught: r.totalCaught }))
                    );
                    if (rows.length === 0) return null;
                    const diffCfg = DIFFICULTY_CONFIG[diffKey];
                    return (
                      <div key={diffKey} className={"fxf-net-col fxf-net-col-" + diffKey}>
                        <div className="text-[11px] font-black rounded-full px-3 py-1 mb-1 text-center" style={{ background: diffCfg.color, color: '#fff', fontFamily: "'Zen Maru Gothic', sans-serif" }}>
                          {diffCfg.label} 総合TOP20
                        </div>
                        <div className="flex flex-col gap-1">
                          {rows.map((r, i) => (
                            <div key={i} className="flex flex-col gap-0.5 text-sm rounded-lg px-1.5 py-1.5" style={{ background: r.rank === 1 ? `${COLORS.amber}26` : 'transparent' }}>
                              <div className="flex items-center gap-1.5">
                                {r.rank <= 3 ? (
                                  <span className="text-lg leading-none w-6 text-center shrink-0">{MEDALS[r.rank - 1]}</span>
                                ) : (
                                  <span className="font-mono font-black w-6 text-right shrink-0" style={{ color: COLORS.inkSoft }}>{r.rank}.</span>
                                )}
                                <span className="fxf-name" style={{ color: COLORS.ink, fontFamily: "'Zen Maru Gothic', sans-serif" }}>{r.name}</span>
                                <span className="font-mono font-black shrink-0" style={{ color: COLORS.leafDeep }}>{r.totalScore}点</span>
                              </div>
                              <div className="pl-7 text-[10px] font-bold" style={{ color: COLORS.inkSoft }}>
                                {r.playCount}回プレイ・平均{r.avgScore}点・計{r.totalCaught}組
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          </>)}
          {rankTab === 'local' && (<>
          <div className="mb-1">
            <div className="text-xs font-bold mb-2 text-center" style={{ color: COLORS.inkSoft }}>🏆 ランキング TOP3</div>
            {!STORAGE_AVAILABLE && (
              <div className="text-[10px] text-center mb-1 rounded-lg px-2 py-1" style={{ background: `${COLORS.coral}22`, color: COLORS.coral, fontWeight: 700 }}>
                ⚠️ この環境ではランキングを保存できません（ブラウザの設定でサイトデータの保存がブロックされています）
              </div>
            )}
            {ranking.length === 0 ? (
              <div className="text-xs text-center py-2" style={{ color: COLORS.inkSoft }}>まだ記録がありません。最初の1位を目指そう！</div>
            ) : (
              <div className="flex flex-col gap-1">
                {withRanks(ranking).map((r, i) => {
                  const diffCfg = DIFFICULTY_CONFIG[r.difficulty] || DIFFICULTY_CONFIG.normal;
                  return (
                    <div key={i} className="flex items-center gap-2 text-sm rounded-lg px-2 py-1.5" style={{ background: r.rank === 1 ? `${COLORS.amber}26` : 'transparent' }}>
                      <span className="text-lg leading-none">{MEDALS[r.rank - 1]}</span>
                      <span className="text-[9px] font-black rounded-full w-5 h-5 flex items-center justify-center shrink-0" style={{ background: diffCfg.color, color: '#fff' }} title={diffCfg.label}>
                        {diffCfg.label[0]}
                      </span>
                      <span className="fxf-name" style={{ color: COLORS.ink, fontFamily: "'Zen Maru Gothic', sans-serif" }}>{r.name}</span>
                      <span className="font-mono font-black" style={{ color: COLORS.leafDeep }}>{r.score}点</span>
                      <span className="text-xs font-bold" style={{ color: COLORS.inkSoft }}>{r.caught}組</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          </>)}
        </V7Modal>}
        {menuWin === 'lv' && <V7Modal title="レベル表" onClose={() => setMenuWin(null)}>
          <div className="mb-1">
            <p className="text-xs font-bold mb-3" style={{ color: COLORS.inkSoft }}>正解するごとに、だんだん難しくなるよ！</p>
            <div className="flex flex-col gap-2">
              {LEVEL_IDS.map(lv => {
                const info = LEVEL_INFO[lv];
                return (
                  <div key={lv} className="flex items-center gap-2 text-xs">
                    <span className="w-14 shrink-0 font-black rounded-full text-center py-0.5" style={{ background: info.color, color: COLORS.paper }}>Lv.{lv}</span>
                    <span className="font-bold" style={{ color: COLORS.ink }}>{info.name}</span>
                    <span className="ml-auto" style={{ color: COLORS.inkSoft, fontSize: '0.85rem' }}><MathTextLegacy text={info.example} /></span>
                  </div>
                );
              })}
            </div>
          </div>

        </V7Modal>}
      </div>
    );
  }

  /* ============================================================
     画面: チュートリアル
     ============================================================ */
  if (screen === 'tutorial') {
    // help.css は .next-home 配下の見た目なので、色・文字のトークンを持つ .next-home で包む（ホーム画面は無いが、同じ名前の枠だけ使う）
    return <div className="next-home" style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', font: '500 14px/1.6 var(--body)', padding: '12px 16px' }}><window.FxsUI.Help tiers={JUDGE_TIERS} difficulties={DIFFICULTY_CONFIG} missPenalty={DIFFICULTY_MISS_PENALTY} timeoutExtra={DIFFICULTY_TIMEOUT_EXTRA} questionMs={QUESTION_TIMEOUT_MS} visual={TIMING_VISUAL} onClose={() => setScreen('menu')} onPlay={() => setScreen('menu')} /></div>;
  }

  /* ============================================================
     画面: ゲームオーバー（結果）— ver.7：紺のウィンドウ
     ============================================================ */
  if (screen === 'gameover') {
    const isRecord = score >= best && score > 0;
    const diffCfg = DIFFICULTY_CONFIG[difficulty];
    const NR = window.FxsUI;
    const soloModel = NR && NR.SoloSummary && NR.SoloResultModel ? (() => { try { return NR.SoloResultModel.build({ label: diffCfg.label, clearCount: diffCfg.clearCount, cleared, score, caught, elapsedSeconds, levelText: `Lv.${unlockedLevel} ${LEVEL_INFO[unlockedLevel].name}`, unlockedLevel, clearTimeBonus: cleared ? clearTimeBonus : null, isRecord, rankedIn, snapshot: runSummary }); } catch (e) { return null; } })() : null;
    const expBlock = soloExp && (<div className="mb-3 text-left rounded-xl p-3" style={{ background: '#fff' }}><ExpGain before={soloExp.before} after={soloExp.after} label="プレイの経験値（この端末に保存）" /></div>);
    const netBlock = (<>
          {/* ネットランキング送信エリア: 名前未入力で終了した場合はここで入力してから送信 */}
          {GAS_ENDPOINT_URL !== '' && netSubmitState !== 'none' && (
            <div className="rs-net" data-net={netSubmitState}>
              {(netSubmitState === 'pending' || netSubmitState === 'error') && (
                <div>
                  <div className="rs-net-msg">
                    {netSubmitState === 'error'
                      ? `⚠️ ${netSubmitMsg || '送信に失敗しました。もう一度試してね'}`
                      : 'なまえを入れて、みんなのランキングに登録しよう！'}
                  </div>
                  {playerName.trim() && !validateName(playerName).ok && <div className="rs-net-msg" role="alert">{validateName(playerName).reason}</div>}
                  <div className="rs-net-row">
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value.slice(0, 10))}
                      placeholder="なまえ (10文字まで)"
                      maxLength={10}
                      className="rs-input v7-input"
                    />
                    <button
                      type="button"
                      onClick={submitPendingScore}
                      disabled={!playerName.trim() || !validateName(playerName).ok}
                      className="rs-btn rs-primary"
                    >
                      {netSubmitState === 'error' ? '再送信' : '送信'}
                    </button>
                  </div>
                  {netSubmitState === 'pending' && (
                    <button type="button" onClick={() => { setNetSubmitState('none'); setPendingNetEntry(null); }} className="rs-btn rs-quiet">
                      送信しないでスキップ
                    </button>
                  )}
                </div>
              )}
              {netSubmitState === 'sending' && <div className="rs-net-msg" role="status">みんなのランキングに送信中…</div>}
              {netSubmitState === 'sent' && <div className="rs-net-msg rs-net-ok" role="status">✅ みんなのランキングに登録しました！</div>}
              {netSubmitState === 'closed' && <div className="rs-net-msg" role="status" data-ranking-closed>{netSubmitMsg || 'いま、ランキングへの登録はお休み中です'}</div>}
            </div>
          )}
        </>);
    const actionBlock = (
          <div className="flex flex-col gap-2">
            <button onClick={() => { uiSnd('ok'); startGame(difficulty); }} className="v7-go">もう一度あそぶ（{diffCfg.label}）</button>
            <button onClick={() => { uiSnd('back'); setScreen('menu'); }} className="v7-btn-w">タイトルにもどる</button>
          </div>
        );
    return (
      <div className="v7-battle min-h-screen w-full flex flex-col items-center justify-center py-6 px-4" style={{ background: skinBg(V7_NIGHT), fontFamily: "'Zen Kaku Gothic New', sans-serif", ...(soloModel ? { justifyContent: 'flex-start', paddingTop: 'max(6.5rem, calc(env(safe-area-inset-top) + 6rem))' } : {}) }}> {/* 新リザルトは上部にLEVEL UP帯の通り道を空ける */}
        <FontImport />
        {soloModel ? (<>
          <div className="w-full" style={{ maxWidth: 'min(1120px, 100%)' }}>
            {NR.ResultActions ? (
              <NR.ResultShell kind="S" outcome={soloModel.outcome} busy={netSubmitState === 'sending'}>
                <NR.SoloSummary model={soloModel} growth={expBlock || null} CountUp={CountUp} />
                {netBlock}
                <NR.ResultActions busy={netSubmitState === 'sending'}>
                  <NR.ResultButton tone="primary" onClick={() => { uiSnd('ok'); startGame(difficulty); }}>もう一度あそぶ（{diffCfg.label}）</NR.ResultButton>
                  <NR.ResultButton onClick={() => { uiSnd('back'); setScreen('menu'); }}>タイトルにもどる</NR.ResultButton>
                </NR.ResultActions>
              </NR.ResultShell>
            ) : (<>
              <NR.SoloSummary model={soloModel} growth={expBlock || null} CountUp={CountUp} />
              <div className="nbr-act v7-result v7-open" style={{ marginTop: 12 }}>
                {netBlock}
                {actionBlock}
              </div>
            </>)}
          </div>
        </>) : (
        <div className="v7-wnd v7-result v7-open">
          <div style={{ fontFamily: 'var(--v7-f-fx)', fontSize: 30, letterSpacing: '.06em', color: cleared ? 'var(--v7-gold)' : '#FF8A75', textShadow: '0 3px 0 rgba(0,0,0,.35)' }}>{cleared ? 'CLEAR!' : 'GAME OVER'}</div>
          <div className="text-xs font-bold mb-1" style={{ color: '#AAB6E0', fontFamily: 'var(--v7-f-ui)' }}>{cleared ? `${diffCfg.clearCount}問達成！` : '体力切れ…'}</div>
          <div className="big">{score}</div>
          {cleared && <div className="text-xs font-bold mb-2" style={{ color: clearTimeBonus >= 0 ? '#8BE38F' : '#FF8A75' }}>（タイムボーナス {clearTimeBonus >= 0 ? '+' : ''}{clearTimeBonus}）</div>}
          {(isRecord || rankedIn) && <div className="flex justify-center gap-2 mb-2 flex-wrap">
            {isRecord && <span className="v7-chip" style={{ background: '#2D6A4F' }}>自己ベスト更新！</span>}
            {rankedIn && <span className="v7-chip" style={{ background: 'var(--v7-accent)' }}>ランキング入り！</span>}
          </div>}
          <div className="text-left mb-3">
            <div className="row"><span>プレイ時間</span><span>{Math.floor(Math.round(elapsedSeconds) / 60)}分{Math.round(elapsedSeconds) % 60}秒</span></div>
            <div className="row"><span>捕獲した因数ペア</span><span>{caught}組</span></div>
            <div className="row"><span>難易度</span><span>{diffCfg.label}</span></div>
            <div className="row"><span>到達レベル</span><span>Lv.{unlockedLevel} {LEVEL_INFO[unlockedLevel].name}</span></div>
          </div>
          {expBlock}
          {netBlock}
          {actionBlock}
        </div>)}

        {/* エンディングメッセージ: 余韻を感じさせる、控えめで半透明なクレジット表示 */}
        <div className="max-w-sm w-full text-center" style={{ marginTop: '1.25rem', marginBottom: '0.5rem' }}>
          <div className="font-light" style={{ opacity: 0.7, fontSize: '12px', color: '#FFFFFF', letterSpacing: '0.04em', lineHeight: 1.8 }}>
            Thank you for playing.<br />
            Calculation complete.<br />
            You did an amazing job.
          </div>
          <div className="font-light" style={{ opacity: 0.45, fontSize: '10px', color: '#FFFFFF', letterSpacing: '0.08em', marginTop: '0.5rem' }}>
            Created by Syusuke F.
          </div>
        </div>
      </div>
    );
  }

  /* ============================================================
     画面: カウントダウン (難易度選択後 → プレイ開始まで)
     ============================================================ */
  if (screen === 'countdown') {
    const diffCfg = DIFFICULTY_CONFIG[difficulty];
    const isGo = countdown <= 0;
    return (
      <div
        className="game-lock v7-battle w-full flex flex-col items-center justify-center px-4"
        style={{ height: '100dvh', maxHeight: '100dvh', overflow: 'hidden', background: skinBg(V7_NIGHT), fontFamily: "'Zen Kaku Gothic New', sans-serif" }}
      >
        <FontImport />
        <style>{`
          @keyframes fxfCountPop {
            0%   { transform: scale(0.4); opacity: 0; }
            35%  { transform: scale(1.15); opacity: 1; }
            60%  { transform: scale(1); opacity: 1; }
            100% { transform: scale(1); opacity: 1; }
          }
          .fxf-count { animation: fxfCountPop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
        `}</style>
        <div className="v7-wnd px-5 py-2 mb-8 v7-open" style={{ fontFamily: 'var(--v7-f-ui)', fontWeight: 900 }}>
          <span className="v7-chip mr-2" style={{ background: diffCfg.color }}>{diffCfg.label}</span>ソロ・{diffCfg.clearCount}問
        </div>
        {/* keyを変えることで数字が変わるたびにアニメーションを再生する */}
        <div
          key={countdown}
          className="fxf-count leading-none text-center"
          style={{
            color: isGo ? 'var(--v7-gold)' : '#fff',
            fontFamily: 'var(--v7-f-fx)',
            fontSize: isGo ? 'clamp(4rem, 22vw, 9rem)' : 'clamp(5rem, 30vw, 12rem)',
            WebkitTextStroke: '3px #0B1430',
            textShadow: '0 6px 0 rgba(0,0,0,0.35), 0 0 30px rgba(255,201,77,0.25)',
          }}
        >
          {isGo ? 'GO!' : countdown}
        </div>
        <div className="text-sm font-bold mt-10 text-center" style={{ color: '#AAB6E0', fontFamily: 'var(--v7-f-ui)' }}>
          式に合う2枚の因数を くっつけよう！
        </div>
      </div>
    );
  }

  /* ============================================================
     画面: プレイ中 — ver.7：紺のFF風ウィンドウ。
     スマホ縦＝上に状況、下に問題とタイル。タブレット横＝左に状況（演出の欄つき）、右に大きな問題とタイル。
     判定の文字・カットインは問題とタイルにかぶらない場所に出す。
     ============================================================ */
  const diffCfgP = DIFFICULTY_CONFIG[difficulty];
  const lvInfo = LEVEL_INFO[questionLevel];
  const judgeEl = cls => <TimingJudgment judge={judgePopup} className={cls} />;
  const hpColor = life <= 10 ? 'linear-gradient(90deg,#E53935,#FF8A65)' : life <= 30 ? 'linear-gradient(90deg,#F2A516,#FFD54A)' : 'linear-gradient(90deg,#3FBF73,#8BE38F)';
  return (
    <div
      className="game-lock v7-battle compat-play fx-scroll w-full flex flex-col items-center px-3"
      style={{
        height: '100dvh',
        maxHeight: '100dvh',
        overflow: 'hidden',
        paddingTop: 'max(0.6rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        background: skinBg(V7_NIGHT),
        fontFamily: "'Zen Kaku Gothic New', sans-serif",
        touchAction: 'none',
        overscrollBehavior: 'none',
        position: 'relative',
      }}
    >
      <FontImport />
      <ComboAura combo={combo} />
      <PinchVignette on={life > 0 && life <= 30} muted={muted} rate={life <= 10 ? 600 : 850} />

      {/* タイムアップ5秒前の警告演出: 画面全体が赤く点滅する */}
      {timeWarning && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: '#FF1E1E', animation: 'fxfTimeWarningFlash 500ms ease-in-out infinite', zIndex: 40 }}
        />
      )}

      <div className="v7-play">
        {/* ---- 状況（スマホ＝上 / タブレット＝左の欄） ---- */}
        <div className="v7-zone">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button onClick={() => { uiSnd('back'); finishGame(score, caught, 'menu'); }} className="v7-bar-btn">✕ やめる</button>
            <span className="v7-chip" style={{ background: diffCfgP.color }}>ソロ・{diffCfgP.label}</span>
            <span className="v7-chip" style={{ background: lvInfo.color }}>Lv.{questionLevel} {lvInfo.name}</span>
            {ghost && (() => { const gc = (ghost.splits || []).filter(x => x <= elapsedSeconds * 1000).length; const d = caught - gc; return <span className="v7-chip" title="自分の過去ベストのゴースト" style={{ background: d >= 0 ? '#2D6A4F' : '#9B2C2C' }}>👻ベスト{gc}問 {d >= 0 ? `+${d}` : d}</span>; })()}
            <button onClick={() => setMuted(m => !m)} className="v7-bar-btn ml-auto" aria-label={muted ? '音を出す' : '音を消す'}>{muted ? '🔇' : '🔊'}</button>
          </div>

          {/* メッセージ（レベルアップ・コンボなど）: いつも同じ高さを確保してレイアウトがずれないようにする */}
          <div className="v7-msg">
            {topMessage && (
              <div className="v7-wnd" style={{ color: topMessage.kind === 'levelup' ? 'var(--v7-gold)' : topMessage.kind === 'combo' ? '#7FD8FF' : '#F1F4FF' }}>
                {topMessage.text}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="v7-wnd v7-st"><small>SCORE</small><b>{score}</b></div>
            <div className="v7-wnd v7-st"><small>TIME</small><b>{mm}:{ss}</b></div>
            <div className="v7-wnd v7-st"><small>COMBO</small><b style={{ color: combo > 0 ? 'var(--v7-gold)' : undefined }}>x{multiplier.toFixed(1)}</b></div>
          </div>

          {/* ライフ(体力)ゲージ: 100%が満タン。0%でゲームオーバー */}
          <div className="relative">
            <div className="v7-hpb" style={{ boxShadow: life <= 10 ? '0 0 10px rgba(255,77,77,0.7)' : 'none' }}>
              <i style={{ width: `${Math.max(0, Math.min(100, life))}%`, background: hpColor }} />
              <em>HP {life.toFixed(1)}%</em>
            </div>
            {lastLifeChange !== null && (
              <div
                className="absolute -top-2 right-1 text-xs font-black animate-pulse rounded-md px-1"
                style={{ color: '#fff', background: lastLifeChange.amount >= 0 ? '#2D6A4F' : '#b3402c', fontFamily: 'var(--v7-f-fx)' }}
              >
                {lastLifeChange.amount >= 0 ? '+' : ''}{lastLifeChange.amount}%
              </div>
            )}
          </div>

          {/* タブレット横：判定の文字とカットインはこの欄に出す */}
          <div className="v7-fxbox" data-fxband="1">
            {combo >= 2 && <div className="v7-fxcombo" key={combo} style={{ animation: 'fxEnter 260ms ease both' }}><b>{combo}</b><small>COMBO</small></div>}
            {judgeEl('v7-judge-tb')}<ComboDisplay combo={combo} />
          </div>
        </div>

        {/* ---- 問題とタイル ---- */}
        <div className="v7-main">
          <div className="relative" style={{ flexShrink: 0 }}>
            {/* スマホ：判定の文字は問題のすぐ上（問題・タイルにはかぶらない） */}
            {judgeEl('v7-judge-ph')}
            <div data-fxtarget="1" className={`v7-target${isReverseStage ? ' rev' : ''}`} style={{ transition: 'background 300ms, border-color 300ms, box-shadow 300ms' }}>
              {/* テンポ・ゲージ: 出題から20秒かけて減る。key=caughtで問題が変わるたびリセットされる */}
              <div className="absolute top-0 left-0 w-full" style={{ height: '5px', background: 'rgba(0,0,0,0.12)', zIndex: 6 }}>
                <div key={caught} className="h-full" style={{ width: '100%', background: '#FFD54A', animation: 'fxfJudgeGauge 20000ms linear forwards' }} />
              </div>
              {reverseFlash && <div className="absolute inset-0 pointer-events-none" style={{ background: '#fff', animation: 'fxfReverseFlash 550ms ease-out forwards', zIndex: 5 }} />}
              {isReverseStage ? (
                <div className="text-[11px] font-black mb-1 tracking-wide animate-pulse" style={{ color: '#ffb3b3', fontFamily: 'var(--v7-f-ui)' }}>⚡ REVERSE BONUS! ⚡ 赤いときは「展開」して当てよう！</div>
              ) : (
                <div className="text-[11px] font-bold mb-1 tracking-wide" style={{ color: '#6F7785', fontFamily: 'var(--v7-f-ui)' }}>この式を因数分解しよう</div>
              )}
              <div className="font-black v7-poly" style={{ color: isReverseStage ? '#fff' : '#1D2633', fontFamily: "'Zen Maru Gothic', sans-serif" }}><MathText text={targetText} /></div>
              <div className="absolute bottom-1.5 right-3 text-[11px] font-bold tracking-wide" style={{ color: isReverseStage ? '#ffb3b3' : '#6F7785', fontFamily: 'var(--v7-f-ui)' }}>問{caught + 1}/{diffCfgP.clearCount}</div>
              {lastGain !== null && <div className="absolute top-2 right-3 text-sm font-black animate-pulse" style={{ color: isReverseStage ? '#ffe680' : '#2D6A4F', fontFamily: 'var(--v7-f-fx)' }}>+{lastGain}</div>}
            </div>
          </div>

          {isReverseStage ? (
            /* 逆引き展開ボーナス: 4択タップ形式 */
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5" style={{ flex: '1 1 auto', minHeight: 0, alignContent: 'start' }}>
              {reverseChoices.map(choice => {
                const state = reverseChoiceState[choice.id]; // 'correct' | 'wrong' | undefined
                return (
                  <button
                    key={choice.id}
                    onClick={() => attemptReverseAnswer(choice.id)}
                    disabled={resolving}
                    className="rounded-2xl px-3 py-4 font-black active:scale-95 transition-transform"
                    style={{
                      background: state === 'correct' ? '#2D6A4F' : state === 'wrong' ? '#8a1f1f' : '#fff5f5',
                      color: state === 'correct' || state === 'wrong' ? '#fff' : '#3a0d0d',
                      border: '2px solid #ff8a8a',
                      boxShadow: '0 4px 0 #0A1230',
                      fontFamily: "'Zen Maru Gothic', sans-serif",
                      fontSize: 'clamp(1rem, 4vh, 1.6rem)',
                    }}
                  >
                    <MathText text={choice.text} />
                  </button>
                );
              })}
            </div>
          ) : (
          /* 盤面: 残りの高さいっぱいまで可変に広がる (画面の高さが低くても必ず収まる) */
          <div className="w-full flex" style={{ flex: '1 1 auto', minHeight: 0 }}>
            <div
              ref={gridRef}
              className="relative grid grid-cols-3 gap-2 sm:gap-3 md:gap-4 w-full"
              style={{ touchAction: 'none', gridTemplateRows: `repeat(${Math.max(1, Math.ceil(board.length / 3))}, 1fr)`, height: '100%' }}
            >
              <svg className="absolute inset-0 pointer-events-none" style={{ width: '100%', height: '100%', overflow: 'visible', zIndex: 10 }}>
                {dragging && selectedId && (() => {
                  const c = getCenter(selectedId);
                  return (
                    <>
                      <line x1={c.x} y1={c.y} x2={dragPos.x} y2={dragPos.y} stroke="#FFC94D" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 8" />
                      <circle cx={dragPos.x} cy={dragPos.y} r="16" fill="none" stroke="#FFC94D" strokeWidth="3" />
                      <circle cx={c.x} cy={c.y} r="6" fill="#FFC94D" />
                    </>
                  );
                })()}
              </svg>

              {board.map(tile => {
                const isSelected = selectedId === tile.id;
                const flash = flashMap[tile.id];
                const sk = tileSkin(true);
                let bg = sk.bg;
                let borderColor = sk.bc, tc = sk.color, shadow = sk.glow || '0 4px 0 #0A1230';
                if (flash === 'correct') { bg = '#7FD8FF'; borderColor = '#fff'; tc = '#14204A'; }
                if (flash === 'wrong') { bg = '#FF8A75'; borderColor = '#fff'; tc = '#14204A'; }
                // Ver.6.22: いま離すと成立するタイルを光らせて予告する（Ver.6.41: 光り方は ui-next/battle-ui.css の [data-drop-target]）
                const isDrop = dragging && !flash && !isSelected && dropId === tile.id;
                const fontSize = tile.factor.type === 'const'
                  ? 'clamp(1.4rem, 7.6vmin, 3.2rem)'
                  : tile.factor.type === 'quadratic'
                  ? 'clamp(0.8rem, 3.9vmin, 1.6rem)'
                  : 'clamp(1.05rem, 5.4vmin, 2.3rem)';
                return (
                  <div
                    key={tile.id}
                    data-tile-id={tile.id}
                    data-drop-target={isDrop ? '' : undefined}
                    data-flash={flash || undefined}
                    ref={el => { tileRefs.current[tile.id] = el; }}
                    onPointerDown={(e) => onTilePointerDown(e, tile.id)}
                    className="rounded-xl flex items-center justify-center font-bold select-none cursor-pointer"
                    style={{
                      background: bg,
                      border: `2px solid ${borderColor}`,
                      color: tc,
                      boxShadow: shadow,
                      transition: 'background 150ms ease',
                      fontSize,
                      fontFamily: "'Zen Maru Gothic', sans-serif",
                      touchAction: 'none',
                    }}
                  >
                    <MathText text={formatFactorTile(tile.factor)} />
                  </div>
                );
              })}
            </div>
          </div>
          )}

          <p className="v7-hint" style={{ flexShrink: 0 }}>
            {isReverseStage ? '正しく展開した式をタップしよう' : 'タイルをドラッグしてもう一枚とつなげよう'}
          </p>
        </div>
      </div>
    </div>
  );
}

const FXBUS = { list: [], subs: new Set(), id: 0 };

function fxAdd(item, ms) {
  item.id = ++FXBUS.id;
  FXBUS.list = [...FXBUS.list, item].slice(-80);
  FXBUS.subs.forEach(f => f());
  setTimeout(() => { FXBUS.list = FXBUS.list.filter(x => x !== item); FXBUS.subs.forEach(f => f()); }, ms);
}

const rectC = el => { if (!el || !el.getBoundingClientRect) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top }; };

const qs = sel => document.querySelector(sel);

const Device = {
  reduceMotion() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } },
  isIOS() { try { return /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch (e) { return false; } },
  isStandalone() { try { return !!(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)); } catch (e) { return false; } },
  isPortrait() { try { return window.innerHeight > window.innerWidth; } catch (e) { return true; } },
};

const FX_REDUCE = Device.reduceMotion();

const FX = {
  burst(x, y, o = {}) {
    if (x == null) return;
    const n = FX_REDUCE ? 4 : (o.n || 14), colors = o.colors || [o.color || '#FFD54A', '#ffffff'];
    const parts = Array.from({ length: n }, (_, i) => { const a = Math.PI * 2 * i / n + Math.random() * 0.5, d = (o.r || 70) * (0.5 + Math.random() * 0.8); return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, s: (o.size || 9) * (0.6 + Math.random() * 0.8), c: colors[i % colors.length] }; });
    fxAdd({ t: 'burst', x, y, parts }, 720);
  },
  ring(x, y, color = '#6BD4E8') { if (x != null) fxAdd({ t: 'ring', x, y, color }, 600); },
  text(x, y, label, color = '#fff', size = 22) { if (x != null) fxAdd({ t: 'text', x, y, label, color, size }, 1000); },
  fly(a, b, o = {}) {
    if (!a || !b) { if (o.onEnd) o.onEnd(); return; }
    const dur = FX_REDUCE ? 150 : (o.dur || 520);
    fxAdd({ t: 'fly', a, b, color: o.color || '#e63946', label: o.label || '', big: o.big, dur }, dur + 60);
    if (o.onEnd) setTimeout(o.onEnd, dur);
  },
  shards(rc, color = '#9aa') {
    if (!rc) return;
    const parts = Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) * rc.w / 3, y: Math.floor(i / 3) * rc.h / 3, w: rc.w / 3, h: rc.h / 3, dx: (Math.random() - 0.5) * 220, dy: 80 + Math.random() * 220, r: (Math.random() - 0.5) * 540 }));
    fxAdd({ t: 'shards', rc, color, parts }, 900);
  },
  confetti(n = 70) {
    if (FX_REDUCE) n = 12;
    const cs = ['#FFD54A', '#FF6B6B', '#4ECDC4', '#7B61FF', '#43C97B', '#FF9F1C', '#ffffff'];
    const parts = Array.from({ length: n }, (_, i) => ({ x: Math.random() * 100, dx: (Math.random() - 0.5) * 200, r: (Math.random() - 0.5) * 1440, c: cs[i % cs.length], d: 1.6 + Math.random() * 1.8, delay: Math.random() * 0.6, w: 6 + Math.random() * 6 }));
    fxAdd({ t: 'confetti', parts }, 4200);
  },
  flash(color = '#fff', o = 0.55, ms = 220) { fxAdd({ t: 'flash', color, o, ms }, ms + 30); },
  band(label, o = {}) { fxAdd({ t: 'band', label, sub: o.sub || '', color: o.color || '#ff7b00', ms: o.ms || 1700, center: FXBUS.center > 0 }, (o.ms || 1700) + 50); },
  shake(el, strong) {
    if (!el || !el.animate || FX_REDUCE) return;
    const k = strong ? 9 : 5;
    try { el.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${-k}px,${k / 2}px)` }, { transform: `translate(${k}px,${-k / 2}px)` }, { transform: `translate(${-k / 2}px,${-k / 2}px)` }, { transform: `translate(${k / 2}px,${k / 2}px)` }, { transform: 'translate(0,0)' }], { duration: strong ? 380 : 260, easing: 'ease-out' }); } catch (e) {}
  },
  punch(el, s = 1.04) { if (!el || !el.animate) return; try { el.animate([{ transform: 'scale(1)' }, { transform: `scale(${s})` }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' }); } catch (e) {} },
};

const TIMING_VISUAL = {Perfect:'#FFD54A',Excellent:'#8BE38F',Great:'#6BD4E8',Good:'#8FB8FF',OK:'#C9C9C9',Bad:'#FF5C5C'};

function timingVisual(judge) {
  if (!judge) return null;
  const label=judge.label==='Fair'?'OK':judge.label;
  return {...judge,label,color:TIMING_VISUAL[label] || judge.color};
}

let TIMING_VISUAL_ID=0;

function TimingJudgment({judge,at,className=''}) {
  const j=timingVisual(judge),popId=useMemo(()=>++TIMING_VISUAL_ID,[judge]);if(!j)return null;
  return <div key={popId} className={`v7-judge ${className || 'v7-judge-'+(at||'ph')} combat-judge`} data-timing-judge={TIMING_VISUAL[j.label]?j.label:undefined} style={{color:j.color,textShadow:`0 0 8px ${j.color},0 0 22px ${j.color},0 3px 0 #0B1430`,...(j.small?{fontSize:24}:null)}}>{j.label}</div>;
}

function ComboDisplay({combo}) {
  const previous=useRef(combo),[broken,setBroken]=useState(false);
  useEffect(()=>{const ended=previous.current>=2 && combo===0;previous.current=combo;setBroken(ended);if(ended){const t=setTimeout(()=>setBroken(false),650);return()=>clearTimeout(t);}},[combo]);
  if(combo<2 && !broken)return null;
  return <div className={`combat-combo ${combo>=10?'combat-combo-high combat-combo-fever':combo>=5?'combat-combo-high':''}`} key={combo} data-combat-combo={combo} style={{fontSize:Math.min(30,18+combo*1.2)}}>{broken?'COMBO BREAK':`${combo} COMBO${combo>=5?'！':''}`}</div>;
}

const CombatFX=(()=>{
  const nodes=new Set(),timers=new Set(),fxIds=new Set();
  const scopedFX=Object.fromEntries(['burst','ring','text','fly','flash','confetti'].map(k=>[k,(...args)=>{const first=FXBUS.id;FX[k](...args);for(let id=first+1;id<=FXBUS.id;id++)fxIds.add(id);} ]));
  const later=(fn,ms)=>{const id=setTimeout(()=>{timers.delete(id);fn();},ms);timers.add(id);};
  const remove=n=>{n?.remove();nodes.delete(n);};
  const reduced=()=>Device.reduceMotion();
  function capture(els,to) {return {cards:els.filter(Boolean).map(el=>({node:el.cloneNode(true),r:el.getBoundingClientRect(),font:getComputedStyle(el).fontSize})),target:rectC(qs('[data-fxtarget]')),to:rectC(to || qs('.or-opponent') || qs('[data-opp]') || qs('.v7-st'))};}
  function merge(snapshot,color) {
    const {cards,target,to}=snapshot||{};if(!cards?.length||!target)return;
    color=skinFxColor(color); // Preserve the equipped cosmetic in the shared merge animation.
    if(reduced())return;
    const mid={x:cards.reduce((s,c)=>s+c.r.left+c.r.width/2,0)/cards.length,y:cards.reduce((s,c)=>s+c.r.top+c.r.height/2,0)/cards.length};
    cards.forEach((c,i)=>{const n=c.node;n.removeAttribute('data-btile');n.removeAttribute('data-f');n.removeAttribute('id');n.dataset.combatCard='merge';n.style.cssText=`position:fixed;pointer-events:none;z-index:110;left:${c.r.left}px;top:${c.r.top}px;width:${c.r.width}px;height:${c.r.height}px;display:flex;align-items:center;justify-content:center;font-size:${c.font};border:2px solid ${color};border-radius:12px;background:#eef4ff;color:#1d2633;box-shadow:0 0 16px ${color};`;document.body.appendChild(n);nodes.add(n);const cx=c.r.left+c.r.width/2,cy=c.r.top+c.r.height/2;n.animate?.([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${mid.x-cx+(i?9:-9)}px,${mid.y-cy}px) scale(.5)`,opacity:1,offset:.38},{transform:`translate(${target.x-cx}px,${target.y-cy}px) scale(.12)`,opacity:.1}],{duration:390,easing:'cubic-bezier(.2,.8,.3,1)',fill:'forwards'});later(()=>remove(n),410);});
    later(()=>{scopedFX.burst(target.x,target.y,{color,colors:[color,'#fff','#FFD54A'],n:16,r:65});scopedFX.ring(target.x,target.y,color);if(to)scopedFX.fly(target,to,{color,big:true,dur:240});},360);
    later(()=>{if(to)scopedFX.burst(to.x,to.y,{color,n:12,r:38});},620);
  }
  function hit(el,dmg) {const p=rectC(el);if(!p || reduced())return;scopedFX.burst(p.x,p.y,{color:'#FF5C5C',n:10,r:35});if(dmg)scopedFX.text(p.x,p.y,`−${dmg}`, '#FF5C5C',22);if(!reduced()){scopedFX.flash('#ff3030',.12,170);el?.animate?.([{transform:'translateX(0)'},{transform:'translateX(-3px)'},{transform:'translateX(3px)'},{transform:'translateX(0)'}],{duration:190});}}
  function cancel(){for(const t of timers)clearTimeout(t);timers.clear();for(const n of nodes)n.remove();nodes.clear();FXBUS.list=FXBUS.list.filter(x=>!fxIds.has(x.id));fxIds.clear();FXBUS.subs.forEach(f=>f());}
  window.addEventListener('resize',cancel);window.addEventListener('pagehide',cancel);
  return {capture,merge,hit,cancel,fly:(a,b,color)=>{const from=rectC(a),to=rectC(b);if(from&&to&&!reduced())scopedFX.fly(from,to,{color,big:true});},ring:(el,color)=>{const p=rectC(el);if(p&&!reduced())scopedFX.ring(p.x,p.y,color);},victory:()=>{if(!reduced()){scopedFX.confetti(45);scopedFX.flash('#FFD54A',.14,260);const p=rectC(qs('.or-result'));if(p)scopedFX.burst(p.x,p.y,{color:'#FFD54A',colors:['#FFD54A','#fff1a9'],n:20,r:110});}}};
})();

const FXSND = { s: null };

function fxSynth() {
  if (FXSND.s) return FXSND.s;
  try {
    const heart = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 3, envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.1 } }).toDestination();
    heart.volume.value = -6;
    const pl = new Tone.PolySynth(Tone.Synth).toDestination(); pl.volume.value = -12;
    FXSND.s = { heart, pl };
  } catch (e) { FXSND.s = {}; }
  return FXSND.s;
}

function fxSound(kind, muted) {
  if (muted) return;
  const s = fxSynth();
  try {
    const n = Tone.now();
    if (kind === 'heart' && s.heart) { s.heart.triggerAttackRelease('C1', 0.12, n); s.heart.triggerAttackRelease('C1', 0.1, n + 0.18); }
    if (kind === 'cancel' && s.pl) { s.pl.triggerAttackRelease(['E6', 'B6'], 0.08, n); }
    if (kind === 'shatter' && s.pl) { ['G5', 'D5', 'A4', 'E4'].forEach((x, i) => s.pl.triggerAttackRelease(x, 0.07, n + i * 0.05)); }
    if (kind === 'fever' && s.pl) { ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((x, i) => s.pl.triggerAttackRelease(x, 0.1, n + i * 0.05)); }
    if (kind === 'levelup' && s.pl) { ['G4', 'C5', 'E5', 'G5', 'C6'].forEach((x, i) => s.pl.triggerAttackRelease(x, 0.14, n + i * 0.08)); }
    if (kind === 'badge' && s.pl) { ['E5', 'G#5', 'B5', 'E6'].forEach((x, i) => s.pl.triggerAttackRelease(x, 0.18, n + i * 0.09)); }
    if (kind === 'tick' && s.pl) { s.pl.triggerAttackRelease('A5', 0.03, n); }
    if (kind === 'roar') {
      // ボスの雄たけび：低いうなり＋ざらざらした音
      if (!s.roar) { s.roar = new Tone.MonoSynth({ oscillator: { type: 'sawtooth' }, envelope: { attack: 0.05, decay: 0.5, sustain: 0.3, release: 0.5 }, filterEnvelope: { attack: 0.05, decay: 0.6, sustain: 0.2, baseFrequency: 90, octaves: 3 } }).toDestination(); s.roar.volume.value = -8; }
      if (!s.noise) { s.noise = new Tone.NoiseSynth({ noise: { type: 'brown' }, envelope: { attack: 0.05, decay: 0.8, sustain: 0 } }).toDestination(); s.noise.volume.value = -10; }
      s.roar.triggerAttackRelease('A1', 0.9, n); s.roar.frequency.rampTo('D1', 0.8, n + 0.1);
      s.noise.triggerAttackRelease(0.9, n);
    }
  } catch (e) {}
}

function PinchVignette({ on, muted, rate = 850 }) {
  useEffect(() => {
    if (!on) return;
    fxSound('heart', muted);
    const t = setInterval(() => fxSound('heart', muted), rate);
    return () => clearInterval(t);
  }, [on, muted, rate]);
  if (!on) return null;
  return <div className="pointer-events-none absolute inset-0" style={{ zIndex: 38, background: 'radial-gradient(ellipse at center, transparent 55%, rgba(255,30,30,.55) 100%)', animation: `fxVignette ${rate}ms ease-in-out infinite` }} />;
}

const comboTier = c => c >= 10 ? 2 : c >= 5 ? 1 : 0;

function ComboAura({ combo }) {
  const tier = comboTier(combo || 0);
  if (!tier) return null;
  return (<>
    <div className="pointer-events-none absolute inset-0" style={{ zIndex: 1, background: tier === 2 ? 'radial-gradient(ellipse at center, transparent 55%, rgba(255,140,40,.45) 100%)' : 'radial-gradient(ellipse at center, transparent 62%, rgba(255,213,74,.35) 100%)', transition: 'background 400ms' }} />
    {tier === 2 && <div className="pointer-events-none absolute inset-0" style={{ zIndex: 39, animation: 'fxEdgeGlow 900ms ease-in-out infinite' }} />}
    {tier === 2 && <div className="pointer-events-none absolute" style={{ zIndex: 41, top: '0.4rem', left: '50%', transform: 'translateX(-50%)', fontWeight: 900, fontSize: '0.8rem', color: '#fff', background: 'linear-gradient(90deg,#ff7b00,#ff2e63)', borderRadius: 999, padding: '0 0.7rem', animation: 'fxPulseGold 700ms ease-in-out infinite', fontFamily: "'Zen Maru Gothic', sans-serif" }}>🔥 FEVER {combo}</div>}
  </>);
}

function useComboFx(combo, muted) {
  const prev = useRef(0);
  useEffect(() => {
    const p = prev.current; prev.current = combo;
    if (comboTier(combo) === 2 && comboTier(p) < 2) { FX.band('FEVER!!', { color: '#ff7b00', sub: `${combo}コンボ突入`, ms: 1300 }); fxSound('fever', muted); }
  }, [combo]);
}

function CountUp({ from = 0, to = 0, ms = 1200, fmt = v => Math.round(v), delay = 0, onTick }) {
  const [v, setV] = useState(from);
  useEffect(() => {
    let raf, t0 = null;
    const st = setTimeout(() => {
      const step = t => { if (t0 == null) t0 = t; const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3); setV(from + (to - from) * e); if (k < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }, delay);
    return () => { clearTimeout(st); cancelAnimationFrame(raf); };
  }, [from, to]);
  return <>{fmt(v)}</>;
}

const expNeed = lv => 40 + 20 * lv;

function levelOf(exp) { let lv = 1, e = Math.max(0, exp || 0); while (e >= expNeed(lv) && lv < 999) { e -= expNeed(lv); lv++; } return { lv, cur: e, need: expNeed(lv) }; }

/* 経験値は、この端末（localStorage）にだけ保存する。アカウントも Firebase も使わない。 */
const GUEST_LS = 'fxs_guest_stats_v1';
function addExp(n) {
  if (!n) return null;
  const g = loadLS(GUEST_LS, {}) || {};
  const before = g.exp || 0; g.exp = before + n;
  saveLS(GUEST_LS, g);
  return { before, after: g.exp };
}

/* 接続チェック：公開版が通信するのはランキング（Google）だけなので、調べるのもそこだけ。 */
function ConnCheck({ v7 }) {
  const [open, setOpen] = useState(false);
  const [r, setR] = useState(null);
  const run = async () => {
    setR(null);
    const out = [];
    out.push(['インターネット', navigator.onLine ? 'ok' : 'ng', navigator.onLine ? 'つながっている' : 'オフライン']);
    let gas = 'ng', gasMsg = '';
    try { const c = new AbortController(); const tm = setTimeout(() => c.abort(), 8000); const res = await fetch(GAS_ENDPOINT_URL, { signal: c.signal }); clearTimeout(tm); gas = res.ok ? 'ok' : 'ng'; gasMsg = res.ok ? 'OK' : `HTTP ${res.status}`; }
    catch (e) { gasMsg = `つながらない（${e.name || 'error'}）`; }
    out.push(['ランキング（Google）', gas, gasMsg]);
    let ls = 'ok'; try { localStorage.setItem('fxs_t', '1'); localStorage.removeItem('fxs_t'); } catch (e) { ls = 'ng'; }
    out.push(['端末への保存', ls, ls === 'ok' ? 'できる' : 'できない（プライベートモードなど）']);
    out.push(['ブラウザ', 'info', navigator.userAgent.replace(/Mozilla\/5\.0 /, '').slice(0, 120)]);
    setR(out);
  };
  const text = r ? r.map(([a, st, b]) => `${st === 'ok' ? '○' : st === 'ng' ? '×' : '・'} ${a}：${b}`).join('\n') : '';
  return (<>
    <button onClick={() => { setOpen(true); run(); }} className="v7-pill v7-cur"><V7Icon name="wifi" />接続チェック</button>
    {open && <div onClick={() => setOpen(false)} className="fixed inset-0 flex items-center justify-center p-4" style={{ background: 'rgba(29,38,51,.45)', zIndex: 90 }}>
      <div onClick={e => e.stopPropagation()} className="w-full rounded-2xl p-4 v7-open text-left" style={{ background: COLORS.paper, border: '1px solid var(--v7-line)', boxShadow: '0 16px 40px rgba(0,0,0,.25)', maxWidth: '26rem' }}>
        <div className="flex items-center justify-between mb-2"><div className="font-black" style={{ color: COLORS.ink }}>📶 接続チェック</div><button onClick={() => setOpen(false)} className="v7-pill v7-cur" data-snd="back">とじる</button></div>
        {!r ? <p className="text-sm" style={{ color: COLORS.inkSoft }}>調べています…</p> : (<>
          {r.map(([a, st, b]) => <div key={a} className="flex gap-2 text-xs py-1" style={{ borderBottom: `1px solid ${COLORS.paperDark}` }}><span className="font-black w-5">{st === 'ok' ? '✅' : st === 'ng' ? '❌' : 'ℹ️'}</span><span className="font-bold shrink-0" style={{ color: COLORS.ink }}>{a}</span><span style={{ color: COLORS.inkSoft, wordBreak: 'break-all' }}>{b}</span></div>)}
          <div className="flex gap-2 mt-2">
            <button onClick={() => { try { navigator.clipboard.writeText(text); } catch (e) {} }} className="flex-1 rounded-xl py-2 text-xs font-black" style={{ background: COLORS.paperDark, color: COLORS.ink }}>結果をコピー</button>
            <button onClick={run} className="flex-1 rounded-xl py-2 text-xs font-black text-white" style={{ background: COLORS.sky }}>もう一度調べる</button>
            <button onClick={() => location.reload()} className="flex-1 rounded-xl py-2 text-xs font-black text-white" style={{ background: COLORS.leaf }}>読み込みなおす</button>
          </div>
        </>)}
      </div>
    </div>}
  </>);
}

function ExpGain({ before, after, label = '経験値' }) {
  const [v, setV] = useState(before);
  const lvShown = useRef(levelOf(before).lv);
  useEffect(() => {
    let raf, t0 = null;
    const st = setTimeout(() => {
      const step = t => {
        if (t0 == null) t0 = t;
        const k = Math.min(1, (t - t0) / 1300), cur = before + (after - before) * (1 - Math.pow(1 - k, 3));
        setV(cur);
        const lv = levelOf(cur).lv;
        if (lv > lvShown.current) { lvShown.current = lv; FX.band(`LEVEL UP!  Lv.${lv}`, { color: '#7B61FF', ms: 1700 }); fxSound('levelup'); FX.confetti(40); }
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, 500);
    return () => { clearTimeout(st); cancelAnimationFrame(raf); };
  }, [before, after]);
  const L = levelOf(v);
  return (
    <div className="rounded-xl px-3 py-2" style={{ background: COLORS.paperDark }}>
      <div className="flex justify-between text-[11px] font-black mb-1" style={{ color: COLORS.inkSoft }}><span>{label}</span><span style={{ color: 'var(--v7-accent-dk)' }}>+{Math.round(after - before)} EXP</span></div>
      <div className="flex items-center gap-2">
        <span className="text-sm font-black" style={{ color: 'var(--v7-ink)', fontFamily: "'Zen Maru Gothic', sans-serif" }}>Lv.{L.lv}</span>
        <div className="flex-1 rounded-full overflow-hidden" style={{ height: 10, background: '#fff' }}><div className="h-full rounded-full" style={{ width: `${Math.round(L.cur / L.need * 100)}%`, background: 'var(--v7-accent)' }} /></div>
      </div>
    </div>
  );
}

const SKIN_LS = 'fxs_skin_v1';

const SKIN_TILES = [
  { id: 'std', name: 'スタンダード', bg: '#F4F7FF', bc: '#C9D5F5', color: '#14204A', need: null },
  { id: 'wood', name: '木のタイル', bg: 'linear-gradient(135deg,#f3dcb8,#e2bd8a)', bc: '#a0703c88', color: '#4a2c12', need: { lv: 3 } },
  { id: 'board', name: '黒板', bg: 'linear-gradient(135deg,#2f5d4a,#1f4535)', bc: '#c9b58a', color: '#f4f1e0', need: { lv: 5 } },
  { id: 'washi', name: '和紙', bg: 'linear-gradient(135deg,#fffaf0,#f3e7d3)', bc: '#c0392b66', color: '#3a2a1a', need: { lv: 8 } },
  { id: 'candy', name: 'キャンディ', bg: 'linear-gradient(135deg,#ffd6ec,#d6ecff)', bc: '#ff7bd5aa', color: '#7a1f5c', need: { lv: 12 } },
  { id: 'neon', name: 'ネオン', bg: 'linear-gradient(135deg,#1a1033,#2a1650)', bc: '#00f0ff', color: '#7ffcff', glow: '0 0 10px #00f0ff88, inset 0 0 8px #ff2bd666', need: { lv: 16 } },
  { id: 'space', name: '宇宙', bg: 'radial-gradient(circle at 30% 30%,#3b2a7a,#0d0b2a 70%)', bc: '#b8a6ff', color: '#ffffff', glow: '0 0 8px #8a6bff88', need: { lv: 22 } },
  { id: 'gold', name: '黄金', bg: 'linear-gradient(135deg,#fff3b0,#f5c542 55%,#d49a10)', bc: '#9a6a12', color: '#4a3000', glow: '0 0 8px #ffd54a99', need: { rank: 2 } },
  { id: 'gem', name: '宝石', bg: 'linear-gradient(135deg,#c2f5ff,#8fc7ff 50%,#c9a6ff)', bc: '#5b5bf0', color: '#1d1a5c', glow: '0 0 10px #8fc7ffaa', need: { rank: 4 } },
  { id: 'master', name: 'マスター', bg: 'linear-gradient(135deg,#ff7bd5,#a020f0 50%,#ff2e63)', bc: '#ffd54a', color: '#ffffff', glow: '0 0 12px #ff2e63aa', need: { rank: 5 } },
  { id: 'rainbow', name: '虹', bg: 'linear-gradient(135deg,#ffb3b3,#ffe0a3,#fff6a3,#c4f5b5,#b3e0ff,#d7b8ff)', bc: '#ffffff', color: '#123A52', need: { badges: 20 } },
  // 今週のボスの討伐記念
  { id: 'scale', name: 'ドラゴンの鱗', bg: 'linear-gradient(135deg,#1f7a6e,#2a9d8f 55%,#7fd1c4)', bc: '#0e4d44', color: '#ffffff', glow: '0 0 8px #2a9d8f88', need: { boss: 'dragon' } },
  { id: 'inkt', name: 'クラーケンの墨', bg: 'radial-gradient(circle at 30% 30%,#5b4bb7,#1d1640 70%)', bc: '#b9a8ff', color: '#ffffff', glow: '0 0 8px #7B61FF88', need: { boss: 'kraken' } },
  { id: 'treasure', name: '宝箱の金貨', bg: 'radial-gradient(circle at 30% 25%,#fff6c8,#f7c948 45%,#c08a10)', bc: '#7a5200', color: '#3a2600', glow: '0 0 10px #ffd54aaa', need: { shards: 5 } },
  { id: 'rock', name: 'ゴーレムの岩', bg: 'linear-gradient(135deg,#a1887f,#6d4c41)', bc: '#3e2723', color: '#fff8e1', need: { boss: 'golem' } },
];

const SKIN_BGS = [
  { id: 'sky', name: '標準（夜空）', bg: 'radial-gradient(ellipse 120% 70% at 50% 0%, #1C2C68, #0B1430 70%)', need: null },
  { id: 'sunset', name: '夕焼け', bg: 'linear-gradient(180deg,#FFF0E0,#FFC09A)', need: { lv: 4 } },
  { id: 'forest', name: '森', bg: 'linear-gradient(180deg,#EAFBEA,#A9E2B4)', need: { lv: 7 } },
  { id: 'sakura', name: '桜', bg: 'radial-gradient(circle at 20% 15%,#ffffff 0 6%,transparent 7%),radial-gradient(circle at 80% 40%,#ffe3ee 0 5%,transparent 6%),linear-gradient(180deg,#FFF2F7,#FFC7DC)', need: { lv: 10 } },
  { id: 'lavender', name: 'ラベンダー', bg: 'linear-gradient(180deg,#F3EEFF,#C9B8F5)', need: { lv: 14 } },
  { id: 'starry', name: '星空', bg: 'radial-gradient(circle at 15% 20%,#fff 0 1px,transparent 2px),radial-gradient(circle at 70% 10%,#fff 0 1.5px,transparent 2.5px),radial-gradient(circle at 40% 60%,#fff 0 1px,transparent 2px),radial-gradient(circle at 85% 75%,#fff 0 1.2px,transparent 2px),linear-gradient(180deg,#DCD8FF,#9C94E8)', need: { lv: 20 } },
  { id: 'goldbg', name: '金屏風', bg: 'linear-gradient(135deg,#FFF6D5,#F3D27A 60%,#E8B84A)', need: { rank: 3 } },
  { id: 'aurora', name: 'オーロラ', bg: 'linear-gradient(160deg,#E0FFF6,#B8F0FF 40%,#E6C8FF 75%,#FFD6EC)', need: { badges: 30 } },
  // 今週のボスの討伐記念
  { id: 'castle', name: '魔王城', bg: 'radial-gradient(ellipse 120% 70% at 50% 0%, #5b2a86, #1a0a2a 70%)', need: { boss: 'maou' } },
  { id: 'jelly', name: 'スライムの森', bg: 'radial-gradient(circle at 20% 80%, #b8f5c4 0 12%, transparent 13%), radial-gradient(circle at 75% 30%, #d6ffdd 0 9%, transparent 10%), linear-gradient(180deg,#e9ffe9,#9be7a8)', need: { boss: 'slime' } },
  { id: 'circuit', name: '電脳回路', bg: 'repeating-linear-gradient(90deg, transparent 0 30px, rgba(69,123,157,.35) 30px 32px), repeating-linear-gradient(0deg, transparent 0 30px, rgba(69,123,157,.35) 30px 32px), linear-gradient(180deg,#0b2a3a,#08202d)', need: { boss: 'robot' } },
];

const SKIN_FX = [
  { id: 'std', name: '判定の色', color: null, need: null },
  { id: 'gold', name: 'ゴールド', color: '#FFD54A', need: { lv: 6 } },
  { id: 'heart', name: 'ピンク', color: '#ff6fb1', need: { lv: 9 } },
  { id: 'aqua', name: 'アクア', color: '#2ee6d6', need: { lv: 13 } },
  { id: 'fire', name: 'ほのお', color: '#ff5a1f', need: { lv: 18 } },
  { id: 'rainbow', name: 'レインボー', color: 'rainbow', need: { lv: 25 } },
  { id: 'master', name: 'マスターの光', color: '#c74bff', need: { rank: 5 } },
];

let SKIN = loadLS(SKIN_LS, {}) || {};

const V7_TILE = { id: 'std', bg: '#F4F7FF', bc: '#DCE3F7', color: '#14204A', glow: 'inset 0 2px 0 rgba(255,255,255,.95), inset 0 -5px 0 rgba(168,183,228,.5), 0 4px 0 #0A1230, 0 10px 18px rgba(2,6,24,.45)' };

const V7_NIGHT = 'radial-gradient(ellipse 120% 70% at 50% 0%, #1C2C68, #0B1430 70%)';

const tileSkin = v7 => { const t = SKIN_TILES.find(x => x.id === SKIN.tile); if (v7 && (!t || t.id === 'std')) return V7_TILE; return t || SKIN_TILES[0]; };

const skinBg = dflt => { const t = SKIN_BGS.find(x => x.id === SKIN.bg); if (dflt && (!t || t.id === 'sky')) return dflt; return (t || SKIN_BGS[0]).bg; };

const RAINBOW = ['#ff4d4d', '#ffb020', '#ffe14d', '#43c97b', '#3aa0ff', '#9b5bff'];

const skinFxColor = c => { const f = SKIN_FX.find(t => t.id === SKIN.fx); if (!f || !f.color) return c; return f.color === 'rainbow' ? RAINBOW[Math.floor(Math.random() * RAINBOW.length)] : f.color; };


function FontImport() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@500;700;900&family=Zen+Kaku+Gothic+New:wght@400;500;700;900&family=Russo+One&display=swap');
      html, body { overscroll-behavior-y: contain; }
      .game-lock, .game-lock * { touch-action: none; }
      .game-lock .fx-scroll, .game-lock .fx-scroll * { touch-action: pan-x pan-y; }
    `}</style>
  );
}

function loadLS(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }

function saveLS(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

const BB_DRAG = { on: false };

function bandBox() { const el = qs('[data-fxband]'); if (!el) return null; const r = el.getBoundingClientRect(); if (r.width < 40 || r.height < 40) return null; return { l: r.left, t: r.top, w: r.width, h: r.height }; }

function FxLayer({level=95,combat=false} = {}) {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(x => x + 1); FXBUS.subs.add(f); return () => FXBUS.subs.delete(f); }, []);
  if(!combat && document.querySelector('[data-combat-local-fx]')) return null;
  return (
    <div data-combat-local-fx={combat?'1':undefined} className="pointer-events-none" style={{ position: 'fixed', inset: 0, zIndex: level, overflow: 'hidden' }}>
      {FXBUS.list.map(it => {
        if (it.t === 'burst') return <React.Fragment key={it.id}>{it.parts.map((p, i) => <span key={i} style={{ position: 'absolute', left: it.x, top: it.y, width: p.s, height: p.s, borderRadius: i % 3 ? '50%' : '2px', background: p.c, boxShadow: `0 0 6px ${p.c}`, '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, animation: 'fxBurst 680ms cubic-bezier(.15,.8,.3,1) forwards' }} />)}</React.Fragment>;
        if (it.t === 'ring') return <span key={it.id} style={{ position: 'absolute', left: it.x, top: it.y, width: 80, height: 80, borderRadius: '50%', border: `5px solid ${it.color}`, animation: 'fxRing 580ms ease-out forwards' }} />;
        if (it.t === 'text') return <span key={it.id} style={{ position: 'absolute', left: it.x, top: it.y, color: it.color, fontSize: it.size, fontWeight: 900, whiteSpace: 'nowrap', textShadow: '0 2px 0 rgba(0,0,0,.35), 0 0 10px rgba(0,0,0,.25)', fontFamily: "'Zen Maru Gothic', sans-serif", animation: 'fxFloat 980ms ease-out forwards' }}>{it.label}</span>;
        if (it.t === 'fly') return <span key={it.id} style={{ position: 'absolute', left: 0, top: 0, '--x0': `${it.a.x - 14}px`, '--y0': `${it.a.y - 14}px`, '--x1': `${it.b.x - 14}px`, '--y1': `${it.b.y - 14}px`, animation: `fxFly ${it.dur}ms cubic-bezier(.4,0,.6,1) forwards` }}>
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: it.big ? 40 : 28, height: it.big ? 40 : 28, borderRadius: '50%', background: `radial-gradient(circle, #fff 0 18%, ${it.color} 45%, ${it.color}00 72%)`, boxShadow: `0 0 18px 6px ${it.color}aa`, color: '#fff', fontSize: 10, fontWeight: 900 }}>{it.label}</span>
        </span>;
        if (it.t === 'shards') return <React.Fragment key={it.id}>{it.parts.map((p, i) => <span key={i} style={{ position: 'absolute', left: it.rc.l + p.x, top: it.rc.t + p.y, width: p.w, height: p.h, background: it.color, border: '1px solid #ffffffaa', clipPath: i % 2 ? 'polygon(0 0,100% 10%,80% 100%)' : 'polygon(10% 0,100% 0,100% 100%,0 80%)', '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--r': `${p.r}deg`, animation: 'fxShard 880ms cubic-bezier(.3,.6,.7,1) forwards' }} />)}</React.Fragment>;
        if (it.t === 'confetti') return <React.Fragment key={it.id}>{it.parts.map((p, i) => <span key={i} style={{ position: 'absolute', left: `${p.x}%`, top: 0, width: p.w, height: p.w * 0.45, background: p.c, '--dx': `${p.dx}px`, '--r': `${p.r}deg`, animation: `fxConfetti ${p.d}s linear ${p.delay}s forwards`, transform: 'translate(0,-5vh)' }} />)}</React.Fragment>;
        if (it.t === 'flash') return <div key={it.id} style={{ position: 'absolute', inset: 0, background: it.color, '--o': it.o, animation: `fxFlashOut ${it.ms}ms ease-out forwards` }} />;
        if (it.t === 'band') { const bx = !it.center && bandBox(); if (bx) return <div key={it.id} style={{ position: 'absolute', left: bx.l, top: bx.t, width: bx.w, height: bx.h, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 10 }}>
          <div style={{ width: '120%', padding: '0.8rem 0', background: `linear-gradient(90deg, ${it.color}00, ${it.color} 12%, ${it.color} 88%, ${it.color}00)`, textAlign: 'center', animation: `fxBand ${it.ms}ms cubic-bezier(.2,.8,.3,1) forwards`, boxShadow: '0 6px 24px rgba(0,0,0,.25)' }}>
            <div style={{ color: '#fff', fontWeight: 900, fontSize: 'clamp(1.2rem, 2.4vw, 2rem)', letterSpacing: '0.05em', textShadow: '0 3px 0 rgba(0,0,0,.3)', fontFamily: "'Zen Maru Gothic', sans-serif", padding: '0 10%' }}>{it.label}</div>
            {it.sub && <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.85rem', fontFamily: "'Zen Maru Gothic', sans-serif", padding: '0 10%' }}>{it.sub}</div>}
          </div>
        </div>; }
        if (it.t === 'band') return <div key={it.id} style={{ position: 'absolute', left: 0, right: 0, top: it.center ? '38%' : 'max(0.3rem, env(safe-area-inset-top))', display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '120%', padding: it.center ? '0.7rem 0' : '0.35rem 0', background: `linear-gradient(90deg, ${it.color}00, ${it.color} 15%, ${it.color} 85%, ${it.color}00)`, textAlign: 'center', animation: `fxBand ${it.ms}ms cubic-bezier(.2,.8,.3,1) forwards`, boxShadow: '0 6px 24px rgba(0,0,0,.25)' }}>
            <div style={{ color: '#fff', fontWeight: 900, fontSize: it.center ? 'clamp(1.6rem, 7vw, 3rem)' : 'clamp(1.1rem, 5vw, 1.8rem)', letterSpacing: '0.06em', textShadow: '0 3px 0 rgba(0,0,0,.3)', fontFamily: "'Zen Maru Gothic', sans-serif" }}>{it.label}</div>
            {it.sub && <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.9rem', fontFamily: "'Zen Maru Gothic', sans-serif" }}>{it.sub}</div>}
          </div>
        </div>;
        return null;
      })}
    </div>
  );
}

/* ---------- 起動 ---------- */
function AppRoot() {
  // どの画面でも、最初にさわったときに音を出せるようにする（ブラウザの決まり）
  useEffect(() => {
    const unlock = () => { try { if (Tone.getContext().state !== 'running') Tone.start().catch(() => {}); } catch (e) {} };
    window.addEventListener('pointerdown', unlock); window.addEventListener('touchstart', unlock); window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('touchstart', unlock); window.removeEventListener('keydown', unlock); };
  }, []);
  const gcur = useMenuCursor();
  useEffect(() => { gcur(document.body); }, []);
  return (<>
    <FxLayer />
    <FactorHunt />
  </>);
}

ReactDOM.createRoot(document.getElementById('root')).render(<AppRoot />);
