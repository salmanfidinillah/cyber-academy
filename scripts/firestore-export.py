"""Read-only one-shot export. Run in the owner's Cloud Shell with gcloud authorized.
The Google access token is only sent to firestore.googleapis.com. No user rows
or tokens are written to a local file or logged. The receiver is staging only.
"""
import collections, getpass, json, subprocess, urllib.request, urllib.parse
from datetime import datetime, timezone
from urllib.error import HTTPError

SOURCE='https://firestore.googleapis.com/v1/projects/cyber-academy-6aeba/databases/(default)/documents'
DEST='https://crifavkvpuughuccdnmv.supabase.co/functions/v1/siberaga-import'
NAMES='users userProgress xpTransactions learningPaths courses lessons adminAuditLogs quizzes questions quizAttempts quizSummaries simulations simulationAttempts badges userBadges certificates aiConversations aiMessages'.split()
def decode(field):
    kind, value = next(iter(field.items()))
    if kind=='timestampValue': return datetime.fromisoformat(value.replace('Z','+00:00')).astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
    if kind=='integerValue': return int(value)
    if kind=='mapValue': return {k:decode(v) for k,v in value.get('fields',{}).items()}
    if kind=='arrayValue': return [decode(v) for v in value.get('values',[])]
    if kind in ('booleanValue','doubleValue','stringValue','nullValue'): return value
    raise ValueError('Unsupported field type '+kind)

def request(url,headers,body=None):
    req=urllib.request.Request(url,None if body is None else json.dumps(body,allow_nan=False).encode(),headers)
    with urllib.request.urlopen(req,timeout=120) as resp: return json.load(resp)

def run():
    token=subprocess.check_output(['gcloud','auth','print-access-token'],text=True).strip()
    g={'Authorization':'Bearer '+token}
    # Probe read access before asking for the temporary staging credential.
    request(SOURCE+'/courses?pageSize=1',g)
    secret=getpass.getpass('Kode impor sekali pakai: ')
    counts=collections.Counter()
    for name in NAMES:
        query={'pageSize':100}
        while True:
            page=request(SOURCE+'/'+name+'?'+urllib.parse.urlencode(query),g)
            rows=[]
            for doc in page.get('documents',[]):
                body={k:decode(v) for k,v in doc.get('fields',{}).items()}
                if name=='users': body.pop('accessRole',None)
                rows.append({'id':doc['name'].split('/')[-1],'collection':name,'body':body})
            if rows:
                result=request(DEST,{'X-Import-Key':secret,'Content-Type':'application/json'},rows)
                if result.get('accepted')!=len(rows): raise RuntimeError('Count mismatch')
                counts[name]+=len(rows)
            if 'nextPageToken' not in page: break
            query['pageToken']=page['nextPageToken']
        print(name,counts[name],flush=True)
    print('EXPORTED',sum(counts.values()))
if __name__=='__main__':
    try: run()
    except HTTPError as error: raise SystemExit('HTTP '+str(error.code)+' from '+urllib.parse.urlparse(error.url).hostname)
