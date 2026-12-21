"""Offline converter: browser-exported HAR -> credential-free deep capture and derived rows."""
import argparse,base64,collections,datetime,gzip,hashlib,json,pathlib
P=pathlib.Path
PATHS={'events':'/api/games/filtered_events','shots':'/api/games/filtered_events/shots','summary':'/api/dashboard/summary/teams/info'}
def dump(value):return json.dumps(value,separators=(',',':'),ensure_ascii=False).encode()
def sha(value):return hashlib.sha256(value).hexdigest()
def write(path,data):path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data)
def extract(har,gid,tid):
 found={}
 for entry in har['log']['entries']:
  req=entry.get('request',{});url=req.get('url','').split('?')[0];kind=next((k for k,v in PATHS.items() if url.endswith(v)),None)
  if kind is None or entry.get('response',{}).get('status')!=200:continue
  try:
   payload=json.loads(req['postData']['text']);content=entry['response']['content'];body=content['text']
   if content.get('encoding')=='base64':body=base64.b64decode(body).decode()
   value=json.loads(body)
  except (KeyError,ValueError,UnicodeDecodeError):continue
  if payload.get('gameIds')!=[gid] or 'predicate' in payload:continue
  # A period/strength/position filter is not a complete-game capture.
  if set(payload)-{'gameIds','teamId','teamIds'}:continue
  if payload.get('teamId') not in [tid,None] or payload.get('teamIds')!=[tid]:continue
  if kind in ['events','shots'] and (not isinstance(value,list) or not value or {x.get('gameId') for x in value}!={gid}):continue
  found[kind]=value
 if set(found)!=set(PATHS):raise ValueError('Missing complete-game events, shots or summary; reopen the appropriate UI views and capture again.')
 return found
