"""The three pictures of the front window, drawn from our own shapes (no photos, no outside artwork).
Run after cats.py: python3 scripts/art/scenes.py  ->  apps/web/public/art/scene-*.svg"""
import pathlib,re
from cats import A,p,l,c,r,e,N,B,L,O,C,G,R,Y,W,D,out
def put(k,x,y,s): return f'<g transform="translate({x} {y}) scale({s/64})">{A[k]}</g>'
def awn(x,y,w,n,a,b,h=30):
    s=w/n; o=''
    for i in range(n):
        f=a if i%2==0 else b
        o+=f'<path d="M{x+i*s:.1f} {y}h{s:.1f}v{h}a{s/2:.1f} {s/2:.1f} 0 0 1-{s:.1f} 0z" fill="{f}"/>'
    return o+r(x-4,y-6,w+8,8,a,3)
def shop(x,y,w,h,wall,a,b,goods,lamp=True):
    o=r(x,y,w,h,wall,4)+r(x+10,y+50,w-20,h-50,'#FFF3DF',2)
    n=len(goods[0]); s=(w-28)/n
    for ri,row in enumerate(goods):
        yy=y+58+ri*54
        o+=''.join(put(k,x+14+i*s+(s-44)/2,yy,44) for i,k in enumerate(row))+r(x+10,yy+45,w-20,5,'#C98A4B',0)
    return o+awn(x-6,y+16,w+12,7,a,b)
def bulbs(x1,y1,x2,y2,n,dip=26):
    mx,my=(x1+x2)/2,(y1+y2)/2+dip*2; o=l(f'M{x1} {y1}Q{mx} {my} {x2} {y2}','#5B78AE',2)
    for i in range(1,n):
        t=i/n; x=(1-t)**2*x1+2*t*(1-t)*mx+t*t*x2; yy=(1-t)**2*y1+2*t*(1-t)*my+t*t*y2
        o+=c(round(x,1),round(yy+7,1),10,'#F6BC3E').replace('/>',' opacity=".22"/>')+c(round(x,1),round(yy+7,1),5,Y)
    return o
