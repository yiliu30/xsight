#!/usr/bin/env python3
"""Build data/fmha_stall_asm.js from a VTune stall_asm.csv export."""
import argparse, csv, datetime, json, os, re, statistics as st

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--asm", default="data/fmha_stall_asm.csv", help="VTune stall_asm.csv (tab-delimited)")
ap.add_argument("--tasks", default="data/fmha_stall_pc_by_task.csv", help="optional computing-task report")
ap.add_argument("--out", default="data/fmha_stall_asm.js", help="output JS data file")
args = ap.parse_args()
asm_path, task_path, out_path = args.asm, args.tasks, args.out
kernel_full = "XeFMHAFwdKernel"
if os.path.exists(task_path):
    for r in csv.reader(open(task_path, errors="replace"), delimiter="\t"):
        if r and "XeFMHAFwdKernel" in r[0]:
            kernel_full = r[0]
            break

rows=list(csv.reader(open(asm_path, errors='replace'), delimiter='\t'))
header=[h.strip() for h in rows[0]]; idx={h:i for i,h in enumerate(header)}
reason_cols=[h for h in header if h.startswith('Stall Count:')]
reason_names=[h.split(':',1)[1] for h in reason_cols]
stall_reasons=[r for r in reason_names if r!='Active']
blocks={}; recs=[]; current_block=0
for r in rows[1:]:
    if len(r)<=idx.get('Assembly',999): continue
    addr_s=r[idx['Address']].strip() if idx.get('Address',999)<len(r) else ''
    asm=r[idx['Assembly']].strip() if idx.get('Assembly',999)<len(r) else ''
    if not addr_s.startswith('0x'): continue
    addr=int(addr_s,16)
    m=re.match(r'Block (\d+):',asm)
    if m:
        blocks['bb_'+m.group(1)]=addr
        current_block=int(m.group(1))
        continue
    if not asm: continue
    def num(col):
        i=idx.get(col)
        if i is None or i>=len(r): return 0.0
        v=r[i].strip().replace(',','')
        try: return float(v) if v else 0.0
        except: return 0.0
    total=num('Stall Count')
    rs={name:num('Stall Count:'+name) for name in reason_names}
    recs.append({'addr':addr_s,'addrInt':addr,'asm':asm,'src':r[idx.get('Source Line',-1)].strip() if idx.get('Source Line',999)<len(r) else '','total':total,'r':rs,'block':current_block})
def cls(asm):
    a=re.sub(r'^\(\S+\)\s*','',asm.strip()); op=a.split()[0] if a else ''
    if 'dpas' in op: return 'dpas'
    if op.startswith('send'): return 'send'
    if op.startswith('sync') or op=='nop': return 'sync/nop'
    if op in ('jmpi','goto','join','while','brc','brd','cmp','if','else','endif'): return 'control'
    if op=='math' or op.startswith('math'): return 'math'
    if op=='mov' and re.search(r':(hf|bf|b8|ub|bf8|hf8)\b',a) and re.search(r':(f|hf|bf)\b',a): return 'mov/convert'
    if op=='mov': return 'mov'
    if op in ('sel','max','min','csel'): return 'sel/max'
    return 'alu'
