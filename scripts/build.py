import json, re, sys
raw = json.load(open(sys.argv[1])); out = sys.argv[2]
G = {'א':1,'ב':2,'ג':3,'ד':4,'ה':5,'ו':6,'ז':7,'ח':8,'ט':9,'י':10,'כ':20,'ל':30,'מ':40,'נ':50,'ס':60,'ע':70,'פ':80,'צ':90,'ק':100}
def gem(n):
    L={1:'א',2:'ב',3:'ג',4:'ד',5:'ה',6:'ו',7:'ז',8:'ח',9:'ט',10:'י',20:'כ',30:'ל',40:'מ',50:'נ'}
    if n<=10: return L[n]
    s=L[n//10*10]+(L[n%10] if n%10 else '')
    return s.replace('יה','טו').replace('יו','טז')
MONTHS = {'p': {'ניסן':1,'אייר':2,'סיון':3,'תמוז':4,'מנחם אב':5,'אלול':6,'תשרי':7,'חשון':8,'כסלו':9,'טבת':10,'שבט':11,'אדר':12},
          'm': {'ניסן':1,'אייר':2,'סיון':3,'תמוז':4,'אב':5,'אלול':6,'תשרי':7,'חשון':8,'כסלו':9,'טבת':10,'שבט':11,"אדר-א'":12,"אדר-ב'":13}}
PARTS = [('la','ליקוטי אמרים','חלק ראשון'),('sh','שער היחוד והאמונה','חלק שני'),('it','אגרת התשובה','חלק שלישי'),('ik','אגרת הקודש','חלק רביעי'),('ka','קונטרס אחרון','חלק חמישי')]
def title(key):
    p,n = key.split('_',1)
    special = {'title':'שער הספר','approb':'הסכמות','hakdama':'הקדמת המלקט','chinuch':'חינוך קטן'}
    if n in special: return special[n]
    n=int(n)
    return ('סימן ' if p in ('ik','ka') else 'פרק ')+gem(n)
MARK = re.compile(r'<i data-overlay="Vilna Pages" data-value="\[(.): ([^\]]+)\]"></i>\s*')
def fix_tags(a, b):
    # close tags left open in a, reopen them in b
    for t in ('small','b'):
        opens = len(re.findall(f'<{t}>',a)) - len(re.findall(f'</{t}>',a))
        if opens>0: a += f'</{t}>'*opens; b = f'<{t}>'*opens + b
    return a, b
def clean(p):
    p = p.replace('ﬠ','ע').replace('<smal>','<small>')
    p = re.sub(r'<big><strong>(.*?)</big></strong>', r'<b>\1</b>', p)
    p = p.replace('<strong>','<b>').replace('</strong>','</b>').replace('<big>','').replace('</big>','')
    p = re.sub(r'(<br>\s*)+$','',p).strip()
    return p
units=[]; sched={'p':{},'m':{}}; anomalies=[]
for pi,(pid,pname,pnum) in enumerate(PARTS):
    keys=[k for k in raw if k.startswith(pid+'_')]
    for key in keys:
        t = raw[key]['text']
        t=json.loads(re.sub(r'(<i data-overlay=\\"Vilna Pages\\" data-value=\\"\[[^\]]+\]\\">)([^<]*)</i>', r'\1</i>\2', json.dumps(t,ensure_ascii=False)))
        flat=[]
        if t and isinstance(t[0], list):
            for j,grp in enumerate(t):
                if j: flat.append('<span class="sep">✦ ✦ ✦</span>')
                flat.extend(grp)
        else: flat=list(t)
        ui=len(units); paras=[]
        for p in flat:
            if not p.strip(): continue
            # split at mid-paragraph markers
            pieces=[]; marks=[]; last=0; cur_marks=[]
            for m in MARK.finditer(p):
                before = p[last:m.start()]
                if re.sub(r'<[^>]+>|\s','',before) and (pieces or before.strip()):
                    pieces.append((before, cur_marks)); cur_marks=[]
                elif before.strip():
                    # tags only (e.g. "<b>") — keep with next piece
                    p = p[:m.start()] + p[m.end():] if False else p
                cur_marks.append((m.group(1), m.group(2)))
                last=m.end()
            pieces.append((p[last:], cur_marks))
            # merge any tag-only leftovers
            for k in range(len(pieces)-1):
                a,b = fix_tags(pieces[k][0], pieces[k+1][0])
                pieces[k]=(a,pieces[k][1]); pieces[k+1]=(b,pieces[k+1][1])
            for txt,mk in pieces:
                txt=clean(txt)
                if not re.sub(r'<[^>]+>|\s','',txt): 
                    if mk: anomalies.append(('empty piece w/ marks',key,mk))
                    continue
                for typ,label in mk:
                    tk='p' if typ=='פ' else 'm'
                    d,mon = label.split(' ',1)
                    if mon not in MONTHS[tk]: anomalies.append(('month',label)); continue
                    dk=f"{MONTHS[tk][mon]}-{sum(G[c] for c in d)}"
                    if dk in sched[tk]: anomalies.append(('dup',tk,label))
                    sched[tk][dk]=[ui,len(paras)]
                paras.append(txt)
        units.append({'k':key,'part':pi,'t':title(key),'p':paras})
data={'parts':[{'name':n,'num':nm} for _,n,nm in PARTS],'units':units,'sched':sched}
json.dump(data,open(out,'w'),ensure_ascii=False,separators=(',',':'))
print(len(units), len(sched['p']), len(sched['m']), anomalies[:20])
# check for leftover markers
s=json.dumps(data,ensure_ascii=False); print('leftover i:', s.count('<i '), 'ayin alt', s.count('ﬠ'))
# missing dates
mdays={7:30,8:30,9:30,10:29,11:30,12:30,13:29,1:30,2:29,3:30,4:29,5:30,6:29}
for tk,ms in (('p',[7,8,9,10,11,12,1,2,3,4,5,6]),('m',[7,8,9,10,11,12,13,1,2,3,4,5,6])):
    miss=[f'{m}-{d}' for m in ms for d in range(1,(29 if (tk=='p' and m==12) else mdays[m])+1) if f'{m}-{d}' not in sched[tk]]
    print(tk,'missing',miss)
