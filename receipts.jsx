function receiptStatusBadge(status){
  if(!status||status==='—')return '—';
  const tone=({'待核验':'warn','已入账':'good','已驳回':'bad','抵欠中':'info','抵欠完成':'good','已冲正':'neutral'})[status]||'neutral';
  return <window.Badge tone={tone}>{status}</window.Badge>;
}
function receiptListStatus(receipt,P){
  const status=P.status(receipt),task=P.task(receipt);
  if(status==='已冲正')return '已冲正';
  if(status==='待核验'||status==='已驳回')return status;
  if(P.done(receipt))return '抵欠完成';
  if(['待处理','处理中'].includes(task))return '抵欠中';
  return '已入账';
}

function handleReceipt(m,v,c){
  const {data,can,role,actor,simTime,makeId,commit,toast,close}=c,P=window.ReceiptPolicy;
  const warn=s=>toast(s,'warn'),get=id=>data.receipts.find(r=>r.id===id),r=get(m.item?.id);
  const update=(id,patch,detail,guard)=>{commit(`到账 ${id}`,detail,p=>{const old=p.receipts.find(x=>x.id===id);if(!old||!guard(old,p))return null;return {...p,receipts:p.receipts.map(x=>x.id===id?{...x,...patch}:x)};});close();};
  if(m.kind==='receipt-register'){
    if(role!=='business')return warn('仅商务可登记到账申请。');
    const merchant=P.merchants(data).find(x=>x.merchantId===v.merchantId);
    const rec={id:makeId('RC'),payer:v.payer.trim(),collectionAccount:v.collectionAccount.trim(),bankRef:v.bankRef.trim(),amount:Number(v.amount),currency:'CNY',merchant:merchant?.merchant,merchantId:merchant?.merchantId,receivedAt:v.receivedAt.replace('T',' '),registeredBy:actor,registeredAt:simTime,origin:'商务申请',proof:v.proof,memo:v.memo||'',status:'待核验'};
    if(!merchant||!rec.payer||!rec.bankRef||!rec.collectionAccount||!(rec.amount>0)||!rec.proof?.length)return warn('请补全登记信息和凭证。');
    commit(`到账 ${rec.id}`,`登记商务申请｜${rec.bankRef}`,p=>({...p,receipts:[rec,...p.receipts]}));close();return;
  }
  if(!can('receipt')||!r)return warn('当前身份不能处理此记录。');
  if(!['receipt-confirm','receipt-reject'].includes(m.kind))return;
  const independent=x=>x.status==='待核验'&&![x.registeredBy,x.matchedBy].includes(actor);
  if(!independent(r))return warn('必须由未参与本笔登记的另一位财务核验。');
  if(m.kind==='receipt-reject'){if(!v.reason?.trim())return warn('请填写驳回原因。');update(r.id,{status:'已驳回',checkNote:v.reason,checkedBy:actor,checkedAt:simTime},`核验驳回｜${v.reason}`,independent);return;}
  const duplicate=(x,p)=>p.receipts.find(o=>o.id!==x.id&&P.status(o)==='已入账'&&P.sameBank(o,x));
  const prior=duplicate(r,data);if(prior)return warn(`流水已关联到账记录 ${prior.id}，请复核原记录，不可重复入账。`);
  if(!r.merchantId||!P.merchants(data).some(a=>a.merchantId===r.merchantId))return warn('缺少有效商户，不能确认入账。');
  if(r.currency!=='CNY'||![0,1,2,3].every(i=>v[`checked${i}`]))return warn('请完成财务核验；有差异请驳回。');
  update(r.id,{status:'已入账',taskStatus:'待处理',taskId:`AL-${r.id}`,checkedBy:actor,checkedAt:simTime,checks:[true,true,true,true],checkNote:v.checkNote},`核验入账｜${r.bankRef}；四项核验通过`,(x,p)=>independent(x)&&!duplicate(x,p));
}

