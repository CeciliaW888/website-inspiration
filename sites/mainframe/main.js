import { CRT } from './crt.js';
import { drawBanner } from './glyphs.js';
import { createShell } from './shell.js';

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

const THEMES = {
  green: { rgb:[51,255,102],  tint:1.0 },
  amber: { rgb:[255,176,0],   tint:0.85 },
  blue:  { rgb:[168,200,255], tint:0.55 },
};

class Terminal {
  constructor(glCanvas){
    this.COLS = 80; this.ROWS = 30;
    this.CW = 9; this.CH = 18;
    this.PROMPT = 'OP:> ';

    // offscreen phosphor render target
    this.screen = document.createElement('canvas');
    this.screen.width = this.COLS * this.CW;   // 720
    this.screen.height = this.ROWS * this.CH;  // 540
    this.ctx = this.screen.getContext('2d', { alpha:false });
    this.ctx.textBaseline = 'top';

    this.buffer = [];        // blocks: {kind,text,intensity} | {kind:'banner',text,dot}
    this.input = '';
    this.history = [];
    this.histIdx = -1;
    this.themeName = 'green';
    this._colorCache = new Map();
    this.setThemeRGB('green');
    this.dirty = true;
    this.blinkOn = true;
    this.blinkAcc = 0;
    this.activeApp = null;
    this.accepting = false;  // shell accepts input?
    this.bootAt = performance.now();
    this.baseDecay = REDUCED ? 0.55 : 0.72;

    this.crt = new CRT(glCanvas, this.screen);
    this.crt.flicker = REDUCED ? 0 : 0.10;
    this.crt.setDecay(this.baseDecay);
    this.crt.setTint((THEMES[this.themeName] || THEMES.green).tint);
    this.renderer = (this.crt.gl.getParameter(this.crt.gl.RENDERER) || '').toString().slice(0,40);

    this.shell = createShell(this);
  }

  // --- theming ---
  setThemeRGB(name){
    const th = THEMES[name] || THEMES.green;
    this.rgb = th.rgb;
    if(this.crt) this.crt.setTint(th.tint);
    this._colorCache.clear();
    document.documentElement.style.setProperty('--phosphor',
      `rgb(${th.rgb[0]},${th.rgb[1]},${th.rgb[2]})`);
  }
  setTheme(name){
    if(!THEMES[name]) return false;
    this.themeName = name;
    this.setThemeRGB(name);
    this.crt.triggerDegauss(REDUCED ? 0 : 0.6);
    this.dirty = true;
    return true;
  }
  colorFor(intensity){
    const key = (intensity*20|0);
    let c = this._colorCache.get(key);
    if(c) return c;
    let [r,g,b] = this.rgb;
    if(intensity <= 1){
      r*=intensity; g*=intensity; b*=intensity;
    } else {
      const w = Math.min(0.7, (intensity-1));  // blend toward white
      r = r + (255-r)*w; g = g + (255-g)*w; b = b + (255-b)*w;
    }
    c = `rgb(${r|0},${g|0},${b|0})`;
    this._colorCache.set(key, c);
    return c;
  }

  // --- low-level draw API (used by games) ---
  clearScreen(){
    const c = this.ctx;
    c.fillStyle = '#000';
    c.fillRect(0,0,this.screen.width,this.screen.height);
  }
  drawCell(col,row,ch,intensity=1){
    if(col<0||row<0||col>=this.COLS||row>=this.ROWS) return;
    const c = this.ctx;
    c.font = '500 15px "IBM Plex Mono", monospace';
    c.textBaseline = 'top';
    c.fillStyle = this.colorFor(intensity);
    c.fillText(ch, col*this.CW + 0.5, row*this.CH + 2);
  }
  drawText(col,row,str,intensity=1){
    const c = this.ctx;
    c.font = '500 15px "IBM Plex Mono", monospace';
    c.textBaseline = 'top';
    c.fillStyle = this.colorFor(intensity);
    for(let i=0;i<str.length;i++){
      const x = (col+i)*this.CW;
      if(x >= this.screen.width) break;
      c.fillText(str[i], x + 0.5, row*this.CH + 2);
    }
  }
  markDirty(){ this.dirty = true; }

