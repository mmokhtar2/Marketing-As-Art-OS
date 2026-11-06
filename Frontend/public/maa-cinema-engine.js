/* MAA Cinema Engine v2.0 */
(() => {
  const CFG = { mode:'showcase', zIndex:-1, fgZ:0, clickPulse:true, trail:true,
    delays:{ calm:[40,90], cinematic:[16,42], showcase:[4,9] } };
  /* v2: motion is controlled by the page (default FULL), not by the OS
     'Animation effects' switch, which browsers expose as prefers-reduced-motion. */
  const MKEY='maa.motion';let MOTION=(window.MAA_CINEMA_MOTION||'full');
  try{const s=localStorage.getItem(MKEY);if(s==='full'||s==='calm'||s==='off')MOTION=s}catch(_){}
  let reduce=MOTION==='off';if(MOTION==='calm')CFG.mode='calm';
  const cv = document.createElement('canvas');
  Object.assign(cv.style,{position:'fixed',inset:0,width:'100%',height:'100%',pointerEvents:'none',zIndex:CFG.zIndex});
  cv.setAttribute('aria-hidden','true'); document.body.prepend(cv);
  const ctx = cv.getContext('2d');
  const fgc=document.createElement('canvas');
  Object.assign(fgc.style,{position:'fixed',inset:0,width:'100%',height:'100%',pointerEvents:'none',zIndex:CFG.fgZ});
  fgc.setAttribute('aria-hidden','true');document.body.appendChild(fgc);
  const fx=fgc.getContext('2d'),fgA=[],fp=[];
  const TAU = Math.PI*2, R=(a,b)=>a+Math.random()*(b-a), gauss=()=>(Math.random()+Math.random()+Math.random()-1.5)*1.33;
  const rgba=(c,a)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`;
  const env=p=>Math.sin(Math.PI*Math.min(1,Math.max(0,p))), ease=p=>p*p*(3-2*p), lerp=(a,b,t)=>a+(b-a)*t;
  const G=[232,176,75], ICE=[150,190,255];
  let W,H,DPR,milky,moonS,clouds=[];

  /* ---------- sprites ---------- */
  function mk(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
  function buildMilky(){
    const D=Math.ceil(Math.hypot(W,H)), c=mk(D,D), x=c.getContext('2d');
    for(let i=0;i<70;i++){const px=R(0,D),py=D/2+gauss()*D*.05,r=R(D*.05,D*.16),g=x.createRadialGradient(px,py,0,px,py,r);
      g.addColorStop(0,'rgba(165,185,255,.04)');g.addColorStop(1,'rgba(165,185,255,0)');x.fillStyle=g;x.fillRect(px-r,py-r,r*2,r*2)}
    for(let i=0;i<16;i++){const px=R(0,D),py=D/2+gauss()*D*.03,r=R(D*.02,D*.06),g=x.createRadialGradient(px,py,0,px,py,r);
      g.addColorStop(0,'rgba(4,7,14,.16)');g.addColorStop(1,'rgba(4,7,14,0)');x.fillStyle=g;x.fillRect(px-r,py-r,r*2,r*2)}
    for(let i=0;i<4500;i++){const px=R(0,D),py=D/2+gauss()*D*.055,w=Math.random()<.04?2:1;
      x.fillStyle=`rgba(${215+R(0,40)|0},${220+R(0,30)|0},255,${R(.12,.7)})`;x.fillRect(px,py,w,w)}
    milky=c;
  }
  function buildMoon(){
    const c=mk(200,200),x=c.getContext('2d'),g=x.createRadialGradient(90,90,5,100,100,62);
    g.addColorStop(0,'#fff8e6');g.addColorStop(1,'#d9cfb4');x.fillStyle=g;x.beginPath();x.arc(100,100,60,0,TAU);x.fill();
    for(let i=0;i<16;i++){const a=R(0,TAU),r=R(0,45);x.fillStyle=`rgba(120,115,105,${R(.1,.25)})`;x.beginPath();x.arc(100+Math.cos(a)*r,100+Math.sin(a)*r,R(3,10),0,TAU);x.fill()}
    x.globalCompositeOperation='destination-out';x.beginPath();x.arc(100+R(26,58)*(Math.random()<.5?1:-1),100,60,0,TAU);x.fill();
    moonS=c;
  }
  function buildClouds(){
    clouds=[];
    for(let k=0;k<5;k++){
      const c=mk(720,240),x=c.getContext('2d');
      for(let i=0;i<46;i++){const px=R(60,660),py=120+gauss()*34,r=R(34,90),g=x.createRadialGradient(px,py,0,px,py,r);
        g.addColorStop(0,'rgba(150,170,215,.11)');g.addColorStop(1,'rgba(150,170,215,0)');x.fillStyle=g;x.fillRect(px-r,py-r,r*2,r*2)}
      clouds.push({s:c,x:R(-300,W),y:R(H*.1,H*.85),sc:R(.9,2.1),v:R(5,13)*(Math.random()<.5?-1:1),a:R(.35,.7)});
    }
  }
  function resize(){DPR=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;cv.width=W*DPR;cv.height=H*DPR;fgc.width=W*DPR;fgc.height=H*DPR;ctx.setTransform(DPR,0,0,DPR,0,0);buildMilky();buildClouds()}
  let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(resize,150)});resize();buildMoon();

  /* ---------- state ---------- */
  const stars=Array.from({length:300},(_,i)=>({x:Math.random(),y:Math.random(),z:R(.2,1),p:R(0,TAU),s:R(.5,1.6),
    c:[[255,255,255],[190,210,255],[255,226,190]][Math.random()*3|0],big:i<12}));
  let mx=0,my=0,tx=0,ty=0,px=-999,py=-999,lastMove=-99;
  const MOODS=[[[110,160,255],G],[[150,120,255],[255,150,130]],[[80,200,200],G],[[100,140,255],[200,160,255]]];
  let cA=[...MOODS[0][0]],cB=[...MOODS[0][1]],tA=cA,tB=cB;
  (function mood(){setTimeout(()=>{const m=MOODS[Math.random()*MOODS.length|0];tA=m[0];tB=m[1];mood()},R(50,90)*1000)})();
  const parts=[],smoke=[];
  const spark=(x,y,vx,vy,life,size,c)=>parts.push({x,y,vx,vy,life,max:life,size,c});
  const puff=(x,y,vx,vy,life,size)=>smoke.push({x,y,vx,vy,life,max:life,size});

  function background(t,dt){
    for(let j=0;j<3;j++){cA[j]+=(tA[j]-cA[j])*dt*.05;cB[j]+=(tB[j]-cB[j])*dt*.05}
    mx+=(tx-mx)*.03;my+=(ty-my)*.03;
    const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#03060d');g.addColorStop(.6,'#071022');g.addColorStop(1,'#0b1634');
    ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
    ctx.save();ctx.translate(W/2-mx*18,H/2-my*18);ctx.rotate(-.55+t*.0006);ctx.globalAlpha=.6;ctx.drawImage(milky,-milky.width/2,-milky.height/2);ctx.restore();
    const blob=(x,y,r,c,a)=>{const rg=ctx.createRadialGradient(x,y,0,x,y,r);rg.addColorStop(0,rgba(c,a));rg.addColorStop(1,rgba(c,0));ctx.fillStyle=rg;ctx.fillRect(0,0,W,H)};
    blob(W*(.25+.08*Math.sin(t/14)),H*(.3+.06*Math.cos(t/11)),Math.max(W,H)*.5,cA,.07);
    blob(W*(.78+.07*Math.cos(t/17)),H*(.78+.05*Math.sin(t/13)),Math.max(W,H)*.45,cB,.05);
    for(const s of stars){
      const x=((s.x*W-mx*45*s.z)%W+W)%W,y=((s.y*H-my*45*s.z-SC.y*s.z)%H+H)%H,a=(.3+.7*(.5+.5*Math.sin(t*s.s+s.p)))*s.z,sz=s.z*(s.big?2.4:1.6);
      ctx.fillStyle=rgba(s.c,a);ctx.fillRect(x,y,sz,sz);
      if(Math.abs(SC.v)>3){const L=Math.max(-70,Math.min(70,SC.v*s.z*2.4));ctx.strokeStyle=rgba(s.c,a*.5);ctx.lineWidth=sz*.7;ctx.beginPath();ctx.moveTo(x+sz/2,y);ctx.lineTo(x+sz/2,y+L);ctx.stroke()}
      if(s.big){ctx.strokeStyle=rgba(s.c,a*.35);ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(x-9,y+sz/2);ctx.lineTo(x+9+sz,y+sz/2);ctx.moveTo(x+sz/2,y-9);ctx.lineTo(x+sz/2,y+9+sz);ctx.stroke()}
    }
    mesh(t,dt);
    for(const c of clouds){c.x+=c.v*dt;const w=720*c.sc;if(c.v>0&&c.x>W+50)c.x=-w;if(c.v<0&&c.x<-w-50)c.x=W;
      ctx.globalAlpha=c.a;ctx.drawImage(c.s,c.x,c.y,w,240*c.sc)}ctx.globalAlpha=1;
  }
  function drawParts(dt){
    for(let i=smoke.length-1;i>=0;i--){const q=smoke[i];q.life-=dt;if(q.life<=0){smoke.splice(i,1);continue}
      q.x+=q.vx*dt;q.y+=q.vy*dt;q.vx*=.99;q.vy*=.99;const k=q.life/q.max;
      ctx.fillStyle=`rgba(200,212,235,${.2*k*Math.min(1,(1-k)*8)})`;ctx.beginPath();ctx.arc(q.x,q.y,q.size*(1+(1-k)*5),0,TAU);ctx.fill()}
    ctx.globalCompositeOperation='lighter';
    for(let i=parts.length-1;i>=0;i--){const q=parts[i];q.life-=dt;if(q.life<=0){parts.splice(i,1);continue}
      q.x+=q.vx*dt;q.y+=q.vy*dt;const k=q.life/q.max;ctx.fillStyle=rgba(q.c,k*.85);ctx.beginPath();ctx.arc(q.x,q.y,q.size*(.4+k),0,TAU);ctx.fill()}
    ctx.globalCompositeOperation='source-over';
  }

  /* ---------- rocket ---------- */
  function body(c,full){
    const gr=c.createLinearGradient(-6,0,6,0);gr.addColorStop(0,'#f4f7fc');gr.addColorStop(.55,'#cfd7e4');gr.addColorStop(1,'#6f7b92');
    c.fillStyle=gr;c.beginPath();c.moveTo(0,-46);c.quadraticCurveTo(6,-36,6,-26);c.lineTo(6,-8);c.lineTo(-6,-8);c.lineTo(-6,-26);c.quadraticCurveTo(-6,-36,0,-46);c.fill();
    c.fillStyle='#161c28';c.fillRect(-6,-8,12,5);
    if(full){c.fillStyle=gr;c.fillRect(-6,-3,12,36);c.fillStyle='#161c28';c.fillRect(-5,33,10,3);
      c.beginPath();c.moveTo(-3.5,36);c.lineTo(3.5,36);c.lineTo(5,41);c.lineTo(-5,41);c.fill();c.fillRect(-9,-2,3,6);c.fillRect(6,-2,3,6)}
    else{c.beginPath();c.moveTo(-3,-3);c.lineTo(3,-3);c.lineTo(5.5,3);c.lineTo(-5.5,3);c.fill()}
    c.fillStyle='rgba(232,176,75,.9)';c.fillRect(-6,-30,12,1.2);
  }
  function flame(c,y0,len,w,warm){
    c.globalCompositeOperation='lighter';
    const gl=c.createRadialGradient(0,y0,0,0,y0,40);gl.addColorStop(0,warm?'rgba(255,180,90,.5)':'rgba(170,200,255,.5)');gl.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=gl;c.fillRect(-40,y0-40,80,80);
    for(const [k,al] of [[1,.55],[.55,.9]]){
      const L=len*k,ww=w*k,g=c.createLinearGradient(0,y0,0,y0+L);
      g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.3,warm?`rgba(255,205,130,${al})`:`rgba(190,215,255,${al})`);g.addColorStop(.7,warm?`rgba(255,110,40,${al*.4})`:`rgba(110,150,255,${al*.35})`);g.addColorStop(1,'rgba(255,80,20,0)');
      c.fillStyle=g;c.beginPath();c.moveTo(-ww,y0);c.quadraticCurveTo(-ww*.6,y0+L*.5,0,y0+L);c.quadraticCurveTo(ww*.6,y0+L*.5,ww,y0);c.fill();
    }
    c.globalCompositeOperation='source-over';
  }
  function rocket(){
    const left=Math.random()<.5,sx=left?R(-10,W*.1):R(W*.9,W+10),sy=H+30,ex=left?R(W*.55,W*.9):R(W*.1,W*.45),ey=-150,
      cx=sx+(left?1:-1)*R(W*.03,W*.12),cy=H*R(.35,.55);let sep=false;
    return{dur:12,draw(p,dt){
      const u=Math.pow(p,1.7),a=1-u,b=2*a*u,c2=u*u,x=a*a*sx+b*cx+c2*ex,y=a*a*sy+b*cy+c2*ey,
        dx=2*a*(cx-sx)+2*u*(ex-cx),dy=2*a*(cy-sy)+2*u*(ey-cy),L=Math.hypot(dx,dy)||1,ux=dx/L,uy=dy/L,ang=Math.atan2(dy,dx)+Math.PI/2,s=1.2-.65*p,st2=p>.5;
      if(p<.3){const g=ctx.createRadialGradient(sx,sy-20,0,sx,sy-20,400),k=(1-p/.3);g.addColorStop(0,`rgba(255,190,110,${.45*k})`);g.addColorStop(1,'rgba(255,190,110,0)');ctx.fillStyle=g;ctx.fillRect(sx-400,sy-420,800,800)}
      const ny=(st2?3:41)*s,nx=x-Math.sin(ang)*ny,nyy=y+Math.cos(ang)*ny;
      for(let k=0;k<2;k++)puff(nx+R(-3,3),nyy+R(-3,3),-ux*R(10,40)+R(-14,14),-uy*R(10,40)+R(-14,14),R(3.5,6),R(2,4.5)*s);
      if(Math.random()<.5)spark(nx,nyy,-ux*R(60,160)+R(-30,30),-uy*R(60,160)+R(-30,30),R(.4,.9),R(.8,1.6),G);
      if(!sep&&p>=.5){sep=true;
        for(let i=0;i<20;i++)spark(x,y,R(-70,70),R(-70,70),R(.5,1.2),R(1,2.4),[255,230,190]);
        let bx=x,by=y,vx=-ux*30+(left?-25:25),vy=-uy*30+25,rot=ang,w=R(-.6,.6);
        active.push({t:0,dur:7,draw(bp,bdt){vy+=26*bdt;bx+=vx*bdt;by+=vy*bdt;rot+=w*bdt;if(Math.random()<.15)puff(bx,by,R(-8,8),R(-8,8),R(1.5,3),R(1.5,3));
          ctx.save();ctx.globalAlpha=Math.max(0,1-bp*bp);ctx.translate(bx,by);ctx.rotate(rot);ctx.scale(s,s);
          const gr=ctx.createLinearGradient(-6,0,6,0);gr.addColorStop(0,'#f4f7fc');gr.addColorStop(1,'#6f7b92');ctx.fillStyle=gr;ctx.fillRect(-6,-3,12,36);
          ctx.fillStyle='#161c28';ctx.fillRect(-5,33,10,3);ctx.fillRect(-9,-2,3,6);ctx.fillRect(6,-2,3,6);ctx.restore()}});
      }
      ctx.save();ctx.translate(x,y);ctx.rotate(ang);ctx.scale(s,s);
      ctx.shadowColor='rgba(232,176,75,.35)';ctx.shadowBlur=14;body(ctx,!st2);ctx.shadowBlur=0;
      flame(ctx,st2?3:41,(st2?44:78)*(.85+Math.random()*.3),st2?5.5:6.5,!st2);ctx.restore();
    }};
  }

  /* ---------- streaks ---------- */
  function streak(ion){
    const ang=R(.35,.8),dir=Math.random()<.5?-1:1,dx=dir*Math.cos(ang),dy=Math.sin(ang),sx=dir<0?R(W*.4,W*1.05):R(-W*.05,W*.6),sy=R(-30,H*.4),
      dist=ion?R(W*.3,W*.5):R(W*.35,W*.7),dur=ion?8:R(1.1,1.9),len=ion?R(260,420):R(110,230);
    return{dur,draw(p,dt){
      const x=sx+dx*dist*p,y=sy+dy*dist*p,e=Math.min(1,p*8)*(1-p);ctx.lineCap='round';
      const g=ctx.createLinearGradient(x,y,x-dx*len,y-dy*len);g.addColorStop(0,rgba(ion?ICE:[255,245,225],e));g.addColorStop(1,rgba(ion?ICE:G,0));
      ctx.strokeStyle=g;ctx.lineWidth=ion?2.4:1.5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-dx*len,y-dy*len);ctx.stroke();
      ctx.lineWidth=ion?7:4;ctx.globalAlpha=.15;ctx.stroke();ctx.globalAlpha=1;
      if(ion){const g2=ctx.createLinearGradient(x,y,x-dx*len,y-dy*len);g2.addColorStop(0,rgba(G,e*.6));g2.addColorStop(1,rgba(G,0));ctx.strokeStyle=g2;ctx.lineWidth=3;
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x-dx*len*.5-dy*50,y-dy*len*.5+dx*50,x-dx*len*.9-dy*90,y-dy*len*.9+dx*90);ctx.stroke()}
      const hg=ctx.createRadialGradient(x,y,0,x,y,ion?16:9);hg.addColorStop(0,`rgba(255,255,255,${e})`);hg.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=hg;ctx.fillRect(x-16,y-16,32,32);
    }};
  }

  /* ---------- icon layer ---------- */
  const ICONS=[
    c=>{c.moveTo(0,-11);c.lineTo(2.2,-2.2);c.lineTo(11,0);c.lineTo(2.2,2.2);c.lineTo(0,11);c.lineTo(-2.2,2.2);c.lineTo(-11,0);c.lineTo(-2.2,-2.2);c.closePath()},
    c=>{c.moveTo(-6,-8);c.lineTo(6,-8);c.lineTo(11,-2);c.lineTo(0,10);c.lineTo(-11,-2);c.closePath();c.moveTo(-11,-2);c.lineTo(11,-2);c.moveTo(-3,-8);c.lineTo(-5,-2);c.lineTo(0,10);c.lineTo(5,-2);c.lineTo(3,-8)},
    c=>{c.arc(0,0,6,0,TAU);c.moveTo(12*Math.cos(-.35),12*Math.sin(-.35));c.ellipse(0,0,12,3.5,-.35,0,TAU)},
    c=>{c.moveTo(-10,8);c.lineTo(-4,0);c.lineTo(1,4);c.lineTo(9,-7);c.moveTo(4,-7);c.lineTo(9,-7);c.lineTo(9,-2)},
    c=>{c.moveTo(-11,0);c.quadraticCurveTo(0,-10,11,0);c.quadraticCurveTo(0,10,-11,0);c.moveTo(3.5,0);c.arc(0,0,3.5,0,TAU)},
    c=>{c.arc(0,0,10,0,TAU);c.moveTo(0,-7);c.lineTo(2.5,0);c.lineTo(0,7);c.lineTo(-2.5,0);c.closePath()},
    c=>{for(let k=0;k<3;k++){const a=k*Math.PI/3;c.moveTo(11*Math.cos(a),11*Math.sin(a));c.ellipse(0,0,11,4,a,0,TAU)}},
    c=>{c.moveTo(0,-11);c.quadraticCurveTo(5,-5,4,6);c.lineTo(-4,6);c.quadraticCurveTo(-5,-5,0,-11);c.moveTo(4,3);c.lineTo(8,9);c.lineTo(4,7);c.moveTo(-4,3);c.lineTo(-8,9);c.lineTo(-4,7);c.moveTo(1.8,-3);c.arc(0,-3,1.8,0,TAU)}
  ];

  /* ---------- moments ---------- */
  const FX={
    rocket,
    meteor:()=>streak(false), comet:()=>streak(true),
    shower(){let acc=0,nx=0;return{dur:6,draw(p,dt){acc+=dt;if(acc>nx){acc=0;nx=R(.15,.8);trigger('meteor',true)}}}},
    glyph(){
      const ic=ICONS[Math.random()*ICONS.length|0],sz=R(36,72),x=R(W*.08,W*.92),y=R(H*.1,H*.85),vx=R(-9,9),vy=R(-12,-2),rot=R(-.4,.4),rs=R(-.05,.05),dur=R(8,12),col=Math.random()<.7?G:[190,215,255];let burst=false;
      return{dur,draw(p){
        const k=sz/24,d=Math.min(1,p/.28),e=p<.8?1:Math.max(0,1-(p-.8)/.2),X=x+vx*p*dur,Y=y+vy*p*dur+Math.sin(p*9)*4,gs=k*(1+Math.max(0,p-.8)*.8);
        const hg=ctx.createRadialGradient(X,Y,0,X,Y,sz*1.3);hg.addColorStop(0,rgba(col,.12*e*d));hg.addColorStop(1,rgba(col,0));ctx.fillStyle=hg;ctx.fillRect(X-sz*1.3,Y-sz*1.3,sz*2.6,sz*2.6);
        ctx.save();ctx.translate(X,Y);ctx.rotate(rot+rs*p*dur);ctx.scale(gs,gs);ctx.lineWidth=1.3/k;ctx.lineCap=ctx.lineJoin='round';
        ctx.strokeStyle=rgba(col,.9*e);ctx.shadowColor=rgba(col,.9);ctx.shadowBlur=14;ctx.setLineDash([140,140]);ctx.lineDashOffset=140*(1-ease(d));
        ctx.beginPath();ic(ctx);ctx.stroke();ctx.restore();
        if(p>.8&&!burst){burst=true;for(let i=0;i<24;i++){const a=R(0,TAU),sp=R(20,90);spark(X,Y,Math.cos(a)*sp,Math.sin(a)*sp,R(.6,1.4),R(1,2),col)}}
      }};
    },
    moon(){const k=R(.7,1.2)*Math.min(W,H)/800,by=H*R(.45,.65),amp=H*R(.25,.4),dir=Math.random()<.5?1:-1;
      return{dur:30,draw(p){const a=Math.min(1,env(p)*3),x=dir>0?lerp(-.05*W,1.05*W,p):lerp(1.05*W,-.05*W,p),y=by-Math.sin(p*Math.PI)*amp,r=170*k;
        const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(255,240,210,${.2*a})`);g.addColorStop(1,'rgba(255,240,210,0)');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
        ctx.globalAlpha=.92*a;ctx.drawImage(moonS,x-100*k,y-100*k,200*k,200*k);ctx.globalAlpha=1}}},
    aurora(){const y=R(H*.12,H*.38),h=R(H*.28,H*.42),ph=R(0,6),hue=Math.random()<.6?[90,230,170]:[150,120,255];
      return{dur:14,draw(p){const e=env(p)*.2,n=34,cw=W/n;ctx.globalCompositeOperation='lighter';
        for(let i=0;i<n;i++){const yy=y+Math.sin(i*.35+p*4+ph)*26,hh=h*(.55+.45*Math.sin(i*.21+p*3+ph*2)),g=ctx.createLinearGradient(0,yy-hh,0,yy+30);
          g.addColorStop(0,rgba(hue,0));g.addColorStop(.55,rgba(hue,e));g.addColorStop(.9,rgba(G,e*.5));g.addColorStop(1,rgba(G,0));ctx.fillStyle=g;ctx.fillRect(i*cw,yy-hh,cw+1,hh+30)}
        ctx.globalCompositeOperation='source-over'}}},
    satellites(){const n=R(5,9)|0,dir=Math.random()<.5?1:-1,y0=R(H*.1,H*.6),sl=R(-.12,.12);
      return{dur:16,draw(p){for(let i=0;i<n;i++){const x=(dir>0?-40:W+40)+dir*(p*(W+120)-i*16),y=y0+x*sl,tw=.6+.4*Math.sin(p*40+i*2);
        ctx.fillStyle=`rgba(255,248,230,${.75*tw})`;ctx.beginPath();ctx.arc(x,y,1.5,0,TAU);ctx.fill();
        const g=ctx.createRadialGradient(x,y,0,x,y,6);g.addColorStop(0,`rgba(255,240,210,${.25*tw})`);g.addColorStop(1,'rgba(255,240,210,0)');ctx.fillStyle=g;ctx.fillRect(x-6,y-6,12,12)}}}},
    orbit(){const cx=R(W*.25,W*.75),cy=R(H*.25,H*.7),rx=R(W*.22,W*.38),ry=rx*R(.25,.4),rot=R(-.5,.5),dir=Math.random()<.5?1:-1;
      return{dur:9,draw(p){const e=env(p);ctx.save();ctx.translate(cx,cy);ctx.rotate(rot);ctx.strokeStyle=rgba(G,.22*e);ctx.lineWidth=1;ctx.setLineDash([2,7]);
        ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,TAU);ctx.stroke();ctx.setLineDash([]);const th=dir*p*TAU*1.1,x=Math.cos(th)*rx,y=Math.sin(th)*ry,
        rg=ctx.createRadialGradient(x,y,0,x,y,20);rg.addColorStop(0,rgba(G,.9*e));rg.addColorStop(1,rgba(G,0));ctx.fillStyle=rg;ctx.fillRect(x-20,y-20,40,40);
        ctx.fillStyle=`rgba(255,255,255,${e})`;ctx.beginPath();ctx.arc(x,y,2.4,0,TAU);ctx.fill();ctx.restore()}}},
    constellation(){const n=8,ox=R(W*.15,W*.6),oy=R(H*.12,H*.5),pts=[];for(let i=0;i<n;i++)pts.push([ox+i*R(40,75),oy+R(-70,70)]);
      return{dur:8,draw(p){const e=env(Math.min(1,p*1.15)),prog=Math.min(1,p/.6)*(n-1);ctx.strokeStyle=rgba(G,.45*e);ctx.lineWidth=1;ctx.beginPath();
        for(let i=0;i<n-1;i++){const f=Math.min(1,Math.max(0,prog-i));if(!f)break;const a=pts[i],b=pts[i+1];ctx.moveTo(a[0],a[1]);ctx.lineTo(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f)}ctx.stroke();
        pts.forEach((q,i)=>{if(prog<i-.2)return;const pu=1+.4*Math.sin(p*18+i);ctx.fillStyle=`rgba(255,240,210,${e})`;ctx.beginPath();ctx.arc(q[0],q[1],2.4*pu,0,TAU);ctx.fill();
          ctx.strokeStyle=rgba(G,.35*e);ctx.beginPath();ctx.arc(q[0],q[1],7*pu,0,TAU);ctx.stroke()})}}},
    horizon(){const side=R(.3,.7);
      return{dur:15,draw(p){const e=env(p),r=W*1.6,cx=W/2,cy=H+r-90*e,g=ctx.createRadialGradient(cx,cy,r*.985,cx,cy,r*1.03);
        g.addColorStop(0,'rgba(80,140,255,0)');g.addColorStop(.45,`rgba(110,170,255,${.5*e})`);g.addColorStop(.7,`rgba(60,110,220,${.18*e})`);g.addColorStop(1,'rgba(40,80,200,0)');
        ctx.fillStyle=g;ctx.fillRect(0,H-260,W,260);ctx.fillStyle=`rgba(3,6,12,${.92*e})`;ctx.beginPath();ctx.arc(cx,cy,r*.985,0,TAU);ctx.fill();
        const sx=W*(side-.2+p*.4),sy=cy-Math.sqrt(Math.max(0,r*r*.97-(sx-cx)*(sx-cx))),fa=Math.pow(env(p),2),fg=ctx.createRadialGradient(sx,sy,0,sx,sy,200);
        ctx.globalCompositeOperation='lighter';fg.addColorStop(0,`rgba(255,235,190,${.8*fa})`);fg.addColorStop(.25,`rgba(232,176,75,${.3*fa})`);fg.addColorStop(1,'rgba(232,176,75,0)');ctx.fillStyle=fg;ctx.fillRect(sx-200,sy-200,400,400);
        ctx.fillStyle=`rgba(255,235,190,${.35*fa})`;ctx.fillRect(sx-300,sy-.7,600,1.4);ctx.globalCompositeOperation='source-over'}}},
    ripple(x=R(W*.15,W*.85),y=R(H*.2,H*.8),small){
      if(small)for(let i=0;i<10;i++){const a=R(0,TAU),s=R(30,110);spark(x,y,Math.cos(a)*s,Math.sin(a)*s,R(.5,1),R(1,2),G)}
      return{dur:small?1.6:4.5,draw(p){for(let i=0;i<3;i++){const q=Math.max(0,p-i*.16);if(!q)continue;ctx.strokeStyle=rgba(G,(1-q)*(small?.5:.28));ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,q*(small?90:260),0,TAU);ctx.stroke()}}}}
  };

  /* ---------- loop + scheduler (deliberately irregular) ---------- */
  const active=[];let last=performance.now(),t0=last,next=0,lastFx='',paused=false;
  const weights=[['meteor',4],['shower',1],['comet',2],['rocket',2],['moon',1],['aurora',2],['satellites',2],['orbit',1],['constellation',2],['horizon',1],['glyph',5],['ripple',1]].map(w=>[w[0],w[1]*R(.6,1.6)]);
  function pick(){const pool=weights.filter(w=>w[0]!==lastFx),tot=pool.reduce((s,w)=>s+w[1],0);let r=Math.random()*tot;for(const w of pool)if((r-=w[1])<=0)return w[0];return 'meteor'}
  function trigger(name,...a){if(reduce||!FX[name])return;const f=FX[name](...a);f.t=0;(f.fg?fgA:active).push(f);lastFx=name}
  const delay=()=>{const d=CFG.delays[CFG.mode];return R(d[0],d[1])*(Math.random()<.2?.35:1)};
  function frame(now){
    requestAnimationFrame(frame);
    if(paused||document.hidden){last=now;return}
    const dt=Math.min(.05,(now-last)/1000);last=now;const t=(now-t0)/1000;
    qualityTick(dt);scrollTick();
    if(reduce){if(!staticDrawn){background(0,0);staticDrawn=true}return}
    background(t,dt);thinkTick();
    if(!reduce){
      next-=dt;if(next<=0&&active.length<3){trigger(pick());next=delay();if(Math.random()<.12){const n2=pick();setTimeout(()=>trigger(n2),R(1,3)*1000)}}
      drawParts(dt);
      for(let i=active.length-1;i>=0;i--){const f=active[i];f.t+=dt;const p=f.t/f.dur;if(p>=1){active.splice(i,1);continue}f.draw(p,dt)}
      fgFrame(dt);if(CFG.trail&&t-lastMove<2.5){const g=ctx.createRadialGradient(px,py,0,px,py,140);g.addColorStop(0,`rgba(232,176,75,${.07*(1-(t-lastMove)/2.5)})`);g.addColorStop(1,'rgba(232,176,75,0)');ctx.fillStyle=g;ctx.fillRect(px-140,py-140,280,280)}
    }
  }
  next=reduce?0:R(2,4);requestAnimationFrame(frame);

  addEventListener('pointermove',e=>{tx=e.clientX/W-.5;ty=e.clientY/H-.5;px=e.clientX;py=e.clientY;lastMove=(performance.now()-t0)/1000;
    if(CFG.trail&&!reduce&&Math.random()<.35)spark(px,py,R(-12,12),R(-12,12),R(.6,1.1),R(.8,1.8),G)});
  if(CFG.clickPulse)addEventListener('pointerdown',e=>trigger('ripple',e.clientX,e.clientY,true));

  /* ---------- BRAND LAYER: front canvas, your six icons ---------- */
  const B=[58,167,255],Gd=[246,220,154],circ=(x,y,r)=>`M ${x-r} ${y} a ${r} ${r} 0 1 0 ${2*r} 0 a ${r} ${r} 0 1 0 ${-2*r} 0`;
  const ICO={
    understand:[['s',B,7,circ(50,50,42)],['s',Gd,8,'M 32 38 C 32 23, 68 23, 68 38 C 68 53, 50 49, 50 64'],['f',Gd,0,circ(50,76,4.5)]],
    discover:[['s',Gd,7,circ(43,43,25)],['s',Gd,8,'M 61 61 L 83 83'],['f',B,0,'M 43 28 C 43 37, 34 43, 25 43 C 34 43, 43 49, 43 58 C 43 49, 52 43, 61 43 C 52 43, 43 37, 43 28 Z']],
    decide:[['s',B,7,circ(50,50,42)],['f',Gd,0,'M 50 18 L 62 48 L 54 48 L 72 68 L 62 76 L 50 54 L 38 76 L 28 68 L 46 48 L 38 48 Z']],
    create:[['s',Gd,6,'M 22 72 L 64 30 L 73 39 L 31 81 Z'],['s',Gd,5,'M 55 39 L 64 48'],['s',B,7,'M 22 89 L 78 89'],['f',Gd,0,'M 22 72 L 18 85 L 31 81 Z'],['f',B,0,'M 79 14 L 86 21 L 79 28 L 72 21 Z']],
    learn:[['s',Gd,7,'M 50 18 L 88 34 L 50 50 L 12 34 Z'],['s',B,7,'M 27 42 V 64 C 27 76, 73 76, 73 64 V 42'],['s',Gd,5,'M 78 39 V 67']],
    succeed:[['s',Gd,7,'M 27 24 H 73 V 46 C 73 63, 61 70, 50 70 C 39 70, 27 63, 27 46 Z'],['s',Gd,6,'M 27 30 H 15 C 9 30, 9 52, 15 52 H 27'],['s',Gd,6,'M 73 30 H 85 C 91 30, 91 52, 85 52 H 73'],['s',Gd,7,'M 50 70 L 50 82'],['s',B,7,'M 31 82 L 69 82']]
  };
  Object.values(ICO).forEach(a=>a.forEach(q=>q.push(new Path2D(q[3]))));
  const BR=Object.keys(ICO),clamp=(v)=>Math.min(1,Math.max(0,v));
  function drawIcon(c,name,cx,cy,size,d,al,glow){
    const it=ICO[name];c.save();c.translate(cx-size/2,cy-size/2);c.scale(size/100,size/100);c.lineCap=c.lineJoin='round';
    it.forEach((q,i)=>{c.shadowColor=rgba(q[1],.9);c.shadowBlur=glow;
      if(q[0]==='s'){c.strokeStyle=rgba(q[1],al);c.lineWidth=q[2];c.setLineDash([300,300]);c.lineDashOffset=300*(1-ease(clamp(d*1.5-i*.12)));c.stroke(q[4])}
      else{c.fillStyle=rgba(q[1],al*clamp((d-.5)/.4));c.fill(q[4])}});
    c.restore();
  }
  const SRC=window.MAA_ICON_SRC||{},IM={},IMN=Object.keys(SRC),ALL=BR.concat(IMN);
  // Load SVG data URIs through same-origin Blob URLs. This avoids browser
  // restrictions some embedded/hosted canvas contexts apply to data-URI SVGs.
  function loadIconImage(name, source) {
    const img = new Image();
    IM[name] = img;
    img.decoding = 'async';
    img.onload = () => {
      // Keep the image available to drawImage; the temporary URL can be released.
      if (img.__maaObjectURL) {
        URL.revokeObjectURL(img.__maaObjectURL);
        img.__maaObjectURL = null;
      }
    };
    img.onerror = () => {
      // Fallback to the original URI if a browser rejects the Blob representation.
      if (img.__maaObjectURL) {
        URL.revokeObjectURL(img.__maaObjectURL);
        img.__maaObjectURL = null;
      }
      if (img.src !== source) {
        img.onload = null;
        img.onerror = null;
        img.src = source;
      }
    };
    if (/^data:image\/svg\+xml/i.test(source)) {
      try {
        const comma = source.indexOf(',');
        const header = source.slice(0, comma);
        const payload = source.slice(comma + 1);
        const svgText = /;base64/i.test(header)
          ? atob(payload)
          : decodeURIComponent(payload);
        const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
        img.__maaObjectURL = URL.createObjectURL(blob);
        img.src = img.__maaObjectURL;
      } catch (_) {
        img.src = source;
      }
    } else {
      img.src = source;
    }
  }
  IMN.forEach(name => loadIconImage(name, SRC[name]));
  function drawImgIcon(c,n,cx,cy,size,d,al,glow){
    const im=IM[n];if(!im||!im.complete||!im.naturalWidth||d<=0)return;
    const x=cx-size/2,y=cy-size/2,k=ease(clamp(d));
    c.save();c.beginPath();c.rect(x-12,y-12,size+24,k>=1?size+24:size*k+12);c.clip();
    c.globalAlpha=al;c.shadowColor='rgba(232,176,75,.55)';c.shadowBlur=glow;c.drawImage(im,x,y,size,size);c.restore();
    if(k<1){const sy=y+size*k,g=c.createLinearGradient(x-10,0,x+size+10,0);
      g.addColorStop(0,rgba(B,0));g.addColorStop(.5,rgba(B,.9*al));g.addColorStop(1,rgba(B,0));
      c.strokeStyle=g;c.lineWidth=1.6;c.beginPath();c.moveTo(x-10,sy);c.lineTo(x+size+10,sy);c.stroke();
      const g2=c.createLinearGradient(0,sy-26,0,sy);g2.addColorStop(0,rgba(B,0));g2.addColorStop(1,rgba(B,.16*al));c.fillStyle=g2;c.fillRect(x-10,sy-26,size+20,26)}
  }
  function drawAny(c,n,cx,cy,s,d,al,g){ICO[n]?drawIcon(c,n,cx,cy,s,d,al,g):drawImgIcon(c,n,cx,cy,s,d,al,g)}
  const sparkF=(x,y,vx,vy,life,size,c)=>fp.push({x,y,vx,vy,life,max:life,size,c});
  const burstF=(x,y,n,c1,c2)=>{for(let i=0;i<n;i++){const a=R(0,TAU),s=R(20,100);sparkF(x,y,Math.cos(a)*s,Math.sin(a)*s,R(.6,1.4),R(1,2.2),Math.random()<.5?c1:c2)}};

  /* hover: light runs around the element edge */
  const hov=new Map(),nr=r=>r.width!==undefined?{x:r.left,y:r.top,w:r.width,h:r.height}:r;
  function hover(key,rect,icon){const h=hov.get(key)||{a:0,s:R(0,500)};h.rect=nr(rect);h.on=true;h.icon=icon;hov.set(key,h)}
  function unhover(key){const h=hov.get(key);if(h)h.on=false}
  function perim(r,s){const P=2*(r.w+r.h);s=((s%P)+P)%P;if(s<r.w)return[r.x+s,r.y];s-=r.w;if(s<r.h)return[r.x+r.w,r.y+s];s-=r.h;if(s<r.w)return[r.x+r.w-s,r.y+r.h];s-=r.w;return[r.x,r.y+r.h-s]}
  function drawHover(dt){
    fx.globalCompositeOperation='lighter';
    for(const [k,h] of hov){
      h.a+=((h.on?1:0)-h.a)*Math.min(1,dt*7);if(!h.on&&h.a<.02){hov.delete(k);continue}
      if(k instanceof Element)h.rect=nr(k.getBoundingClientRect());
      const r=h.rect,per=2*(r.w+r.h);h.s+=dt*per/2.4;
      fx.lineWidth=1;fx.strokeStyle=rgba(Gd,.2*h.a);fx.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1);
      for(const [off,col] of [[0,Gd],[per/2,B]]){
        for(let j=0;j<28;j++){const q=perim(r,h.s+off-j*per/110),k2=1-j/28;
          fx.fillStyle=rgba(col,h.a*k2*k2*.9);fx.beginPath();fx.arc(q[0],q[1],.6+2.4*k2,0,TAU);fx.fill()}
        const hd=perim(r,h.s+off),g=fx.createRadialGradient(hd[0],hd[1],0,hd[0],hd[1],16);g.addColorStop(0,rgba(col,.55*h.a));g.addColorStop(1,rgba(col,0));fx.fillStyle=g;fx.fillRect(hd[0]-16,hd[1]-16,32,32);
        if(Math.random()<.3)sparkF(hd[0],hd[1],R(-18,18),R(-18,18),R(.4,.8),R(.8,1.6),col);
      }
    }
    fx.globalCompositeOperation='source-over';
  }
  function fgFrame(dt){
    fx.setTransform(DPR,0,0,DPR,0,0);fx.clearRect(0,0,W,H);drawHover(dt);
    for(let i=fgA.length-1;i>=0;i--){const f=fgA[i];f.t+=dt;const p=f.t/f.dur;if(p>=1){fgA.splice(i,1);continue}f.draw(p,dt)}
    fx.globalCompositeOperation='lighter';
    for(let i=fp.length-1;i>=0;i--){const q=fp[i];q.life-=dt;if(q.life<=0){fp.splice(i,1);continue}q.x+=q.vx*dt;q.y+=q.vy*dt;const k=q.life/q.max;
      fx.fillStyle=rgba(q.c,k*.85);fx.beginPath();fx.arc(q.x,q.y,q.size*(.4+k),0,TAU);fx.fill()}
    fx.globalCompositeOperation='source-over';
  }

  /* brand moments */
  FX.bloom=(n=ALL[Math.random()*ALL.length|0],x=R(W*.12,W*.88),y=R(H*.18,H*.82),size=R(80,130))=>{let done=false;
    return{fg:true,dur:5.5,draw(p){
      const d=clamp(p/.3),e=p<.72?1:clamp(1-(p-.72)/.28),g=fx.createRadialGradient(x,y,0,x,y,size*1.3);
      g.addColorStop(0,rgba(B,.16*e*d));g.addColorStop(1,rgba(B,0));fx.fillStyle=g;fx.fillRect(x-size*1.3,y-size*1.3,size*2.6,size*2.6);
      if(p<.4){fx.strokeStyle=rgba(Gd,(1-p/.4)*.5);fx.lineWidth=1;fx.beginPath();fx.arc(x,y,p/.4*size*1.5,0,TAU);fx.stroke()}
      drawAny(fx,n,x,y,size*(1+Math.max(0,p-.72)*.5),d,e,16);
      fx.globalCompositeOperation='lighter';
      for(let i=0;i<10;i++){const a=p*2.2+i*TAU/10,rr=size*.78;fx.fillStyle=rgba(i%2?B:Gd,.7*e*d);fx.beginPath();fx.arc(x+Math.cos(a)*rr,y+Math.sin(a)*rr,1.6,0,TAU);fx.fill()}
      fx.globalCompositeOperation='source-over';
      if(p>.72&&!done){done=true;burstF(x,y,28,Gd,B)}}}};
  FX.journey=()=>{
    const step=Math.min(W/7.5,120),x0=Math.max(30,R(W*.06,W-5*step-W*.06)),y0=R(H*.22,H*.65),sz=Math.min(64,step*.6),pos=BR.map((n,i)=>[x0+i*step,y0-Math.sin(i/5*Math.PI)*45]);let done=false;
    return{fg:true,dur:13,draw(p){
      const e=p<.8?1:clamp(1-(p-.8)/.2);fx.lineWidth=1;fx.setLineDash([2,6]);
      for(let i=0;i<5;i++){const a=clamp((p-.11-i*.1)/.1);if(!a)continue;const g=fx.createLinearGradient(pos[i][0],0,pos[i+1][0],0);
        g.addColorStop(0,rgba(Gd,.55*e));g.addColorStop(1,rgba(B,.55*e));fx.strokeStyle=g;fx.beginPath();fx.moveTo(pos[i][0],pos[i][1]);
        fx.lineTo(lerp(pos[i][0],pos[i+1][0],a),lerp(pos[i][1],pos[i+1][1],a));fx.stroke()}
      fx.setLineDash([]);fx.textAlign='center';fx.font='500 9px ui-monospace,Menlo,monospace';if('letterSpacing' in fx)fx.letterSpacing='2px';
      BR.forEach((n,i)=>{const d=clamp((p-.05-i*.1)/.12);if(!d)return;drawIcon(fx,n,pos[i][0],pos[i][1],sz,d,e,10);
        fx.fillStyle=rgba(Gd,.7*e*clamp(d*2));fx.fillText(n.toUpperCase(),pos[i][0],pos[i][1]+sz*.5+16)});
      if('letterSpacing' in fx)fx.letterSpacing='0px';
      if(p>.8&&!done){done=true;pos.forEach(q=>burstF(q[0],q[1],10,Gd,B))}}}};
  FX.cluster=()=>{
    const sz=R(70,96),names=IMN.slice().sort(()=>Math.random()-.5),pos=[];let x=R(W*.08,W*.3),y=R(H*.2,H*.7);
    for(let i=0;i<Math.min(names.length,5+(Math.random()*3|0));i++){if(x>W-80)break;pos.push([x,y]);x+=R(sz*1.3,sz*2);y=Math.min(H*.85,Math.max(H*.15,y+R(-90,90)))}
    let done=false;
    return{fg:true,dur:12,draw(p){
      const e=p<.8?1:clamp(1-(p-.8)/.2);fx.lineWidth=1;fx.setLineDash([2,6]);
      for(let i=0;i<pos.length-1;i++){const a=clamp((p-.11-i*.1)/.1);if(!a)continue;fx.strokeStyle=rgba(i%2?B:Gd,.5*e);fx.beginPath();fx.moveTo(pos[i][0],pos[i][1]);
        fx.lineTo(lerp(pos[i][0],pos[i+1][0],a),lerp(pos[i][1],pos[i+1][1],a));fx.stroke()}
      fx.setLineDash([]);fx.textAlign='center';fx.font='500 9px ui-monospace,Menlo,monospace';if('letterSpacing' in fx)fx.letterSpacing='2px';
      pos.forEach((q,i)=>{const d=clamp((p-.05-i*.1)/.14);if(!d)return;drawAny(fx,names[i],q[0],q[1],sz,d,e,12);
        fx.fillStyle=rgba(Gd,.7*e*clamp(d*2));fx.fillText(names[i].toUpperCase(),q[0],q[1]+sz*.5+16)});
      if('letterSpacing' in fx)fx.letterSpacing='0px';
      if(p>.8&&!done){done=true;pos.forEach(q=>burstF(q[0],q[1],10,Gd,B))}}}};
  weights.push(['journey',R(.8,1.6)],['bloom',R(3,4.5)],['cluster',R(1.2,2)]);

  /* brand + app event API */
  const SKY={understand:'constellation',discover:'comet',decide:'orbit',create:'aurora',learn:'satellites',succeed:'rocket'};
  Object.assign(SKY,{pyramid:'rocket',loop:'orbit',kpimax:'comet',atom:'orbit',balance:'aurora',radar:'ripple',lighthouse:'horizon',hexnet:'constellation',layers:'satellites',stairs:'rocket',knowledge:'moon',ideas:'shower',paths:'comet',binoculars:'satellites',compass:'horizon',trajectory:'comet',insight:'aurora',gauge:'shower',cube:'constellation'});
  function brand(n,x,y){trigger('bloom',n,x,y,110);if(SKY[n])setTimeout(()=>trigger(SKY[n]),350)}
  const EV={'campaign.launched':['succeed','rocket'],'forecast.ready':['discover','aurora'],'insight.found':['understand','constellation'],'goal.reached':['succeed','comet'],'content.created':['create','glyph'],'lead.won':['decide','shower'],'kpi.record':['kpimax','comet'],'idea.captured':['ideas','shower'],'milestone.hit':['stairs','rocket']};
  function event(n,x=W/2,y=H*.42){const e=EV[n];if(!e)return;trigger('bloom',e[0],x,y,130);setTimeout(()=>trigger(e[1]),300)}


  /* =====================================================================
     MAA CINEMA v2 — INTELLIGENCE LAYER
     - neural mesh that reacts to attention (pointer), with inference
       signals hopping node-to-node
     - "thinking" moment when the cursor dwells on something
     - scroll-velocity star warp + section-aware cinematic moments
     - automatic edge-light on cards / buttons (no wiring needed)
     - adaptive quality (FPS-governed) so it stays smooth on weak GPUs
     - motion policy owned by the page, NOT by the OS flag
     ===================================================================== */
  var staticDrawn=false;
  const lerpC=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
  const coarse=matchMedia('(pointer:coarse)').matches;

  /* adaptive quality: drops mesh density / effects if FPS falls */
  const Q={lvl:coarse?.6:1,acc:0,n:0};
  function qualityTick(dt){Q.acc+=dt;Q.n++;if(Q.acc>=2){const fps=Q.n/Q.acc;
    if(fps<42&&Q.lvl>.4){Q.lvl=Math.max(.4,Q.lvl-.2);NN.length=0}
    else if(fps>57&&Q.lvl<1){Q.lvl=Math.min(1,Q.lvl+.1)}Q.acc=0;Q.n=0}}

  /* scroll: parallax offset + velocity for warp streaks */
  const SC={y:0,v:0,last:scrollY||0};
  function scrollTick(){const s=scrollY||0,d=s-SC.last;SC.last=s;SC.v+=(d-SC.v)*.25;SC.y+=d*.12}

  /* neural mesh */
  const NN=[],SIG=[];
  function meshInit(){NN.length=0;const n=Math.round(Math.min(110,Math.max(36,W*H/16000))*Q.lvl);
    for(let i=0;i<n;i++)NN.push({x:R(0,W),y:R(0,H),vx:R(-7,7),vy:R(-7,7),h:0,r:R(.8,1.8)});NN.__w=W;NN.__h=H}
  function nearest(n,ex){let best=null,bd=170*170;for(const m of NN){if(m===n||m===ex)continue;const d=(m.x-n.x)**2+(m.y-n.y)**2;if(d<bd){bd=d;best=m}}return best}
  function mesh(t,dt){
    if(!NN.length||NN.__w!==W||NN.__h!==H)meshInit();
    const LD=Math.min(170,Math.max(110,W/9)),LD2=LD*LD,PR=190,calm=MOTION==='calm'?.4:1,act=(t-lastMove)<3;
    for(const n of NN){
      n.x+=n.vx*dt*calm;n.y+=n.vy*dt*calm;
      if(n.x<-20)n.x=W+20;else if(n.x>W+20)n.x=-20;if(n.y<-20)n.y=H+20;else if(n.y>H+20)n.y=-20;
      let tg=0;if(act){const dx=px-n.x,dy=py-n.y,d=Math.hypot(dx,dy);if(d<PR){tg=1-d/PR;n.x+=dx*dt*.35*tg;n.y+=dy*dt*.35*tg}}
      n.h+=(tg-n.h)*Math.min(1,dt*4);
    }
    ctx.lineWidth=.6;
    for(let i=0;i<NN.length;i++){const a=NN[i];for(let j=i+1;j<NN.length;j++){const b=NN[j],dx=a.x-b.x,dy=a.y-b.y,d2=dx*dx+dy*dy;if(d2>LD2)continue;
      const k=1-Math.sqrt(d2)/LD,hh=Math.max(a.h,b.h);
      ctx.strokeStyle=hh>.05?rgba(lerpC(cA,G,hh),k*(.10+.5*hh)):rgba(cA,k*.11);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      if(SIG.length<14*Q.lvl&&Math.random()<.0009*calm*(1+hh*6))SIG.push({a,b,p:0,v:R(.5,1.1),c:Math.random()<.6?G:ICE,hop:R(1,4)|0})}}
    for(const n of NN){const al=.35+.65*n.h;ctx.fillStyle=rgba(n.h>.1?G:[200,215,255],al*.8);ctx.beginPath();ctx.arc(n.x,n.y,n.r*(1+n.h*1.4),0,TAU);ctx.fill();
      if(n.h>.25){const g=ctx.createRadialGradient(n.x,n.y,0,n.x,n.y,14);g.addColorStop(0,rgba(G,.28*n.h));g.addColorStop(1,rgba(G,0));ctx.fillStyle=g;ctx.fillRect(n.x-14,n.y-14,28,28)}}
    ctx.globalCompositeOperation='lighter';
    for(let i=SIG.length-1;i>=0;i--){const s=SIG[i];s.p+=dt*s.v*calm;
      if(s.p>=1){if(s.hop>0){const nb=nearest(s.b,s.a);if(nb){s.a=s.b;s.b=nb;s.p=0;s.hop--;continue}}s.b.h=Math.max(s.b.h,.7);SIG.splice(i,1);continue}
      if(s.p<0)continue;
      const x=lerp(s.a.x,s.b.x,s.p),y=lerp(s.a.y,s.b.y,s.p),g=ctx.createRadialGradient(x,y,0,x,y,7);
      g.addColorStop(0,'rgba(255,250,235,.95)');g.addColorStop(.35,rgba(s.c,.6));g.addColorStop(1,rgba(s.c,0));ctx.fillStyle=g;ctx.fillRect(x-7,y-7,14,14)}
    ctx.globalCompositeOperation='source-over';
  }

  /* "thinking": cursor dwell -> nearest nodes fire signals into it + scan ring */
  const TH={x:0,y:0,t:0,fired:true};
  addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-TH.x,e.clientY-TH.y)>24){TH.x=e.clientX;TH.y=e.clientY;TH.t=performance.now();TH.fired=false}},{passive:true});
  function think(x,y){
    const tmp={x,y,h:1},near=NN.slice().sort((a,b)=>((a.x-x)**2+(a.y-y)**2)-((b.x-x)**2+(b.y-y)**2)).slice(0,5);
    near.forEach((n,i)=>SIG.push({a:n,b:tmp,p:-i*.15,v:1.7,c:i%2?ICE:G,hop:0}));
    fgA.push({t:0,dur:1.8,draw(p){const e=env(p);fx.lineWidth=1;fx.strokeStyle=rgba(Gd,.55*e);fx.setLineDash([3,5]);fx.lineDashOffset=-p*40;
      fx.beginPath();fx.arc(x,y,18+p*10,0,TAU);fx.stroke();fx.setLineDash([]);fx.strokeStyle=rgba(B,.45*e);
      fx.beginPath();fx.arc(x,y,30+p*22,-Math.PI/2,-Math.PI/2+TAU*ease(Math.min(1,p*1.4)));fx.stroke();
      if(p>.55&&p<.58)burstF(x,y,8,Gd,B)}});
  }
  function thinkTick(){if(reduce||coarse||TH.fired||!TH.t)return;const dt=performance.now()-TH.t;if(dt>1100){TH.fired=true;if(dt<6000)think(TH.x,TH.y)}}

  /* auto edge-light on interactive surfaces */
  const HSEL='.cd,.btn,.card,.jc,.ic,.tb,.pc,[data-cinema-hover]';
  if(!coarse){
    addEventListener('pointerover',e=>{const el=e.target.closest&&e.target.closest(HSEL);if(el&&!reduce)hover(el,el.getBoundingClientRect())},{passive:true});
    addEventListener('pointerout',e=>{const el=e.target.closest&&e.target.closest(HSEL);if(el&&!el.contains(e.relatedTarget))unhover(el)},{passive:true});
  }
  addEventListener('pointerdown',e=>{if(reduce)return;const el=e.target.closest&&e.target.closest('.btn,a.cd,[data-cinema-burst]');if(el)burstF(e.clientX,e.clientY,26,Gd,B)},{passive:true});

  /* section-aware cinematic moments (each section once per page view) */
  const SECT={hero:'journey',platform:'cluster',systems:'constellation',architecture:'orbit',loop:'orbit',learning:'satellites',steps:'journey',
    impact:'comet',benefits:'aurora',stack:'constellation',ecosystem:'constellation',global:'horizon',partnership:'comet',pricing:'shower',founding:'rocket',why:'bloom',faq:'meteor'};
  Object.assign(SECT,window.MAA_CINEMA_SECTIONS||{});
  const seenS=new Set();
  if('IntersectionObserver' in window){
    const sio=new IntersectionObserver(es=>es.forEach(x=>{if(!x.isIntersecting)return;const id=x.target.id;if(seenS.has(id))return;seenS.add(id);
      setTimeout(()=>{trigger(SECT[id]);next=Math.max(next,3)},450)}),{threshold:.3});
    const hook=()=>Object.keys(SECT).forEach(id=>{const el=document.getElementById(id);if(el)sio.observe(el)});
    document.readyState==='loading'?addEventListener('DOMContentLoaded',hook):hook();
  }
  addEventListener('resize',()=>{staticDrawn=false});

  /* motion policy + small on-page control (Full / Calm / Off) */
  function setMotion(m){if(!['full','calm','off'].includes(m))return;MOTION=m;reduce=m==='off';CFG.mode=m==='calm'?'calm':'showcase';staticDrawn=false;
    if(reduce){active.length=0;fgA.length=0;parts.length=0;smoke.length=0;fp.length=0;SIG.length=0;hov.clear();fx.setTransform(1,0,0,1,0,0);fx.clearRect(0,0,fgc.width,fgc.height)}
    else next=Math.min(next,1.5);
    try{localStorage.setItem(MKEY,m)}catch(_){}paintUI()}
  let ui=null;
  function paintUI(){if(!ui)return;ui.textContent='✦ Motion: '+MOTION[0].toUpperCase()+MOTION.slice(1);ui.setAttribute('aria-label','Animation level: '+MOTION+'. Click to change.')}
  function mountUI(){
    if(window.MAA_CINEMA_UI===false||window.top!==window.self)return;
    ui=document.createElement('button');ui.type='button';
    Object.assign(ui.style,{position:'fixed',left:'14px',bottom:'calc(14px + env(safe-area-inset-bottom,0px))',zIndex:9998,font:'500 10px ui-monospace,Menlo,monospace',
      letterSpacing:'.14em',textTransform:'uppercase',color:'#f6dc9a',background:'rgba(8,12,22,.72)',border:'1px solid rgba(232,176,75,.28)',borderRadius:'999px',
      padding:'7px 12px',cursor:'pointer',backdropFilter:'blur(6px)',opacity:'.55',transition:'opacity .25s'});
    ui.onmouseenter=ui.onfocus=()=>ui.style.opacity='1';ui.onmouseleave=ui.onblur=()=>ui.style.opacity='.55';
    ui.onclick=()=>setMotion({full:'calm',calm:'off',off:'full'}[MOTION]);
    document.body.appendChild(ui);paintUI();
  }
  document.readyState==='loading'?addEventListener('DOMContentLoaded',mountUI):mountUI();

  window.MAAcinema={version:'2.0',setMotion,getMotion:()=>MOTION,icons:IMN,hover,unhover,brand,event,trigger,config:CFG,setMode(m){if(CFG.delays[m]){CFG.mode=m;next=Math.min(next,1)}},pause(){paused=true},resume(){paused=false}};
})();
