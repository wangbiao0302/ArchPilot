"""Bundle the offline editor and English reference study without network dependencies."""
from pathlib import Path
import base64
import json

root = Path(__file__).resolve().parents[1]
src = root / 'src'
case = root / 'examples/e138'
out = root / 'docs'
out.mkdir(exist_ok=True)
payload = ('window.CASE=' + json.dumps(json.loads((case/'case.json').read_text()), ensure_ascii=False)
           + ';window.CASE_IMAGE="data:image/webp;base64,'
           + base64.b64encode((case/'reference.webp').read_bytes()).decode() + '";')
for source, target in [('ui', 'demo'), ('review', 'review')]:
    html = (src / (source + '.html')).read_text()
    for key, name in [('CORE', 'core'), ('ARCH', 'architecture'), ('CASE', None),
                      ('AI', 'ai'), ('HYBRID', 'hybrid'), ('DIMENSIONS', 'dimensions'),
                      ('LABELS', 'labels'), ('SUITE', 'suite'), ('GEOMETRY', 'geometry'), ('APP', 'app'), ('REVIEW', 'review')]:
        marker = '/*' + key + '*/'
        if marker in html:
            value = payload if name is None else (src / (name + '.js')).read_text()
            html = html.replace(marker, value.replace('</script', '<\\/script'))
    (out / (target + '.html')).write_text(html)
