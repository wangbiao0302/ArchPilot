"""Regenerate the compact text-matching features from synthetic type samples.
Requires Pillow, numpy and the named fonts. Reads no project drawings."""
from pathlib import Path
import json
import numpy as np
from PIL import ImageFont

src=Path(__file__).resolve().parents[1]/'src'/'labels.js'
words=json.loads(src.read_text().split('const vocabulary=')[1].split(';')[0])
chars=sorted(set(''.join(''.join(x) for x in words.values())))
root=Path('/usr/share/fonts')
noto=root/'opentype/noto'
lib=root/'truetype/liberation'
def feature(f,ch):
    mask=f.getmask(ch,'L')
    a=np.array(mask,dtype=float).reshape(mask.size[::-1])/255
    y,x=np.where(a>.24)
    cut=a[y.min():y.max()+1,x.min():x.max()+1]
    def weights(n):
        cells=np.linspace(0,n,11)[:,None]
        return np.diff(np.minimum(np.maximum(cells-np.arange(n),0),1),axis=0)*10/n
    z=weights(cut.shape[0])@cut@weights(cut.shape[1]).T
    return ''.join(str(int(v)) for v in np.round(z.ravel()*9))
features={}
for ch in chars+list('0123456789m'):
    fonts=[(str(noto/'NotoSansCJK-Regular.ttc'),2),(str(noto/'NotoSerifCJK-Regular.ttc'),2)]
    if ch.isascii():
        fonts+=[(str(lib/('Liberation'+x+'-Regular.ttf')),0) for x in ('Serif','Sans')]
    features[ch]=[feature(ImageFont.truetype(f,n,index=i),ch) for f,i in fonts for n in ([19,72] if ch.isascii() else [10,13,44])]
text=src.read_text()
src.write_text(text.split('const features=')[0]+'const features='+json.dumps(features,separators=(',',':'),ensure_ascii=False)+';\n'+text.split('const features=')[1].split(';\n',1)[1])
