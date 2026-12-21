"""Reproducible E138 pixel geometry benchmark, not a live-model evaluation.
Requires Pillow and Node.js. Reviewed semantics are an oracle input only."""
from pathlib import Path
from PIL import Image
import subprocess
root=Path(__file__).resolve().parents[1]
rgba=Image.open(root/'examples/e138/reference.webp').convert('RGBA').tobytes()
program=r"""
const fs=require('fs'),H=require('./src/hybrid'),A=require('./src/architecture'),m=require('./examples/e138/case.json'),rgba=fs.readFileSync(0);
const roi=[106,80,728,1075],cv=H.localWalls(rgba,m,roi);
const ax=cv.walls.map(w=>A.midAxis(w,m)),gt=m.walls.map(w=>A.midAxis(w,m));
const match=(a,b)=>a.h===b.h&&Math.abs(a.at-b.at)<=7&&Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start))>=Math.min(a.end-a.start,b.end-b.start)*.5;
const result=H.reconstruct(rgba,{...m,walls:[],aiNotes:[]},roi);
console.log(JSON.stringify({case:'E138',referenceWalls:gt.length,pixelCandidates:ax.length,candidateMatches:ax.filter(a=>gt.some(b=>match(a,b))).length,referenceMatches:gt.filter(b=>ax.some(a=>match(a,b))).length,matchingRule:'same orientation, axis distance <= 7 px, overlap >= 50% of shorter segment; not one-to-one',closedCV:result.hybridQuality.closed,oracleSemanticRooms:result.rooms.length,oracleOnly:true,oracleSupportedRooms:result.hybridQuality.evidence,oracleNetArea:A.stats(result).usable,referenceNetArea:A.stats(m).usable},null,2));
"""
subprocess.run(['node','-e',program],cwd=root,input=rgba,check=True)
