// The shell: command parser, history, tab-complete and the command set.
// Commands receive the args array and act on the Terminal `t`.

import { Snake, Matrix } from './games.js';

function pad(label, ok='OK'){
  const dots = Math.max(3, 34 - label.length);
  return label + ' ' + '.'.repeat(dots) + ' ' + ok;
}

// --- procedural weather -------------------------------------------------
const CITIES = [
  ['PALO ALTO','CA'],['CHEYENNE MTN','CO'],['REYKJAVÍK','IS'],['MURMANSK','RU'],
  ['CANBERRA','AU'],['GENEVA','CH'],['TSUKUBA','JP'],['BLETCHLEY','UK'],
  ['LOS ALAMOS','NM'],['ARECIBO','PR'],['SVALBARD','NO'],['ANTIBES','FR'],
];
const SKIES = [
  {k:'CLEAR', art:['   \\ | /   ','  -- O --  ','   / | \\   ']},
  {k:'PARTLY CLOUDY', art:['  \\_/  .-.  ',' --O--(   ) ',' / \\  `-´   ']},
  {k:'OVERCAST', art:['  .--.-.   ',' (        ) ',' `-´-´-´-´  ']},
  {k:'RAIN', art:['  .-.-.    ',' (     )   ',"  ' ' ' '  "]},
  {k:'SNOW', art:['  .-.-.    ',' (     )   ','  *  *  *  ']},
  {k:'FOG', art:[' _ _ _ _ _ ',' _ _ _ _ _ ',' _ _ _ _ _ ']},
];
function mulberry(seed){ return function(){ seed|=0; seed=seed+0x6D2B79F5|0; let t=Math.imul(seed^seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function weatherReport(){
  const now = new Date();
  const seed = now.getFullYear()*1000 + Math.floor((now-new Date(now.getFullYear(),0,0))/864e5);
  const r = mulberry(seed);
  const [city,cc] = CITIES[(r()*CITIES.length)|0];
  const sky = SKIES[(r()*SKIES.length)|0];
  const tempC = Math.round(-8 + r()*34);
  const tempF = Math.round(tempC*9/5+32);
  const wind = Math.round(2 + r()*40);
  const dir = ['N','NE','E','SE','S','SW','W','NW'][(r()*8)|0];
  const hum = 30 + ((r()*60)|0);
  const baro = (990 + r()*40).toFixed(1);
  const lines = [];
  lines.push('WEATHER TELETYPE — TELEX RELAY 300 BAUD');
  lines.push('STATION: ' + city + ', ' + cc + '   ' + now.toISOString().slice(0,10));
  lines.push('');
  const info = [
    'CONDITIONS : ' + sky.k,
    'TEMP       : ' + tempC + '°C / ' + tempF + '°F',
    'WIND       : ' + dir + ' ' + wind + ' KM/H',
    'HUMIDITY   : ' + hum + '%',
    'BAROMETER  : ' + baro + ' hPa',
  ];
  for(let i=0;i<3;i++){ lines.push('   ' + sky.art[i] + '    ' + (info[i]||'')); }
  lines.push('                    ' + info[3]);
  lines.push('                    ' + info[4]);
  lines.push('');
  lines.push('* FORECAST GENERATED LOCALLY. NO SATELLITE UPLINK. *');
  return lines;
}

// --- command table ------------------------------------------------------
export function createShell(t){
  const cmds = {};
  const def = (name, help, fn) => { cmds[name] = { help, fn }; };

  def('help', 'list available commands', () => {
    t.println('AVAILABLE COMMANDS', 1.2);
    t.println('');
    const order = ['help','about','guide','ls','cat','weather','snake','matrix','theme','sys','date','whoami','echo','clear','reboot'];
    for(const n of order){
      if(!cmds[n]) continue;
      t.println('  ' + n.padEnd(10) + '  ' + cmds[n].help, 0.85);
    }
    t.println('');
    t.println('  arrows/wasd move · tab completes · ↑↓ recall history', 0.6);
  });

  def('about', 'what this machine is', () => {
    t.printLines([
      'MAINFRAME/OS  —  a working machine, not a picture of one.',
      '',
      'Every character on this display is real phosphor: text is drawn to',
      'an offscreen canvas, then pushed through a WebGL cathode-ray tube.',
      'The curve, the scanlines, the bloom, the way bright pixels smear',
      'and fade — all of it happens in a shader, in real time, over live',
      'output. Type into it. It answers.',
      '',
      'Built as a love letter to the machines that hummed, took a second',
      'to think, and made you feel you were talking to something.',
    ], 0.9);
  });

  def('guide', 'print the build notes (also at /guide)', () => {
    t.printLines([
      'BUILD NOTES — the short version',
      '',
      '1. THE TUBE. A full-screen WebGL pass reads a 720×540 texture of',
      '   the terminal and warps it onto a virtual tube: barrel distort,',
      '   two-frequency scanlines, chromatic bleed at the edges, vignette.',
      '',
      '2. PERSISTENCE. Two framebuffers ping-pong. Each frame the output',
      '   is max(new text, previous × decay). Bright pixels linger and',
      '   fade — real phosphor lag. Turn up the snake and watch it trail.',
      '',
      '3. THE SHELL. A line buffer, a command table, history, tab-complete',
      '   and a handful of easter eggs. Snake and Matrix take over the',
      '   grid and hand it back when you quit.',
      '',
      '4. DEGAUSS. On boot and on crash, a decaying magnetic wobble warps',
      '   the whole field and pulses the brightness — the *fwoomp*.',
      '',
      'A fuller, typeset version lives at  /guide  — open it in a browser.',
    ], 0.88);
  });

  def('ls', 'list the tape catalog', () => {
    t.printLines([
      'VOLUME: SYS0   TAPE 0   16 BLOCKS FREE',
      '',
      'KERNEL   .SYS   4096   1982-03-11',
      'SHELL    .COM   2048   1982-03-11',
      'WEATHER  .DAT    512   1982-06-02',
      'SNAKE    .GAM   1024   1982-04-19',
      'MATRIX   .SCR    768   1982-09-30',
      'README   .TXT    384   1982-03-11',
      'LETTER   .TXT    640   1982-11-24   [ENCRYPTED]',
    ], 0.85);
  });

  def('cat', 'read a file: cat readme', (a) => {
    const f = (a[0]||'').toLowerCase().replace(/\..*$/,'');
    if(f==='readme'){
      t.printLines([
        'README.TXT',
        '',
        'If you are reading this, the tube warmed up and the kernel found',
        'its feet. Good. Feed it commands. It was built to be used.',
        '',
        'The letter is encrypted. It always will be. Some things you build',
        'for one person only.',
      ], 0.88);
    } else if(f==='letter'){
      t.println('LETTER.TXT — [ENCRYPTED]  key not present on this volume.', 0.8);
    } else if(!f){
      t.println('usage: cat <file>   (try: cat readme)', 0.7);
    } else {
      t.println('cat: ' + f.toUpperCase() + ': no such file. try  ls', 0.7);
    }
  });

  def('weather', 'procedural teletype forecast', () => {
    t.printLines(weatherReport(), 0.9);
  });

  def('snake', 'play snake (arrows/wasd, q quits)', () => {
    t.startApp(new Snake(t));
  });

  def('matrix', 'wake up. (any key exits)', () => {
    t.startApp(new Matrix(t));
  });

  def('theme', 'phosphor: theme amber|green|blue', (a) => {
    const name = (a[0]||'').toLowerCase();
    if(!name){ t.println('current phosphor: ' + t.themeName.toUpperCase() + '   usage: theme amber|green|blue', 0.8); return; }
    if(t.setTheme(name)){
      t.println('phosphor set to ' + name.toUpperCase() + (name==='blue'?'  — rare P4 blue-white tube. handle with care.':'.'), 1.0);
    } else {
      t.println('unknown phosphor "' + name + '". choose green, amber or blue.', 0.7);
    }
  });

  def('sys', 'system status', () => {
    const up = ((performance.now()-t.bootAt)/1000).toFixed(1);
    t.printLines([
      'CADENCE SYSTEMS MAINFRAME  MODEL 1982',
      'CPU     : CDX-8  @ 4.77 MHz',
      'CORE    : 16384 KB  (16K WORDS)',
      'DISPLAY : CRT P1 GREEN PHOSPHOR  720×540',
      'UPTIME  : ' + up + ' s',
      'RENDER  : WebGL — ' + (t.renderer||'cathode-ray tube'),
    ], 0.85);
  });

  def('date', 'system clock', () => {
    t.println(new Date().toString().toUpperCase(), 0.9);
  });

  def('whoami', 'who is at the console', () => {
    t.println('OPERATOR  —  clearance: CURIOUS', 0.9);
  });

  def('echo', 'echo text back', (a) => {
    t.println(a.join(' ') || '', 0.9);
  });

  def('clear', 'clear the screen', () => { t.clear(); });

  def('reboot', 'restart with full POST', () => {
    t.reboot();
  });

  // --- easter eggs (hidden from help) ---
  const eggs = {
    wargames: () => t.printLines(['GREETINGS, PROFESSOR FALKEN.','','SHALL WE PLAY A GAME?','','(the only winning move is not to play. try: snake)'], 1.0),
    coffee:   () => t.println('ERROR 418: I AM A MAINFRAME, NOT A TEAPOT.', 0.9),
    hello:    () => t.println('HELLO, OPERATOR. NICE OF YOU TO DROP BY.', 0.9),
    hi:       () => t.println('HELLO, OPERATOR.', 0.9),
    sudo:     () => t.println('nice try. this machine predates root.', 0.8),
    exit:     () => t.println('there is no exit. only  reboot.', 0.8),
    ls_:      null,
    love:     () => t.println('LETTER.TXT remains encrypted. as intended.', 0.8),
    matrix_:  null,
  };

  function run(line){
    const raw = line.trim();
    if(!raw) return;
    t.history.push(raw);
    if(t.history.length > 200) t.history.shift();
    const parts = raw.split(/\s+/);
    const name = parts[0].toLowerCase();
    const args = parts.slice(1);
    if(cmds[name]){ cmds[name].fn(args); return; }
    if(eggs[name]){ eggs[name](); return; }
    t.println("'" + name + "' is not a command. type  help", 0.8);
  }

  const names = Object.keys(cmds);
  function complete(prefix){
    const p = prefix.toLowerCase();
    return names.filter(n => n.startsWith(p));
  }

  return { run, complete, names };
}
