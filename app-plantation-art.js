/* Original Guatemala estate art. Visual only; colony logic remains in app-colonies. */
(function () {
  'use strict';
  var cache = new Map(), W = 248, H = 170, SCALE = 2;
  function paintField(canvas) {
    var d = canvas.dataset;
    var progress = Math.max(0, Math.min(1, Number(d.progress) / 100 || 0));
    var level = Number(d.level) || 0, workers = Math.min(4, Number(d.workers) || 0);
    var crop = d.crop, ripe = d.ripe === '1', empty = crop === 'empty';
    var key = [d.colony, crop, Math.round(progress * 12), level, workers, ripe, d.plot].join(':');
    canvas.width = W * SCALE; canvas.height = H * SCALE;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (cache.has(key)) { ctx.drawImage(cache.get(key), 0, 0); return; }
    var seed = 1931 + (Number(d.plot) || 0) * 991 + String(d.colony || '').length * 7919;
    function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function p(u, v, z) { return [54 + 171*u - 43*v, 51 + 31*u + 85*v - (z || 0)]; }
    function polygon(points, color, stroke) {
      ctx.beginPath(); points.forEach(function(a,i) { if(i) ctx.lineTo(a[0],a[1]); else ctx.moveTo(a[0],a[1]); });
      ctx.closePath(); ctx.fillStyle = color; ctx.fill();
      if(stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=.65;ctx.stroke();}
    }
    function surface(a,b,c,e,z,color,stroke) { polygon([p(a,b,z),p(c,b,z),p(c,e,z),p(a,e,z)],color,stroke); }
    function line(a,b,color,width) {
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke();
    }
    function oval(x,y,rx,ry,color) {
      ctx.beginPath();ctx.ellipse(x,y,Math.max(.15,rx),Math.max(.15,ry),0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    }
    function shadow(x,y,rx,ry) { oval(x+3,y+2,rx,ry,'rgba(24,28,12,.23)'); }
    function box(u,v,w,h,z,colors) {
      polygon([p(u,v+h,0),p(u+w,v+h,0),p(u+w,v+h,z),p(u,v+h,z)],colors[1]);
      polygon([p(u+w,v,0),p(u+w,v+h,0),p(u+w,v+h,z),p(u+w,v,z)],colors[2]);
      surface(u,v,u+w,v+h,z,colors[0]);
    }
    ctx.scale(SCALE,SCALE);
    // Soft ground shadow, a raised grass bank and a warm, textured earth bed.
    ctx.save();ctx.shadowBlur=10;ctx.shadowOffsetY=5;ctx.shadowColor='rgba(16,26,9,.55)';
    surface(0,0,1,1,-1,'#4e6032');ctx.restore();
    polygon([p(0,1,0),p(1,1,0),p(1,1,-7),p(0,1,-7)],'#655039');
    polygon([p(1,0,0),p(1,1,0),p(1,1,-7),p(1,0,-7)],'#483f2c');
    surface(0,0,1,1,0,'#798747','#526640');
    surface(.052,.057,.952,.947,1,'#986d46','#6c5138');
    // Dry footpaths and hand-cut furrows.
    for(var row=0;row<3;row++){
      var v=.15+row*.268;
      surface(.09,v,.91,v+.155,2,'#67452d');
      surface(.09,v+.015,.91,v+.109,3,'#ac7950');
      line(p(.11,v+.025,3),p(.89,v+.025,3),'#dab07a',1);
      line(p(.12,v+.13,2),p(.90,v+.13,2),'#583b29',1.8);
    }
    for(var i=0;i<195;i++){
      var u=.07+random()*.86,vv=.07+random()*.86,xy=p(u,vv,3);
      oval(xy[0],xy[1],.45+random()*1.4,.4+random()*.6,random()>.5?'rgba(234,188,119,.30)':'rgba(55,34,19,.24)');
    }
    // Grass tufts along the perimeter, kept outside the production rows.
    for(i=0;i<25;i++){
      var edge=random()>.5?.026:.975, g=p(random(),edge,1);
      line(g,[g[0]-2,g[1]-3-random()*3],'#a4ad54',.8);
      line(g,[g[0]+2,g[1]-3-random()*2],'#445e30',1);
    }
    if(level>0) {
      surface(.04,.04,.96,.095,3,'#5b635b','#b5b39a');
      surface(.055,.052,.945,.081,3.3,'#78b6b4');
      line(p(.07,.058,4),p(.93,.058,4),'#c6e7d2',.9);
      surface(.90,.09,.94,.91,3,'#759c95','#aaa688');
    }
    // Back-to-front rows, including a central trunk and individual leaf clusters.
    var plants=[];
    if(!empty)for(row=0;row<3;row++)for(var col=0;col<4;col++){
      var pu=.18+col*.207+(random()-.5)*.032,pv=.215+row*.267+(random()-.5)*.025;
      if(level===3&&row===0&&col===0)continue;
      plants.push({u:pu,v:pv,depth:p(pu,pv,0)[1]});
    }
    plants.sort(function(a,b){return a.depth-b.depth;});
    function leaves(x,y,r,coffee) {
      var palette=coffee?['#214e31','#316b38','#4d8540','#76a34c','#a0bc61']:['#245137','#316e42','#4b8b4b','#72a34c','#a7bc65'];
      oval(x+1,y+2,r*1.03,r*.52,palette[0]);
      for(var j=0;j<12;j++){
        var ang=random()*Math.PI*2,dist=random()*r*.75;
        var lx=x+Math.cos(ang)*dist,ly=y+Math.sin(ang)*dist*.56;
        oval(lx,ly,r*(.27+random()*.21),r*(.15+random()*.12),palette[j%palette.length]);
      }
      oval(x-r*.28,y-r*.22,r*.31,r*.12,'rgba(215,230,130,.26)');
    }
    var growth=ripe?1:.24+.76*progress;
    plants.forEach(function(a){
      var pos=p(a.u,a.v,3),x=pos[0],y=pos[1],cocoa=crop==='kakao';
      var jitter=.88+random()*.22, height=(cocoa?37:19)*growth*jitter, radius=(cocoa?17:14)*growth*jitter+2;
      shadow(x,y,radius*.95,Math.max(2,radius*.31));
      line([x,y],[x-1,y-height*.8],cocoa?'#705034':'#544b2b',cocoa?2.8:1.9);
      if(cocoa){
        line([x,y-height*.48],[x-radius*.55,y-height*.82],'#745135',1.6);
        line([x,y-height*.55],[x+radius*.53,y-height*.83],'#745135',1.3);
        if(ripe||progress>.43)for(var j=0;j<3;j++){
          var ox=x+(j%2?3:-3),oy=y-height*.25-j*height*.11;
          oval(ox,oy,2,3.8,ripe?(j%2?'#eea646':'#c56b2b'):'#a2a04b');
          line([ox-.5,oy-2],[ox-.5,oy+1],'rgba(255,230,153,.65)',.55);
        }
        leaves(x-radius*.48,y-height*.77,radius*.71,false);
        leaves(x+radius*.48,y-height*.83,radius*.72,false);
        leaves(x,y-height,radius*.88,false);
      }else{
        leaves(x,y-height*.67,radius,true);
        leaves(x-2,y-height*.96,radius*.75,true);
        if(ripe||progress>.51)for(var n=0;n<10;n++){
          var bx=x+(random()-.5)*radius*1.65,by=y-height*.55+(random()-.5)*radius*.56;
          oval(bx,by,1.45,1.23,ripe?(n%3?'#bd3c31':'#ed8255'):'#b5bc61');
          oval(bx-.4,by-.4,.43,.36,'#ffb588');
        }
      }
    });
    if(level>=2) {
      var sack=p(.035,.76,0); shadow(sack[0],sack[1],7,3);
      for(i=0;i<2;i++){oval(sack[0]+i*6,sack[1]-4-i*5,4,5,'#c7af78');line([sack[0]-2+i*6,sack[1]-6-i*5],[sack[0]+2+i*6,sack[1]-6-i*5],'#856e45',1);}
    }
    if(level===3) {
      var u0=.075,v0=.12,w=.17,h=.24,z=22;
      box(u0,v0,w,h,z,['#c7aa72','#aa8050','#806142']);
      var ridge1=p(u0-.02,v0+h*.5,z+10),ridge2=p(u0+w+.02,v0+h*.5,z+10);
      polygon([p(u0-.025,v0-.025,z),p(u0+w+.025,v0-.025,z),ridge2,ridge1],'#b06740');
      polygon([ridge1,ridge2,p(u0+w+.025,v0+h+.025,z),p(u0-.025,v0+h+.025,z)],'#8d4932');
      for(i=0;i<7;i++)line(p(u0+i*w/6,v0+h+.025,z),p(u0+i*w/6,v0+h*.5,z+10),'#c17e50',.65);
      polygon([p(u0+.055,v0+h+.002,0),p(u0+.115,v0+h+.002,0),p(u0+.115,v0+h+.002,13),p(u0+.055,v0+h+.002,13)],'#4c382a');
    }
    if(ripe){
      for(i=0;i<2;i++){
        var cu=.80+i*.085,cv=.88;
        box(cu,cv,.065,.09,7,['#cb9451','#a36a39','#795137']);
        line(p(cu,cv+.09,4),p(cu+.065,cv+.09,4),'#e2ae69',.8);
      }
    }
    for(i=0;i<workers;i++){
      var q=p(.18+i*.22,.365+(i%2)*.28,1),wx=q[0],wy=q[1];
      shadow(wx,wy,5,2);
      line([wx-2,wy],[wx-1,wy-7],'#454b39',2);
      line([wx+2,wy],[wx+1,wy-7],'#454b39',2);
      oval(wx,wy-10,3.4,4.7,['#e4d7b6','#ac654b','#7394a1','#c4bc72'][i]);
      line([wx+2,wy-11],[wx+6,wy-8],'#be8962',1.7);
      oval(wx,wy-16,2.4,2.8,'#b67e50');
      oval(wx,wy-18.2,5.5,1.6,'#ddc58c');
      oval(wx,wy-19.7,2.8,2.1,'#e6d09a');
      oval(wx+6,wy-7,3.6,2.7,'#ad7f41');
    }
    var snapshot=document.createElement('canvas');snapshot.width=canvas.width;snapshot.height=canvas.height;
    snapshot.getContext('2d').drawImage(canvas,0,0);
    if(cache.size>=64)cache.delete(cache.keys().next().value);
    cache.set(key,snapshot);
  }
  window.PlantationArt = {
    enabled: function(id) { return !!document.createElement('canvas').getContext('2d'); },
    markup: function(crop,progress,level,ripe,workers,plot) {
      return '<canvas class="estate-plot-art" aria-hidden="true" data-crop="'+crop+'" data-progress="'+progress+'" data-level="'+level+'" data-ripe="'+(ripe?1:0)+'" data-workers="'+(workers||0)+'" data-plot-index="'+plot+'"></canvas>';
    },
    paint: function (grid, colony) {
      grid.querySelectorAll('.estate-plot-art').forEach(function(c) { c.dataset.plot = c.dataset.plotIndex; c.dataset.colony = colony || 'guatemala';paintField(c); });
    }
  };
}());
