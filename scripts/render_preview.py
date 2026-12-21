"""Build an English case-study comparison from the reviewed geometry (requires Pillow)."""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import json, math
root=Path(__file__).resolve().parents[1];m=json.loads((root/'examples/e138/case.json').read_text())
font=lambda s:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',s)
bold=lambda s:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
W,H=1320,1065; im=Image.new('RGB',(W,H),'#f1f4ef');d=ImageDraw.Draw(im)
d.text((24,19),'ArchPilot  /  E138 floor plan reconstruction',font=bold(29),fill='#203d32')
d.text((24,58),'Reviewed case · axis-based suite accounting · preliminary research prototype',font=font(16),fill='#657a6c')
scale=620/830;y0=152
src=Image.open(root/'examples/e138/reference.webp').convert('RGB').resize((620,867));im.paste(src,(24,y0));d.rectangle((660,y0,1280,y0+867),fill='white')
d.text((24,123),'Original marketing plan',font=bold(16),fill='#233f33');d.text((660,123),'Editable spatial geometry',font=bold(16),fill='#233f33')
def coords(pts,base=660):return [(base+x*scale,y0+y*scale) for x,y in pts]
def area(pts):return abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(pts,pts[1:]+pts[:1])))/2*m['scaleX']*m['scaleY']/1e6
def center(pts):
 s=cx=cy=0
 for a,b in zip(pts,pts[1:]+pts[:1]):
  t=a[0]*b[1]-b[0]*a[1];s+=t;cx+=(a[0]+b[0])*t;cy+=(a[1]+b[1])*t
 return (cx/(3*s),cy/(3*s))
colors={'卧室':'#e2ece0','公共':'#f1e6cf','交通':'#eee6d9','厨卫':'#dcebec','储藏':'#e9e2ed','阳台':'#f3e3bd','飘窗':'#f1f1f1','设备':'#f1f1f1'}
for r in m['rooms']:d.polygon(coords(r['points']),fill=colors.get(r['kind'],'#eee'),outline='#9aaa9c')
for w in m['walls']:d.polygon(coords(w['points']),fill='#3d4941')
for o in m['openings']:d.line(coords(o['points']),fill='#ac6b36' if o['kind']=='door' else '#3b8c99',width=2)
def dashline(ps,color,width=3,dash=8):
 for a,b in zip(ps,ps[1:]+ps[:1]):
  dist=math.hypot(b[0]-a[0],b[1]-a[1]);t=0
  while t<dist:
   end=min(dist,t+dash)
   d.line([(a[0]+(b[0]-a[0])*t/dist,a[1]+(b[1]-a[1])*t/dist),(a[0]+(b[0]-a[0])*end/dist,a[1]+(b[1]-a[1])*end/dist)],fill=color,width=width);t+=dash+4
for o in m['outlines']:
 color='#2a855c' if o['kind']=='主体' else '#c88a28'
 for base in [24,660]:dashline(coords(o['points'],base),color)
short={'Equipment':'Equip.','Bedroom N':'Bed N','Bedroom S':'Bed S','Bathroom 1':'Bath 1','Bathroom 2':'Bath 2','Entrance':'Entry','Cloakroom':'Closet','Bay N':'Bay','Bay S':'Bay'}
for r in m['rooms']:
 x,y=coords([center(r['points'])])[0];name=short.get(r['en'],r['en'])
 d.text((x,y-6),name,font=font(11),fill='#354b40',anchor='mm',stroke_width=1,stroke_fill='white')
 label=f'{area(r["points"]):.1f} m²'
 d.text((x,y+8),label,font=font(10),fill='#354b40',anchor='mm',stroke_width=1,stroke_fill='white')
for i,(label,val) in enumerate([('Main net use','89.97 m²'),('Main axis outline','103.00 m²'),('Half balcony','4.59 m²'),('Suite / ratio','107.59 m² / 77.96%')]):
 x=24+i*320;d.rounded_rectangle((x,83,x+307,116),radius=6,fill='#fff',outline='#d7e3d7');d.text((x+9,88),label,font=font(10),fill='#657a6c');d.text((x+105,88),val,font=bold(14),fill='#28563e')
d.line((24,1040,65,1040),fill='#2a855c',width=4);d.text((75,1032),'Main suite axis outline',font=font(13),fill='#334e40');d.line((310,1040,350,1040),fill='#c88a28',width=4);d.text((360,1032),'Balcony axis (50%)',font=font(13),fill='#334e40');d.text((835,1032),'Visual-assisted reviewed geometry; not legal area.',font=font(12),fill='#6d7c6e')
im.save(root/'docs/e138-preview.jpg',quality=83,optimize=True)
