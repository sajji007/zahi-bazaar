"""The three pictures of the front window and the kashi pattern, drawn from our own shapes.
The mark of the look is the pointed arch (mehrab) and a fine brass star lattice, as on old Multan and Bahawalpur walls.
Run after cats.py: python3 scripts/art/scenes.py  ->  apps/web/public/art/scene-*.svg, kashi.svg, arch.svg"""
import math
from cats import A,p,l,c,r,e,N,B,L,O,C,G,R,Y,W,D,out
BR='#D9B36C'
def put(k,x,y,s): return f'<g transform="translate({x} {y}) scale({s/64})">{A[k]}</g>'
def arch(x,y,w,h):
    a=w*.5; s=w*.52      # pointed arch: straight sides, shoulders, an ogee tip
    return f'M{x} {y+h}V{y+s:.1f}C{x} {y+s*.45:.1f} {x+w*.30:.1f} {y+s*.34:.1f} {x+a} {y}C{x+w*.70:.1f} {y+s*.34:.1f} {x+w} {y+s*.45:.1f} {x+w} {y+s:.1f}V{y+h}Z'
def line(d,s=BR,w=1.5,o=1): return f'<path d="{d}" fill="none" stroke="{s}" stroke-width="{w}" opacity="{o}"/>'
DEFS=f'''<defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F63BE"/><stop offset=".62" stop-color="#1B3F86"/><stop offset="1" stop-color="#122B5E"/></linearGradient>
<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6A24F"/><stop offset=".62" stop-color="#D9691A"/><stop offset="1" stop-color="#8F3E0A"/></linearGradient>
<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2FA39B"/><stop offset=".62" stop-color="#137069"/><stop offset="1" stop-color="#0A4743"/></linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF6E4"/><stop offset="1" stop-color="#F3D9AE"/></linearGradient>
<radialGradient id="g" cx=".5" cy=".18" r=".62"><stop offset="0" stop-color="#FFE9BF" stop-opacity=".75"/><stop offset="1" stop-color="#FFE9BF" stop-opacity="0"/></radialGradient></defs>'''
def niche(x,y,w,h,fill):
    return f'<path d="{arch(x-9,y-12,w+18,h+12)}" fill="#0A1832" opacity=".55"/>'+line(arch(x-9,y-12,w+18,h+12))+f'<path d="{arch(x,y,w,h)}" fill="url(#{fill})"/><path d="{arch(x,y,w,h)}" fill="url(#g)"/>'
