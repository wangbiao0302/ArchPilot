"""Build the standalone V0.6 alpha browser demo from reproducible source files."""
from pathlib import Path
import base64, json
root=Path(__file__).resolve().parents[1]
src=root/'src'
case=root/'examples/e138'
out=root/'docs'
out.mkdir(exist_ok=True)
html=(src/'ui.html').read_text()
payload='window.CASE='+json.dumps(json.loads((case/'case.json').read_text()),ensure_ascii=False)+';window.CASE_IMAGE="data:image/webp;base64,'+base64.b64encode((case/'reference.webp').read_bytes()).decode()+'";'
for key,value in [('CORE',(src/'core.js').read_text()),('ARCH',(src/'architecture.js').read_text()),('CASE',payload),('AI',(src/'ai.js').read_text()),('HYBRID',(src/'hybrid.js').read_text()),('DIMENSIONS',(src/'dimensions.js').read_text()),('GEOMETRY',(src/'geometry.js').read_text()),('APP',(src/'app.js').read_text())]:
    html=html.replace('/*'+key+'*/',value.replace('</script','<\\/script'))
(out/'demo.html').write_text(html)
