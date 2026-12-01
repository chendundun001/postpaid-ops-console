(function(root){
  const P=root.ReceiptPolicy;
  const round=n=>Math.round(n*100)/100;
  const pending=s=>s==='待财务审核'||s==='待授权审批';
  const held=s=>pending(s)||s==='异常处理中';
  const remaining=b=>Math.max(0,round(b.amount-b.paid+(b.overpaymentReturned||0)-(b.refundCreditUnpaid||0)));
  const owner=r=>r.currentMerchantId||r.merchantId;
  const signed=n=>(n>0?'+':'')+n.toFixed(2);
  const types={distribution_error:'企业归属错误',amount_error:'入账金额错误',statement_delta:'账单差额调整',receipt_error:'撤销错误到账（历史）'};
  const reserved=(d,id)=>(d.rechargeRefunds||[]).filter(r=>r.merchantId===id&&root.rechargeHeld(r.status)).reduce((sum,r)=>sum+r.amount,0);

  function receiptPlan(d,req,now){
    const r=d.receipts.find(x=>x.id===req.receiptId);
    if(!r||!P.done(r)||(r.pendingReversalId&&r.pendingReversalId!==req.id))return {error:'原到账不可用或已被其他申请锁定。'};
    if((d.rechargeRefunds||[]).some(x=>x.receiptId===r.id&&x.status!=='已驳回'))return {error:'此到账已关联退款，请先人工核对。'};
    const merchantId=owner(r), transfer=req.type==='distribution_error', cancel=req.type==='receipt_error';
    if(!transfer&&!cancel&&req.type!=='amount_error')return {error:'请选择冲正类型。'};
    if(transfer&&(!req.targetMerchantId||req.targetMerchantId===merchantId))return {error:'请选择不同的正确企业；同一商户仅更正名称时无需冲正。'};
    const bank=transfer||cancel?r.amount:Number(req.bankAmount);
    if(!Number.isFinite(bank)||bank<=0||round(bank)!==bank)return {error:'银行实收金额须为正数，精确到分。'};
    const delta=cancel?-r.amount:round(bank-r.amount);
    if(!transfer&&!delta)return {error:'银行实收与有效入账一致，无需冲正。'};
    const lines=r.activeAllocations||r.allocations||[], cash=r.currentCashRetained??r.cashRetained??0;
    if(round(cash+lines.reduce((s,l)=>s+l.amount,0))!==r.amount)return {error:'原分配合计与有效入账不一致，请人工核对。'};
    let after=d;
    let keptLines=lines.map(l=>({...l})), keptCash=cash;
    if(transfer||delta<0){
      // Undo the tail of the original distribution: retained cash first, then offsets in reverse order.
      let undo=transfer?r.amount:-delta;
      const takeCash=Math.min(cash,undo);keptCash=round(cash-takeCash);undo=round(undo-takeCash);
      const removed=[];
      for(let i=keptLines.length-1;i>=0&&undo>0;i--){
        const l=keptLines[i],take=Math.min(undo,l.amount);removed.unshift({...l,amount:take});l.amount=round(l.amount-take);undo=round(undo-take);
      }
      keptLines=keptLines.filter(l=>l.amount>0);
      const scoped={...r,currentCashRetained:takeCash,activeAllocations:removed,pendingReversalId:req.id};
      const plan=root.buildReversalPlan({...d,receipts:[scoped]}, {...req,type:'receipt_error'},now);
      if(plan.error||plan.replayed)return {error:plan.error||'此冲正已执行。'};
      after={...d,accounts:plan.accounts,prospects:plan.prospects,receivables:plan.receivables};
      const a=P.merchants(after).find(x=>x.merchantId===merchantId);
      const periods=(a.unbilledPeriods||[]).map(x=>({...x}));
      for(const l of removed.filter(x=>!x.receivableId&&x.billingRootId)){
        const row=periods.find(x=>x.period===l.period&&x.billingRootId===l.billingRootId);
        if(row)row.amount=round(row.amount+l.amount);else periods.push({period:l.period,billingRootId:l.billingRootId,amount:l.amount});
      }
      after={...after,...P.balances(after,[{...a,unbilledPeriods:periods}])};
    }
    const newOwner=transfer?req.targetMerchantId:merchantId;
    const taskId=`AL-${req.id}`;
    if(transfer||delta>0){
      const temp={...r,id:req.id,merchantId:newOwner,amount:transfer?r.amount:delta,status:'已入账',taskStatus:'处理中',taskId};
      const result=P.allocate({...after,receipts:[temp],allocations:[]},temp.id,now);
      const add=result.receipts[0];if(!P.done(add))return {error:add.taskError||'无法向目标企业分配资金。'};
      keptLines=[...keptLines,...add.allocations];keptCash=round(keptCash+add.cashRetained);
      after={...after,accounts:result.accounts,prospects:result.prospects,receivables:result.receivables};
    }
    const summary=transfer?`转移归属 ${r.amount.toFixed(2)} 元`:`有效入账 ${signed(delta)} 元`;
    const history={reversalId:req.id,type:req.type,reversedAt:now,sourceMerchantId:merchantId,targetMerchantId:transfer?newOwner:'',amount:transfer?r.amount:delta,priorAmount:r.amount,priorAllocations:lines,priorCash:cash,activeAllocations:keptLines,cashRetained:keptCash};
    const receipt={...r,originalAmount:r.originalAmount??r.amount,amount:cancel?r.amount:bank,currentMerchantId:newOwner,currentCashRetained:keptCash,activeAllocations:keptLines,processedAt:now,taskId,pendingReversalId:'',lockedForReversal:false,reversalHistory:[history,...(r.reversalHistory||[])]};
    if(req.type==='amount_error')receipt.bankAmount=bank;
    if(cancel)Object.assign(receipt,{status:'已冲正',taskStatus:'已冲正'});
    const previous=r.taskId||`AL-${r.id}`;
    const tasks=(d.allocations||[]).map(t=>t.id===previous?{...t,status:'已冲正',reversalId:req.id}:t);
    if(!tasks.some(t=>t.id===previous))tasks.push({id:previous,receiptId:r.id,merchantId,time:r.processedAt,status:'已冲正',allocations:lines,cashRetained:cash});
    if(!cancel)tasks.unshift({id:taskId,receiptId:r.id,sourceReversalId:req.id,businessKey:P.taskKey(r.id,req.id),time:now,status:'完成',merchantId:newOwner,allocations:keptLines,cashRetained:keptCash});
    return {after:{...after,receipts:d.receipts.map(x=>x.id===r.id?receipt:x),allocations:tasks},ids:[...new Set([merchantId,newOwner])],summary,basis:[r.id,r.bankRef,r.amount,bank,cash,lines,keptLines,keptCash]};
  }

  function statementDifference(d,s){
    const prior=d.statements.find(x=>x.id===s?.replacesId);
    if(!s?.publishedAt||!prior||prior.merchantId!==s.merchantId)return {error:'缺少可核实的已发布版本。'};
    const total=root.statementMethodTotal;
    const oldCash=total(prior,'现金'),newCash=total(s,'现金');
    const oldCredit=prior.creditPayableAmount??total(prior,'信用'),newCredit=s.creditPayableAmount??total(s,'信用');
    const bill=d.receivables.find(x=>x.id===(s.creditReceivableId||prior.creditReceivableId)&&x.merchantId===s.merchantId);
    if(oldCredit!==newCredit&&(!bill||![prior.id,s.id].includes(bill.statementId)))return {error:'缺少可核实的信用账款版本，需财务核对。'};
    const credit=oldCredit===newCredit?0:round(newCredit-bill.amount);
    if(credit&&bill.amount!==oldCredit)return {error:'信用应付与前后版本均无法匹配。'};
    const refunds=d.refunds.filter(x=>String(x.differenceId||'').startsWith(s.id+':'));
    let returned=0;
    for(const f of refunds.filter(x=>x.status==='已完成')){
      const line=s.details[Number(f.differenceId.slice(s.id.length+1))];
      if(!line)return {error:'历史退款无法关联至原费用行。'};
      if(line.settlement==='现金')returned+=f.requestedAmount;
    }
    const changedCalls=new Set((s.details||[]).slice((prior.details||[]).length).map(l=>s.details[l.sourceIndex]?.callId).filter(Boolean));
    if(d.refunds.some(x=>!x.differenceId&&changedCalls.has(x.callId)&&(held(x.status)||x.status==='已完成')))return {error:'原消费另有退款，请人工核对重叠金额。'};
    const applied=d.reversals.filter(x=>x.statementId===s.id&&x.status==='已完成').reduce((sum,x)=>sum+(x.snapshot?.cashDelta||0),0);
    const cashDelta=round(oldCash-newCash-returned-applied);
    const breakdown=[['现金余额',oldCash,newCash,round(returned+applied),cashDelta],['信用应付',oldCredit,newCredit,round(newCredit-oldCredit-credit),credit]];
    const excess=bill?Math.max(0,round(bill.paid-newCredit-(bill.overpaymentReturned||0))):0;
    return {prior,bill,credit,cashDelta,newCredit,breakdown,excess};
  }
  function statementPlan(d,req,now){
    const s=d.statements.find(x=>x.id===req.statementId);
    if(!s||s.status==='已替换')return {error:'请选择当前已发布的更正版。'};
    if(d.reversals.some(x=>x.statementId===s.id&&x.id!==req.id&&held(x.status)))return {error:'此版本已有在途冲正。'};
    if(d.refunds.some(x=>String(x.differenceId||'').startsWith(s.id+':')&&held(x.status)))return {error:'此版本尚有在途差异退款。'};
    const diff=statementDifference(d,s);
    if(diff.error)return diff;
    const {prior,bill,credit,cashDelta,newCredit,breakdown,excess}=diff;
    const a=P.merchants(d).find(x=>x.merchantId===s.merchantId);
    if(!a)return {error:'找不到企业账户。'};
    if(!cashDelta&&!credit)return {error:'该版本差额已全部处理，无需提交。',breakdown,excess};
    if(cashDelta<0&&-cashDelta>round(a.cash-reserved(d,a.merchantId)))return {error:'可用现金不足，不能动用退款预留。',breakdown,excess};
    let after=d,used=a.used;
    if(credit){
      const next={...bill,amount:newCredit,statementId:s.id,overpaymentBalance:excess,accountVersion:(bill.accountVersion||1)+1};
      next.accountVersions=[...(bill.accountVersions||[]),{version:next.accountVersion,statementId:s.id,payableAmount:newCredit,effectiveAt:now,adjustmentId:req.id}];
      used=round(used+remaining(next)-remaining(bill));if(used<0)return {error:'信用占用与应付明细不一致。'};
      next.status=remaining(next)===0?'已结清':next.paid?'部分付款':'待付款';
      after={...d,receivables:d.receivables.map(x=>x===bill?next:x),creditBills:d.creditBills.map(x=>x.id===bill.id?{...x,amount:newCredit,relatedStatement:s.id,accountVersion:next.accountVersion,accountVersions:next.accountVersions}:x)};
    }
    const overdue=after.receivables.filter(x=>x.merchantId===a.merchantId&&x.dueAt<now).reduce((sum,x)=>sum+remaining(x),0);
    after={...after,...P.balances(after,[{...a,cash:round(a.cash+cashDelta),used,overdue:credit?overdue:a.overdue}])};
    return {after,ids:[a.merchantId],summary:`现金 ${signed(cashDelta)}；信用应付 ${signed(credit)}`,basis:[prior.id,s.id,bill?.paid,bill?.amount,breakdown],breakdown,cashDelta,excess};
  }

  function plan(d,req,now){
    const result=req.type==='statement_delta'?statementPlan(d,req,now):receiptPlan(d,req,now);
    if(result.error)return result;
    const values=(state,id)=>{const a=P.merchants(state).find(x=>x.merchantId===id);return [a.cash,round((a.unbilled||0)+state.receivables.filter(b=>b.merchantId===id).reduce((sum,b)=>sum+remaining(b),0)),a.used];};
    const impacts=result.ids.map(id=>({id,before:values(d,id),after:values(result.after,id)}));
    const {after,ids,...facts}=result;
    return {after,snapshot:{...facts,impacts}};
  }
  function examples(d){
    const period='2026-10',dueAt='2026-11-25 23:59:59',publishedAt='2026-11-02 10:00';
    for(const [code,label,amount,paid] of [['OWNER','归属纠错',1000,600],['LESS','少充',800,0],['MORE','多充',1200,1150],['MONTH','月单更正',0,0]]){
      const merchantId=`MCH-RV-${code}`,merchant=`${label}示例企业`,id=`RC-RV-${code}`,billId=`CB-RV-${code}`;
      if(d.accounts.some(a=>a.merchantId===merchantId))continue;
      const monthly=code==='MONTH';
      const account={...d.accounts[0],merchantId,merchant,legalName:merchant,id:`CR-RV-${code}`,cash:monthly?100:amount-paid,used:monthly?450:0,overdue:0,unbilled:0,unbilledPeriods:[],reserved:0,tempLimit:0,extension:null};
      d={...d,accounts:[...d.accounts,account]};
      const bill={id:billId,merchantId,merchant,period,amount:monthly?450:paid,paid,dueAt,publishedAt,status:monthly?'待付款':'已结清'};
      if(!monthly){
        const receipt={id,merchantId,merchant,payer:merchant,bankAmount:1000,amount,currency:'CNY',collectionAccount:'平台对公账户',bankRef:`BANK-${id}`,receivedAt:'2026-11-10 09:00',processedAt:'2026-11-10 09:05',status:'已入账',taskStatus:'完成',cashRetained:amount-paid,allocations:paid?[{receivableId:billId,label:`${period} 已出账欠款`,amount:paid}]:[]};
        d={...d,receipts:[receipt,...d.receipts],receivables:paid?[...d.receivables,bill]:d.receivables};continue;
      }
      const rootId='ST-RV-MONTH';
      const details=[['现金',300],['信用',500]].map(([settlement,n])=>({service:'文本生成',model:'文本模型',settlement,amount:n,version:'2026-10',unit:'次',input:'1',output:'1',price:String(n)}));
      const prior={id:`${rootId}-V1`,rootId,merchantId,merchant,legalName:merchant,period,dueAt,publishedAt,generatedAt:publishedAt,status:'已替换',version:1,prepaid:300,postpaid:500,amount:800,creditPayableAmount:500,creditReceivableId:billId,creditBillId:billId,details};
      const current={...prior,id:`${rootId}-V2`,replacesId:prior.id,version:2,status:'待确认',publishedAt:'2026-11-16 10:00',amount:710,adjustment:-90,prepaidAdjustment:-40,postpaidAdjustment:-50,creditPayableAmount:450,details:[...details,...details.map((l,i)=>({...l,sourceIndex:i,service:'费用调整',amount:i?-50:-40}))]};
      Object.assign(bill,{billingRootId:rootId,statementId:current.id,accountVersion:2,accountVersions:[{version:1,statementId:prior.id,payableAmount:500,remaining:500},{version:2,statementId:current.id,payableAmount:450}]});
      d={...d,statements:[current,prior,...d.statements],receivables:[...d.receivables,bill],creditBills:[...d.creditBills,{...bill,type:'自然月账款',status:'已发布',relatedStatement:current.id,receivableId:billId}]};
    }
    return d;
  }
  root.ReversalPolicy={plan,statementDifference,types,owner,pending,held,examples};
})(window);
