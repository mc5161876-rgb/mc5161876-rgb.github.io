// A projected field of points. Draw once at the display's pixel density.
(() => {
  const canvas = document.querySelector('.art canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.scale(dpr,dpr);
    const {sin,cos,exp,pow} = Math;
    let seed = 1327;
    function random() {
      seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
      return seed/4294967296;
    }
    const glow = ctx.createRadialGradient(.57*w,.49*h,1,.57*w,.49*h,.51*w);
    glow.addColorStop(0,'#00264e77');
    glow.addColorStop(1,'#00020b00');
    ctx.fillStyle = glow;
    ctx.fillRect(0,0,w,h);
    for (let n=0;n<w*.8;n++) {
      const x = random()*w, y = random()*h;
      ctx.fillStyle = 'rgba(79,162,255,'+random()*.55*sin(y/h*Math.PI)+')';
      ctx.fillRect(x,y,1.3,1.3);
    }
    ctx.globalCompositeOperation='lighter';
    const colors = Array.from({length:50}, (_,i) => {
      const light = i/49;
      return 'rgba('+Math.floor(12+70*light)+','+Math.floor(91+104*light)+',255,'+light+')';
    });
    const columns = Math.round(w/3.1), rows = Math.round(h/3.4);
    const bell = t => exp(-t*t);
    for (let j=0;j<=rows;j++) {
      const z = j/rows;
      for(let i=-columns*.25;i<columns*1.2;i++) {
        const u = i/columns;
        const x = .5+(u-.5)*(.85+z*.3) + z*.13;
        if(x<0 || x>1) continue;
        const ridge = .62 + .13*cos(7*z+.6) - .2*z;
        const peak = bell((x-ridge)/(.147+.045*z));
        const hill = bell((x-.24+.11*cos(z*5))/.16);
        const side = bell((x-.94-.12*cos(5*z))/.145);
        const y = .62+.31*z - (.36+.07*sin(z*7))*peak - .21*hill - .31*side
                  + .094*sin(12*x-6*z+1.2) + .033*cos(17*x+z*6);
        const light = (.38+.45*peak+.13*side+.1*cos(z*12+x*5))*(.8+.18*random())*pow(sin(Math.PI*z),.45);
        const size = .83+1.17*light;
        ctx.fillStyle = colors[Math.max(0,Math.min(49,Math.floor(light*49)))];
        ctx.beginPath();ctx.arc(x*w,y*h,size*.55,0,Math.PI*2);ctx.fill();
      }
    }
  }
  new ResizeObserver(draw).observe(canvas);
})();