  // --- buffer output ---
  _wrap(text){
    const out = [];
    let s = String(text);
    if(s === ''){ return ['']; }
    while(s.length > this.COLS){
      out.push(s.slice(0, this.COLS));
      s = s.slice(this.COLS);
    }
    out.push(s);
    return out;
  }
  println(text='', intensity=0.9){
    for(const line of this._wrap(text)){
      this.buffer.push({ kind:'text', text:line, intensity });
    }
    if(this.buffer.length > 600) this.buffer.splice(0, this.buffer.length-600);
    this.dirty = true;
  }
  print(text='', intensity=0.9){ this.println(text, intensity); }
  printLines(arr, intensity=0.9){ for(const l of arr) this.println(l, intensity); }
  banner(text, dot=4){
    this.buffer.push({ kind:'banner', text, dot });
    this.dirty = true;
  }
  replaceLast(text, intensity=0.9){
    // replace the most recent text block (for tickers)
    for(let i=this.buffer.length-1;i>=0;i--){
      if(this.buffer[i].kind==='text'){ this.buffer[i] = {kind:'text',text,intensity}; break; }
    }
    this.dirty = true;
  }
  clear(){ this.buffer = []; this.dirty = true; }

  blockRows(b){
    if(b.kind==='banner') return Math.ceil(8*b.dot / this.CH);
    return 1;
  }

  // --- shell rendering (top-anchored, scrolls up when it overflows) ---
  renderShell(){
    this.clearScreen();

    // flatten buffer + input into row-ops
    const ops = [];
    for(const b of this.buffer){ ops.push({ block:b, span:this.blockRows(b) }); }
    if(this.accepting){ ops.push({ input:true, span:1 }); }

    let total = 0; for(const o of ops) total += o.span;
    const offset = Math.max(0, total - this.ROWS); // scroll oldest off the top

    let r = 0;
    for(const o of ops){
      const startRow = r - offset;
      r += o.span;
      if(startRow + o.span <= 0){ continue; }   // fully scrolled off
      if(startRow >= this.ROWS){ break; }
      const row = Math.max(0, startRow);
      if(o.input){
        let shown = this.PROMPT + this.input;
        let cursorCol = shown.length;
        if(shown.length > this.COLS-1){
          const over = shown.length - (this.COLS-1);
          shown = shown.slice(over); cursorCol -= over;
        }
        this.drawText(0, row, shown, 1.0);
        if(this.blinkOn) this.drawCell(cursorCol, row, '█', 1.4);
      } else if(o.block.kind === 'banner'){
        drawBanner(this.ctx, o.block.text, this.CW, row*this.CH + 2, o.block.dot, this.colorFor(1.15));
      } else {
        this.drawText(0, row, o.block.text, o.block.intensity);
      }
    }
    this.dirty = false;
  }

  // --- app lifecycle ---
  startApp(app){
    this.activeApp = app;
    this.accepting = false;
    if(app.onEnter) app.onEnter();
    this.dirty = true;
  }
  stopApp(){
    const app = this.activeApp;
    if(app && app.onExit) app.onExit();
    this.activeApp = null;
    this.accepting = true;
    this.prompt();
  }
  prompt(){ this.dirty = true; }

  // --- boot / reboot ---
  async reboot(){
    this.accepting = false;
    this.activeApp = null;
    this.clear();
    await boot(this, false);
  }
}

// ---------- boot sequence ----------
function sleep(ms){ return new Promise(r=>setTimeout(r, REDUCED ? Math.min(ms,30) : ms)); }