function ReceiptWorkspace({data,can,role,actor,setModal,openReceipt,exportCsv,commit,startReversal}){
  const {Button,Panel,Metric,money}=window,P=window.ReceiptPolicy;
  const [q,Q]=React.useState(''),[s,S]=React.useState(''),[start,A]=React.useState(''),[end,B]=React.useState('');
  const rs=data.receipts;
  const items=rs.filter(r=>{const id=r.currentMerchantId||r.merchantId,name=P.merchants(data).find(a=>a.merchantId===id)?.merchant;return `${r.id} ${r.bankRef} ${r.merchant} ${r.payer} ${id} ${name||''}`.toLowerCase().includes(q.toLowerCase())&&(!s||receiptListStatus(r,P)===s)&&(!start||r.receivedAt.slice(0,10)>=start)&&(!end||r.receivedAt.slice(0,10)<=end);});
  const statuses=['待核验','已入账','已驳回','抵欠中','抵欠完成','已冲正'];
  const reset=()=>{Q('');S('');A('');B('')};
  const sum=f=>money(rs.filter(f).reduce((n,r)=>n+Number(r.amount),0));
  return <><div className="page-head"><div><h1>到账与抵欠</h1></div><div className="head-actions">{role==='business'&&<Button kind="btn-primary" icon="plus" onClick={()=>setModal({kind:'receipt-register'})}>商务充值申请</Button>}<Button icon="download" onClick={()=>exportReceiptRows(items,exportCsv,data)}>导出筛选结果</Button></div></div>
  <div className="grid grid-2"><Metric label="待核验申报金额" value={sum(r=>r.status==='待核验')} icon="receipt"/><Metric label="已入账待分配" value={sum(r=>P.status(r)==='已入账'&&['异常','待处理','处理中'].includes(P.task(r)))} icon="lock"/></div>
   <Panel title="到账与抵欠记录" icon="receipt" flush>
     <div className="toolbar"><div className="toolbar-left">
       <input className="search-input" placeholder="企业 / 商户 / 流水号" value={q} onChange={e=>Q(e.target.value)}/><select aria-label="状态" className="select" value={s} onChange={e=>S(e.target.value)}><option value="">状态</option>{statuses.map(x=><option key={x}>{x}</option>)}</select><input aria-label="到账日期起" type="date" value={start} onChange={e=>A(e.target.value)}/>至<input aria-label="到账日期止" type="date" value={end} onChange={e=>B(e.target.value)}/><Button onClick={reset}>重置</Button>
     </div></div>
     <div className="table-wrap"><table><thead><tr>{['到账记录','银行流水','企业名称','付款方','金额','状态','已抵金额','留存现金','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{items.map(r=>{
       const act=(kind,label,disabled=false)=><Button size="btn-sm" disabled={disabled} onClick={()=>setModal({kind,item:r})}>{label}</Button>,ind=[r.registeredBy,r.matchedBy].includes(actor),id=r.currentMerchantId||r.merchantId;
       const reversed=P.status(r)==='已冲正';
       const allocated=(r.activeAllocations||r.allocations||[]).reduce((n,x)=>n+Number(x.amount||0),0);
       return <tr key={r.id}><td>{r.id}<small className="table-sub">{r.receivedAt}</small></td><td className="mono">{r.bankRef}</td><td>{P.merchants(data).find(a=>a.merchantId===id)?.merchant||r.merchant||'—'}</td><td>{r.payer||'—'}</td><td className="amount">{money(r.amount)}</td><td>{receiptStatusBadge(receiptListStatus(r,P))}</td><td className="amount">{reversed?money(0):P.done(r)?money(allocated):'—'}</td><td className="amount">{reversed?money(0):P.done(r)?money(r.currentCashRetained??r.cashRetained??0):'—'}</td>
       <td><div className="inline-actions"><Button size="btn-sm" onClick={()=>openReceipt(r)}>详情</Button>{can('receipt')&&r.status==='待核验'&&<>{act('receipt-confirm','核验',ind)}{act('receipt-reject','驳回',ind)}</>}{can('reversal')&&P.done(r)&&<Button size="btn-sm" disabled={!!r.pendingReversalId} onClick={()=>startReversal(r)}>发起冲正</Button>}{can('receipt')&&r.taskStatus==='异常'&&<Button onClick={()=>commit(`抵欠 ${r.taskId}`,'重试｜原任务重新执行',p=>({...p,receipts:p.receipts.map(x=>x.id===r.id&&x.taskStatus==='异常'?{...x,taskStatus:'待处理'}:x)}))}>重试</Button>}</div></td></tr>})}</tbody></table>{!items.length&&<p>没有匹配记录</p>}</div>
   </Panel></>;
}
function exportReceiptRows(rs,exportCsv,data){const P=window.ReceiptPolicy;exportCsv('到账与抵欠.csv',[['到账记录','银行流水','企业名称','付款方','金额','状态','已抵金额','留存现金'],...rs.map(r=>{const lines=r.activeAllocations||r.allocations||[],id=r.currentMerchantId||r.merchantId,allocated=lines.reduce((n,x)=>n+Number(x.amount||0),0),status=receiptListStatus(r,P),merchant=data?P.merchants(data).find(a=>a.merchantId===id)?.merchant:r.merchant;return [r.id,r.bankRef,merchant||r.merchant||'',r.payer||'',r.amount,status,status==='已冲正'?0:P.done(r)?allocated:'',status==='已冲正'?0:P.done(r)?r.currentCashRetained??r.cashRetained??0:'']})]);}
Object.assign(window,{handleReceipt,ReceiptWorkspace,exportReceiptRows});

