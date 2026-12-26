"""Offline proof of exact D1 SQL on SQLite, not remote database/inference."""
from pathlib import Path
import sqlite3,re,concurrent.futures,tempfile
root=Path(__file__).resolve().parent
sql=re.search(r'GROQ_RESERVE_SQL=`(.*?)`;', (root/'groq-fallback.mjs').read_text(), re.S).group(1)
with tempfile.TemporaryDirectory() as tmp:
 path=Path(tmp)/'db.sqlite3'
 with sqlite3.connect(path) as c:
  c.executescript((root/'schema.sql').read_text())
  c.execute("UPDATE eattrio_ai_quota SET lifetime_calls=3,lifetime_units=30,day_utc='2026-12-26',day_calls=3 WHERE provider='voice'")
  baseline=c.execute('SELECT * FROM eattrio_ai_quota ORDER BY provider').fetchall()
  c.executescript((root/'groq-schema.sql').read_text())
 def reserve(ms,day,tok=7500,aud=0):
  with sqlite3.connect(path,timeout=10) as c:
   return c.execute(sql,(ms,day,tok,aud)).fetchone()
 now=1798329601000
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
  results=list(ex.map(lambda _:reserve(now,'2026-12-27'),range(16)))
 assert sum(r is not None for r in results)==1
 assert reserve(now+64999,'2026-12-27') is None
 assert reserve(now+65000,'2026-12-27') is not None
 assert reserve(now+130000,'2026-12-27',7501) is None
 for i in range(2,13): assert reserve(now+65000*i,'2026-12-27') is not None
 assert reserve(now+13*65000,'2026-12-27') is None  # daily tokens
 assert reserve(now+13*65000,'2026-12-27',0,10) is not None
 with sqlite3.connect(path) as c:
  c.executescript((root/'groq-schema.sql').read_text()) # idempotent, not reset
  assert c.execute('SELECT lifetime_calls FROM eattrio_groq_quota').fetchone()==(14,)
  assert c.execute('SELECT * FROM eattrio_ai_quota ORDER BY provider').fetchall()==baseline
 # Day rollover preserves global cooldown; then can use new daily tokens.
 assert reserve(now+13*65000+1,'2026-12-28') is None
 for i in range(14,34):assert reserve(now+65000*i,'2026-12-28',0,45) is not None
 assert reserve(now+34*65000,'2026-12-28',0,10) is None
 for i in range(34,40):assert reserve(now+65000*i,'2026-12-29',1,0) is not None
 assert reserve(now+40*65000,'2026-12-30',1,0) is None
 print('PASS: exact SQLite SQL single winner of 16; cooldown, invalid units, daily tokens/calls, UTC rollover, audio, lifetime cap, idempotent schema, aggregate unchanged.')
