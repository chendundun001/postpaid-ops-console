// Build the trace from the processing documents themselves so a retry cannot add a second ledger row.
function fundingRecords(data) {
  return [
    ...(data.rechargeRefunds||[]).map(doc=>({doc,kind:'充值退款',source:doc.receiptId,amount:money(doc.amount),time:doc.bookedAt})),
    ...data.reversals.map(doc=>({doc,kind:doc.statementId?'账单冲正':'到账冲正',source:doc.statementId||doc.receiptId,amount:doc.snapshot?.summary||money(doc.amount),time:doc.completedAt})),
    ...data.refunds.filter(doc=>doc.differenceId).map(doc=>({doc,kind:'差异退款',source:doc.differenceId.split(':')[0],amount:money(doc.requestedAmount),time:doc.completedAt}))
  ];
}

function visibleFundingRecord(entry,merchantId) {
  if(!merchantId)return true;
  const {doc}=entry;
  if(!['已完成','已退款'].includes(doc.status))return false;
  return doc.snapshot?.impacts?.some(m=>m.id===merchantId)||doc.merchantId===merchantId;
}

function FundingLinks({data,receipt,statement,bill,merchantId,open}) {
  const {Panel,Button,Empty,money}=window;
  const versions=bill?data.statements.filter(s=>s.creditReceivableId===bill.id||s.id===bill.statementId):[];
  const rows=fundingRecords(data).filter(entry=>{
    if(!visibleFundingRecord(entry,merchantId))return false;
    if(receipt)return entry.source===receipt.id;
    if(statement)return entry.source===statement.id;
    if(versions.some(v=>v.id===entry.source))return true;
    const h=data.receipts.find(r=>r.id===entry.source)?.reversalHistory?.find(x=>x.reversalId===entry.doc.id);
    if(!h)return false;
    const sum=lines=>(lines||[]).filter(l=>l.receivableId===bill.id).reduce((n,l)=>n+l.amount,0);
    return sum(h.priorAllocations)!==sum(h.activeAllocations);
  });
  const trial=statement?.replacesId&&ReversalPolicy.statementDifference(data,statement);
  return <Panel title="关联退款与冲正" icon="ledger" flush>
    {trial?.breakdown&&<div className="table-wrap"><table><thead><tr>{['项目','应调','已处理','剩余差额'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{trial.breakdown.map(([label,,,applied,left])=><tr key={label}><td>{label}</td>{[applied+left,applied,left].map((v,i)=><td className="amount" key={i}>{v>0?'+':''}{money(v)}</td>)}</tr>)}</tbody></table></div>}
    {trial?.error&&<p className="form-help">{trial.error}</p>}{trial?.excess>0&&<p className="notice-card">待核对多付款：{money(trial.excess)}</p>}
    <div className="table-wrap"><table><thead><tr>{['处理单号','类型','状态','金额 / 调整摘要','完成时间'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{rows.map(({doc,kind,amount,time})=><tr key={doc.id}><td><Button kind="btn-link" onClick={()=>open(doc.id)}>{doc.id}</Button></td><td>{kind}</td><td>{doc.status==='待授权审批'&&kind.endsWith('冲正')?'待财务审核':doc.status}</td><td>{amount}</td><td>{time||'—'}</td></tr>)}</tbody></table>{!rows.length&&<Empty title="暂无关联处理单"/>}</div>
  </Panel>;
}

function FundingDetail({entry,data,merchantId,sourceOnly,showSource,summaryPanel}) {
  const {Button,Panel,money}=window,{doc,kind,source,time}=entry;
  const impact=(doc.snapshot?.impacts||[]).filter(m=>!merchantId||m.id===merchantId);
  const receipt=data.receipts.find(r=>r.id===doc.receiptId);
  const history=receipt?.reversalHistory?.find(h=>h.reversalId===doc.id);
  const statement=data.statements.find(s=>s.id===source);
  const sourceLink=<Button kind="btn-link" onClick={showSource}>{source}</Button>;
  if(sourceOnly){
    const isPrior=history?.type==='distribution_error'&&history.sourceMerchantId===merchantId;
    const lines=history?(isPrior?history.priorAllocations:history.activeAllocations):receipt?.activeAllocations||receipt?.allocations;
    const retained=history?(isPrior?history.priorCash:history.cashRetained):receipt?.currentCashRetained??receipt?.cashRetained;
    return summaryPanel([['到账编号',source],['所属企业',merchantId],['处理单号',doc.id],['有效入账',retained==null?'历史未留存':money(retained+(lines||[]).reduce((n,l)=>n+l.amount,0))],['分配留存',retained==null?'历史未留存':money(retained)],...(lines||[]).map((l,i)=>[`抵欠 ${i+1}`,`${l.receivableId||l.label} · ${money(l.amount)}`])],'本企业原单分配');
  }
  return <>{summaryPanel([['处理单号',doc.id],['类型',kind],['状态',doc.status],['原单编号',sourceLink],['完成时间',time||'—'],['记账流水',doc.flowId||'—'],
    ...(!merchantId?[['申请人',doc.requester||'—'],['原因',doc.reason||'—'],['审核人',doc.approvedBy||doc.reviewer||'—'],['审核意见',doc.approvalNote||doc.note||'—'],...(doc.bankRef?[['打款流水',doc.bankRef]]:[])]:[]),
    ...(kind==='充值退款'?[['退款金额',money(doc.amount)],...(doc.status==='已退款'?[['现金变动',money(-doc.amount)],['欠款 / 信用占用变动','0.00 / 0.00'],...(doc.cashBefore!=null?[['记账前 / 后现金',`${money(doc.cashBefore)} → ${money(doc.cashAfter)}`]]:[])]:[])]:[]),
    ...(kind==='差异退款'?[['费用行',doc.differenceId],['申请金额',money(doc.requestedAmount)]]:[]),
    ...(statement?.replacesId?[['前版编号',statement.replacesId]]:[])],'处理依据')}
    {impact.length>0&&<Panel title={doc.status==='已完成'?'已记账资金变化':'申请时试算'} icon="ledger" flush><div className="table-wrap"><table><thead><tr>{['企业','项目','处理前','变化','处理后'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{impact.map(m=>['现金余额','未还欠款','信用占用'].map((label,i)=><tr key={m.id+label}><td>{m.id}</td><td>{label}</td><td>{money(m.before[i])}</td><td>{m.after[i]>m.before[i]?'+':''}{money(m.after[i]-m.before[i])}</td><td>{money(m.after[i])}</td></tr>))}</tbody></table></div></Panel>}
  </>;
}
Object.assign(window,{fundingRecords,visibleFundingRecord,FundingLinks,FundingDetail});
