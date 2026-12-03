import * as T from '../../game/vendor/three.module.min.js';

export function addLandscape({root,plans,track,p,lit,neon,mat,tex,random,city,desert,mountain,beam}) {
  const ground=desert?'#b87852':city?'#293647':'#536659', h0=-66, {box,tube,face}=plans;
  const noise=tex(128,128,(g,w,h)=>{
    const d=g.createImageData(w,h);
    for(let i=0;i<d.data.length;i+=4){const n=random()*255;d.data[i]=d.data[i+1]=d.data[i+2]=n;d.data[i+3]=255;}
    g.putImageData(d,0,0);
  });
  noise.colorSpace=T.NoColorSpace;
  const sky=mat(T.ShaderMaterial,{vertexColors:false,side:T.BackSide,depthWrite:false,
    uniforms:{noise:{value:noise},theme:{value:city?0:desert?1:2}},
    vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 dir;uniform sampler2D noise;uniform float theme;
    float cloud(vec2 uv){return .53*texture2D(noise,uv).r+.28*texture2D(noise,uv*2.03).r+.13*texture2D(noise,uv*4.1).r+.06*texture2D(noise,uv*8.2).r;}
    void main(){vec3 d=normalize(dir);float y=max(d.y,0.);vec2 uv=vec2(atan(d.z,d.x)/6.28318+.5,y);
    vec3 low,high; if(theme<.5){low=vec3(.78,.47,.59);high=vec3(.12,.16,.31);}
    else if(theme<1.5){low=vec3(1.,.70,.43);high=vec3(.26,.44,.57);}
    else{low=vec3(.67,.74,.74);high=vec3(.20,.31,.42);}
    vec3 col=mix(low,high,smoothstep(-.03,.58,y));float cl=cloud(uv*vec2(.38,.18));
    col=mix(col,theme>1.5?vec3(.35,.42,.48):mix(low,vec3(.85,.74,.78),.3),smoothstep(.46,.71,cl)*.6*smoothstep(0.,.1,y));
    float sun=distance(d,normalize(theme<.5?vec3(.9,.3,-.32):vec3(-.61,.073,.79)));
    if(theme<1.5){col+=exp(-sun*9.)*(theme<.5?vec3(.08,.06,.14):vec3(.52,.25,.05));
    col=mix(col,theme<.5?vec3(.91,.83,1.):vec3(1.,.92,.66),1.-smoothstep(.047,.049,sun));}
    if(theme<.5)col+=step(.984,texture2D(noise,uv*vec2(11.,6.)).r)*smoothstep(.06,.44,y)*.55;
    gl_FragColor=vec4(col,1.);}`});
  const dome=new T.Mesh(new T.SphereGeometry(4500,48,18),sky);
  dome.position.set(1250,0,900);dome.renderOrder=-9;root.add(dome);
  box(lit,ground,1250,h0-9,900,7800,18,7400);
  const safe=(x,z,r)=>!track.points.some((a,i)=>i%3===0&&Math.hypot(x-a.x,z-a.y)<r+track.width*.58);
  if(city) {
    const map=tex(128,256,(g,w,h)=>{
      g.fillStyle='#354058';g.fillRect(0,0,w,h);
      for(let x=1;x<w;x+=8) for(let y=1;y<h;y+=7) {
        const r=random();
        g.fillStyle=r<.57?'#3d4a60':r<.72?'#69879d':r<.86?'#a5c4ce':r<.958?'#d7bd97':'#f7d4a9';
        g.fillRect(x,y,5,3);
      }
      for(let x=0;x<w;x+=32){g.fillStyle='#293447';g.fillRect(x,0,1,h);}
      for(let y=0;y<h;y+=48){g.fillStyle='#303b53';g.fillRect(0,y,w,3);}
    });
    function skylineSign(text, fg, bg) {
      const map=tex(256,128,(g,w,h)=>{
        g.fillStyle=bg;g.fillRect(0,0,w,h);
        g.strokeStyle=fg;g.lineWidth=3;g.strokeRect(6,6,w-12,h-12);
        g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';g.font='italic 900 42px Arial';g.fillText(text,w/2,h*.49);
        for(let i=0;i<11;i++)g.fillRect(43+i*16,91,8+i%3,3);
      });
      return mat(T.MeshBasicMaterial,{map});
    }
    const ads=[skylineSign('HORIZON','#84f9f5','#203b4b'),skylineSign('夜   市','#f690b3','#563f58'),skylineSign('APEX','#ffce83','#69473d')];
    const flare=tex(128,128,(g,w,h)=>{
      const gradient=g.createRadialGradient(w/2,h/2,1,w/2,h/2,63);
      for(const [t,c] of [[0,'#ffffff'],[.07,'#ffffffc0'],[.19,'#ffffff4c'],[.48,'#ffffff16'],[1,'#ffffff00']])gradient.addColorStop(t,c);
      g.fillStyle=gradient;g.fillRect(0,0,w,h);
    });
    const bloom=mat(T.MeshBasicMaterial,{map:flare,blending:T.AdditiveBlending,transparent:true,depthWrite:false});
    function halo(x,y,z,w,h,c){
      face(bloom,c,[x-w,y-h,z],[x+w,y-h,z],[x+w,y+h,z],[x-w,y+h,z]);
      face(bloom,c,[x,y-h,z-w],[x,y-h,z+w],[x,y+h,z+w],[x,y+h,z-w]);
    }
    for(let i=0;i<21;i++){
      const s=i*270+32,side=i%2?-1:1,d=side*(track.width/2+track.curbWidth+16);
      const pos=p(s,d-side*15,68);halo(...pos,12,8,'#b4eafa');
      const inward=d-side*32;
      face(bloom,i%3?'#77cde3':'#e16aab',p(s-37,inward-10,.85),p(s-37,inward+10,.85),p(s+37,inward+10,.85),p(s+37,inward-10,.85));
    }
    const facade=mat(T.MeshBasicMaterial,{map});
    function tower(x,z,w,l,h,base,trim) {
      const v=[[x-w,z-l],[x+w,z-l],[x+w,z+l],[x-w,z+l]];
      const c=['#d9e9ef','#aebbd0','#ead9e1','#c3d3dd'], top=base+h;
      for(let k=0;k<4;k++){
        const [a,b]=v[k],[u,t]=v[(k+1)%4],width=(k%2?l:w)*2;
        face(facade,c[k],[a,base,b],[u,base,t],[u,top,t],[a,top,b],[0,0,width/100,0,width/100,h/160,0,h/160]);
      }
      box(lit,'#495568',x,top,z,w*2+1,3,l*2+1);
      if(trim){
        if(h>135 && random()<.43){
          const m=ads[Math.floor(random()*ads.length)], mid=base+h*(.44+random()*.32),aw=Math.min(w*.83,43);
          face(m,'#fff',[x-aw,mid-15,z+l+.8],[x+aw,mid-15,z+l+.8],[x+aw,mid+15,z+l+.8],[x-aw,mid+15,z+l+.8]);
          face(m,'#fff',[x-w-.8,mid-15,z-l*.78],[x-w-.8,mid-15,z+l*.78],[x-w-.8,mid+15,z+l*.78],[x-w-.8,mid+15,z-l*.78]);
        }
        const color=['#75dce8','#fa7196','#c2b1ed','#f0c88e'][Math.floor(random()*4)];
        box(neon,color,x,top-2,z,w*2+2,2.2,l*2+2);
        box(neon,color,x-w,base+h*.57,z-l,1.6,h*.86,1.6);
        if(random()<.34)for(let n=0;n<3;n++){
          box(neon,color,x,top-9-n*6,z,w*2+1,1.4,l*2+1);
        }
        if(h>120 && random()<.4){
          const roof=[[x-w,top,z-l],[x+w,top,z-l],[x+w,top,z+l],[x-w,top,z+l]],peak=[x+w*.4,top+42,z];
          for(let k=0;k<4;k++){face(lit,'#62708a',roof[k],roof[(k+1)%4],peak);beam(color,roof[k],peak,.8,4,neon);}
        }
        tube(lit,'#42506a',[x,top,z],[x,top+20,z],1);
        box(neon,'#ff6363',x,top+20,z,2.4,2.8,2.4);halo(x,top+21,z,8,8,'#ff6475');
      }
    }
    for(let gx=-500;gx<3040;gx+=152)for(let gz=-460;gz<2240;gz+=158) {
      const x=gx+random()*48,z=gz+random()*48,w=23+random()*28,l=27+random()*25;
      if(!safe(x,z,Math.hypot(w,l)+14)||random()<.12)continue;
      const h=96+Math.pow(random(),1.6)*290;
      tower(x,z,w,l,h,h0,random()<.45);
      if(random()<.48)tower(x,z,w*.68,l*.72,h*.24,h+h0,true);
    }
    // Two illuminated media towers anchor the main straight and the stadium grandstand.
    const nightSign=tex(384,512,(g,w,h)=>{
      const grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,'#115c72');grad.addColorStop(.55,'#18374d');grad.addColorStop(1,'#673e65');
      g.fillStyle=grad;g.fillRect(0,0,w,h);
      g.strokeStyle='#5ad8dc';g.lineWidth=8;g.strokeRect(10,10,w-20,h-20);
      g.fillStyle='#69f1e2';
      for(let i=0;i<3;i++){g.beginPath();g.moveTo(42+i*70,134);g.lineTo(108+i*70,53);g.lineTo(144+i*70,53);g.lineTo(78+i*70,134);g.fill();}
      g.textAlign='left';g.fillStyle='#edfff8';g.font='italic 900 86px Arial';g.fillText('NIGHT',28,256);g.fillText('CITY',28,345);
      g.fillStyle='#ff7197';g.fillRect(32,374,302,9); for(let i=0;i<15;i++)g.fillRect(33+i*19,416,9,27-i%4*4);
    });
    const screen=mat(T.MeshBasicMaterial,{map:nightSign});
    const teamSign=tex(384,512,(g,w,h)=>{
      g.fillStyle='#49344f';g.fillRect(0,0,w,h);
      g.strokeStyle='#fd8ca9';g.lineWidth=8;g.strokeRect(11,11,w-22,h-22);
      g.fillStyle='#f8a2b2';g.beginPath();g.moveTo(58,249);g.lineTo(189,65);g.lineTo(235,65);g.lineTo(114,249);g.fill();
      g.beginPath();g.moveTo(205,136);g.lineTo(315,250);g.lineTo(248,250);g.lineTo(176,186);g.fill();
      g.fillStyle='#fff0d0';g.textAlign='center';g.font='italic 900 92px Arial';g.fillText('APEX',192,380);
      g.fillStyle='#e58aab';g.fillRect(52,414,280,6);
    });
    const team=mat(T.MeshBasicMaterial,{map:teamSign});
    for(const [x,z,w,b,h] of [[1990,1755,91,92,144],[2145,1239,79,109,119]]){
      tower(x+30,z,w*.48,w*.52,h+b+67,-64,true);
      const front=x-21;
      face(x>2000?team:screen,'#fff',[front,b,z-w/2],[front,b,z+w/2],[front,b+h,z+w/2],[front,b+h,z-w/2]);
      for(const side of [-1,1])beam('#53e3e9',[front,b,z+side*w/2],[front,b+h,z+side*w/2],1.5,5,neon);
    }
    const start=track.totalLength-175;
    for(let row=0;row<6;row++){
      const d=-125-row*5,y=8+row*4.4;
      for(let j=0;j<10;j++){
        const s=start+j*12;
        face(lit,'#576d7b',p(s,d,y),p(s+12,d,y),p(s+12,d-4.8,y),p(s,d-4.8,y));
        for(let col=0;col<4;col++)if(random()<.85){
          const a=p(s+3*col,d-1.4,y+.9),b=[a[0],a[1]+2.1,a[2]];
          tube(lit,['#c3cfca','#a45d71','#538896','#d5ab77'][Math.floor(random()*4)],a,b,.68,.9,4);
        }
      }
    }
  }else{
    const origin=track.sampleAtS(track.rampS);
    const river=(d)=>Math.sin(d/190)*33;
    const waterHeight=d=>h0+2+49*Math.exp(-((d/450)**2));
    function terrain(x,z){
      let h=h0+12+(desert?26:85)*(Math.sin(x*.004)*Math.cos(z*.004)+.65*Math.sin(x*.009+z*.002));
      let closest=Infinity, near;
      for(let i=0;i<track.points.length;i+=3){
        const a=track.points[i],dist=(a.x-x)**2+(a.y-z)**2;
        if(dist<closest){closest=dist;near=a;}
      }
      const q=Math.max(0,Math.min(1,(Math.sqrt(closest)-track.width*.5)/130));
      h=(near.z-12)*(1-q)+h*q;
      if(mountain) {
        const dx=x-origin.x,dz=z-origin.y, d=dx*origin.nx+dz*origin.ny;
        const g=Math.min(1,Math.max(0,(Math.abs(dx*origin.tx+dz*origin.ty-river(d))-60)/65));
        const bed=waterHeight(d)-9;
        h=bed+(h-bed)*g;
      }
      return h;
    }
    const cols=desert?['#bd835f','#c88a60','#c38b65','#c58b61']:['#465d54','#50665b','#55685d','#536557'];
    const stride=56, xs=Array.from({length:60},(_,i)=>(i-8)*stride), zs=Array.from({length:46},(_,i)=>(i-7)*stride);
    const landscape=zs.map(z=>xs.map(x=>[x,terrain(x,z),z]));
    for(let j=1;j<zs.length;j++)for(let i=1;i<xs.length;i++){
      const c=cols[Math.floor(random()*4)],a=landscape[j-1],b=landscape[j];
      face(lit,c,a[i-1],b[i-1],b[i],a[i]);
    }
    const stoneMap=tex(256,256,(g,w,h)=>{
      const data=g.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
        const j=(y*w+x)*4, strata=Math.sin(y*.61+Math.cos(x*.027)*.85)+.8*Math.sin(y*.177+x*.015);
        const v=219+strata*6+(random()-.5)*33;
        data.data[j]=v;data.data[j+1]=v;data.data[j+2]=v;data.data[j+3]=255;
      }
      g.putImageData(data,0,0);
      for(let j=0;j<30;j++){
        let x=random()*w,y=random()*h;g.beginPath();g.moveTo(x,y);g.strokeStyle='rgba(72,62,54,.34)';g.lineWidth=.55;
        for(let i=0;i<8;i++){x+=(random()-.38)*5;y+=random()*3+1;g.lineTo(x,y);}
        g.stroke();
      }
    });
    const stone=mat(T.MeshLambertMaterial,{map:stoneMap});
    const ridgeColors=desert?['#b57e71','#b67b67','#cd835f']:['#718a98','#536e7c','#405c67'];
    for(let layer=0;layer<3;layer++){
      const peaks=[],n=59,r=3000-layer*480,phase=layer*.81;
      for(let i=0;i<n;i++){
        const a=(i/n*Math.PI*2)+phase,hr=(1+Math.sin(a*7+.7)+Math.sin(a*13)*.35)*70+random()*125;
        const x=1250+Math.cos(a)*r,z=900+Math.sin(a)*r, dx=x-575,dz=z-1768,behind=dx*(-.61)+dz*.79;
        const valley=desert&&behind>0?Math.max(0,Math.min(1,(Math.abs(dx*.79+dz*.61)-180-behind*.20)/360)):1;
        peaks.push([x,28+(147+hr+60*(2-layer))*valley,z]);
      }
      for(let i=0;i<n;i++){
        const a=peaks[i],b=peaks[(i+1)%n],q=[a[0]*.89+135,-70,a[2]*.89+100];
        const ridgeMid=[(a[0]+b[0])*.485+32,(a[1]+b[1])*.26,(a[2]+b[2])*.485+22];
        face(stone,ridgeColors[layer],a,b,ridgeMid);
        face(stone,mountain?['#7692a3','#5d7988','#47626d'][layer]:ridgeColors[layer],a,ridgeMid,q);
        face(stone,ridgeColors[layer],ridgeMid,b,q);
        face(stone,ridgeColors[layer],b,[b[0]*.89+135,-70,b[2]*.89+100],q);
        if(mountain){
          // Irregular snow fingers pick out the ridgelines and gullies.
          const tip=(p,v)=>[p[0]*(1-.029*v)+34*v,p[1]*(1-.44*v)+1.5,p[2]*(1-.029*v)+24*v];
          const f=.46+.46*Math.sin(i*1.9)**2;
          face(stone,'#e1e8e8',a,b,tip(b,.52),tip(a,f));
        }
      }
    }
    if(desert) {
      const red=['#b46e4d','#d59464','#b86d4e','#ca895f','#e0a376'];
      function mesa(x,z,size,h){
        const rings=[],angles=Array.from({length:9},(_,i)=>i*2*Math.PI/9),rad=angles.map(()=>.82+random()*.38);
        for(const [f,k] of [[0,1.35],[.28,1.02],[.32,1.06],[.60,.82],[.67,.85],[.91,.67],[1,.55]])
          rings.push(angles.map((a,i)=>[x+Math.cos(a)*size*k*rad[i],h0+f*h,z+Math.sin(a)*size*.73*k*rad[i]]));
        for(let j=1;j<rings.length;j++)for(let i=0;i<9;i++){
          const k=(i+1)%9;face(stone,red[(j-1)%5],rings[j-1][i],rings[j-1][k],rings[j][k],rings[j][i]);
          if(j===6)face(lit,'#dfaa77',rings[j][i],rings[j][k],[x,h+h0,z]);
        }
      }
      for(let i=0;i<105;i++){
        const x=-650+random()*3800,z=-650+random()*3150,r=48+random()*115;
        if(safe(x,z,r*1.4)&&Math.hypot(x-577,z-1750)>240+r*.6){
          const dx=x-575,dz=z-1768,behind=dx*(-.61)+dz*.79, offset=dx*.79+dz*.61;
          const h=105+random()*250;
          // The natural arch opens out into the lower basin.
          mesa(x,z,r,behind>0 && Math.abs(offset)<155+behind*.4?Math.min(h,65+behind*.035):h);
        }
      }
      // A wind-carved rock span above the outside of the finish bend.
      function naturalArch(){
        const profile=[[-108,-49,53],[-85,-52,116],[-67,-53,149],[-48,52,143],[-27,90,132],[-4,100,141],
          [16,109,145],[35,100,141],[49,61,139],[57,-51,153],[76,-54,157],[91,-53,119],[111,-50,65]];
        const at=([u,lo,hi],t,depth)=>{
          const y=lo+(hi-lo)*t;
          return [566+u*.805+depth*.592,y,1760+u*.592-depth*.805];
        };
        const bands=[0,.24,.43,.47,.70,.84,.94,1], colors=['#b57450','#c58356','#a76b49','#d39668','#ce895d','#d99261','#e5a477'];
        for(let i=1;i<profile.length;i++){
          const u=profile[i-1],v=profile[i],front=14+3*Math.sin(i*.92),prev=14+3*Math.sin((i-1)*.92);
          for(let j=1;j<bands.length;j++){
            const a=bands[j-1],b=bands[j];
            for(const side of [-1,1])face(stone,colors[j-1],at(u,a,prev*side),at(v,a,front*side),at(v,b,front*side),at(u,b,prev*side));
          }
          face(stone,'#e4ac7a',at(u,1,prev),at(v,1,front),at(v,1,-front),at(u,1,-prev));
          face(stone,'#975f48',at(u,0,prev),at(v,0,front),at(v,0,-front),at(u,0,-prev));
        }
      }
      naturalArch();
      function arch(s,d){
        let a;
        for(let i=0;i<=12;i++){
          const k=i*Math.PI/12,f=track.sampleAtS(s,d+Math.cos(k)*80);
          const b=[f.x+Math.sin(k*3)*4,Math.sin(k)*102-12,f.y];
          if(i)tube(lit,red[2],a,b,13+5*Math.abs(Math.cos(k)),15+7*Math.abs(Math.cos(k)),7);
          a=b;
        }
      }
      arch(185,-214);arch(-205,195);arch(track.totalLength*.58,245);
      for(let i=0;i<110;i++){
        const s=random()*track.totalLength,d=(random()<.5?1:-1)*(145+random()*220),[x,y,z]=p(s,d);
        if(!safe(x,z,10))continue;
        const h=15+random()*28,b=terrain(x,z);
        tube(lit,'#51734a',[x,b,z],[x,b+h,z],3,2);
        for(const k of [-1,1]){
          const a=[x+k*5,b+h*.45,z];
          tube(lit,'#547c51',[x,b+h*.40,z],a,2);
          tube(lit,'#547c51',a,[x+k*5,b+h*(k<0?.75:.64),z],2,1.5);
        }
      }
      for(let j=0;j<8;j++)for(const side of [-1,1]){
        const s=42+j*9,d=161;
        const a=p(s,d+side*20,-21),b=p(s,d+side*24,7+j*1.5),c=p(s,d+side*10,23+j);
        beam('#dfbe8f',a,b,2.4);beam('#dfbe8f',b,c,2);
      }
    }else{
      for(let i=0;i<700;i++){
        const s=random()*track.totalLength,d=(random()>.5?1:-1)*(108+random()*700);
        const {x,y:z}=track.sampleAtS(s,d);
        const h=42+random()*97;
        if(!safe(x,z,46+h*.22))continue;
        const base=terrain(x,z)-4;
        const waterD=(x-origin.x)*origin.nx+(z-origin.y)*origin.ny;
        if(base<waterHeight(waterD)-2)continue;
        tube(lit,'#536254',[x,base,z],[x,base+h*.48,z],2,1.7,5);
        for(let j=0;j<3;j++){
          const tip=[x,base+h*(.64+j*.18),z],r=h*(.19-j*.032), ring=[];
          for(let k=0;k<14;k++){
            const a=k*Math.PI/7+j*.41,outline=k%2?.73:1;
            ring.push([x+Math.sin(a)*r*outline,base+h*(.17+j*.18+(k%2)*.065),z+Math.cos(a)*r*outline]);
          }
          for(let k=0;k<14;k++)face(lit,['#37675c','#487868','#598b75'][j],ring[k],ring[(k+1)%14],tip);
        }
      }
      const s=track.rampS,d=track.width*.5+13;
      for(const sign of [-1,1]){
        const e=sign*d;
        for(const along of [-120,120]){
          const k=s+along;
          beam('#9ca8a1',p(k,e,-65),p(k,e,114),4.5);
          beam('#cf7557',p(k,-d,103),p(k,d,103),3.5);
          for(let j=0;j<9;j++){
            const a=along*j/9,b=along*(j+1)/9;
            const h=a=>40+73*(a/120)**2;
            beam('#ced7cf',p(s+a,e,h(a)),p(s+b,e,h(b)),1.6);
            if(j>0)beam('#9aa9aa',p(s+a,e,6),p(s+a,e,h(a)),.58);
          }
          beam('#e2d2b5',p(k,e,114),p(k+along*.48,e,5),1.4);
        }
      }
      const water=(k,d)=>{
        const f=k-s+river(d);
        return [origin.x+f*origin.tx+d*origin.nx,waterHeight(d),origin.y+f*origin.ty+d*origin.ny];
      };
      for(let d=-1800;d<1800;d+=80)
        face(neon,'#4b9bab',water(s-88,d),water(s+88,d),water(s+88,d+80),water(s-88,d+80));
      // Snowmelt drops into the same channel that passes beneath the bridge deck.
      const cascade=(k,d,y)=>{const v=water(s+k+Math.sin((d+495)/67)*11,d);v[1]=y;return v;};
      const waterSkin=tex(256,384,(g,w,h)=>{
        const grad=g.createLinearGradient(0,0,w,0);
        grad.addColorStop(0,'#5599a5');grad.addColorStop(.18,'#80b8c0');grad.addColorStop(.47,'#acd0cf');grad.addColorStop(.72,'#68aab8');grad.addColorStop(1,'#4f919e');
        g.fillStyle=grad;g.fillRect(0,0,w,h);
        for(let i=0;i<1200;i++){
          const x=random()*w,y=random()*h;
          g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x-2,y+8,x+2,y+15,x+1,y+15+random()*24);
          g.lineWidth=.4+random()*2;g.strokeStyle=i%5?'rgba(231,243,237,.27)':'rgba(40,106,124,.30)';g.stroke();
        }
      });
      const current=mat(T.MeshBasicMaterial,{map:waterSkin});
      const mistMap=tex(128,128,(g,w,h)=>{
        for(let j=0;j<16;j++){
          const x=26+random()*76,y=52+random()*24,r=14+random()*19;
          const grad=g.createRadialGradient(x,y,1,x,y,r);
          grad.addColorStop(0,'rgba(229,245,237,.27)');grad.addColorStop(1,'rgba(171,221,220,0)');
          g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2);
        }
      });
      const vapor=mat(T.MeshBasicMaterial,{map:mistMap,transparent:true,depthWrite:false});
      const steps=[[-545,145,33],[-491,140,34],[-475,126,38],[-463,88,43],[-449,86,45],[-438,61,40],[-423,59,41],[-405,12,48],[-392,10,46],[-380,-16,49],[-338,waterHeight(-338)+1,55]];
      for(let j=1;j<steps.length;j++){
        const [d0,y0,w0]=steps[j-1],[d1,y1,w1]=steps[j];
        for(const side of [-1,1]){
          const shore=(w,d,y)=>cascade(side*(w+20+6*Math.sin(d/27)),d,y);
          face(stone,'#738b88',shore(w0,d0,y0+9),shore(w1,d1,y1+8),cascade(side*w1,d1,y1),cascade(side*w0,d0,y0));
          face(stone,'#697c77',shore(w0,d0,y0+9),shore(w1,d1,y1+8),shore(w1+8,d1,-67),shore(w0+9,d0,-67));
        }
        const rapid=(f,d,y,w)=>cascade(f*w*(.95+.05*Math.sin(d*.13)),d+1.8*Math.sin(f*4.1+d*.04),y+Math.cos(f*7.1+d*.025)*1.35);
        for(let k=0;k<12;k++){
          const a=k/6-1,b=a+1/6,steep=y0-y1>12;
          face(current,steep?'#f3ffff':'#abd6d8',rapid(a,d0,y0,w0),rapid(b,d0,y0,w0),rapid(b,d1,y1,w1),rapid(a,d1,y1,w1),
            [k/12,(d0+545)/78,(k+1)/12,(d0+545)/78,(k+1)/12,(d1+545)/78,k/12,(d1+545)/78]);
        }
        if(y0-y1>20){
          face(vapor,'#fff',cascade(-w1*1.36,d1+3,y1-8),cascade(w1*1.36,d1+3,y1-8),cascade(w1*1.36,d1+3,y1+19),cascade(-w1*1.36,d1+3,y1+19));
          for(let i=0;i<9;i++){
            const k=(random()-.5)*w1*2.08;
            beam('#bae0df',cascade(k,d1,y1+1.3),cascade(k+4+random()*5,d1+1,y1+1.4),.53,4,neon);
          }
        }
      }
      for(let j=0;j<120;j++){
        const k=s+random()*150-70,e=(random()-.5)*2100;
        const a=water(k,e),b=water(k,e+random()*32+5);
        a[1]++;b[1]++;beam('#86b5b8',a,b,.48,3,neon);
      }
    }
  }
}
