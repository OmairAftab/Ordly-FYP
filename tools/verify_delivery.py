"""Verify v1 preservation and enumerate the actual revised FR inventory.
This is a traceability check, not proof of requirement fulfilment.
"""
from pathlib import Path
import hashlib,json,re,zipfile
from xml.etree import ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
OLD=ROOT.parent/'ordly-ui'
manifest=json.loads((ROOT/'verification/original-manifest.json').read_text())
changed=[name for name,h in manifest.items() if not (OLD/name).is_file() or hashlib.sha256((OLD/name).read_bytes()).hexdigest()!=h]
assert not changed, f'Original source/asset changes detected: {changed}'
source=json.loads((ROOT/'verification/requirements-source.json').read_text())
assert hashlib.sha256(Path(source['source']).read_bytes()).hexdigest()==source['sha256'],'Requirements source changed'
with zipfile.ZipFile(source['source']) as z:
 xml=ET.fromstring(z.read('word/document.xml'))
ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
ids=[]
for p in xml.findall('.//w:p',ns):
 value=''.join(t.text or '' for t in p.findall('.//w:t',ns))
 m=re.match(r'^(FR-\d{3}) — ',value)
 if m:ids.append(m[1])
rows=json.loads((ROOT/'src/v2/data/catalogue.json').read_text())
assert len(rows)==200 and len({r['id'] for r in rows})==200 and {r['id'] for r in rows}==set(ids)
def route(r):
 m=re.search(r'Original FR-(\d+)',r['source']);n=int(m[1]) if m else None
 if n:
  if n<=4:return '/account'
  if n in [5,9,10]:return '/settings'
  if n in [6,7] or 11<=n<=16:return '/team'
  if n==8:return '/overview'
  if 17<=n<=26:return '/requirements' if n!=24 else '/acceptance'
  if 27<=n<=34 or 44<=n<=50:return '/work'
  if 35<=n<=43 or n==87:return '/schedule'
  if 51<=n<=56:return '/acceptance'
  if 57<=n<=64:return '/changes'
  if 65<=n<=72:return '/recovery'
  if 73<=n<=80:return '/decisions'
  if n==81:return '/work'
  if n==82:return '/overview#notifications'
  if 83<=n<=86:return '/reports'
  return '/readiness'
 title=r['title'].lower()
 if 'deferred' in title:return '/changes'
 if 'evidence' in title or 'acceptance-policy' in title:return '/acceptance'
 if 'assignment' in title:return '/work'
 if 'ai ' in title:return '/requirements'
 if 'history' in title:return '/decisions'
 if 'remov' in title or 'reviewer' in title or 'planning effect' in title:return '/team'
 return '/account'
files={'account':'administration.tsx','settings':'administration.tsx','team':'administration.tsx','requirements':'scope.tsx','acceptance':'scope.tsx','changes':'scope.tsx','work':'work.tsx','schedule':'planning.tsx','recovery':'planning.tsx','decisions':'insights.tsx','reports':'insights.tsx','readiness':'insights.tsx'}
coverage=[]
for r in rows:
 path=route(r);m=re.search(r'Original FR-(\d+)',r['source']);n=int(m[1]) if m else None
 status='browser-preview';note='Interactive local UI/state path; not production acceptance evidence.'
 if n in [1,2,3,20] or ('generation' in r['title'].lower() and n==23) or r['id'] in ['FR-243','FR-257','FR-258']:
  status='external-service-dependent';note='Persona/permission or provider-unavailable surface only. Real authentication, credential handling, public activation or external generation is not connected.'
 if n in [13,15,24,25,32,80]:
  status='partial-model';note='Current local model does not fully represent dated capacity/reservation policies or independent historical criterion/task/link objects; see README limitations.'
 segment=path.strip('/').split('#')[0]
 file='src/v2/App.tsx' if segment=='overview' else 'src/v2/features/'+files[segment]
 assert (ROOT/file).exists()
 coverage.append({'id':r['id'],'title':r['title'],'source':r['source'],'route':path,'component':file,'scope':status,'note':note})
(ROOT/'verification/requirements-coverage.json').write_text(json.dumps(coverage,indent=2,ensure_ascii=False)+'\n')
counts={s:sum(r['scope']==s for r in coverage) for s in sorted({r['scope'] for r in coverage})}
report={'original_files_verified':len(manifest),'source_requirements':len(rows),'mapped_requirements':len(coverage),'scope_counts':counts,'meaning':'Mapping, not acceptance pass. Browser-preview rows still need authoritative backend integration.'}
(ROOT/'verification/delivery-summary.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
