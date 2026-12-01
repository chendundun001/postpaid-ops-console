const rechargeHeld = status => ['待财务审核','待打款'].includes(status);
const rechargeMoney = value => Math.round((Number(value)+Number.EPSILON)*100)/100;

function rechargeLimit(data,receipt,excludeId) {
  const records=(data.rechargeRefunds||[]).filter(r=>r.id!==excludeId);
  const merchantId=receipt.currentMerchantId||receipt.merchantId;
  const merchant=ReceiptPolicy.merchants(data).find(m=>m.merchantId===merchantId);
  const sum=rows=>rechargeMoney(rows.reduce((n,r)=>n+r.amount,0));
  const related=records.filter(r=>r.receiptId===receipt.id);
  const retained=Number(receipt.currentCashRetained??receipt.cashRetained??0);
  const returned=sum(related.filter(r=>r.status==='已退款'));
  const reserved=sum(related.filter(r=>rechargeHeld(r.status)));
  const held=sum(records.filter(r=>r.merchantId===merchantId && rechargeHeld(r.status)));
  const availableCash=rechargeMoney((merchant?.cash||0)-held);
  const max=ReceiptPolicy.done(receipt)&&!receipt.pendingReversalId?Math.max(0,rechargeMoney(Math.min(retained-returned-reserved,availableCash))):0;
  return {merchantId,merchant:merchant?.merchant,retained,returned,reserved,availableCash,max};
}

function rechargeTransition(data,action,fields,role,actor,now) {
  const records=data.rechargeRefunds||[];
  const record=records.find(r=>r.id===fields.id);
  const receipt=data.receipts.find(r=>r.id===(record?.receiptId||fields.receiptId));
  if(!receipt)return {error:'找不到关联的充值记录。'};
  if(action==='paid'&&record?.status==='已退款'&&role==='finance')return {data,record};
  const limit=rechargeLimit(data,receipt,record?.id);
  let next;
  let balances={};
  if(action==='create') {
    const amount=Number(fields.amount);
    if(role!=='business'||record||!fields.reason.trim()||fields.merchantId!==limit.merchantId||!Number.isFinite(amount)||amount<=0||amount!==rechargeMoney(amount)||amount>limit.max)return {error:'请核实企业、申请原因及金额；本次最多可退 '+limit.max+' 元。'};
    next={id:fields.id,merchantId:limit.merchantId,merchant:limit.merchant,receiptId:receipt.id,amount,reason:fields.reason.trim(),requester:actor,requestedAt:now,status:'待财务审核'};
  } else {
    if(!record||role!=='finance'||record.requester===actor)return {error:'仅独立财务可办理这笔退款。'};
    if(action==='approve'||action==='reject') {
      if(record.status!=='待财务审核')return {error:'该笔申请已审核。'};
      if(action==='reject'&&!fields.note.trim())return {error:'请填写驳回原因。'};
      if(action==='approve'&&(record.amount>limit.max||record.merchantId!==limit.merchantId))return {error:'资金或归属已变化，不能批准。'};
      next={...record,status:action==='approve'?'待打款':'已驳回',reviewer:actor,reviewedAt:now,note:fields.note.trim()};
    } else {
      if(action!=='paid'||record.status!=='待打款')return {error:'当前状态不能执行此操作。'};
      const bankRef=record.bankRef||fields.bankRef.trim();
      if(!record.bankRef&&(!bankRef||!fields.paidAt||Number(fields.paidAmount)!==record.amount))return {error:'请核对打款金额、时间及银行流水号。'};
      if(records.some(r=>r.id!==record.id&&r.bankRef?.toLowerCase()===bankRef.toLowerCase()))return {error:'该打款流水已关联其他退款单。'};
      next=record.bankRef?{...record}:{...record,bankRef,paidAt:fields.paidAt,payer:actor};
      if(record.amount>limit.max||record.merchantId!==limit.merchantId) {
        if(record.bankRef)return {error:'请先核对原到账归属及可用现金；无需再次打款。'};
      } else {
        const account=ReceiptPolicy.merchants(data).find(a=>a.merchantId===record.merchantId);
        balances=ReceiptPolicy.balances(data,[{...account,cash:rechargeMoney(account.cash-record.amount)}]);
        Object.assign(next,{status:'已退款',bookedAt:now,flowId:`OUT-${record.id}`,cashBefore:account.cash,cashAfter:rechargeMoney(account.cash-record.amount)});
      }
    }
  }
  return {data:{...data,...balances,rechargeRefunds:record?records.map(r=>r.id===record.id?next:r):[next,...records]},record:next};
}