# 1. the street: three shops under one string of lights
s1=bulbs(0,22,250,30,9)+bulbs(250,30,560,16,11)
s1+=shop(14,92,168,214,'#2B4A86',G,'#E4F4EB',[['vegetables','fruits','grocery'],['bakery','drinking-water','food'],['fruits','vegetables','bakery']])
s1+=shop(196,66,176,240,'#8A3F06',O,C,[['fashion','fashion-w','shoes'],['jewelry','fashion-w','fashion'],['shoes','health-beauty','jewelry']])
s1+=shop(386,92,168,214,'#2B4A86','#D2453A','#FBE3E1',[['mobiles','electronics','mobiles'],['home-kitchen','books-stationery','sports'],['electronics','home-kitchen','baby-kids']])
s1+=r(0,304,568,10,'#C6D2EA',2)+r(0,314,568,6,'#8FA3C8',2)
# 2. the rider and the door
def wheel(x,y): return c(x,y,34,N)+c(x,y,25,'#E9EEF7')+c(x,y,7,N)+l(f'M{x-22} {y}h44M{x} {y-22}v44',N,2)
s2=r(392,40,150,266,'#F2A65E',4)+r(420,96,94,210,N,4)+r(428,104,78,202,B,3)+r(438,116,58,72,L,3)+r(438,200,58,88,'#2E63C4',3)+c(494,206,5,Y)
s2+=awn(384,44,166,7,'#12734F','#E4F4EB',26)+r(524,262,34,44,D,4)+p('M541 262c-18-10-20-34-14-46 8 6 14 18 14 30 2-12 8-22 18-26 2 16-2 34-18 42z',G)
s2+=wheel(92,270)+wheel(272,270)
s2+=l('M92 270 128 214h92l52 56M128 214l40 56h52M272 270 246 176',N,9)+p('M118 206c18-12 62-12 78-4l28 2c8 0 10 14 2 16l-96 6c-10 0-16-12-12-20z',R)+p('M168 236h52l6 34h-60z','#8FA3C8')+l('M246 178l-22-6M246 178l12-10',N,7)+c(262,192,10,Y)
s2+=l('M52 202h84M58 204l34 64',N,8)+p('M206 208c4-14 34-18 46-8l-4 22c-14 6-34 4-42-2z',O)+r(40,122,86,76,O,6)+r(40,122,86,16,'#C9630D',6)+r(48,198,74,8,N,3)+'<g transform="translate(62 142) scale(.7)">'+A['grocery'].replace(O,W).replace('#C9630D','#E4EAF4').replace(f'stroke="{C}"',f'stroke="{O}"')+'</g>'
s2+=l('M160 204l32 14-4 40',N,17)+r(178,250,28,11,N,5)+p('M140 206c-4-34 4-64 26-72 18-6 32 6 32 24l-6 50z',B)+l('M182 146l22 30 28 0',B,15)+c(236,176,8,'#E0A070')+c(180,108,20,'#E0A070')+p('M156 108c-2-20 10-32 26-32 15 0 25 11 25 26l-28 3-2 15c-12 2-20-2-21-12z',O)+p('M184 101l24-3 1 12-16 3z','#CFE0FF')
s2+=l('M4 236h34M-6 212h28M8 260h26','#F2A65E',5)+r(0,304,568,8,'#C9630D',2)
# 3. the shop inside the phone, and the order that has just come
s3=r(160,50,248,256,'#2E63C4',4)+r(172,84,224,222,'#FFF3DF',2)
for i,k in enumerate(['shoes','fashion','jewelry','mobiles']): s3+=put(k,180+i*53,112,46)
s3+=r(172,160,224,6,'#C98A4B',0)
for i,k in enumerate(['bakery','fruits','home-kitchen','baby-kids']): s3+=put(k,180+i*53,170,46)
s3+=r(172,218,224,6,'#C98A4B',0)+r(148,250,272,56,D,5)+r(140,242,288,14,'#C98A4B',5)
s3+=awn(150,50,268,9,O,C,34)+e(284,232,38,30,G)+c(284,186,23,'#E0A070')+p('M260 184c-2-20 10-28 24-28s26 8 24 28c-4-8-8-12-10-13-10 3-22 3-28 0-4 2-8 6-10 13z',N)+l('M275 196c5 5 13 5 18 0',D,2.4)+c(276,186,2.2,N)+c(292,186,2.2,N)+p('M276 208l8 10 8-10 4 6-12 16-12-16z',W)
s3+='<g transform="translate(0 -8) rotate(-7 470 200)">'+r(412,84,124,232,N,18)+r(420,98,108,204,W,8)+r(420,98,108,40,O,8)+r(420,122,108,16,O,0)+c(438,118,9,W)+l('M434 118l3 3 6-6',O,2.6)+r(454,112,58,5,W,2)+r(454,121,38,4,C,2)
for i,k in enumerate(['shoes','fashion-w','bakery']): s3+=r(428,146+i*36,92,31,'#EDF1F8',6)+put(k,432,149+i*36,25)+r(464,153+i*36,44,5,N,2)+r(464,163+i*36,28,4,'#8FA3C8',2)
s3+=r(428,260,92,30,G,8)+l('M466 275l6 6 11-12',W,4)+'</g>'
for i in range(4): s3+=e(96,296-i*11,30,9,'#C98A1B')+e(96,292-i*11,30,9,Y)
for i in range(2): s3+=e(44,296-i*11,26,8,'#C98A1B')+e(44,292-i*11,26,8,Y)
s3+=r(0,304,568,10,'#0F3985',2)
for n,s in (('street',s1),('rider',s2),('shop',s3)): (out/f'scene-{n}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 568 320">{s}</svg>\n')
