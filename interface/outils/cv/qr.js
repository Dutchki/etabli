// Les QR codes, dessinés ici même : mode octet, ISO/IEC 18004. Aucun service extérieur.

const QR = (function () {
  /* par niveau de correction L, M, Q, H et par version 1 à 40 */
  var ECC_CW = [
    [-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
    [-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]
  ];
  var NBLK = [
    [-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
    [-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],
    [-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
    [-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]
  ];
  var FMT = [1,0,3,2];
  function rawModules(v){ var r=(16*v+128)*v+64; if(v>=2){ var n=Math.floor(v/7)+2; r-=(25*n-10)*n-55; if(v>=7) r-=36; } return r; }
  function dataCw(v,e){ return Math.floor(rawModules(v)/8) - ECC_CW[e][v]*NBLK[e][v]; }
  function gmul(x,y){ var z=0; for(var i=7;i>=0;i--){ z=(z<<1)^((z>>>7)*0x11D); z^=((y>>>i)&1)*x; } return z; }
  function rsDivisor(deg){
    var r=[], i, j, root=1; for(i=0;i<deg-1;i++) r.push(0); r.push(1);
    for(i=0;i<deg;i++){ for(j=0;j<r.length;j++){ r[j]=gmul(r[j],root); if(j+1<r.length) r[j]^=r[j+1]; } root=gmul(root,2); }
    return r;
  }
  function rsRem(data,div){
    var r=div.map(function(){ return 0; });
    data.forEach(function(b){ var f=b^r.shift(); r.push(0); div.forEach(function(c,i){ r[i]^=gmul(c,f); }); });
    return r;
  }
  function utf8(s){
    if(typeof TextEncoder!=='undefined') return Array.prototype.slice.call(new TextEncoder().encode(s));
    return unescape(encodeURIComponent(s)).split('').map(function(c){ return c.charCodeAt(0); });
  }
  function maskBit(m,x,y){
    switch(m){
      case 0: return (x+y)%2===0;
      case 1: return y%2===0;
      case 2: return x%3===0;
      case 3: return (x+y)%3===0;
      case 4: return (Math.floor(x/3)+Math.floor(y/2))%2===0;
      case 5: return x*y%2+x*y%3===0;
      case 6: return (x*y%2+x*y%3)%2===0;
      default: return ((x+y)%2+x*y%3)%2===0;
    }
  }
  /* o : {ecl:0..3 (L,M,Q,H), version, mask, boost} ; par défaut M, version minimale, meilleur masque, correction renforcée si ça tient */
  function encode(text, o){
    o = o || {};
    var bytes=utf8(String(text)), e = o.ecl==null ? 1 : o.ecl, v, i, j;
    var need = function(ver){ return 4 + (ver<10?8:16) + bytes.length*8; };
    for(v = o.version || 1; v<=40; v++){ if(need(v) <= dataCw(v,e)*8) break; if(o.version) return null; }
    if(v>40) return null;
    if(o.boost!==false) for(var e2=e+1; e2<=3; e2++){ if(need(v) <= dataCw(v,e2)*8) e=e2; }
    /* flux de bits : mode octet, longueur, données, terminaison, remplissage */
    var bits=[], cap=dataCw(v,e)*8;
    var put=function(val,len){ for(var k=len-1;k>=0;k--) bits.push((val>>>k)&1); };
    put(4,4); put(bytes.length, v<10?8:16); bytes.forEach(function(b){ put(b,8); });
    put(0, Math.min(4, cap-bits.length)); put(0, (8-bits.length%8)%8);
    for(var pad=0xEC; bits.length<cap; pad^=0xEC^0x11) put(pad,8);
    var data=[]; for(i=0;i<bits.length;i+=8){ var x=0; for(j=0;j<8;j++) x=(x<<1)|bits[i+j]; data.push(x); }
    /* correction d'erreurs et entrelacement des blocs */
    var nb=NBLK[e][v], ec=ECC_CW[e][v], raw=Math.floor(rawModules(v)/8), nShort=nb-raw%nb, shortLen=Math.floor(raw/nb);
    var div=rsDivisor(ec), blocks=[], at=0;
    for(i=0;i<nb;i++){
      var dat=data.slice(at, at+shortLen-ec+(i<nShort?0:1)); at+=dat.length;
      var ecc=rsRem(dat,div); if(i<nShort) dat.push(0); blocks.push(dat.concat(ecc));
    }
    var cw=[];
    for(i=0;i<blocks[0].length;i++) for(j=0;j<blocks.length;j++){ if(i!==shortLen-ec || j>=nShort) cw.push(blocks[j][i]); }
    /* matrice et motifs fixes */
    var size=v*4+17, M=[], F=[];
    for(i=0;i<size;i++){ M.push([]); F.push([]); for(j=0;j<size;j++){ M[i].push(false); F[i].push(false); } }
    var set=function(x,y,d){ M[y][x]=!!d; F[y][x]=true; };
    for(i=0;i<size;i++){ set(6,i,i%2===0); set(i,6,i%2===0); }
    var finder=function(cx,cy){
      for(var dy=-4;dy<=4;dy++) for(var dx=-4;dx<=4;dx++){
        var d=Math.max(Math.abs(dx),Math.abs(dy)), x=cx+dx, y=cy+dy;
        if(x>=0&&x<size&&y>=0&&y<size) set(x,y,d!==2&&d!==4);
      }
    };
    finder(3,3); finder(size-4,3); finder(3,size-4);
    var al=[];
    if(v>1){ var na=Math.floor(v/7)+2, step=Math.floor((v*8+na*3+5)/(na*4-4))*2; al=[6]; for(var pos=size-7; al.length<na; pos-=step) al.splice(1,0,pos); }
    for(i=0;i<al.length;i++) for(j=0;j<al.length;j++){
      if((i===0&&j===0)||(i===0&&j===al.length-1)||(i===al.length-1&&j===0)) continue;
      for(var dy=-2;dy<=2;dy++) for(var dx=-2;dx<=2;dx++) set(al[i]+dx, al[j]+dy, Math.max(Math.abs(dx),Math.abs(dy))!==1);
    }
    var format=function(mask){
      var d=FMT[e]<<3|mask, r=d, t;
      for(t=0;t<10;t++) r=(r<<1)^((r>>>9)*0x537);
      var b=(d<<10|r)^0x5412, bit=function(k){ return (b>>>k)&1; };
      for(t=0;t<=5;t++) set(8,t,bit(t));
      set(8,7,bit(6)); set(8,8,bit(7)); set(7,8,bit(8));
      for(t=9;t<15;t++) set(14-t,8,bit(t));
      for(t=0;t<8;t++) set(size-1-t,8,bit(t));
      for(t=8;t<15;t++) set(8,size-15+t,bit(t));
      set(8,size-8,true);
    };
    format(0);
    if(v>=7){
      var r=v, t; for(t=0;t<12;t++) r=(r<<1)^((r>>>11)*0x1F25);
      var vb=v<<12|r;
      for(t=0;t<18;t++){ var vbit=(vb>>>t)&1, a=size-11+t%3, c=Math.floor(t/3); set(a,c,vbit); set(c,a,vbit); }
    }
    /* données en zigzag */
    var bi=0;
    for(var right=size-1; right>=1; right-=2){
      if(right===6) right=5;
      for(var vert=0; vert<size; vert++) for(j=0;j<2;j++){
        var xx=right-j, up=((right+1)&2)===0, yy=up?size-1-vert:vert;
        if(!F[yy][xx] && bi<cw.length*8){ M[yy][xx]=!!((cw[bi>>>3]>>>(7-(bi&7)))&1); bi++; }
      }
    }
    var applyMask=function(m){ for(var y=0;y<size;y++) for(var x=0;x<size;x++){ if(!F[y][x] && maskBit(m,x,y)) M[y][x]=!M[y][x]; } };
    var penalty=function(){
      var res=0, x, y, run, col, hist;
      var addHist=function(len,h){ if(h[0]===0) len+=size; h.pop(); h.unshift(len); };
      var count=function(h){ var n=h[1], core=n>0&&h[2]===n&&h[3]===n*3&&h[4]===n&&h[5]===n; return (core&&h[0]>=n*4&&h[6]>=n?1:0)+(core&&h[6]>=n*4&&h[0]>=n?1:0); };
      var term=function(c,len,h){ if(c){ addHist(len,h); len=0; } len+=size; addHist(len,h); return count(h); };
      for(y=0;y<size;y++){
        col=false; run=0; hist=[0,0,0,0,0,0,0];
        for(x=0;x<size;x++){
          if(M[y][x]===col){ run++; if(run===5) res+=3; else if(run>5) res++; }
          else { addHist(run,hist); if(!col) res+=count(hist)*40; col=M[y][x]; run=1; }
        }
        res+=term(col,run,hist)*40;
      }
      for(x=0;x<size;x++){
        col=false; run=0; hist=[0,0,0,0,0,0,0];
        for(y=0;y<size;y++){
          if(M[y][x]===col){ run++; if(run===5) res+=3; else if(run>5) res++; }
          else { addHist(run,hist); if(!col) res+=count(hist)*40; col=M[y][x]; run=1; }
        }
        res+=term(col,run,hist)*40;
      }
      for(y=0;y<size-1;y++) for(x=0;x<size-1;x++){ var cc=M[y][x]; if(cc===M[y][x+1]&&cc===M[y+1][x]&&cc===M[y+1][x+1]) res+=3; }
      var dark=0; for(y=0;y<size;y++) for(x=0;x<size;x++){ if(M[y][x]) dark++; }
      var tot=size*size; res+=(Math.ceil(Math.abs(dark*20-tot*10)/tot)-1)*10;
      return res;
    };
    var mask=o.mask;
    if(mask==null){
      var best=Infinity;
      for(var m=0;m<8;m++){ applyMask(m); format(m); var p=penalty(); if(p<best){ best=p; mask=m; } applyMask(m); }
    }
    applyMask(mask); format(mask);
    return { size:size, modules:M, version:v, ecl:e, mask:mask };
  }
  /* dessin vectoriel : reste net dans le PDF, à n'importe quelle taille */
  function svg(text, margin){
    var q=encode(text); if(!q) return '';
    var m = margin==null ? 2 : margin, n=q.size+m*2, d='';
    for(var y=0;y<q.size;y++) for(var x=0;x<q.size;x++){
      if(!q.modules[y][x]) continue;
      var x0=x; while(x+1<q.size && q.modules[y][x+1]) x++;
      d+='M'+(x0+m)+' '+(y+m)+'h'+(x-x0+1)+'v1h-'+(x-x0+1)+'z';
    }
    return '<svg class="qr-svg" viewBox="0 0 '+n+' '+n+'" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" aria-hidden="true"><rect width="'+n+'" height="'+n+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>';
  }
  return { encode:encode, svg:svg };
})();

export const encoder = QR.encode
/** Un dessin vectoriel : net dans le PDF, à n'importe quelle taille. */
export const dessiner = QR.svg
