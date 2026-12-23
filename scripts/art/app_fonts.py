"""App copies of the fonts (plain weights cut from the same open fonts the website uses).
Run: python3 scripts/art/app_fonts.py   needs: fonttools brotli"""
import pathlib
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
R=pathlib.Path(__file__).resolve().parents[2]; W=R/'apps/web/public'; M=R/'apps/mobile/assets'
def cut(src,name,wght,ranges,line=None):
    f=TTFont(W/'fonts'/src); f=instancer.instantiateVariableFont(f,{'wght':wght}); f.flavor=None
    o=subset.Options(); o.layout_features=['*']; s=subset.Subsetter(o); s.populate(unicodes=ranges); s.subset(f)
    if line:   # Nastaliq asks for a very tall line; 1.95 em holds its letters and keeps buttons normal
        u=f['head'].unitsPerEm; a,d=int(line[0]*u),int(line[1]*u); h,w=f['hhea'],f['OS/2']
        h.ascent,h.descent,h.lineGap=a,-d,0; w.sTypoAscender,w.sTypoDescender,w.sTypoLineGap=a,-d,0; w.usWinAscent,w.usWinDescent=a,d
    f.save(M/'fonts'/f'{name}-{wght}.ttf')
lat=[*range(0x20,0x7f),*range(0xa0,0x17f),0x2013,0x2014,0x2018,0x2019,0x201c,0x201d,0x2022,0x2026,0x20a8,0x2212]
ar=[*range(0x600,0x700),*range(0x750,0x780),0x200c,0x200d,0x200e,0x200f]
for w in (400,600,700,800): cut('anek-latin.woff2','Anek',w,lat)
for w in (400,700): cut('noto-nastaliq-urdu.woff2','ZahiNastaliq',w,ar,(1.25,.70))
