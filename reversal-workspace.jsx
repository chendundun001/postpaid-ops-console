function ReversalWorkspace({data,can,actor,now,commit,toast,openReceipt,openStatement,sourceOpen,exportCsv,initialReceipt,consumeReceipt}) {
  const {Button,Badge,Empty,Icon,money}=window;
  const {types,owner,plan,pending}=ReversalPolicy;
  const [filters,setFilters]=React.useState({source:'',type:'',status:'',query:''});
  const [draft,setDraft]=React.useState(null),[selected,select]=React.useState('');
  const [note,setNote]=React.useState(''),[checked,setChecked]=React.useState(''),[error,setError]=React.useState('');
  const record=data.reversals.find(x=>x.id===selected),req=draft||record;
  const merchants=ReceiptPolicy.merchants(data);
  const name=id=>merchants.find(x=>x.merchantId===id)?.merchant||id;
  const origin=r=>r.statementId?'月度对账单':'到账与抵欠';
  const status=r=>pending(r.status)?'待财务审核':r.status==='未通过'?'已驳回':r.status;
  const statusBadge=r=><Badge tone={({待财务审核:'warn',已完成:'good',已驳回:'bad',异常处理中:'bad'})[status(r)]||'neutral'}>{status(r)}</Badge>;
  const originalMerchant=r=>name(r.sourceMerchantId)||'—';
  const correctMerchant=r=>r.type==='distribution_error'&&name(r.targetMerchantId)||'—';
  const ref=r=>r.statementId||r.receiptId;
  const rows=data.reversals.filter(r=>(!filters.source||origin(r)===filters.source)&&(!filters.type||r.type===filters.type)&&(!filters.status||status(r)===filters.status)&&[r.id,ref(r),originalMerchant(r),correctMerchant(r),r.sourceMerchantId,r.targetMerchantId].join(' ').toLowerCase().includes(filters.query.trim().toLowerCase()));
  const receipt=req&&data.receipts.find(x=>x.id===req.receiptId), statement=req&&data.statements.find(x=>x.id===req.statementId);
  const monthly=req?.type==='statement_delta';
  const preview=req&&(draft||pending(record.status))&&ref(req)?plan(data,req,now):null;
  const snapshot=preview?.snapshot||record?.snapshot;
  const signature=JSON.stringify(preview?.snapshot);
  const changed=Boolean(record?.snapshot&&signature!==JSON.stringify(record.snapshot));
  const mayReview=r=>r&&pending(r.status)&&can('reversal-approve')&&actor!==r.requester;
  const review=mayReview(record);
  const open=id=>{select(id);setNote('');setChecked('');setError('');};
  const close=()=>{setDraft(null);open('');};
  const update=patch=>{setDraft({...draft,...patch});setError('');};
  const fresh=()=>({id:`RV-${crypto.randomUUID()}`,type:'distribution_error',sourceMerchantId:'',targetMerchantId:'',receiptId:'',statementId:'',bankAmount:'',reason:'',evidence:''});
  React.useEffect(()=>{if(initialReceipt){setDraft({...fresh(),receiptId:initialReceipt.id,sourceMerchantId:owner(initialReceipt),bankAmount:initialReceipt.bankAmount??initialReceipt.amount});consumeReceipt();}},[initialReceipt]);
  const field=(label,control)=><label className="form-field"><span className="form-label">{label}<span aria-hidden="true" className="required">*</span></span>{control}</label>;
  const choices=(label,value,change,items,placeholder='请选择')=><select className="form-control" aria-label={label} value={value||''} onChange={e=>change(e.target.value)}><option value="">{placeholder}</option>{items.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>;
  const typeItems=source=>Object.entries(types).filter(([v])=>!source||(source==='月度对账单')===(v==='statement_delta'));
  const sourceLink=(r,id=ref(r))=>{
    const item=(r.statementId?data.statements:data.receipts).find(x=>x.id===id);
    return item?<Button kind="btn-link" onClick={()=>r.statementId?openStatement(item):openReceipt(item)}>{id}</Button>:id;
  };
  function act(action){
    const creating=action==='create',reject=action==='reject';
    if(creating&&(!can('reversal')||!req.reason.trim()||!req.evidence.trim())){setError('请填写原因和凭证。');return;}
    if(!creating&&(!review||!note.trim())){setError('请填写独立审批意见。');return;}
    if(!reject&&!preview?.snapshot&&!(review&&preview?.error)){setError(preview?.error||'请核对原单和试算。');return;}
    if(!reject&&changed&&!preview?.error&&checked!==signature){setError('请复核已变化的试算。');return;}
    const failed=!creating&&!reject&&Boolean(preview?.error);
    const nextStatus=creating?'待财务审核':reject?'已驳回':failed?'异常处理中':'已完成';
    commit(`冲正 ${req.id}`,`${nextStatus}｜${ref(req)} · ${creating?req.reason:note}`,p=>{
      const current=p.reversals.find(r=>r.id===req.id);
      if(creating?current:!mayReview(current))return null;
      const request=current||req;
      const trial=!reject&&plan(p,request,now);
      if(!reject&&(trial.error!==preview?.error||JSON.stringify(trial.snapshot)!==signature))return null;
      const base=!creating&&!reject&&!failed?trial.after:p;
      const result=creating?{...request,requester:actor,requestedAt:now,snapshot:trial.snapshot}:{...request,approvedBy:actor,approvedAt:now,approvalNote:note};
      if(failed)result.error=trial.error;
      if(nextStatus==='已完成')Object.assign(result,{snapshot:trial.snapshot,submittedSnapshot:request.snapshot,completedAt:now,flowId:`OUT-${req.id}`});
      result.status=nextStatus;
      const receipts=base.receipts.map(r=>r.id!==req.receiptId?r:creating?{...r,pendingReversalId:req.id,lockedForReversal:true}:reject&&r.pendingReversalId===req.id?{...r,pendingReversalId:'',lockedForReversal:false}:r);
      const exceptions=failed?[{id:`EX-${req.id}`,type:'资金冲正异常',merchant:name(req.sourceMerchantId),merchantId:req.sourceMerchantId,businessId:req.id,ownerRole:'finance',owner:'财务',openedAt:now,dueAt:window.afterCalendarDaysAtEnd(now,1),status:'待处理',severity:'高',summary:result.error},...base.exceptions]:base.exceptions;
      return {...base,receipts,exceptions,reversals:creating?[result,...p.reversals]:p.reversals.map(x=>x.id===req.id?result:x)};
    });
    toast(`冲正：${nextStatus}`);close();
  }
  const headers=['冲正单号','数据来源','冲正类型','原归属企业','正确归属企业','原单编号','调整摘要','状态','操作'];
  const summary=r=>r.snapshot?.summary||`${types[r.type]||r.type} · ${money(r.amount)}`;
  const breakdown=preview?.breakdown||snapshot?.breakdown;
  const listFilter=(key,label,items)=><select className="select" aria-label={label} value={filters[key]} onChange={e=>setFilters({...filters,[key]:e.target.value,...(key==='source'?{type:''}:{})})}>
    <option value="">{label}</option>{items.map(([v,t])=><option key={v} value={v}>{t}</option>)}
  </select>;
  const statements=data.statements.filter(x=>x.replacesId&&x.publishedAt&&x.status!=='已替换');
  return <><div className="toolbar"><div className="toolbar-left">
    <div className="search-box"><Icon name="search" size={14}/><input className="search-input" aria-label="搜索冲正" placeholder="冲正单号 / 企业 / 原单编号" value={filters.query} onChange={e=>setFilters({...filters,query:e.target.value})}/></div>
    {listFilter('source','全部来源',[['到账与抵欠','到账与抵欠'],['月度对账单','月度对账单']])}{listFilter('type','全部类型',typeItems(filters.source))}{listFilter('status','全部状态',['待财务审核','已完成','已驳回','异常处理中'].map(x=>[x,x]))}
  </div><div className="toolbar-right"><Button icon="download" onClick={()=>exportCsv('reversal-ledger.csv',[headers.slice(0,-1),...rows.map(r=>[r.id,origin(r),types[r.type],originalMerchant(r),correctMerchant(r),ref(r),summary(r),status(r)])])}>导出记录</Button>{can('reversal')&&<Button kind="btn-primary" icon="plus" onClick={()=>{open('');setDraft(fresh());}}>新建冲正</Button>}</div></div>
  <div className="table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}>
    <td className="mono refund-ref">{r.id}</td><td>{origin(r)}</td><td>{types[r.type]}</td>
    <td className="reversal-merchant">{originalMerchant(r)}</td>
    <td className="reversal-merchant">{correctMerchant(r)}</td>
    <td className="mono">{sourceLink(r)}</td><td>{summary(r)}</td><td>{statusBadge(r)}</td><td><Button size="btn-sm" onClick={()=>open(r.id)}>{mayReview(r)?'审批':'查看详情'}</Button></td>
  </tr>)}</tbody></table>{!rows.length&&<Empty title="暂无符合条件的冲正单"/>}</div>
  {req&&<div hidden={sourceOpen}><div className={draft?'modal-backdrop reversal-create-backdrop':'drawer-backdrop'}><section className={draft?'modal reversal-create-modal':'drawer'} role="dialog" aria-modal="true" aria-label="资金冲正">
    <div className={draft?'modal-head':'drawer-head'}><div><div className={draft?'modal-title':'drawer-title'}>{draft?'新建冲正':review?'冲正审批':'冲正详情'}</div><div className={draft?'modal-desc':'drawer-meta'}>{draft?'财务申请':record.id}</div></div>
      <div className="inline-actions">{record&&statusBadge(record)}<button type="button" className="icon-button" aria-label="关闭" title="关闭" onClick={close}><Icon name="close" size={14}/></button></div>
    </div><div className={`${draft?'modal-body':'drawer-body'} refund-sections reversal-sections`}>
  {draft?<><div className="form-grid">{field('数据来源',choices('数据来源',monthly?'月度对账单':'到账与抵欠',v=>setDraft({...fresh(),type:v==='月度对账单'?'statement_delta':'distribution_error'}),[['到账与抵欠','到账与抵欠'],['月度对账单','月度对账单']]))}
    {field('冲正类型',choices('冲正类型',req.type,v=>update({type:v,targetMerchantId:''}),typeItems(monthly?'月度对账单':'到账与抵欠').filter(([v])=>v!=='receipt_error')))}
    {monthly?<>{field('企业',choices('企业',req.sourceMerchantId,v=>update({sourceMerchantId:v,statementId:''}),merchants.filter(m=>statements.some(s=>s.merchantId===m.merchantId)).map(m=>[m.merchantId,m.merchant])))}{field('账期 / 更正版',choices('账期 / 更正版',req.statementId,v=>update({statementId:v}),statements.filter(s=>s.merchantId===req.sourceMerchantId).map(s=>[s.id,`${s.period} · ${s.id}`])))}</>:<>{field('原到账记录',choices('原到账记录',req.receiptId,v=>{const r=data.receipts.find(x=>x.id===v);update({receiptId:v,sourceMerchantId:r?owner(r):'',bankAmount:r?.bankAmount??r?.amount??'',targetMerchantId:''});},data.receipts.filter(x=>ReceiptPolicy.done(x)&&!x.pendingReversalId).map(x=>[x.id,`${x.id} · ${name(owner(x))}`])))}
    {req.type==='distribution_error'?field('正确企业',choices('正确企业',req.targetMerchantId,v=>update({targetMerchantId:v}),merchants.filter(x=>x.merchantId!==req.sourceMerchantId).map(x=>[x.merchantId,x.merchant]))):field('银行实收金额',<input className="form-control" type="number" step="0.01" value={req.bankAmount} onChange={e=>update({bankAmount:e.target.value})}/>)} </>}</div>
    {field('冲正原因',<textarea className="form-control textarea" value={req.reason} onChange={e=>update({reason:e.target.value})}/>)}{field('凭证编号 / 引用',<input className="form-control" value={req.evidence} onChange={e=>update({evidence:e.target.value})}/>)} </>:<div className="detail-list">{[['来源',origin(req)],['冲正类型',types[req.type]],['原归属企业',originalMerchant(req)],['正确归属企业',correctMerchant(req)],['原因',req.reason],['凭证',req.evidence],['申请人 / 时间',[req.requester,req.requestedAt].join(' · ')],['审批记录',req.approvedBy&&[req.approvedBy,req.approvedAt,req.approvalNote].join(' · ')],['执行流水',req.flowId],['异常原因',req.error]].filter(([,v])=>v).map(([l,v])=><React.Fragment key={l}><span className="detail-label">{l}</span><span className="detail-value">{v}</span></React.Fragment>)}</div>}
    {receipt&&<div className="notice-card refund-summary"><div>{sourceLink(req)} · {receipt.bankRef}</div><dl>
      <div><dt>当前归属</dt><dd>{name(owner(receipt))}</dd></div><div><dt>有效入账</dt><dd className="amount">{money(receipt.amount)}</dd></div>
      <div><dt>留存现金</dt><dd className="amount">{money(receipt.currentCashRetained??receipt.cashRetained??0)}</dd></div><div><dt>已抵欠</dt><dd className="amount">{money((receipt.activeAllocations||receipt.allocations||[]).reduce((n,l)=>n+l.amount,0))}</dd></div>
      {req.bankAmount!==undefined&&req.type==='amount_error'&&<><div><dt>凭证实收</dt><dd className="amount">{money(req.bankAmount)}</dd></div><div><dt>申请调整</dt><dd className="amount strong">{money(req.bankAmount-(record?.snapshot?.basis?.[2]??receipt.amount))}</dd></div></>}
    </dl></div>}
    {statement&&<div className="inline-actions">原版 {sourceLink(req,statement.replacesId)} 更正版 {sourceLink(req)}</div>}
    {breakdown&&<div className="table-wrap"><table><caption>月单差额</caption><thead><tr>{['项目','原版费用','更正费用','已处理变动','本次变动'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{breakdown.map(([label,...nums])=><tr key={label}><td>{label}</td>{nums.map((n,i)=><td key={i} className={i===3?'amount strong':'amount'}>{money(n)}</td>)}</tr>)}</tbody></table></div>}
    {(preview?.excess||snapshot?.excess)>0&&<div className="notice-card">多付款待核对：{money(preview?.excess||snapshot.excess)}</div>}
    {snapshot&&<div className="table-wrap"><table><caption>资金影响 · {snapshot.summary}</caption><thead><tr>{['企业','账务项目','调整前','本次变化','调整后'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{snapshot.impacts.map(m=>['现金余额','未还欠款','信用占用'].map((label,i)=><tr key={m.id+label}>{i===0&&<td rowSpan={3}>{name(m.id)}</td>}<td>{label}</td><td className="amount">{money(m.before[i])}</td><td className="amount strong">{money(m.after[i]-m.before[i])}</td><td className="amount">{money(m.after[i])}</td></tr>))}</tbody></table></div>}
    {preview?.error&&<div className="warning-box">{preview.error}</div>}{review&&<>{field('审批意见',<textarea className="form-control textarea" value={note} onChange={e=>setNote(e.target.value)}/>)}{changed&&!preview.error&&<label><input type="checkbox" checked={checked===signature} onChange={e=>setChecked(e.target.checked?signature:'')}/>试算与提交时不同，已复核当前结果</label>}</>}{error&&<div role="alert" className="warning-box">{error}</div>}
  </div><div className="modal-foot"><Button onClick={close}>返回</Button>{draft&&<Button kind="btn-primary" disabled={!preview?.snapshot} onClick={()=>act('create')}>提交审批</Button>}{review&&<><Button onClick={()=>act('reject')}>驳回</Button><Button kind="btn-primary" onClick={()=>act('approve')}>{preview?.error?'转异常处理':'批准并执行'}</Button></>}</div></section></div></div>}</>;
}
window.ReversalWorkspace=ReversalWorkspace;
