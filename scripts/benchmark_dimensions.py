"""Local-only benchmark. The user's image is never uploaded or copied into the repository."""
import json,subprocess,sys,tempfile
from pathlib import Path
from PIL import Image
image=Image.open(sys.argv[1]).convert('RGBA')
root=Path(__file__).resolve().parents[1]
with tempfile.NamedTemporaryFile() as f:
    f.write(image.tobytes());f.flush()
    js="""const fs=require('fs'),D=require('./src/dimensions'),H=require('./src/hybrid'),A=require('./src/architecture');
let [w,h,p]=process.argv.slice(1),m={width:+w,height:+h,scaleX:null,scaleY:null,calibration:[],rooms:[],walls:[],openings:[],outlines:[]},rgba=fs.readFileSync(p),f=H.focus(rgba,m),lines=D.detect(rgba,m,f),refs=lines.filter(d=>d.suggestedMm).map(d=>({...d,mm:d.suggestedMm}));
let report={focus:f,lines};try{let c=D.calibrate(refs,m),r=H.reconstruct(rgba,c,f.roi);report.proposedScale={x:c.scaleX,y:c.scaleY,check:A.scaleCheck(c)};report.unverifiedLocalQuality=r.hybridQuality;report.virtualClosures=r.pixelClosures.length}catch(e){report.scaleWarning=e.message}
console.log(JSON.stringify(report,null,2));"""
    subprocess.run(['node','-e',js,str(image.width),str(image.height),f.name],cwd=root,check=True)
