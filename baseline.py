import json, sqlite3, numpy as np
def build(rows, matrix):
    global db, embeddings, topics, dates, groups
    rows = json.loads(rows)
    embeddings = np.frombuffer(matrix, dtype=np.float32).reshape(-1,384).copy()
    topics = np.array([r['topic'] for r in rows])
    dates = np.array([r['date'] for r in rows])
    groups = np.array([r['group'] for r in rows])
    db = sqlite3.connect(':memory:')
    db.execute("CREATE VIRTUAL TABLE passages USING fts5(text, topic UNINDEXED, date UNINDEXED, grp UNINDEXED)")
    db.executemany('INSERT INTO passages(rowid,text,topic,date,grp) VALUES(?,?,?,?,?)', ((r['id'],r['text'],r['topic'],r['date'],r['group']) for r in rows))
    db.commit()
def query(mode, term, vector, f, k):
    f=json.loads(f)
    if mode == 'lexical':
        predicates=['passages MATCH ?']
        args=[term]
        for field,col,op in [('topic','topic','='),('group','grp','='),('date','date','>=')]:
            if field in f:
                predicates.append(f'{col}{op}?')
                args.append(f[field])
        return json.dumps([r[0] for r in db.execute('SELECT rowid FROM passages WHERE '+ ' AND '.join(predicates)+' ORDER BY bm25(passages),rowid LIMIT ?', args+[k])])
    scores=embeddings @ np.frombuffer(vector,dtype=np.float32)
    mask=np.ones(len(scores),dtype=bool)
    for field,values in [('topic',topics),('group',groups),('date',dates)]:
        if field in f:
            mask &= values>=f[field] if field=='date' else values==f[field]
    ids=np.flatnonzero(mask)
    return json.dumps((ids[np.argsort(-scores[ids],kind='stable')[:k]]+1).tolist())
def snapshot():
    return db.serialize()

def restore(blob):
    global db
    db.close()
    db=sqlite3.connect(':memory:')
    db.deserialize(blob)

def restore_full(blob, rows, matrix):
    global db, embeddings, topics, dates, groups
    rows = json.loads(rows)
    embeddings = np.frombuffer(matrix, dtype=np.float32).reshape(-1,384).copy()
    topics = np.array([r['topic'] for r in rows])
    dates = np.array([r['date'] for r in rows])
    groups = np.array([r['group'] for r in rows])
    db=sqlite3.connect(':memory:')
    db.deserialize(blob)