# --- liveness ---
tok_re=re.compile(r'\b(r\d+|acc\d+|f\d+|cr\d+|sr\d+|ce\d+|a\d+|null)\b')
GPR=re.compile(r'^r\d+$')
def partition(asm):
    s=re.sub(r'//.*$','',asm); s=re.sub(r'\{[^}]*\}','',s); s2=re.sub(r'^\(\S+\)\s*','',s)
    parts=s2.split()
    if not parts: return set(),set(),set(),set(),''
    mnem=parts[0].lower()
    toks=tok_re.findall(s2)
    rn=[t for t in toks if GPR.match(t)]
    fn=[t for t in toks if re.match(r'^f\d+$',t)]
    branches=('jmpi','goto','while','brc','brd')
    if mnem in branches:
        em=re.match(r'^\(([^)]*)\)',asm)
        pf=set(re.findall(r'\bf(\d+)\b',em.group(1))) if em else set()
        return set(),set(),set(),pf,mnem
    if mnem.startswith('sync') or mnem in ('nop','join','if','else','endif','ret','exit'):
        return set(),set(),set(),set(),mnem
    if mnem.startswith('send'):
        return set(),set(rn),set(),set(),mnem
    if mnem=='cmp':
        return set(),set(rn),(set(fn[:1]) if fn else set()),set(),mnem
    if mnem=='dpas':
        return ({rn[0]} if rn else set()),set(rn),set(),set(),mnem
    first=toks[0] if toks else ''
    dest=None; puse=set()
    if mnem=='sel':
        dest=rn[0] if rn else None
        puse=set(fn[:1]) if fn else set()
    elif GPR.match(first):
        dest=first
    elif first in ('null','') or re.match(r'^(acc|f|cr|sr|ce|a)\d+$',first):
        dest=None
        if first.startswith('f'): puse.add(first)
    else:
        dest=rn[0] if rn else None
    uses=set(rn)
    if dest: uses.discard(dest)
    return ({dest} if dest else set()),uses,set(),puse,mnem
for x in recs:
    d,u,pd,pu,m=partition(x['asm']); x['def']=d; x['use']=u; x['pdef']=pd; x['puse']=pu; x['mnem']=m
label_idx={}
for lab,a in blocks.items():
    for i,x in enumerate(recs):
        if x['addrInt']>=a: label_idx[lab]=i; break
for i,x in enumerate(recs):
    succ=[]; m=x['mnem']
    if m in ('jmpi','goto','while','brc','brd'):
        mt=re.search(r'bb_(\d+)',x['asm']); ti=label_idx.get('bb_'+mt.group(1)) if mt else None
        if ti is not None: succ.append(ti)
        cond = m in ('while','brc','brd') or bool(re.match(r'^\(W&',x['asm']))
        if cond and i+1<len(recs): succ.append(i+1)
        if not succ and i+1<len(recs): succ.append(i+1)
    elif m in ('ret','exit'): pass
    elif i+1<len(recs): succ.append(i+1)
    x['succ']=succ
n=len(recs); live_in=[set() for _ in range(n)]; live_out=[set() for _ in range(n)]
changed=True
while changed:
    changed=False
    for i in range(n-1,-1,-1):
        out=set()
        for s in recs[i]['succ']: out |= live_in[s]
        inn=recs[i]['use'] | (out - recs[i]['def'])
        if inn!=live_in[i] or out!=live_out[i]:
            live_in[i]=inn; live_out[i]=out; changed=True
for i,x in enumerate(recs):
    x['live']=len(live_in[i]); x['liveAfter']=len(live_out[i]); x['cls']=cls(x['asm'])
# dependency producers
last_def={}; last_p={}; cur_block=None
for i,x in enumerate(recs):
    if x.get('block') != cur_block:
        cur_block=x.get('block'); last_def={}; last_p={}
    items=[]; seen=set()
    def add(pi, reg, kind):
        if pi is None or pi==i or pi<0 or pi>=len(recs): return
        key=(pi,reg)
        if key in seen: return
        seen.add(key)
        items.append({'idx':pi,'addr':recs[pi]['addr'],'reg':reg,'kind':kind})
    for mm in re.finditer(r'\b([IAF])@(\d+)\b', re.sub(r'\{[^}]*\}','',x['asm'])):
        kind,n=mm.group(1),int(mm.group(2)); add(i-n,f'{kind}@{n}',kind)
    for reg in sorted(x['use']):
        pi=last_def.get(reg)
        if pi is None:
            for j in range(i-1,max(-1,i-300),-1):
                if reg in recs[j]['def']: pi=j; break
        add(pi,reg,'reg')
    for p in sorted(x['puse']):
        pi=last_p.get(p)
        if pi is None:
            for j in range(i-1,max(-1,i-300),-1):
                if p in recs[j]['pdef']: pi=j; break
        add(pi,p,'pred')
    items.sort(key=lambda d:-d['idx'])
    x['deps']=[{'addr':d['addr'],'reg':d['reg'],'kind':d['kind']} for d in items[:8]]
    for reg in x['def']: last_def[reg]=i
    for p in x['pdef']: last_p[p]=i