def convert(capture,gid,tid,shootout=None):
 # shootout: {teamId: goals scored in the shootout}. NEPSGIHA records a game still tied after the one 5-min OT as a tie, so shootout goals are not game goals. TPE's summary counts them, the shot feed does not.
 shootout={int(k):int(v) for k,v in (shootout or {}).items()}
 es=capture['events'];shots=capture['shots'];summary=capture['summary'];byid={e['id']:e for e in es}
 if len(byid)!=len(es):raise ValueError('Duplicate event IDs')
 if len({e['id'] for e in shots})!=len(shots):raise ValueError('Duplicate shot IDs')
 required={'id','gameId','teamId','playerId','eventType','period','time','duration','x','y','homeTeamId','awayTeamId','homePlayersNumber','awayPlayersNumber','successPass','goal','shotOnGoal','actualTeamDuration'}
 if any(not required.issubset(e) for e in es):raise ValueError('Source schema changed')
 home,away=es[0]['homeTeamId'],es[0]['awayTeamId'];teams={home,away}
 if tid not in teams or {e['teamId'] for e in es if e['teamId'] is not None}!=teams:raise ValueError('Both teams not present')
 if not all(e['homeTeamId']==home and e['awayTeamId']==away for e in es):raise ValueError('Inconsistent game teams')
 shotids={e['id'] for e in es if e['eventType'].startswith('SHOT_ATTEMPT_')}
 # TPE sometimes files a goal on a non-shot event (a RECEPTION). The shot feed may hold those extras; the summary check below still has to agree.
 feed={s['id'] for s in shots}
 if shotids-feed or any(not(i in byid and byid[i]['goal'] and byid[i]['shotOnGoal']) for i in feed-shotids):raise ValueError('Shot feed and event feed disagree')
 if any(byid[s['id']]!=s for s in shots):raise ValueError('Shot and event record values disagree')
 seq=sorted(es,key=lambda e:(e['period'],e['time'],e['id']));passes=[]
 for index,s in enumerate(seq):
  if s['eventType']!='PASS':continue
  own=s['homePlayersNumber'] if s['teamId']==home else s['awayPlayersNumber'];other=s['awayPlayersNumber'] if s['teamId']==home else s['homePlayersNumber']
  strength='UNKNOWN' if own is None or other is None else 'EV' if own==other else 'PP' if own>other else 'PK'
  link=dict(status='incomplete_no_receiver_inferred',receiverPlayerId=None,receiverPosition=None,nextEventId=None,nextEventX=None,nextEventY=None)
  if s['successPass']:
   n=seq[index+1] if index+1<len(seq) else None
   valid=(n is not None and n['period']==s['period'] and n['time']==s['time']+s['duration'] and n['teamId']==s['teamId'] and s.get('teamPossessionIndex') is not None and n.get('teamPossessionIndex')==s['teamPossessionIndex'] and n['playerId'] is not None and n['playerId']!=s['playerId'] and s.get('playerPossessionIndex') is not None and n.get('playerPossessionIndex') is not None and n['playerPossessionIndex']!=s['playerPossessionIndex'] and (n['eventType'] in ['SKATING_WITH_THE_PUCK','PASS','RECEPTION','GOAL'] or n['eventType'].startswith('SHOT_ATTEMPT_')))
   if valid:link.update(status='inferred_next_same_team_possession',receiverPlayerId=n['playerId'],receiverPosition=n.get('position'),nextEventId=n['id'],nextEventX=n['x'],nextEventY=n['y'])
   else:link['status']='completed_unresolved'
  passes.append(dict(source=s,inference=link,derived=dict(strength=strength,isExact5v5=own==other==5)))
 checks=[];warnings=[]
 for team in [tid,next(t for t in teams if t!=tid)]:
  side='for' if team==tid else 'against';ss=[s for s in shots if s['teamId']==team];ee=[e for e in es if e['teamId']==team];pp=[p for p in passes if p['source']['teamId']==team]
  measured={'shotAttempts':len(ss),'shotsOnGoal':sum(bool(s['shotOnGoal']) for s in ss),'goals':sum(bool(s['goal']) for s in ss),'passes':len(pp),'successPasses':sum(bool(p['source']['successPass']) for p in pp),'puckPossessions':sum(e['actualTeamDuration'] or 0 for e in ee)}
  for key,value in measured.items():
   expected=summary.get(key,{}).get(side)
   if key=='goals' and expected is not None:expected-=shootout.get(team,0)
   checks.append(dict(teamId=team,metric=key,actual=value,expected=expected,ok=value==expected))
  goals=sum(e['eventType']=='GOAL' for e in ee)
  if goals-shootout.get(team,0)!=measured['goals']:warnings.append(dict(teamId=team,issue='GOAL events differ from shot goal flags; check shootout and goal tagging',goalEvents=goals,shotGoalFlags=measured['goals'],shootoutGoals=shootout.get(team,0)))
 if any(not c['ok'] for c in checks):raise ValueError('Summary validation failed: '+json.dumps([c for c in checks if not c['ok']]))
 quality=dict(shootoutGoals=shootout or None,gameId=gid,status='review' if warnings else 'validated',checks=checks,warnings=warnings,eventCount=len(es),shotCount=len(shots),passCount=len(passes),periods=sorted({e['period'] for e in es}),nullShotCoordinates=sum(s['x'] is None or s['y'] is None for s in shots),nullPassCoordinates=sum(p['source']['x'] is None or p['source']['y'] is None for p in passes),completedUnresolved=sum(p['inference']['status']=='completed_unresolved' for p in passes))
 return passes,quality
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--har',required=True);ap.add_argument('--game',type=int,required=True);ap.add_argument('--team',type=int,required=True);ap.add_argument('--out',default='hub_deep');a=ap.parse_args()
 capture=extract(json.loads(P(a.har).read_text(encoding='utf-8-sig')),a.game,a.team);passes,quality=convert(capture,a.game,a.team)
 # Only response bodies and explicit metadata go to the repository. HAR is never copied.
 raw=dump(dict(schemaVersion=1,gameId=a.game,events=capture['events'],shots=capture['shots'],summary=capture['summary']))
 revision=sha(raw);base=P(a.out)/'games'/str(a.game)/revision[:16]
 files={'raw.json.gz':gzip.compress(raw,mtime=0),'shots.json':dump(capture['shots']),'passes.json':dump(passes),'summary.json':dump(capture['summary']),'quality.json':dump(quality)}
 for name,content in files.items():write(base/name,content)
 manifest=dict(schemaVersion=1,gameId=a.game,teamId=a.team,sourceSha256=revision,capturedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),status=quality['status'],rawBytes=len(raw),gzipBytes=len(files['raw.json.gz']),base64Bytes=len(base64.b64encode(files['raw.json.gz'])),files={name:dict(bytes=len(v),sha256=sha(v)) for name,v in files.items()})
 write(base/'manifest.json',dump(manifest))
 # Reanalysis creates a new revision; never append duplicate event IDs into old rows.
 write(P(a.out)/'games'/str(a.game)/'latest.json',dump(dict(gameId=a.game,revision=revision[:16],status=quality['status'])))
 print(json.dumps(dict(gameId=a.game,revision=revision[:16],status=quality['status'],rawBytes=len(raw),gzipBytes=manifest['gzipBytes'],base64Bytes=manifest['base64Bytes'],events=quality['eventCount'],shots=quality['shotCount'],passes=quality['passCount'])))
if __name__=='__main__':main()