const rechargeStatusTone={'待财务审核':'warn','待打款':'info','已驳回':'bad','已退款':'good'};

function RechargeReceiptLink({id,receipt,openReceipt}) {
  return receipt?<window.Button kind="btn-link" title="查看原到账详情" onClick={()=>openReceipt(receipt)}>{id}</window.Button>:<span title="未找到原到账记录">{id||'—'}</span>;
}

function RechargeDialog({data,selected,onClose,role,actor,now,commit,toast,openReceipt}) {
  const {Button,Badge,Icon,money}=window;
  const record=(data.rechargeRefunds||[]).find(r=>r.id===selected);
  const [fields,setFields]=React.useState(()=>({merchantId:'',receiptId:'',amount:'',reason:'',note:'',paidAt:now.replace(' ','T').slice(0,16),bankRef:'',paidAmount:record?.amount||''}));
  const [error,setError]=React.useState('');
  const change=(key,value)=>{setFields(f=>({...f,[key]:value,...(key==='merchantId'?{receiptId:'',amount:''}:{})}));setError('');};
  const eligible=data.receipts.filter(r=>rechargeLimit(data,r).max>0);
  const merchants=ReceiptPolicy.merchants(data).filter(m=>eligible.some(r=>(r.currentMerchantId||r.merchantId)===m.merchantId));
  const receipt=data.receipts.find(r=>r.id===(record?.receiptId||fields.receiptId));
  const limit=receipt&&rechargeLimit(data,receipt);
  const review=role==='finance'&&record?.status==='待财务审核';
  const pay=role==='finance'&&record?.status==='待打款';
  const paymentAction=record?.bankRef?'确认退款':'确认已打款';
  function submit(e){
    e.preventDefault();const action=e.nativeEvent.submitter?.value;
    const input={...fields,id:record?.id||`RR-${crypto.randomUUID()}`};
    const result=rechargeTransition(data,action,input,role,actor,now);
    if(result.error){setError(result.error);return;}
    const paymentRecorded=action==='paid'&&result.record.status==='待打款';
    commit(input.id,`${paymentRecorded?'已登记银行流水':result.record.status}｜充值退款 ${money(result.record.amount)} · ${result.record.receiptId}`,p=>rechargeTransition(p,action,input,role,actor,now).data||null);
    toast(paymentRecorded?'银行流水已保留，请核对原到账归属及可用现金，无需再次打款。':`充值退款：${result.record.status}`);onClose();
  }
  const field=(key,label,type='text')=>{
    const props={'aria-label':label,value:fields[key],onChange:e=>change(key,e.target.value)};
    return <label className={`form-field ${type==='textarea'?'full':''}`}>
      <span className="form-label">{label}{key!=='note'&&<span className="required">*</span>}</span>
      {type==='textarea'?<textarea className="form-control textarea" {...props}/>:<input className="form-control" type={type} step={type==='number'?'0.01':undefined} min={type==='number'?'0.01':undefined} {...props}/>}
    </label>;
  };
  const button=(action,text)=><button type="submit" className={action==='reject'?'btn':'btn btn-primary'} value={action}>{text}</button>;
  const details=record?[
    ['企业名称',record.merchant],['原到账编号',<RechargeReceiptLink id={record.receiptId} receipt={receipt} openReceipt={openReceipt}/>],['状态',<Badge tone={rechargeStatusTone[record.status]}>{record.status}</Badge>],
    ['申请金额',money(record.amount)],['申请人 / 时间',`${record.requester} · ${record.requestedAt}`],['退款原因',record.reason],
    ...(record.reviewer?[['审核人 / 时间',`${record.reviewer} · ${record.reviewedAt}`]]:[]),...(record.note?[['审核意见',record.note]]:[]),
    ...(record.bankRef?[['打款人 / 时间',`${record.payer} · ${record.paidAt}`],['银行打款流水号',record.bankRef]]:[]),...(record.flowId?[['费用流水',record.flowId]]:[])
  ]:[];
  return <div className={record?'drawer-backdrop':'modal-backdrop'}><form className={record?'drawer':'modal'} role="dialog" aria-modal="true" aria-label="充值退款" onSubmit={submit}>
    <div className={record?'drawer-head':'modal-head'}><div><div className={record?'drawer-title':'modal-title'}>{review?'审核退款':pay?paymentAction:record?'退款详情':'新建退款'}</div><div className={record?'drawer-meta':'modal-desc'}>{record?.id||'充值到账退款申请'}</div></div>
      <button type="button" className="icon-button" aria-label="关闭" title="关闭" onClick={onClose}><Icon name="close" size={14}/></button></div>
    <div className={`${record?'drawer-body':'modal-body'} refund-sections`}>
      {record?<div className="detail-list">{details.map(([label,value])=><React.Fragment key={label}><span className="detail-label">{label}</span><span className="detail-value">{value}</span></React.Fragment>)}</div>:<div className="form-grid">
        <label className="form-field"><span className="form-label">企业名称<span className="required">*</span></span><select className="form-control" aria-label="企业名称" required value={fields.merchantId} onChange={e=>change('merchantId',e.target.value)}><option value="">请选择企业</option>{merchants.map(m=><option key={m.merchantId} value={m.merchantId}>{m.merchant}</option>)}</select></label>
        <label className="form-field"><span className="form-label">原到账记录<span className="required">*</span></span><select className="form-control" aria-label="原到账记录" required disabled={!fields.merchantId} value={fields.receiptId} onChange={e=>change('receiptId',e.target.value)}><option value="">请选择充值记录</option>{eligible.filter(r=>(r.currentMerchantId||r.merchantId)===fields.merchantId).map(r=><option key={r.id} value={r.id}>{r.id} · {r.receivedAt} · {money(r.amount)}</option>)}</select></label>
      </div>}
      {limit&&<div className="notice-card refund-summary"><dl>{[['充值金额',receipt.amount],['已抵金额',receipt.amount-limit.retained],['留存现金',limit.retained],['已退金额',limit.returned],['在途占用',limit.reserved],['企业可用现金',limit.availableCash]].map(([label,value])=><div key={label}><dt>{label}</dt><dd className="amount">{money(value)}</dd></div>)}</dl><div className="refund-limit"><strong>{record?'当前可另申请':'本次最多可退'}</strong><strong className="amount">{money(limit.max)}</strong></div></div>}
      {!record&&<div className="form-grid">{field('amount','退款金额（元）','number')}{field('reason','退款原因','textarea')}</div>}
      {review&&field('note','审核意见（驳回必填）','textarea')}
      {pay&&(record.bankRef?<div className="notice-card">已登记银行流水，无需再次打款。</div>:<div className="form-grid">{field('paidAmount','实际打款金额（元）','number')}{field('paidAt','打款时间','datetime-local')}{field('bankRef','银行打款流水号')}</div>)}
      {error&&<div className="warning-box" role="alert">{error}</div>}
    </div>
    <div className="modal-foot"><Button onClick={onClose}>返回</Button>{!record&&button('create','提交财务审核')}{review&&<>{button('reject','驳回')}{button('approve','审核通过')}</>}{pay&&button('paid',paymentAction)}</div>
  </form></div>;
}

