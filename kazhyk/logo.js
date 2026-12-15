"use strict";

(function () {
  const logo = document.getElementById("logo-intro");
  const title = document.getElementById("logo-title");
  const canvas = document.getElementById("logo-pattern");
  const ctx = canvas.getContext("2d");
  const sound = document.getElementById("logo-sound");
  const motionReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const logoDuration = motionReduced ? 1450 : 3940;
  function volume(index, fallback) {
    try {
      const levels = JSON.parse(localStorage.getItem("kazhyk.settings.v2"));
      if (Array.isArray(levels) && Number.isFinite(levels[index])) return Math.min(1, Math.max(0, levels[index] / 100));
    } catch (error) {}
    return fallback;
  }
  function curve(start, commands) {
    const points = [start];
    for (const [c1,c2,end] of commands) {
      const p = points[points.length - 1];
      for (let i=1;i<=29;i++) {
        const t=i/29, v=1-t;
        points.push([
          v*v*v*p[0]+3*v*v*t*c1[0]+3*v*t*t*c2[0]+t*t*t*end[0],
          v*v*v*p[1]+3*v*v*t*c1[1]+3*v*t*t*c2[1]+t*t*t*end[1]
        ]);
      }
    }
    const distance = [0];
    for (let i=1;i<points.length;i++) {
      distance.push(distance[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
    }
    return {points,distance,total:distance.at(-1)};
  }
  function segment(points) {
    return curve(points[0],points.slice(1).map((end,i)=>[points[i],end,end]));
  }
  const main = curve([512,11], [
    [[448,11],[446,-54],[405,-62]], [[350,-77],[341,-25],[370,-17]],
    [[388,-11],[400,-28],[385,-36]], [[341,7],[313,38],[270,26]],
    [[236,16],[221,-13],[231,-33]], [[244,-62],[282,-57],[286,-37]],
    [[290,-21],[273,-10],[263,-20]], [[222,17],[180,50],[136,35]],
    [[99,22],[96,-19],[119,-30]], [[139,-41],[158,-29],[151,-11]],
    [[145,8],[110,32],[77,27]], [[46,24],[34,10],[11,8]]
  ]);
  const lower = curve([466,30], [
    [[424,33],[417,71],[379,77]], [[346,84],[328,58],[349,47]],
    [[363,40],[376,48],[372,58]], [[343,39],[316,52],[287,71]],
    [[233,109],[217,76],[224,66]], [[240,41],[269,56],[251,72]],
    [[208,103],[167,87],[159,65]], [[145,38],[176,26],[186,53]],
    [[179,68],[139,76],[103,65]], [[76,58],[55,38],[22,31]]
  ]);
  const corners = segment([[468,-102],[418,-102],[418,-127],[387,-127],[387,-102],[364,-102],[364,-81],[398,-81],[398,-111],[360,-111],[342,-93]]);
  const knot = segment([[0,0],[29,-28],[44,-13],[12,17],[-12,-7],[7,-26],[21,-12],[-12,21],[-31,2],[-16,-12],[4,8],[0,12]]);
  const drop = segment([[0,-32],[8,-45],[0,-58],[-8,-45],[0,-32]]);

  function trace(path, progress, xMirror, yMirror, moveY, color, width, alpha, offset = 0) {
    const end = path.total * Math.max(0, Math.min(1,progress));
    if (end === 0) return;
    ctx.globalAlpha=alpha;
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.lineJoin="round";
    ctx.lineCap="round";
    ctx.beginPath();
    let last = path.points[0];
    ctx.moveTo(xMirror*last[0],yMirror*last[1] + moveY + offset);
    for(let i=1;i<path.points.length;i++){
      const point = path.points[i];
      if(path.distance[i] > end){
        const t = (end-path.distance[i-1])/(path.distance[i]-path.distance[i-1]);
        ctx.lineTo(xMirror*(last[0]+(point[0]-last[0])*t),yMirror*(last[1]+(point[1]-last[1])*t)+moveY+offset);
        break;
      }
      ctx.lineTo(xMirror*point[0],yMirror*point[1]+moveY+offset);
      last=point;
    }
    ctx.stroke();
  }
  function ease(t) {
    const p=Math.max(0,Math.min(1,t));
    return p*p*(3-2*p);
  }
  function draw(p) {
    const box=canvas.getBoundingClientRect();
    const dpr=Math.min(devicePixelRatio||1,2);
    const cw=Math.max(1,Math.floor(box.width*dpr));
    const ch=Math.max(1,Math.floor(box.height*dpr));
    if(canvas.width!==cw || canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,cw,ch);
    const scale=Math.min(cw/1120,ch/570);
    ctx.setTransform(scale,0,0,scale,cw/2,ch*.48);
    const grow=ease((p-.04)/.52);
    const open=ease((p-.48)/.25);
    for(const side of [-1,1]){
      trace(main,grow,side,1,-open*89,"#724d33",11,.35);
      trace(main,grow,side,1,-open*89,"#dab47c",3.1,.90);
      trace(lower,ease((p-.1)/.51),side,1,open*55,"#ab7b43",2.5,.80);
      trace(corners,ease((p-.16)/.5),side,1,-open*13,"#8faaa0",2.4,.74);
    }
    trace(knot,ease((p-.42)/.24),1,1,-open*112,"#e8c090",3.2,.96);
    trace(knot,ease((p-.42)/.24),-1,-1,open*111,"#cca36f",2.8,.82);
    trace(drop,ease((p-.54)/.2),1,-1,open*119,"#e0b879",2.1,.85);
    ctx.globalAlpha=1;
    const reveal=ease((p-.60)/.18);
    title.style.opacity=reveal;
    title.style.transform=`scale(${.91+.09*reveal})`;
    title.style.clipPath=`inset(0 ${(1-reveal)*50}%)`;
  }
  function closeLogo() {
    sound.pause();
    logo.close();
    document.getElementById("play").focus({preventScroll:true});
  }
  function startLogo() {
    logo.showModal();
    draw(0);
    sound.volume=volume(1,.65)*.78;
    if(sound.volume>0) sound.play().catch(()=>{});
    let start;
    function tick(time){
      start??=time;
      const p=Math.min(1,(time-start)/logoDuration);
      draw(p);
      if(p<1) requestAnimationFrame(tick);
      else closeLogo();
    }
    requestAnimationFrame(tick);
  }
  logo.addEventListener("cancel",event=>event.preventDefault());
  startLogo();
})();
