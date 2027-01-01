// In-terminal "apps" that take over the screen grid. Each owns its own timing
// so the main loop just calls update(dt) + draw() every frame and routes keys.

export class Snake {
  constructor(term){
    this.term = term;
    this.name = 'snake';
    this.done = false;
  }
  onEnter(){
    const t = this.term;
    // playfield inside a border, leaving top row for HUD
    this.x0 = 1; this.y0 = 2;
    this.w = t.COLS - 2;
    this.h = t.ROWS - 4;
    const cx = (this.w >> 1), cy = (this.h >> 1);
    this.snake = [{x:cx-1,y:cy},{x:cx-2,y:cy},{x:cx-3,y:cy}];
    this.dir = {x:1,y:0};
    this.pending = null;
    this.grow = 0;
    this.score = 0;
    this.best = Number(localStorage.getItem('mf_snake_best') || 0);
    this.step = 0.075;      // ~13/s, brief-authentic
    this.acc = 0;
    this.state = 'play';    // play | over
    this.blink = 0;
    this.placeFood();
    // longer phosphor trails while the snake is loose — the wow-moment
    t.crt.setDecay(0.86);
  }
  onExit(){ this.term.crt.setDecay(this.term.baseDecay); }

  placeFood(){
    let f;
    do { f = {x:(Math.random()*this.w)|0, y:(Math.random()*this.h)|0}; }
    while(this.snake.some(s=>s.x===f.x&&s.y===f.y));
    this.food = f;
  }

  onKey(e){
    const k = e.key;
    if(this.state === 'over'){
      if(k === 'Enter' || k === ' '){ this.done = true; }
      if(k === 'q' || k === 'Escape'){ this.done = true; }
      return true;
    }
    const d = this.dir;
    if((k==='ArrowUp'||k==='w') && d.y===0) this.pending={x:0,y:-1};
    else if((k==='ArrowDown'||k==='s') && d.y===0) this.pending={x:0,y:1};
    else if((k==='ArrowLeft'||k==='a') && d.x===0) this.pending={x:-1,y:0};
    else if((k==='ArrowRight'||k==='d') && d.x===0) this.pending={x:1,y:0};
    else if(k==='q'||k==='Escape'){ this.done = true; }
    return true;
  }

  update(dt){
    this.blink += dt;
    if(this.state !== 'play') return;
    this.acc += dt;
    while(this.acc >= this.step){
      this.acc -= this.step;
      this.tick();
      if(this.state !== 'play') break;
    }
  }
  tick(){
    if(this.pending){ this.dir = this.pending; this.pending = null; }
    const head = this.snake[0];
    const nx = head.x + this.dir.x, ny = head.y + this.dir.y;
    // walls
    if(nx<0||ny<0||nx>=this.w||ny>=this.h){ return this.gameOver(); }
    // self
    if(this.snake.some((s,i)=> i<this.snake.length-1 && s.x===nx && s.y===ny)){ return this.gameOver(); }
    this.snake.unshift({x:nx,y:ny});
    if(this.food.x===nx && this.food.y===ny){
      this.score += 10;
      this.grow += 1;
      this.placeFood();
      if(this.step > 0.045) this.step -= 0.0022; // accelerate
    }
    if(this.grow>0){ this.grow--; } else { this.snake.pop(); }
  }
  gameOver(){
    this.state = 'over';
    if(this.score > this.best){ this.best = this.score; localStorage.setItem('mf_snake_best', String(this.best)); }
  }