function RechargeLedger({rows,receipts,role,onOpen,openReceipt}) {
  const {Button,Badge,money,Empty}=window;
  return <div className="table-wrap"><table><thead><tr>{['退款单号','企业名称','原到账编号','申请金额','申请人 / 时间','状态','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}>
    <td className="mono refund-ref">{r.id}</td><td className="merchant-name">{r.merchant}</td><td className="mono"><RechargeReceiptLink id={r.receiptId} receipt={receipts.find(item=>item.id===r.receiptId)} openReceipt={openReceipt}/></td><td className="amount">{money(r.amount)}</td>
    <td>{r.requester}<span className="table-sub mono">{r.requestedAt}</span></td><td><Badge tone={rechargeStatusTone[r.status]}>{r.status}</Badge></td>
    <td><Button size="btn-sm" onClick={()=>onOpen(r.id)}>{role==='finance'&&({'待财务审核':'审核','待打款':r.bankRef?'确认退款':'确认已打款'}[r.status])||'查看详情'}</Button></td>
  </tr>)}</tbody></table>{!rows.length&&<Empty title="暂无充值退款申请"/>}</div>;
}

function EnterpriseExpenses({data,merchantId,onMerchant,openTrace}) {
  const {Panel,Metric,Empty,money}=window;
  const merchants=ReceiptPolicy.merchants(data);
  const account=merchants.find(a=>a.merchantId===merchantId);
  const refunds=(data.rechargeRefunds||[]).filter(r=>r.merchantId===merchantId);
  const rows=refunds.filter(r=>r.status==='已退款');
  const reserved=refunds.filter(r=>rechargeHeld(r.status)).reduce((sum,r)=>sum+r.amount,0);
  const cash=account?.cash||0;
  const link=(r,source=false)=><window.Button kind="btn-link" onClick={()=>openTrace(r.id,source)}>{source?r.statementId||r.receiptId:r.id}</window.Button>;
  const adjustments=data.reversals.filter(r=>r.status==='已完成').flatMap(r=>(r.snapshot?.impacts||[]).filter(m=>m.id===merchantId).map(m=>({r,m})));
  return <><div className="page-head"><div><div className="page-eyebrow">CASH / EXPENSES</div><h1 className="page-title">费用明细</h1></div></div>
    <div className="portal-header"><div className="portal-label">企业资产账单 · 费用明细</div><label className="portal-tenant-picker">当前预览企业<select className="select" aria-label="当前预览企业" value={merchantId} onChange={e=>onMerchant(e.target.value)}>{merchants.map(m=><option key={m.merchantId} value={m.merchantId}>{m.merchant}</option>)}</select></label></div>
    <div className="grid grid-3 section-gap"><Metric label="现金余额" value={money(cash)} foot="企业账面现金" icon="wallet"/><Metric label="退款预留" value={money(reserved)} foot="在途退款占用" icon="lock"/><Metric label="可用现金" value={money(cash-reserved)} foot="已扣除退款预留" icon="credit"/></div>
    <div className="section-gap"><Panel title="充值退款明细" icon="receipt" flush><div className="table-wrap"><table><thead><tr>{['记账时间','类型','现金变动','欠款变动','信用占用变动','原到账编号','退款单号','费用流水'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td className="mono">{r.bookedAt}</td><td>充值退款</td><td className="amount">{money(-r.amount)}</td><td>{money(0)}</td><td>{money(0)}</td><td>{link(r,true)}</td><td>{link(r)}</td><td className="mono refund-ref">{r.flowId}</td></tr>)}</tbody></table>{!rows.length&&<Empty title="暂无已记账的充值退款"/>}</div></Panel></div>
    <div className="section-gap"><Panel title="资金冲正明细" icon="receipt" flush><div className="table-wrap"><table><thead><tr>{['记账时间','类型','原单编号','现金变动','欠款变动','信用占用变动','冲正单号'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{adjustments.map(({r,m})=><tr key={r.id}><td>{r.completedAt}</td><td>{r.statementId?'账单冲正':'到账冲正'}</td><td>{link(r,true)}</td>{m.after.map((v,i)=><td key={i} className="amount">{v>m.before[i]?'+':''}{money(v-m.before[i])}</td>)}<td>{link(r)}</td></tr>)}</tbody></table>{!adjustments.length&&<Empty title="暂无已记账的冲正"/>}</div></Panel></div></>;
}

function withRechargeExamples(data) {
  if(data.rechargeRefunds?.some(r=>r.status==='已打款·待补记')) {
    data={...data,rechargeRefunds:data.rechargeRefunds.map(r=>r.status==='已打款·待补记'?{...r,status:'待打款'}:r)};
  }
  for(const [suffix,paid] of [['FULL',0],['PART',600]]) {
    const merchantId=`MCH-TOPUP-${suffix}`,id=`RC-TOPUP-${suffix}`;
    if(data.receipts.some(r=>r.id===id))continue;
    const merchant=paid?'部分抵欠退款示例企业':'全额退款示例企业';
    const retained=1000-paid;
    const billId=`CB-TOPUP-${suffix}`;
    const account={...data.accounts[0],id:`CR-TOPUP-${suffix}`,merchant,legalName:merchant,merchantId,cash:retained,used:0,unbilled:0,unbilledPeriods:[],overdue:0,reserved:0,tempLimit:0,extension:null};
    const bill={id:billId,merchantId,merchant,period:'2026-10',amount:paid,paid,status:'已结清',publishedAt:'2026-11-02 10:00',dueAt:'2026-11-15 23:59:59'};
    const receipt={id,merchant,merchantId,payer:merchant,collectionAccount:'平台对公收款账户',currency:'CNY',bankRef:`DEMO-${id}`,amount:1000,status:'已入账',taskStatus:'完成',receivedAt:'2026-11-10 09:00',processedAt:'2026-11-10 09:05',cashRetained:retained,allocations:paid?[{receivableId:billId,label:'2026-10 已出账欠款',amount:paid}]:[]};
    data={...data,accounts:[...data.accounts,account],receipts:[receipt,...data.receipts],receivables:paid?[...data.receivables,bill]:data.receivables};
  }
  return data;
}

Object.assign(window,{RechargeDialog,RechargeLedger,EnterpriseExpenses,withRechargeExamples,rechargeLimit,rechargeHeld});
