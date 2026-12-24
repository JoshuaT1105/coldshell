import re,sys
def load(p):
    cases=[];cur=None
    for l in open(p,errors='replace'):
        if 'CARD 1  *****' in l: cur=[];cases.append(cur)
        if cur is not None: cur.append(l.rstrip())
    return cases
num=re.compile(r'[-+]?(?:\d+\.?\d*|\.\d+)(?:[ED][-+]?\d+)?')
def data(c):
    out={}
    for l in c:
        if re.search(r'[A-DF-Z*=]',l): continue
        v=num.findall(l)
        if len(v)>=8:
            out.setdefault(len(v),[]).append((l,[float(x) for x in v]))
    return out
a,b=load(sys.argv[1]),load(sys.argv[2])
print(len(a),len(b))
for i,(x,y) in enumerate(zip(a,b)):
    X,Y=data(x),data(y); n=0;bad=0;worst=(0,'','')
    miss=0
    for k in set(X)|set(Y):
        p,q=X.get(k,[]),Y.get(k,[])
        miss+=abs(len(p)-len(q))
        for (l1,u),(l2,v) in zip(p,q):
            for s,t in zip(u,v):
                n+=1
                d=abs(s-t)/max(abs(s),abs(t),1e-3)
                if d>2e-3: bad+=1
                if d>worst[0]: worst=(d,l1[:130],l2[:130])
    print(i+1,x[0][16:50],'n',n,'rows-miss',miss,'>0.2%:',bad,'worst %.2g'%worst[0]); 
    if worst[0]>2e-3: print('   ',worst[1]);print('   ',worst[2])