window.ReceiptDetail=function({r,data,name,summaryPanel}){
  const P=window.ReceiptPolicy,{Panel,money}=window;
  const id=r.currentMerchantId||r.merchantId;
  const reversed=P.status(r)==='已冲正';
  const lines=r.activeAllocations||r.allocations||[];
  const tasks=(data.allocations||[]).filter(task=>task.receiptId===r.id);
  const allocationTotal=lines.reduce((sum,line)=>sum+Number(line.amount||0),0);
  const credited=reversed?0:P.done(r)?allocationTotal:0;
  const retainedCash=reversed?0:P.done(r)?Number(r.currentCashRetained??r.cashRetained??0):0;
  const limit=window.rechargeLimit(data,r);
  const receiptState=receiptListStatus(r,P);
  const flowRows=(tasks.length?tasks:[{id:r.taskId||'—',time:r.processedAt||r.receivedAt,status:P.task(r),allocations:lines}]).flatMap(task=>{
    const allocations=task.allocations||[];
    if(!allocations.length)return task.status&&task.status!=='—'?[{id:task.id,type:'抵欠处理',target:r.merchant||'—',amount:0,time:task.time,status:reversed?'已冲正':task.status==='完成'?'抵欠完成':task.status==='处理中'||task.status==='待处理'?'抵欠中':task.status}]:[];
    return allocations.map(line=>{
      const receivable=data.receivables.find(item=>item.id===line.receivableId);
      const status=reversed||task.status==='已冲正'?'已冲正':task.status==='完成'||task.status==='已完成'?'抵欠完成':task.status==='处理中'||task.status==='待处理'?'抵欠中':task.status||'抵欠完成';
      return {id:task.id||r.taskId||'—',type:line.label||'到账抵欠',target:receivable?`${receivable.period} · ${receivable.id}`:[line.period,line.billingRootId].filter(Boolean).join(' · ')||'—',amount:Number(line.amount||0),time:line.time||task.time||r.processedAt||r.receivedAt,status};
    });
  });
  const reversalRows=(r.reversalHistory||[]).map(item=>({id:item.reversalId,type:'冲正',target:item.type==='amount_error'?'入账金额更正':item.targetMerchantId?`${item.sourceMerchantId} → ${item.targetMerchantId}`:`${item.sourceMerchantId} · 撤销到账`,amount:item.type==='amount_error'?item.amount:-Number(item.amount||0),time:item.reversedAt,status:'已冲正'}));
  const rows=[...flowRows,...reversalRows].sort((a,b)=>String(a.time).localeCompare(String(b.time)));
  return <>
    {summaryPanel([
      ['原登记企业',r.merchant||name(r.merchantId)],['当前归属企业',id?name(id):'—'],
      ['付款方',r.payer||'—'],
      ['收款账户',r.collectionAccount||'历史记录未留存'],
      ['银行流水 / 资金凭证编号',<>{r.bankRef||'—'}{(r.proof||[]).map((file,index)=><a className="file-link table-sub" key={`${file.name}-${index}`} href={file.dataUrl} download={file.name}>{file.name}</a>)}</>],
      ['原登记金额',money(r.originalAmount??r.amount)],['当前有效入账',P.status(r)==='已入账'?money(r.amount):money(0)],
      ...(r.bankAmount!=null?[['凭证实收',money(r.bankAmount)]]:[]),
      ['到账时间',r.receivedAt||'—'],
      ['登记人 / 时间',`${r.registeredBy||'历史记录'} / ${r.registeredAt||'—'}`],
      ['状态',receiptStatusBadge(receiptState)],
      ['已抵金额',money(credited)],
      ['原分配留存',money(r.cashRetained??0)],['当前有效留存',money(retainedCash)],
      ['累计已退',money(limit.returned)],['在途退款预留',money(limit.reserved)],['剩余可退',money(limit.max)],
      ['凭证核验人 / 时间',`${r.checkedBy||'—'} / ${r.checkedAt||'—'}`]
    ],'详情信息')}
    <Panel title="抵欠记录" icon="ledger" flush><div className="table-wrap"><table><thead><tr><th>抵欠任务</th><th>流水类型</th><th>抵欠对象 / 账期</th><th>抵欠金额</th><th>抵欠时间</th><th>状态</th></tr></thead><tbody>{rows.map((row,index)=><tr key={`${row.id}-${row.type}-${index}`}><td className="mono">{row.id}</td><td>{row.type}</td><td>{row.target}</td><td className="amount">{money(row.amount)}</td><td>{row.time||'—'}</td><td>{receiptStatusBadge(row.status)}</td></tr>)}</tbody></table>{rows.length===0&&<div className="panel-body"><p className="muted">暂无抵欠记录。</p></div>}</div></Panel>
  </>;
};