def sh(x,y,a): return e(x,y,a,a*.13,'#06122A').replace('/>',' opacity=".38"/>')
def save(n,s): (out/f'scene-{n}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 568 320">{DEFS}{s}</svg>\n')
# 1. three lit niches with goods standing in them
s=niche(26,104,150,200,'t')+niche(392,104,150,200,'n')+niche(196,40,176,264,'m')
s+=sh(100,292,48)+put('grocery',46,186,108)+sh(466,292,44)+put('mobiles',416,190,104)
s+=sh(284,293,60)+put('fashion-w',214,140,150).replace(R,'#0E4F6B')+sh(338,293,22)+put('shoes',306,240,58)
s+=r(0,304,568,3,BR,1.5)+r(0,307,568,13,'#0A1832',0)
save('street',s)
# 2. the rider at the door
def wheel(x,y): return c(x,y,34,N)+c(x,y,25,'#E9EEF7')+c(x,y,7,N)+l(f'M{x-22} {y}h44M{x} {y-22}v44',N,2)
s=f'<path d="{arch(26,16,296,292)}" fill="url(#s)"/>'+line(arch(14,3,320,305),BR,1.5)
s+=niche(392,60,140,246,'n')+f'<path d="{arch(410,92,104,214)}" fill="#0F2A60"/>'+line(arch(410,92,104,214),BR,1.5)+line('M462 92V306',BR,1.2)
for x in (418,470): s+=r(x,190,36,46,'#1B418C',2)+r(x,246,36,50,'#1B418C',2)
s+=c(456,226,3.5,Y)+c(468,226,3.5,Y)+r(528,266,30,40,D,4)+p('M543 266c-18-10-20-34-14-46 8 6 14 18 14 30 2-12 8-22 18-26 2 16-2 34-18 42z',G)
b=wheel(92,270)+wheel(272,270)
b+=l('M92 270 128 214h92l52 56M128 214l40 56h52M272 270 246 176',N,9)+p('M118 206c18-12 62-12 78-4l28 2c8 0 10 14 2 16l-96 6c-10 0-16-12-12-20z',R)+p('M168 236h52l6 34h-60z','#8FA3C8')+l('M246 178l-22-6M246 178l12-10',N,7)+c(262,192,10,Y)
b+=l('M52 202h84M58 204l34 64',N,8)+p('M206 208c4-14 34-18 46-8l-4 22c-14 6-34 4-42-2z',O)+r(40,122,86,76,O,6)+r(40,122,86,16,'#C9630D',6)+r(48,198,74,8,N,3)+'<g transform="translate(62 142) scale(.7)">'+A['grocery'].replace(O,W).replace('#C9630D','#E4EAF4').replace(f'stroke="{C}"',f'stroke="{O}"')+'</g>'
b+=l('M160 204l32 14-4 40',N,17)+r(178,250,28,11,N,5)+p('M140 206c-4-34 4-64 26-72 18-6 32 6 32 24l-6 50z',B)+l('M182 146l22 30 28 0',B,15)+c(236,176,8,'#E0A070')+c(180,108,20,'#E0A070')+p('M156 108c-2-20 10-32 26-32 15 0 25 11 25 26l-28 3-2 15c-12 2-20-2-21-12z',O)+p('M184 101l24-3 1 12-16 3z','#CFE0FF')
s+=f'<g transform="translate(10 0)">{b}</g>'+r(0,304,568,3,BR,1.5)+r(0,307,568,13,'#063A37',0)
save('rider',s)
# 3. a shop held in the hand: the phone is the shop window
s=''.join(line(arch(284-k*46-70,150-k*50,140+k*92,190+k*60),BR,1.3,.75-.17*k) for k in range(4))
s+=f'<g transform="translate(0 6)">'+r(206,18,156,300,'#0A1832',24)+r(215,28,138,300,W,16)+r(215,28,138,70,B,16)+r(215,70,138,28,B,0)+r(262,34,44,5,'#0A1832',3)
s+=c(236,68,11,W)+l('M231 68l4 4 7-8',O,3)+r(254,59,74,7,W,3)+r(254,72,48,5,L,2)
for i,k in enumerate(['shoes','fashion-w','bakery','home-kitchen']): s+=put(k,227+(i%2)*62,112+(i//2)*70,44)+r(231+(i%2)*62,160+(i//2)*70,34,4.5,N,2)+r(231+(i%2)*62,168+(i//2)*70,22,4,O,2)
s+=r(227,258,114,30,G,10)+l('M275 273l6 6 12-13',W,4)+'</g>'
def card(x,y,k,w1,w2,rot): return f'<g transform="translate({x} {y}) rotate({rot})">'+r(-4,4,132,54,'#06122A',14).replace('/>',' opacity=".25"/>')+r(0,0,132,54,W,14)+r(8,8,38,38,'#EDF1F8',10)+put(k,12,12,30)+r(56,15,w1,7,N,3)+r(56,31,w2,6,O,3)+'</g>'
s+=card(52,96,'jewelry',58,34,-5)+card(26,196,'grocery',50,40,4)+card(388,130,'mobiles',56,30,5)+card(404,222,'fashion',48,38,-4)
s+=r(0,304,568,3,BR,1.5)+r(0,307,568,13,'#0F3985',0)
save('shop',s)
# the star lattice: eight-pointed stars joined by crosses (seamless 96x96)
def star(cx,cy,R):
    q=R*math.sqrt(.5); return f'M{cx-q:.2f} {cy-q:.2f}h{2*q:.2f}v{2*q:.2f}h{-2*q:.2f}zM{cx} {cy-R}l{R} {R}l{-R} {R}l{-R} {-R}z'
d=''.join(star(x,y,34) for x,y in ((48,48),))+'M48 0v14M48 82v14M0 48h14M82 48h14M0 0l24 24M96 0L72 24M0 96l24-24M96 96L72 72'+star(48,48,14)
(out/'kashi.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><path d="{d}" fill="none" stroke="{BR}" stroke-width="1"/></svg>\n')
(out/'arch.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 116" preserveAspectRatio="none"><path d="{arch(0,0,100,116).replace("V116Z","V106Q100 116 90 116H10Q0 116 0 106Z").replace("M0 116","M0 106")}"/></svg>\n')