async function boot(t, first){
  t.crt.triggerDegauss(REDUCED ? 0 : 1.0);
  t.clear();
  await sleep(first ? 260 : 140);

  t.println('CADENCE SYSTEMS  MAINFRAME/OS', 1.1);
  t.println('(C) 1982 CADENCE SYSTEMS CORPORATION', 0.75);
  t.println('', 0.5);
  await sleep(240);

  t.println('BIOS v3.11 — POWER-ON SELF TEST', 0.9);
  await sleep(160);

  // memory ticker
  t.println('MEMORY TEST : 00000 KB', 0.8);
  const target = 16384;
  const steps = REDUCED ? 2 : 14;
  for(let i=1;i<=steps;i++){
    const kb = Math.round(target * i/steps);
    t.replaceLast('MEMORY TEST : ' + String(kb).padStart(5,'0') + ' KB', 0.8);
    await sleep(38);
  }
  t.replaceLast('MEMORY TEST : 16384 KB   OK', 0.95);
  await sleep(120);

  t.println('', 0.5);
  t.println('DETECTING PERIPHERALS', 0.8);
  const peri = [
    'KEYBOARD', 'CRT DISPLAY (P1)', 'TAPE DRIVE 0',
    'LINE PRINTER', 'MODEM 300 BAUD', 'REAL-TIME CLOCK',
  ];
  for(const p of peri){
    const dots = Math.max(3, 22 - p.length);
    t.println('  ' + p + ' ' + '.'.repeat(dots) + ' OK', 0.8);
    await sleep(70);
  }
  await sleep(120);
  t.println('', 0.5);
  t.println('LOADING KERNEL ...', 0.85);
  await sleep(300);

  // handoff: degauss fwoomp then banner
  t.crt.triggerDegauss(REDUCED ? 0 : 0.85);
  t.clear();
  await sleep(REDUCED ? 20 : 200);

  t.banner('MAINFRAME/OS', 5);
  t.println('', 0.5);
  t.println('CADENCE SYSTEMS · MODEL 1982 · 16K CORE · P1 PHOSPHOR', 0.7);
  t.println('', 0.5);
  t.println('Type  HELP  for commands.  Try  SNAKE ,  MATRIX ,  WEATHER .', 0.95);
  t.println('', 0.5);
  t.println('READY.', 1.0);
  t.accepting = true;
  t.prompt();
}

// ---------- input ----------
const KONAMI = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
let konamiPos = 0;

function setupInput(t){
  window.addEventListener('keydown', (e) => {
    // konami tracking (works anytime)
    const kk = e.key.length===1 ? e.key.toLowerCase() : e.key;
    if(kk === KONAMI[konamiPos]){ konamiPos++; if(konamiPos===KONAMI.length){ konamiPos=0; crash(t); return; } }
    else { konamiPos = (kk===KONAMI[0])?1:0; }

    if(t.activeApp){
      if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
      t.activeApp.onKey(e);
      if(t.activeApp && t.activeApp.done){ t.stopApp(); }
      return;
    }
    if(!t.accepting) return;

    if(e.key === 'Enter'){
      const line = t.input;
      t.println(t.PROMPT + line, 1.0);
      t.input = '';
      t.histIdx = -1;
      t.shell.run(line);
      dimHint();
    } else if(e.key === 'Backspace'){
      e.preventDefault();  // keep the hidden mobile-keyboard input empty
      t.input = t.input.slice(0,-1); t.dirty = true;
    } else if(e.key === 'Tab'){
      e.preventDefault();
      const parts = t.input.split(/\s+/);
      if(parts.length===1){
        const m = t.shell.complete(parts[0]);
        if(m.length===1){ t.input = m[0] + ' '; }
        else if(m.length>1){
          t.println(t.PROMPT + t.input, 0.9);
          t.println('  ' + m.join('   '), 0.7);
        }
        t.dirty = true;
      }
    } else if(e.key === 'ArrowUp'){
      e.preventDefault();
      if(t.history.length){
        if(t.histIdx===-1) t.histIdx = t.history.length;
        t.histIdx = Math.max(0, t.histIdx-1);
        t.input = t.history[t.histIdx] || ''; t.dirty = true;
      }
    } else if(e.key === 'ArrowDown'){
      e.preventDefault();
      if(t.histIdx!==-1){
        t.histIdx++;
        if(t.histIdx >= t.history.length){ t.histIdx=-1; t.input=''; }
        else t.input = t.history[t.histIdx];
        t.dirty = true;
      }
    } else if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='c'){
      t.input=''; t.println(t.PROMPT + '^C', 0.7); t.dirty=true;
    } else if(e.key === 'Escape'){
      t.input=''; t.dirty=true;
    } else if(e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey){
      e.preventDefault();  // keep the hidden mobile-keyboard input empty
      if(t.input.length < 240){ t.input += e.key; t.dirty = true; dimHint(); }
    }
  });

  // clicking/tapping the screen focuses the invisible mobile-keyboard input
  // (a real, empty <input> — its only job is to summon the on-screen keyboard;
  // keystrokes are still read from the `keydown` listener above) + hint fade
  const typer = document.getElementById('typer');
  const grab = () => {
    dimHint();
    document.getElementById('focusgrab')?.blur();
    typer?.focus({ preventScroll:true });
  };
  document.querySelector('.screen')?.addEventListener('click', grab);
  // keyboard users don't need to click anything — input is captured globally —
  // but the skip link confirms that and gets them straight past the chrome
  document.getElementById('focusgrab')?.addEventListener('click', (e) => {
    e.preventDefault();
    grab();
    document.querySelector('.screen')?.scrollIntoView({ block:'center' });
  });

  // safety net for mobile IME / swipe-typed / predictive text: these can
  // insert characters via an `input` event without a matching `keydown` for
  // each glyph, so the preventDefault()s above won't have caught them. Drain
  // whatever landed in the hidden field into the same command buffer.
  typer?.addEventListener('input', () => {
    const val = typer.value;
    typer.value = '';
    if(!val || t.activeApp || !t.accepting) return;
    for(const ch of val){ if(t.input.length < 240) t.input += ch; }
    t.dirty = true; dimHint();
  });
}

