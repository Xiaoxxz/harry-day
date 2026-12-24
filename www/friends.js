// Four clickable pen-and-ink illustrations.
(() => {
  const cream='#fff6dd', blue='#94cbd0', ink='#46302d', gold='#ffc855', rust='#d87445';
  const r=(x,y,w,h,c=cream,k=5)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${k}" fill="${c}"/>`;
  const l=(d,c='none')=>`<path d="${d}" fill="${c}"/>`;
  const o=(x,y,a,b=a,c=cream)=>`<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}"/>`;
  const g=(t,body)=>`<g transform="${t}">${body}</g>`;
  const title=(x,y,txt,size=16,c=ink)=>`<text x="${x}" y="${y}" text-anchor="middle" fill="${c}" stroke="none" font-family="Georgia,serif" font-size="${size}" font-weight="bold">${txt}</text>`;
  const obj=(n,body)=>`<g class="obj" tabindex="0" role="button" aria-label="${p.v[n][0]}" data-n="${p.v[n].join('|')}">${body}</g>`;
  const room=(c,art)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 380" stroke="${ink}" stroke-width="3.3" stroke-linejoin="round" stroke-linecap="round"><rect width="600" height="380" stroke="none" fill="${c}"/>${r(-5,258,610,130,'#f1cb99',0)+l('M0 301H600M0 350H600M148 258L83 380M460 258L534 380M302 258V380')}${art}</svg>`;
  const couch=c=>r(0,0,304,108,c,29)+r(10,72,284,68,c,12)+r(25,75,127,33,c,12)+r(152,75,127,33,c,12)+r(-12,57,51,78,c,18)+r(265,57,51,78,c,18)+l('M20 140V149H39V140M265 140V149H284V140',ink)+[60,120,182,242].map(x=>o(x,39,4,4,cream)).join('');
  const human=(x,y,c)=>g('translate('+x+' '+y+')',l('M-16 60L-23 95M15 60L23 95')+r(-22,14,44,55,c,13)+o(0,0,21,23,'#ffd7af')+l('M-21 -1Q-30 -30 0 -25Q25 -28 22 -6Q6 -8 -2 -17Q-5 -6 -21 -1',ink)+l('M-8 1v2M8 1v2M-5 12q5 -5 10 0'));
  let p;
  for(p of PICS.filter(x=>x.series)){
    let svg;
    if(p.id==='perk') svg=room('#ffe2bb',
      obj(5,r(35,21,352,191,blue)+l('M89 22V210M333 22V210M35 83H387M35 147H387')+o(211,82,110,51,'#366759')+title(211,75,'CENTRAL',22,cream)+title(211,104,'PERK',29,gold))+
      o(280,305,238,53,'#bf7970')+obj(0,g('translate(70 146)',couch('#f39a4e')))+
      obj(1,l('M138 310v46M333 308v48')+o(234,307,137,32,'#ae6944')+o(234,298,137,32,'#e6ae76'))+
      obj(2,l('M186 272q34 -4 13 19h-12')+r(151,262,42,33,cream,10)+o(172,262,21,6,'#7a4636')+l('M162 249q-8 -8 0 -16M178 249q8 -8 0 -16'))+
      obj(3,g('rotate(10 449 245)',r(437,83,20,146,'#b87343')+r(431,55,32,45,gold)+l('M448 179C406 173 425 219 408 233C360 308 519 313 488 237C469 212 492 179 448 179Z',gold)+o(448,224,16,16,ink)+l('M432 264h32M448 98v166'))) +
      obj(4,l('M493 311l40 -17 40 17M533 294V120l-27 -20')+g('rotate(28 500 95)',r(489,85,49,21,ink)+o(486,95,16,16,blue))));
    if(p.id==='monica') svg=room('#c8b1d5',
      obj(0,r(18,16,159,241,'#986ab3')+r(33,34,129,173,'#b18aca')+o(147,154,9,9,gold)+r(65,216,68,16,gold))+
      obj(1,r(65,67,65,79,gold,13)+r(74,76,47,61,'#b18aca')+o(98,105,6,6,ink)+l('M85 67q13 -22 25 0',gold))+
      obj(2,r(194,47,109,216,'#bdd6bd',12)+l('M195 119h107M211 83v22M211 138v43')+g('rotate(-10 259 146)',r(236,130,48,50)+o(259,135,5,5,rust)+l('M244 148h28M244 159h18')))+
      obj(3,r(320,22,259,83,blue)+l('M402 23v81M492 23v81M391 61v14M415 61v14M508 61v14')+r(319,185,262,73,blue)+r(309,173,280,14,cream)+l('M406 187v70M500 187v70'))+
      obj(4,r(451,132,83,40,rust,11)+l('M444 131H541M451 148H433M534 148H552M478 131v-8h23v8M472 117q-10 -6 0 -11M499 116q10 -6 0 -11'))+
      obj(5,l('M169 284v78h17v-78M462 284v78h17v-78',ink)+o(321,278,207,48,'#dfa671')+o(235,272,46,16)+o(408,272,46,16)+l('M171 260v27M296 260v26M350 260v26M473 260v26')));
    if(p.id==='roomies'){
      const chair=x=>g('translate('+x+' 127)',r(0,0,141,137,'#a77963',25)+r(11,10,119,51,'#c99673',14)+r(-10,80,161,75,'#90654e',17)+r(11,81,120,41,'#c99673',14)+r(-12,63,38,77,'#bb8767',14)+r(116,63,38,77,'#bb8767',14));
      svg=room('#f6e5c4',r(95,21,207,85,cream)+l('M97 104l64 -61 37 39 28 -25 74 48',blue)+
        obj(5,l('M392 252V83')+o(392,254,36,9)+l('M360 27h64l25 64H335Z',gold))+
        obj(3,r(448,182,143,89,'#a87958')+r(447,92,145,98,'#68554f',12)+r(460,104,97,72,blue,11)+o(575,123,7)+o(575,149,7)+l('M512 91l-42 -38M512 91l33 -45'))+
        obj(0,chair(34)+chair(218))+obj(1,[57,241].map(x=>r(x,249,95,62,'#d19e73',12)).join(''))+
        obj(4,r(369,294,195,54,'#ebb983')+r(369,283,195,42,cream)+title(466,311,'PIZZA',23,rust))+
        obj(2,g('rotate(-15 303 340)',r(249,326,105,29,ink)+o(265,340,7,7,rust)+l('M285 336h45M285 345h35').replace('<path','<path stroke="white"'))));
    }
    if(p.id==='pivot') svg=room('#f4e3cd',
      obj(0,l('M-2 354h73v-36h71v-36h71v-36h71v-36h71v-36h71v-36h71v-36H603V384H-2Z','#dbba94')+l('M72 354H600M143 318H600M214 282H600M285 246H600M356 210H600M427 174H600M498 138H600'))+
      obj(3,l('M432 0V139H497V102H600V0','#d3ac93')+l('M432 0V139M440 119l-8 20 20 -4'))+
      obj(2,l('M4 240L425 28M4 250L425 38M58 226v128M193 158v123M331 90v120'))+
      obj(5,r(38,28,21,58,ink)+l('M23 27h50l14 38H9Z',gold))+
      human(130,216,blue)+human(288,119,'#d58557')+human(481,165,'#75a18b')+
      obj(1,g('translate(137 208) rotate(-23) scale(.96)',couch('#f4c299')))+
      l('M111 243l40 23M457 197l-29 31M462 212l-25 34')+
      obj(4,r(9,285,94,77,'#dead70')+r(44,285,23,41,cream)+title(56,349,'UP ↑',16)));
    SCENES[p.id]=svg;
    p.lines.forEach((s,i)=>{ TRANSLATIONS[s]=p.translations[i]; });
  }
})();