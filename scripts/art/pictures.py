"""The 3D pictures: Fluent Emoji by Microsoft (MIT licence, see LICENCE.txt beside them), from the npm package @lobehub/fluent-emoji-3d.
Run: npm pack @lobehub/fluent-emoji-3d && tar xzf *.tgz && python3 scripts/art/pictures.py package/assets"""
import pathlib,shutil,sys
SRC=pathlib.Path(sys.argv[1]); R=pathlib.Path(__file__).resolve().parents[2]
USE={'grocery':'1f6d2','drinking-water':'1f4a7','food':'1f354','mobiles':'1f4f1','electronics':'1f4a1','fashion':'1f457','clothes':'1f455','home-kitchen':'1f373','health-beauty':'1f484','baby-kids':'1f9f8','books-stationery':'1f4da',
 'shoes':'1f45f','jewelry':'1f48d','bakery':'1f35e','meat':'1f969','vegetables':'1f955','fruits':'1f34e','pharmacy':'1f48a','sports':'1f3cf','bags':'1f45c','furniture':'1f6cb-fe0f','tools':'1f6e0-fe0f','tag':'1f6cd-fe0f',
 'scooter':'1f6f5','shop':'1f3ea','deal':'26a1','star':'2b50','new':'1f381','parcel':'1f4e6','help':'1f4ac','bell':'1f514'}
def shop(p):
    # the original carries a "24 H" sign, which would be a false promise: only the shop itself stays
    from PIL import Image
    im=Image.open(p).convert('RGBA'); a=im.load(); w,h=im.size
    top=next(y for y in range(h//5,h) if sum(1 for x in range(w) if a[x,y][3]>200 and a[x,y][0]>200 and a[x,y][1]<90)>w*.5)
    im=im.crop((0,top+3,w,h)); c=Image.new('RGBA',(w,w)); c.paste(im,(0,(w-im.height)//2)); c.save(p,quality=92)
for d in (R/'apps/web/public/art',R/'apps/mobile/assets/art'):
    d.mkdir(parents=True,exist_ok=True)
    for n,c in USE.items(): shutil.copy(SRC/f'{c}.webp',d/f'{n}.webp')
    shop(d/'shop.webp')
    (d/'LICENCE.txt').write_text('Pictures: Fluent Emoji, Copyright (c) Microsoft Corporation. MIT License.\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.\n')