let hintDimmed = false;
function dimHint(){
  if(hintDimmed) return; hintDimmed = true;
  document.getElementById('hint')?.classList.add('dim');
}

function crash(t){
  t.accepting = false;
  const app = t.activeApp; if(app){ if(app.onExit) app.onExit(); t.activeApp=null; }
  t.crt.triggerDegauss(REDUCED ? 0 : 1.0);
  t.crt.flicker = REDUCED ? 0 : 0.4;
  t.println('', 0.9);
  t.println('*** ILLEGAL OPCODE 0xDEAD AT $F000 ***', 1.3);
  const junk = () => Array.from({length:40},()=>'0123456789ABCDEF@#$%&*'[(Math.random()*22)|0]).join('');
  for(let i=0;i<5;i++) t.println(junk() + '  ' + junk(), 0.6 + Math.random()*0.6);
  t.println('SYSTEM HALTED. AUTO-RECOVERY IN 3...', 1.0);
  setTimeout(()=>{ t.crt.flicker = REDUCED?0:0.10; t.reboot(); }, REDUCED ? 200 : 1600);
}

// ---------- sizing ----------
function fit(t){
  const el = document.querySelector('.screen');
  const r = el.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  t.crt.resize(r.width, r.height, dpr);
}

// ---------- main loop ----------
async function main(){
  const glCanvas = document.getElementById('crt');
  let t;
  try { t = new Terminal(glCanvas); }
  catch(err){
    console.error('MAINFRAME boot error:', err);
    document.querySelector('.screen').innerHTML =
      '<p style="color:#33ff66;font-family:monospace;padding:2rem;text-align:center">CRT offline — ' + (err && err.message || err) + '</p>';
    return;
  }

  try { await document.fonts.load('500 15px "IBM Plex Mono"'); await document.fonts.ready; } catch(_){}

  fit(t);
  // rAF-coalesced resize: a drag-resize or rotate can fire dozens of
  // `resize` events in a row — batch them to one layout read + GL resize
  // per frame instead of hammering getBoundingClientRect() on every event.
  let resizePending = false;
  window.addEventListener('resize', () => {
    if(resizePending) return;
    resizePending = true;
    requestAnimationFrame(() => { resizePending = false; fit(t); });
  }, { passive:true });
  setupInput(t);

  let last = performance.now();
  let time = 0;
  let running = !document.hidden;
  document.addEventListener('visibilitychange', ()=>{
    running = !document.hidden;
    if(running){ last = performance.now(); requestAnimationFrame(loop); }
  });

  function loop(now){
    if(!running) return;
    let dt = (now - last)/1000; last = now;
    if(dt > 0.1) dt = 0.1;
    // reduced motion: freeze the shader clock so the scanline "roll" (its
    // only remaining time-driven motion once flicker/degauss are zeroed)
    // holds still instead of endlessly creeping — a calm tube, not a dead one.
    if(!REDUCED) time += dt;

    // blink
    t.blinkAcc += dt;
    if(t.blinkAcc >= 0.53){ t.blinkAcc = 0; t.blinkOn = !t.blinkOn; if(t.accepting) t.dirty = true; }

    let changed = false;
    if(t.activeApp){
      t.activeApp.update(dt);
      if(t.activeApp.done){ t.stopApp(); }        // hands control back, marks dirty
    }
    if(t.activeApp){
      t.activeApp.draw();                          // redraws the grid every frame
      changed = true;
    } else if(t.dirty){
      t.renderShell();                             // clears t.dirty
      changed = true;
    }

    // accumulation + present run every frame so trails, scanlines and the
    // degauss wobble keep animating even when the source text is static.
    t.crt.render(time, dt, changed || t.crt.degauss > 0);

    requestAnimationFrame(loop);
  }

  boot(t, true);
  requestAnimationFrame(loop);
}

main();