  draw(){
    const t = this.term;
    t.clearScreen();
    // HUD
    t.drawText(1, 0, 'SNAKE', 1.25);
    t.drawText(9, 0, 'SCORE ' + String(this.score).padStart(4,'0'), 1.0);
    t.drawText(24, 0, 'BEST ' + String(this.best).padStart(4,'0'), 0.75);
    t.drawText(t.COLS-16, 0, 'Q TO QUIT', 0.6);
    // border
    const x0=this.x0, y0=this.y0, w=this.w, h=this.h;
    for(let x=-1;x<=w;x++){ t.drawCell(x0+x, y0-1, '─', 0.5); t.drawCell(x0+x, y0+h, '─', 0.5); }
    for(let y=-1;y<=h;y++){ t.drawCell(x0-1, y0+y, '│', 0.5); t.drawCell(x0+w, y0+y, '│', 0.5); }
    t.drawCell(x0-1,y0-1,'┌',0.5); t.drawCell(x0+w,y0-1,'┐',0.5);
    t.drawCell(x0-1,y0+h,'└',0.5); t.drawCell(x0+w,y0+h,'┘',0.5);
    // food (blinks)
    const fb = 0.7 + 0.6*Math.abs(Math.sin(this.blink*6));
    t.drawCell(x0+this.food.x, y0+this.food.y, '◆', fb);
    // snake
    for(let i=0;i<this.snake.length;i++){
      const s = this.snake[i];
      const ch = i===0 ? '█' : (i<3?'▓':'▒');
      const inten = i===0 ? 1.4 : Math.max(0.55, 1.0 - i*0.02);
      t.drawCell(x0+s.x, y0+s.y, ch, inten);
    }
    if(this.state === 'over'){
      const cy = (t.ROWS>>1);
      this.banner(t, cy-1, '  GAME  OVER  ');
      this.banner(t, cy+1, ' SCORE ' + this.score + ' ');
      const blink = (Math.sin(this.blink*4)>0);
      if(blink) this.banner(t, cy+3, ' PRESS ENTER TO RETURN ');
    }
    t.markDirty();
  }
  banner(t,row,str){
    const col = Math.max(0, (t.COLS - str.length)>>1);
    t.drawText(col, row, str, 1.2);
  }
}

export class Matrix {
  constructor(term){
    this.term = term;
    this.name = 'matrix';
    this.done = false;
    this.chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789<>[]{}/*+=$#%&@?!¬|:;.'.split('');
  }
  onEnter(){
    const t = this.term;
    this.cols = new Array(t.COLS);
    for(let c=0;c<t.COLS;c++){
      this.cols[c] = { y: -(Math.random()*t.ROWS)|0, speed: 6+Math.random()*16, acc:0, len: 6+(Math.random()*14|0) };
    }
    this.acc = 0;
    this.hint = 0;
    t.crt.setDecay(0.80);
  }
  onExit(){ this.term.crt.setDecay(this.term.baseDecay); }
  onKey(e){ if(e.key){ this.done = true; } return true; }

  update(dt){
    this.hint += dt;
    const t = this.term;
    for(let c=0;c<this.cols.length;c++){
      const col = this.cols[c];
      col.acc += dt * col.speed;
      while(col.acc >= 1){
        col.acc -= 1;
        col.y++;
        if(col.y - col.len > t.ROWS){
          col.y = -(Math.random()*10)|0;
          col.speed = 6+Math.random()*16;
          col.len = 6+(Math.random()*14|0);
        }
      }
    }
  }
  draw(){
    const t = this.term;
    t.clearScreen();
    const ch = this.chars;
    for(let c=0;c<this.cols.length;c++){
      const col = this.cols[c];
      for(let i=0;i<col.len;i++){
        const y = col.y - i;
        if(y<0||y>=t.ROWS) continue;
        const inten = i===0 ? 1.4 : Math.max(0.12, 0.9 - i*(0.9/col.len));
        const glyph = ch[(Math.random()*ch.length)|0];
        t.drawCell(c, y, glyph, inten);
      }
    }
    if(Math.sin(this.hint*3)>0){
      const msg = ' PRESS ANY KEY TO WAKE UP ';
      t.drawText(Math.max(0,(t.COLS-msg.length)>>1), t.ROWS-1, msg, 0.9);
    }
    t.markDirty();
  }
}