# loop detection
best=None
for x in recs:
    if not re.search(r'\b(jmpi|goto|while|brc|brd)\b',x['asm']): continue
    for lab in re.findall(r'\bbb_\d+\b',x['asm']):
        tgt=blocks.get(lab)
        if tgt is None or tgt>=x['addrInt']: continue
        body=[y for y in recs if tgt<=y['addrInt']<=x['addrInt']]
        if any('dpas' in y['asm'] for y in body) and (best is None or len(body)>best[2]):
            best=(tgt,x['addrInt'],len(body))
loop_start,loop_end,loop_n=best if best else (min(x['addrInt'] for x in recs),max(x['addrInt'] for x in recs),len(recs))
for x in recs:
    x['loop']=loop_start<=x['addrInt']<=loop_end
    vals={k:x['r'].get(k,0) for k in stall_reasons}
    dom=max(vals.items(),key=lambda kv:kv[1]) if vals else ('None',0)
    x['dom']=dom[0] if dom[1]>0 else 'None'; x['domVal']=dom[1]
def totals(rs, names):
    d={n:0.0 for n in names}
    for x in rs:
        for n in names: d[n]+=x['r'].get(n,0)
    return d
loop_recs=[x for x in recs if x['loop']]
reason_all=totals(recs,reason_names); reason_loop=totals(loop_recs,reason_names)
classes=sorted({x['cls'] for x in recs})
class_all={c:{'samples':0.0,'count':0} for c in classes}; class_loop={c:{'samples':0.0,'count':0} for c in classes}
for x in recs:
    class_all[x['cls']]['samples']+=x['total']; class_all[x['cls']]['count']+=1
for x in loop_recs:
    class_loop[x['cls']]['samples']+=x['total']; class_loop[x['cls']]['count']+=1
total=sum(x['total'] for x in recs); loop_total=sum(x['total'] for x in loop_recs)
top=max(recs,key=lambda x:x['total'])
live_loop=[x['live'] for x in loop_recs]; live_all=[x['live'] for x in recs]
live_top=max(loop_recs,key=lambda x:x['live'])
for x in recs:
    x.pop('def', None)
    x.pop('use', None)
    x.pop('pdef', None)
    x.pop('puse', None)
    x.pop('succ', None)
data={'meta':{
 'title':'FMHA BF16 — instruction stall inspector','kernelShort':'XeFMHAFwdKernel','kernelFull':kernel_full,
 'workload':'batch 1 · 12 heads · seq 75,600 · hdim 128','source':'VTune 2026.3 gpu-hotspots · EuStallSampling',
 'generated':datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
 'totalSamples':total,'loopSamples':loop_total,'totalInstructions':len(recs),'loopInstructions':len(loop_recs),
 'nonZeroInstructions':sum(1 for x in recs if x['total']>0),
 'hotLoop':{'start':hex(loop_start),'end':hex(loop_end),'instructions':loop_n},
 'reasons':reason_names,'stallReasons':stall_reasons,'reasonTotals':reason_all,'reasonTotalsLoop':reason_loop,
 'classTotals':class_all,'classTotalsLoop':class_loop,
 'topInstruction':{'addr':top['addr'],'asm':top['asm'],'total':top['total'],'dom':top['dom']},
 'live':{'meanLoop':st.mean(live_loop),'minLoop':min(live_loop),'maxLoop':max(live_loop),
         'meanAll':st.mean(live_all),'minAll':min(live_all),'maxAll':max(live_all),
         'maxInstruction':{'addr':live_top['addr'],'live':live_top['live'],'asm':live_top['asm']}}},
 'rows':recs}
open(out_path,'w').write('window.VTUNE_DATA = '+json.dumps(data,separators=(',',':'))+';\n')
print('wrote',out_path,os.path.getsize(out_path))
print('rows',len(recs),'loop',len(loop_recs),'loop live mean %.1f min %d max %d'%(data['meta']['live']['meanLoop'],data['meta']['live']['minLoop'],data['meta']['live']['maxLoop']))
print('live max instr',data['meta']['live']['maxInstruction'])
