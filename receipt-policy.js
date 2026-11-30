(function(root){
  const round=n=>Math.round((Number(n)+Number.EPSILON)*100)/100;
  const status=r=>r.status==='已完成'?'已入账':r.status;
  const task=r=>r.taskStatus||(r.status==='已完成'?'完成':r.status==='已冲正'?'已冲正':'—');
  const done=r=>status(r)==='已入账'&&task(r)==='完成';
  const taskKey=(receiptId,reversalId)=>JSON.stringify(reversalId?[receiptId,'reallocation',reversalId]:[receiptId,'initial']);
  const merchants=d=>[...d.accounts,...(d.prospects||[]).map(p=>({merchantId:p.merchantId,merchant:p.name,cash:Number(p.cashBalance||0),unbilled:0,used:0}))];
  function balances(d,rows){const map=new Map(rows.map(a=>[a.merchantId,a]));return {accounts:d.accounts.map(a=>map.get(a.merchantId)||a),prospects:(d.prospects||[]).map(p=>({...p,cashBalance:map.get(p.merchantId)?.cash??p.cashBalance??0}))};}
  function allocate(d,id,now){
    const r=d.receipts.find(x=>x.id===id);if(!r||status(r)!=='已入账'||task(r)!=='处理中')return d;
    const a=merchants(d).find(x=>x.merchantId===r.merchantId);
    const change=patch=>d.receipts.map(x=>x.id===id?{...x,...patch}:x);
    const businessKey=taskKey(id),prior=(d.allocations||[]).find(x=>x.receiptId===id&&(x.businessKey===businessKey||(!x.businessKey&&x.id===`AL-${id}`)));
    if(prior){if(prior.status==='已冲正')return {...d,receipts:change({taskStatus:'异常',taskError:'首次分配已撤销，不能重跑原任务'})};return {...d,receipts:change({taskStatus:'完成',taskId:prior.id,processedAt:prior.time,allocations:prior.allocations,cashRetained:prior.cashRetained,taskError:''})};}
    if(!a)return {...d,receipts:change({taskStatus:'异常',taskError:'资金主体不存在；未更新余额'})};
    let left=r.amount;const lines=[],bills=d.receivables.map(x=>({...x}));
    const apply=(label,owed,link={})=>{const amount=round(Math.min(left,Math.max(0,owed)));if(amount>0){left=round(left-amount);lines.push({label,amount,time:now,...link});}return amount;};
    const owedBy=b=>round(b.amount-b.paid+(b.overpaymentReturned||0)-(b.refundCreditUnpaid||0));
    for(const b of bills.filter(x=>x.merchantId===r.merchantId).sort((a,b)=>a.dueAt.localeCompare(b.dueAt)||a.period.localeCompare(b.period))){const owed=owedBy(b);const n=apply(`${b.period} 已出账欠款`,owed,{receivableId:b.id});if(n){b.paid=round(b.paid+n);b.status=n===owed?'已结清':'部分付款';}}
    const unbilledPeriods=(a.unbilledPeriods||[]).map(item=>({...item}));
    const unbilledBalance=round(Math.max(0,Number(a.unbilled||0)));
    const taggedBalance=round(Math.min(unbilledBalance,unbilledPeriods.reduce((sum,item)=>sum+Number(item.amount||0),0)));
    const legacyUnbilled=round(unbilledBalance-taggedBalance);
    let taggedRemaining=taggedBalance;
    let unbilledApplied=0;
    for(const debt of unbilledPeriods.sort((x,y)=>String(x.period||'').localeCompare(String(y.period||'')))){
      const owed=Math.min(Number(debt.amount||0),taggedRemaining);
      const amount=apply('已计费未出账欠款',owed,{period:debt.period||'',billingRootId:debt.billingRootId||''});
      debt.amount=round(Math.max(0,Number(debt.amount||0)-amount));
      taggedRemaining=round(taggedRemaining-amount);
      unbilledApplied=round(unbilledApplied+amount);
    }
    if(legacyUnbilled>0)unbilledApplied=round(unbilledApplied+apply('已计费未出账欠款（账期待补齐）',legacyUnbilled,{period:'',billingRootId:''}));
    const applied=round(r.amount-left);
    const account={...a,cash:round(a.cash+left),used:round(Math.max(0,a.used-applied)),unbilled:round(Math.max(0,Number(a.unbilled||0)-unbilledApplied)),unbilledPeriods:unbilledPeriods.filter(item=>Number(item.amount||0)>0),overdue:round(bills.filter(b=>b.merchantId===a.merchantId&&b.dueAt<now).reduce((s,b)=>s+Math.max(0,owedBy(b)),0))};
    return {...d,...balances(d,[account]),receivables:bills,receipts:change({taskStatus:'完成',processedAt:now,allocations:lines,cashRetained:left,taskError:''}),allocations:[{id:r.taskId,businessKey,receiptId:id,time:now,merchantId:a.merchantId,amount:r.amount,applied,cashRetained:left,allocations:lines},...(d.allocations||[])]};
  }
  const key=r=>[r.collectionAccount,r.currency,r.bankRef].map(v=>String(v||'').trim().toUpperCase()).join('|');
  const norm=v=>String(v??'').trim().toUpperCase();
  const sameBank=(a,b)=>norm(a.bankRef)&&norm(a.bankRef)===norm(b.bankRef)&&norm(a.currency)===norm(b.currency)&&(!norm(a.collectionAccount)||!norm(b.collectionAccount)||norm(a.collectionAccount)===norm(b.collectionAccount));
  root.ReceiptPolicy={status,task,done,merchants,balances,allocate,key,sameBank,taskKey};
})(typeof window==='undefined'?globalThis:window);
