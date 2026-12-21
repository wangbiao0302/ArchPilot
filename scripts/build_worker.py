"""Generate a single-file Worker for the Cloudflare dashboard editor."""
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'backend'
parts=[(root/'prompt.mjs').read_text(),(root/'admin.mjs').read_text()]
parts.append('\n'.join(line for line in (root/'worker.mjs').read_text().splitlines() if not line.startswith('import ')))
(root/'worker-dashboard.mjs').write_text('// Generated; edit modular source and rebuild.\n'+'\n'.join(parts)+'\n')
