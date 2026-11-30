const refundRound = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const afterCalendarDaysAtEnd = (stamp, days) => {
  const [year, month, day] = String(stamp || "").slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.toISOString().slice(0, 10)} 23:59:59`;
};
const receivableRemaining = (r) => Math.max(0, Number(r.amount || 0) - Number(r.paid || 0) + Number(r.overpaymentReturned || 0) - Number(r.refundCreditUnpaid || 0));
const receivableStatus = (r) => receivableRemaining(r) <= 0.005 ? "已结清" : Number(r.paid || 0) > 0 || Number(r.refundCreditUnpaid || 0) > 0 ? "部分付款" : "待付款";

function correctionRefundRows(data) {
  return data.statements.filter(s=>s.replacesId && s.publishedAt).flatMap(s=>{
    const prior=data.statements.find(p=>p.id===s.replacesId);
    if(!prior)return [];
    const changes=s.details.slice(prior.details.length).filter(line=>line.amount<0);
    const ledger=data.receivables.find(r=>r.id===s.creditReceivableId);
    const creditLines=changes.filter(line=>line.settlement==='信用');
    return changes.map(line=>{
      const original=s.details[line.sourceIndex];
      const call=data.calls.find(c=>c.callId===original?.callId && c.merchantId===s.merchantId && c.status==='已结算');
      const cash=line.settlement==='现金', reduction=refundRound(-line.amount);
      const version=ledger?.accountVersions?.find(v=>v.statementId===s.id);
      const before=ledger?.accountVersions?.find(v=>v.version===version?.version-1);
      const verified=Boolean(call && (cash ? call.cashPaid===original.amount : call.receivableId===ledger?.id && before && creditLines.length===1));
      const reducedDebt=cash?0:Math.min(reduction,Number(before?.remaining||0));
      const key=`${s.id}:${line.sourceIndex}`;
      const limit=cash?reduction:Math.min(reduction-reducedDebt,Math.max(0,Number(before?.paid||0)-Number(version?.payableAmount||0)));
      const records=data.refunds.filter(r=>r.differenceId===key);
      const committed=records.filter(r=>['待授权审批','已完成','异常处理中'].includes(r.status)).reduce((sum,r)=>sum+r.requestedAmount,0);
      const previousOrdinary=call && data.refunds.some(r=>r.callId===call.callId && !r.differenceId && ['已完成','待授权审批','异常处理中'].includes(r.status));
      const available=verified && !previousOrdinary && s.status!=='已替换'?Math.max(0,Math.min(limit-committed,cash?Infinity:Number(ledger.overpaymentBalance||0))):0;
      return {key,statement:s,call,cash,reduction,reducedDebt,available:refundRound(available),verified:verified&&!previousOrdinary,records};
    });
  });
}
function refundAvailable(data, call) {
  const current = typeof call === "string" ? data.calls.find(x => x.callId === call) : call;
  if (!current || current.status!=='已结算') return 0;
  // Corrected consumption is reconciled through the difference row, not the ordinary proportional split.
  if(correctionRefundRows(data).some(row=>row.call?.callId===current.callId)) return 0;
  const reservedOrDone = (data.refunds || []).filter(r => r.callId === current.callId && ["待授权审批", "异常处理中"].includes(r.status)).reduce((s, r) => s + Number(r.requestedAmount || 0), 0);
  return Math.max(0, Number(current.amount || 0) - Number(current.refundedTotal || 0) - reservedOrDone);
}

function buildRefundPlan(data, refund, now) {
  const call = data.calls.find(x => x.callId === refund.callId);
  const refundAmount = Number(refund.requestedAmount || 0);
  if (!call) return { error: "找不到原调用记录。" };
  if(call.status!=='已结算'||!Number.isFinite(refundAmount))return {error:'原消费未最终结算或金额无效。'};
  const difference=refund.differenceId && correctionRefundRows({...data,refunds:data.refunds.filter(r=>r.id!==refund.id)}).find(row=>row.key===refund.differenceId && row.call?.callId===call.callId);
  if(refund.differenceId && (!difference||refundAmount>difference.available))return {error:'更正版、待退金额或原消费关联已变化，请重新核对。'};
  if(!refund.differenceId && correctionRefundRows(data).some(row=>row.call?.callId===call.callId))return {error:'此消费已有关联账单更正，请按差异记录核对。'};
  const otherReserved = (data.refunds || []).filter(x => x.callId === call.callId && x.id !== refund.id && ["待授权审批", "异常处理中"].includes(x.status)).reduce((s, x) => s + Number(x.requestedAmount || 0), 0);
  const remainingTotal = Number(call.amount || 0) - Number(call.refundedTotal || 0) - otherReserved;
  if (refundAmount <= 0 || refundAmount > remainingTotal + 0.005) return { error: "剩余可退金额已变化，不能重复或超额退款。" };

  const leftCash = Math.max(0, Number(call.cashPaid || 0) - Number(call.cashRefunded || 0));
  const leftCredit = Math.max(0, Number(call.creditPaid || 0) - Number(call.creditRefunded || 0));
  const remainingPay = leftCash + leftCredit;
  if (refundAmount > remainingPay + 0.005) return { error: "退款金额超过原调用剩余可退支付构成。" };
  const cashRefund = difference ? (difference.cash?refundAmount:0) : refundAmount >= remainingPay - 0.005 ? leftCash : refundRound(refundAmount * leftCash / Math.max(remainingPay, 0.01));
  if(cashRefund>leftCash)return {error:'超过原现金支付可退余额。'};
  const creditRefund = refundRound(refundAmount - cashRefund);
  const leftUnpaidCredit = Math.max(0, Number(call.creditUnpaid || 0) - Number(call.unpaidCreditRefunded || 0));
  const leftRepaidCredit = Math.max(0, Number(call.creditRepaid || 0) - Number(call.repaidCreditRefunded || 0));
  const creditRefundable = leftUnpaidCredit + leftRepaidCredit;
  if (creditRefund > creditRefundable + 0.005) return { error: "原信用支付的已偿 / 未偿可退款构成不足，请财务核对原抵欠流水。" };
  let unpaidCreditRefund = creditRefund >= creditRefundable - 0.005 ? leftUnpaidCredit : refundRound(creditRefund * leftUnpaidCredit / Math.max(creditRefundable, 0.01));
  let repaidCreditRefund = refundRound(creditRefund - unpaidCreditRefund);
  if(difference){unpaidCreditRefund=0;repaidCreditRefund=creditRefund;if(repaidCreditRefund>leftRepaidCredit)return {error:'已偿信用不足，请核对原还款分配。'};}
  if (repaidCreditRefund > leftRepaidCredit) {
    unpaidCreditRefund = refundRound(unpaidCreditRefund + repaidCreditRefund - leftRepaidCredit);
    repaidCreditRefund = leftRepaidCredit;
  }
  if (unpaidCreditRefund > leftUnpaidCredit + 0.005) return { error: "信用未偿部分退款超过该调用剩余欠款。" };

  let receivables = data.receivables.map(r => ({ ...r }));
  const source = receivables.find(r => r.id === call.receivableId);
  if(difference && !difference.cash){source.overpaymentReturned=refundRound((source.overpaymentReturned||0)+refundAmount);source.overpaymentBalance=refundRound(source.overpaymentBalance-refundAmount);}
  if(source && unpaidCreditRefund>receivableRemaining(source))return {error:'当前欠款不足以按原拆分减欠，请核对已偿金额。'};
  if (unpaidCreditRefund > 0 && !source) return { error: "找不到原信用账款关联；退款进入异常核对，未改动余额。" };
  if (source) source.refundCreditUnpaid = refundRound(Number(source.refundCreditUnpaid || 0) + unpaidCreditRefund);

  const cashReturned = refundRound(cashRefund + repaidCreditRefund);
  let cashToAllocate = cashReturned;
  const allocations = [];
  const candidates = receivables.filter(r => r.merchantId === call.merchantId && receivableRemaining(r) > 0).sort((a, b) => {
    const aOver = a.dueAt < now ? 0 : 1;
    const bOver = b.dueAt < now ? 0 : 1;
    return aOver - bOver || String(a.dueAt).localeCompare(String(b.dueAt)) || String(a.period).localeCompare(String(b.period));
  });
  candidates.forEach(candidate => {
    if (cashToAllocate <= 0.005) return;
    const r = receivables.find(x => x.id === candidate.id);
    const applied = Math.min(cashToAllocate, receivableRemaining(r));
    if (applied > 0) {
      r.paid = refundRound(Number(r.paid || 0) + applied);
      r.status = receivableStatus(r);
      cashToAllocate = refundRound(cashToAllocate - applied);
      allocations.push({ label: `${r.period} 已出账欠款`, receivableId: r.id, amount: applied });
    }
  });

  let accounts = data.accounts.map(a => ({ ...a }));
  const account = accounts.find(a => a.merchantId === call.merchantId);
  if (!account) return { error: "找不到原商户资金账户；退款未执行。" };
  let unbilledApplied = 0;
  if (cashToAllocate > 0.005 && Number(account.unbilled || 0) > 0) {
    unbilledApplied = Math.min(cashToAllocate, Number(account.unbilled || 0));
    account.unbilled = refundRound(Number(account.unbilled || 0) - unbilledApplied);
    cashToAllocate = refundRound(cashToAllocate - unbilledApplied);
    allocations.push({ label: "已计费未出账欠款", amount: unbilledApplied });
  }
  const billedApplied = allocations.filter(x => x.receivableId).reduce((s, x) => s + x.amount, 0);
  account.used = Math.max(0, refundRound(Number(account.used || 0) - unpaidCreditRefund - billedApplied - unbilledApplied));
  account.cash = refundRound(Number(account.cash || 0) + cashToAllocate);
  account.overdue = receivables.filter(r => r.merchantId === call.merchantId && r.dueAt < now).reduce((s, r) => s + receivableRemaining(r), 0);

  const calls = data.calls.map(c => c.callId === call.callId ? {
    ...c,
    refundedTotal: refundRound(Number(c.refundedTotal || 0) + refundAmount),
    cashRefunded: refundRound(Number(c.cashRefunded || 0) + cashRefund),
    creditRefunded: refundRound(Number(c.creditRefunded || 0) + creditRefund),
    unpaidCreditRefunded: refundRound(Number(c.unpaidCreditRefunded || 0) + unpaidCreditRefund),
    repaidCreditRefunded: refundRound(Number(c.repaidCreditRefunded || 0) + repaidCreditRefund)
  } : c);
  const refunds = data.refunds.map(r => r.id === refund.id ? {
    ...r, status: "已完成", completedAt: now, cashRefund, creditRefund, unpaidCreditRefund, repaidCreditRefund,
    cashReturned, autoOffsets: allocations, cashRetained: cashToAllocate
  } : r);
  return { calls, receivables, accounts, refunds, plan: { cashRefund, creditRefund, unpaidCreditRefund, repaidCreditRefund, cashReturned, autoOffsets: allocations, cashRetained: cashToAllocate } };
}

function buildReversalPlan(data, reversal, now) {
  const original=data;data={...data,accounts:ReceiptPolicy.merchants(data)};
  const receipt = data.receipts.find(r => r.id === reversal.receiptId);
  const businessKey=ReceiptPolicy.taskKey(reversal.receiptId,reversal.id);
  if(receipt?.reversalHistory?.some(x=>x.reversalId===reversal.id)||(data.allocations||[]).some(x=>x.businessKey===businessKey))return {replayed:true,receipt};
  if (!receipt || !ReceiptPolicy.done(receipt) || receipt.pendingReversalId !== reversal.id) return { error: "到账已变化、已被冲正或不再处于锁定状态。" };
  const sourceMerchantId = receipt.currentMerchantId || receipt.merchantId;
  const sourceAccount = data.accounts.find(a => a.merchantId === sourceMerchantId);
  if (!sourceAccount) return { error: "找不到原商户资金账户；冲正未执行。" };
  const activeAllocations = receipt.activeAllocations || receipt.allocations || [];
  const activeCash = Number(receipt.currentCashRetained ?? receipt.cashRetained ?? 0);
  const targetMerchantId = reversal.type === "distribution_error" ? reversal.targetMerchantId : "";
  const targetExists = targetMerchantId ? data.accounts.some(a => a.merchantId === targetMerchantId) : false;
  if (reversal.type === "distribution_error" && (!targetExists || targetMerchantId === sourceMerchantId)) return { error: "正确商户无效或与当前归属相同。" };
  if (activeCash > Number(sourceAccount.cash || 0) + 0.005) return { error: "原到账留存现金已被使用，无法安全撤销；请转异常人工核对。" };

  let receivables = data.receivables.map(r => ({ ...r }));
  let accounts = data.accounts.map(a => ({ ...a }));
  const source = accounts.find(a => a.merchantId === sourceMerchantId);
  const targetAccount = targetMerchantId ? accounts.find(a => a.merchantId === targetMerchantId) : null;
  let restoredBilled = 0;
  let restoredUnbilled = 0;
  for (const allocation of activeAllocations) {
    const amount = Number(allocation.amount || 0);
    if (allocation.receivableId) {
      const r = receivables.find(x => x.id === allocation.receivableId);
      if(r?.overpaymentReturned>0)return {error:`账款 ${r.id} 已执行多付款返还，请先核对后续退款流水。`};
      if (!r || Number(r.paid || 0) + 0.005 < amount) return { error: `关联账款 ${allocation.receivableId || "—"} 后续流水已变化；冲正被阻断并转异常核对。` };
      r.paid = refundRound(Number(r.paid || 0) - amount);
      r.status = receivableStatus(r);
      restoredBilled += amount;
    } else if (String(allocation.label || "").includes("已计费未出账")) {
      if(!allocation.period||data.receivables.some(b=>b.merchantId===sourceMerchantId&&b.period===allocation.period&&b.publishedAt>=(allocation.time||receipt.receivedAt)))return {error:'未出账分配缺少可核实归属或已出账；请人工核对承接账款。'};
      source.unbilled = refundRound(Number(source.unbilled || 0) + amount);
      restoredUnbilled += amount;
    } else if (amount > 0) {
      return { error: "原抵欠分配缺少账款关联，无法自动冲正。" };
    }
  }
  source.used = refundRound(Number(source.used || 0) + restoredBilled + restoredUnbilled);
  source.cash = refundRound(Number(source.cash || 0) - activeCash);
  let targetAllocations = [];
  let targetCash = 0;
  if (reversal.type === "distribution_error") {
    let remaining = Number(receipt.amount || 0);
    const targetReceivables = receivables.filter(r => r.merchantId === targetMerchantId && receivableRemaining(r) > 0).slice().sort((a, b) => {
      const aOver = a.dueAt < now ? 0 : 1;
      const bOver = b.dueAt < now ? 0 : 1;
      return aOver - bOver || String(a.dueAt).localeCompare(String(b.dueAt)) || String(a.period).localeCompare(String(b.period));
    });
    targetReceivables.forEach(candidate => {
      if (remaining <= 0.005) return;
      const r = receivables.find(x => x.id === candidate.id);
      const applied = Math.min(remaining, receivableRemaining(r));
      if (applied > 0) {
        r.paid = refundRound(Number(r.paid || 0) + applied);
        r.status = receivableStatus(r);
        remaining = refundRound(remaining - applied);
        targetAllocations.push({ label: `${r.period} 已出账欠款`, receivableId: r.id, amount: applied });
      }
    });
    let targetUnbilledApplied = 0;
    if (remaining > 0.005 && Number(targetAccount.unbilled || 0) > 0) {
      targetUnbilledApplied = Math.min(remaining, Number(targetAccount.unbilled || 0));
      targetAccount.unbilled = refundRound(Number(targetAccount.unbilled || 0) - targetUnbilledApplied);
      remaining = refundRound(remaining - targetUnbilledApplied);
      targetAllocations.push({ label: "已计费未出账欠款", amount: targetUnbilledApplied,period:now.slice(0,7),time:now });
    }
    const targetBilled = targetAllocations.filter(x => x.receivableId).reduce((s, x) => s + x.amount, 0);
    targetAccount.used = Math.max(0, refundRound(Number(targetAccount.used || 0) - targetBilled - targetUnbilledApplied));
    targetAccount.cash = refundRound(Number(targetAccount.cash || 0) + remaining);
    targetCash = remaining;
  }
  accounts.forEach(a => { a.overdue = receivables.filter(r => r.merchantId === a.merchantId && r.dueAt < now).reduce((s, r) => s + receivableRemaining(r), 0); });
  const nextReceipt = {
    ...receipt,
    status: reversal.type === "receipt_error" ? "已冲正" : "已入账",taskStatus:reversal.type==='receipt_error'?'已冲正':'完成',taskId:reversal.type==='distribution_error'?`AL-${reversal.id}`:receipt.taskId,processedAt:now,
    currentMerchantId: reversal.type === "distribution_error" ? targetMerchantId : "",
    activeAllocations: targetAllocations,
    currentCashRetained: targetCash,
    pendingReversalId: "",
    lockedForReversal: false,
    reversalHistory: [{ reversalId: reversal.id, type: reversal.type, reversedAt: now, sourceMerchantId, targetMerchantId, amount: receipt.amount, activeAllocations: targetAllocations, cashRetained: targetCash }, ...(receipt.reversalHistory || [])]
  };
  const previousId=receipt.taskId||`AL-${receipt.id}`;
  const tasks=[...(original.allocations||[])];const old=tasks.findIndex(x=>x.id===previousId||(x.receiptId===receipt.id&&!x.status));const archived={...(tasks[old]||{}),id:tasks[old]?.id||previousId,receiptId:receipt.id,merchantId:sourceMerchantId,status:'已冲正',allocations:activeAllocations,cashRetained:activeCash,reversalId:reversal.id};if(old<0)tasks.push(archived);else tasks[old]=archived;
  if(targetMerchantId)tasks.unshift({id:nextReceipt.taskId,businessKey,sourceReversalId:reversal.id,receiptId:receipt.id,merchantId:targetMerchantId,status:'完成',time:now,allocations:targetAllocations,cashRetained:targetCash});
  return { ...ReceiptPolicy.balances(original,accounts),allocations:tasks, receivables, receipt: nextReceipt, sourceMerchantId, targetMerchantId, targetAllocations, targetCash };
}

function decideRefundWorkflow(ctx) {
  const { id, approved, note, data, can, commit, toast, simTime, money } = ctx;
  const refund = data.refunds.find(r => r.id === id);
  if (!refund || refund.status !== "待授权审批" || !can("refund-approve")) { toast("仅独立授权审批角色可处理待批退款。", "warn"); return; }
  if (!approved) {
    commit(`退款 ${id}`, `授权审批未通过｜${note}`, p => ({ ...p, refunds: p.refunds.map(r => r.id === id ? { ...r, status: "未通过", approvedBy: "林知远", approvedAt: simTime, approvalNote: note } : r) }));
    toast("退款申请已驳回；原调用及资金余额未改变。", "good"); return;
  }
  const plan = buildRefundPlan(data, refund, simTime);
  if (plan.error) {
    commit(`退款 ${id}`, `执行异常｜${plan.error}`, p => ({ ...p, refunds: p.refunds.map(r => r.id === id ? { ...r, status: "异常处理中", approvedBy: "林知远", approvedAt: simTime, approvalNote: note, error: plan.error } : r), exceptions: [{ id: ctx.makeId("EX-2026"), type: "消费退款异常", merchant: refund.merchant, merchantId: refund.merchantId, businessId: id, ownerRole: "finance", owner: "沈清禾", status: "待处理", severity: "高", openedAt: simTime, dueAt: afterCalendarDaysAtEnd(simTime, 1), summary: plan.error, resolution: "" }, ...p.exceptions] }));
    toast("退款未执行，已进入异常处理；账户余额保持不变。", "warn"); return;
  }
  commit(`退款 ${id}`, `授权通过并完成｜现金退回 ${money(plan.plan.cashRefund)}；信用退回 ${money(plan.plan.creditRefund)}；未偿信用减欠 ${money(plan.plan.unpaidCreditRefund)}；已偿信用退现金 ${money(plan.plan.repaidCreditRefund)}。${note}`, p => ({ ...p, calls: plan.calls, receivables: plan.receivables, accounts: plan.accounts, refunds: plan.refunds.map(r => r.id === id ? { ...r, approvedBy: "林知远", approvedAt: simTime, approvalNote: note } : r) }));
  toast("退款已执行；现金退款部分已自动抵欠并更新信用占用。", "good");
}

function decideReversalWorkflow(ctx) {
  const { id, approved, note, data, can, commit, toast, simTime, money } = ctx;
  const reversal = data.reversals.find(r => r.id === id);
  if (!reversal || reversal.status !== "待授权审批" || !can("reversal-approve")) { toast("仅独立授权审批角色可处理待批冲正。", "warn"); return; }
  if (!approved) {
    commit(`冲正 ${id}`, `授权审批未通过｜${note}`, p => ({ ...p, reversals: p.reversals.map(r => r.id === id ? { ...r, status: "未通过", approvedBy: "林知远", approvedAt: simTime, approvalNote: note } : r), receipts: p.receipts.map(r => r.id === reversal.receiptId ? { ...r, pendingReversalId: "", lockedForReversal: false } : r) }));
    toast("冲正申请已驳回；原入账与抵欠维持不变，相关锁定已解除。", "good"); return;
  }
  const plan = buildReversalPlan(data, reversal, simTime);
  if(plan.replayed){toast('该冲正已执行，请查看原处理结果。','good');return;}
  if (plan.error) {
    commit(`冲正 ${id}`, `执行异常｜${plan.error}`, p => ({ ...p, reversals: p.reversals.map(r => r.id === id ? { ...r, status: "异常处理中", approvedBy: "林知远", approvedAt: simTime, approvalNote: note, error: plan.error } : r), exceptions: [{ id: ctx.makeId("EX-2026"), type: "资金冲正异常", merchant: ctx.requestMerchantName(reversal.sourceMerchantId), merchantId: reversal.sourceMerchantId, businessId: id, ownerRole: "finance", owner: "沈清禾", status: "待处理", severity: "高", openedAt: simTime, dueAt: afterCalendarDaysAtEnd(simTime, 1), summary: plan.error, resolution: "" }, ...p.exceptions] }));
    toast("冲正执行被安全阻断，原流水未改动并转异常处理。", "warn"); return;
  }
  commit(`冲正 ${id}`, `授权通过并完成｜到账 ${reversal.receiptId}；${reversal.type === "distribution_error" ? `真实资金重新归属 ${reversal.targetMerchantId}` : "到账记录及相关资金影响已撤销"}。${note}`, p => ({ ...p, accounts: plan.accounts, prospects:plan.prospects, allocations:plan.allocations, receivables: plan.receivables, receipts: p.receipts.map(r => r.id === reversal.receiptId ? plan.receipt : r), reversals: p.reversals.map(r => r.id === id ? { ...r, status: "已完成", approvedBy: "林知远", approvedAt: simTime, completedAt: simTime, approvalNote: note, sourceMerchantId: plan.sourceMerchantId, targetMerchantId: plan.targetMerchantId, correctedAllocations: plan.targetAllocations, cashRetained: plan.targetCash } : r) }));
  toast(reversal.type === "distribution_error" ? "冲正完成：保留真实到账并按正确商户自动重新分配。" : "冲正完成：原入账及抵欠影响已按反向流水撤销。", "good");
}

function CorrectionRefunds({data,statementId,can,onOpenModal}) {
  const {Button,money}=window;
  const rows=correctionRefundRows(data).filter(r=>!statementId || r.statement.id===statementId);
  if(!rows.length)return null;
  return <><div className="table-caption">已发布更正版 · 差异退款</div><div className="table-wrap"><table><thead><tr>{['更正版 / 原消费','费用调减','更正已减欠','尚可申请返现','退款记录','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.key}><td>{r.statement.id}<span className="table-sub">{r.statement.merchant} · {r.call?.callId||'原消费待核对'}</span></td><td>{money(r.reduction)}</td><td>{r.verified?money(r.reducedDebt):'待核对'}</td><td>{r.verified?money(r.available):'待核对'}</td><td>{r.records.map(x=><div key={x.id}>{x.id} · {x.status} · {money(x.requestedAmount)}</div>)}</td><td>{r.available>0?<Button size="btn-sm" disabled={!can('refund')} onClick={()=>onOpenModal({kind:'refund-request',differenceId:r.key,item:r.call,remaining:r.available})}>申请差异退款</Button>:r.verified?'无需发起':'需核实原消费与分配'}</td></tr>)}</tbody></table></div></>;
}
function AdjustmentsPage({ data, can, onOpenModal, exportCsv, money, shortMoney }) {
  const { Icon, Button, Badge, Metric, Panel, Empty } = window;
  const [tab, setTab] = React.useState("refund");
  const [query, setQuery] = React.useState("");
  const pendingRefunds = data.refunds.filter(r => r.status === "待授权审批").length;
  const completedRefunds = data.refunds.filter(r => r.status === "已完成").length;
  const pendingReversals = data.reversals.filter(r => r.status === "待授权审批").length;
  const calls = data.calls.filter(c => !query || `${c.callId} ${c.merchant} ${c.merchantId} ${c.model}`.toLowerCase().includes(query.toLowerCase()));
  const receipts = data.receipts.filter(r => ReceiptPolicy.done(r) || r.status === "已冲正").filter(r => !query || `${r.id} ${r.bankRef} ${r.merchant} ${r.merchantId}`.toLowerCase().includes(query.toLowerCase()));
  const refunds = data.refunds.filter(r => !query || `${r.id} ${r.callId} ${r.merchant} ${r.status}`.toLowerCase().includes(query.toLowerCase()));
  const reversals = data.reversals.filter(r => !query || `${r.id} ${r.receiptId} ${r.sourceMerchantId} ${r.targetMerchantId} ${r.status}`.toLowerCase().includes(query.toLowerCase()));
  return <>
    <div className="page-head"><div><div className="page-eyebrow">CASH / REFUND & REVERSAL</div><h1 className="page-title">退款与冲正</h1><p className="page-description">退款关联原调用和现金/信用支付构成；错误入账或抵欠通过受控冲正追加反向记录。</p></div><div className="head-actions"><Button onClick={()=>exportCsv(tab==="refund"?"refund-ledger.csv":"reversal-ledger.csv", tab==="refund"?[["退款编号","原调用","企业","申请金额","状态","申请人","申请时间"],...refunds.map(r=>[r.id,r.callId,r.merchant,r.requestedAmount,r.status,r.requester,r.requestedAt])]:[["冲正编号","到账编号","类型","原商户","更正商户","金额","状态","申请人"],...reversals.map(r=>[r.id,r.receiptId,r.type,r.sourceMerchantId,r.targetMerchantId,r.amount,r.status,r.requester])])} icon="download">导出记录</Button></div></div>
    <div className="grid grid-4" style={{marginBottom:14}}><Metric label="可申请退款调用" value={`${data.calls.filter(c=>refundAvailable(data,c)>0).length}`} foot="剩余可退 = 原费用 − 已完成及待审批退款" icon="receipt"/><Metric label="待授权退款" value={`${pendingRefunds}`} foot="待批期间占用可退额度，不改动资金" icon="approval" tone={pendingRefunds?"attention":""}/><Metric label="已完成退款" value={`${completedRefunds}`} foot="记录现金退款、信用冲减及抵欠" icon="check" tone="positive"/><Metric label="待授权冲正" value={`${pendingReversals}`} foot="相关到账标记锁定，审批前不变更余额" icon="alert" tone={pendingReversals?"attention":""}/></div>
    <Panel title="退款与冲正处理台" subtitle="退款、原到账、抵欠及后续抵欠流水均关联；驳回不会改动原账本。" icon="receipt" flush>
      <div className="tabs"><button className={`tab ${tab==="refund"?"active":""}`} onClick={()=>setTab("refund")}>消费退款 <span className="tab-count">{data.refunds.length}</span></button><button className={`tab ${tab==="reversal"?"active":""}`} onClick={()=>setTab("reversal")}>资金冲正 <span className="tab-count">{data.reversals.length}</span></button></div>
      <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder={tab==="refund"?"查询调用 ID / 企业 / 退款编号":"查询银行流水 / 到账编号 / 企业"} onChange={e=>setQuery(e.target.value)}/></div></div><div className="toolbar-right"><Badge tone="warn">提交人 ≠ 授权审批人</Badge></div></div>
       {tab==="refund" ? <>
        <CorrectionRefunds {...{data,can,onOpenModal}}/>
        <div className="panel-body"><div className="notice-card"><Icon name="info" size={14}/><span>候选来源：已结算调用账本 + 原现金/信用支付拆分 + 关联抵欠流水 + 已退/待批退款记录；不从月度对账单或企业余额反推。剩余可退 = 原调用实付 − 已完成退款 − 待审批/处理中预留。</span></div><div className="notice-card" style={{marginTop:8}}><Icon name="info" size={14}/><span>退款沿用原调用支付拆分。信用未偿部分减欠并释放占用；信用已偿部分和原现金部分退回现金，退款现金继续按逾期 → 已出账 → 未出账规则自动抵欠。演示样例为虚构数据；部分退款比例拆分需财务验收确认。</span></div></div>
        <div className="table-caption">可退款消费（演示数据）</div>
        <div className="table-wrap"><table><thead><tr><th>原调用 / 企业</th><th>模型 / 完成时间</th><th>原消费金额</th><th>原现金支付</th><th>原信用支付</th><th>信用已还 / 未还</th><th>剩余可退</th><th>操作</th></tr></thead><tbody>{calls.map(c=>{const remaining=refundAvailable(data,c);return <tr key={c.callId}><td><span className="merchant-name mono">{c.callId}</span><span className="table-sub">{c.merchant} · {c.merchantId}</span></td><td>{c.model}<span className="table-sub">{c.completedAt}</span></td><td className="amount strong">{money(c.amount)}</td><td className="amount">{money(c.cashPaid)}</td><td className="amount">{money(c.creditPaid)}</td><td>{money(c.creditRepaid)} / {money(c.creditUnpaid)}<span className="table-sub">信用已还 / 未还</span></td><td className="amount strong">{money(remaining)}</td><td><Button size="btn-sm" kind="btn-primary" disabled={!can("refund")||remaining<=0} title={!can("refund")?"仅财务审核可发起退款":""} onClick={()=>onOpenModal({kind:"refund-request",item:c,remaining})}>申请退款</Button></td></tr>})}</tbody></table>{calls.length===0&&<Empty title="没有可退款的原调用"/>}</div>
        <div className="table-caption section-gap">退款申请与执行记录</div>
        <div className="table-wrap"><table><thead><tr>{['退款编号 / 原调用','企业','申请金额','执行结果','审批 / 执行状态','申请人 / 时间','授权操作'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{refunds.map(r=><tr key={r.id}>
          <td>{r.id}<span className="table-sub mono">{r.callId}<br/>{r.statementId}</span></td><td>{r.merchant}</td><td>{money(r.requestedAmount)}</td>
          <td>{r.status==='已完成'?<>本次减欠 {money(r.unpaidCreditRefund)} · 退现金 {money(r.cashReturned)}<span className="table-sub">后续抵欠 {money(r.cashReturned-r.cashRetained)} · 留存 {money(r.cashRetained)}</span></>:r.error||r.reason}</td>
          <td>{r.approvedBy && r.status!=='未通过'?'审批已通过':r.status}<span className="table-sub">{r.status==='已完成'?'执行完成':r.status==='异常处理中'?'执行异常':'未执行'}</span></td><td>{r.requester}<span className="table-sub">{r.requestedAt}</span></td>
          <td>{r.status==='待授权审批'?<div className="inline-actions"><Button size="btn-sm" kind="btn-primary" disabled={!can('refund-approve')} onClick={()=>onOpenModal({kind:'approve-refund',item:r})}>批准并执行</Button><Button size="btn-sm" disabled={!can('refund-approve')} onClick={()=>onOpenModal({kind:'reject-refund',item:r})}>驳回</Button></div>:<>{r.approvedBy}<span className="table-sub">{r.approvalNote} {r.approvedAt}</span></>}</td>
        </tr>)}</tbody></table>{!refunds.length&&<Empty title="暂无退款申请"/>}</div>
      </> : <>
        <div className="panel-body"><div className="notice-card"><Icon name="info" size={14}/><span>仅分配错误：保留真实到账，按正确商户重新执行自动抵欠；到账记录本身错误：撤销原现金及抵欠影响。申请待审批期间锁定相关记录，审批前不改变正式余额；失败时原子回滚并转异常处理。</span></div></div>
        <div className="table-caption">已完成到账 / 可发起受控冲正</div>
        <div className="table-wrap"><table><thead><tr><th>到账编号 / 银行流水</th><th>付款方</th><th>当前商户归属</th><th>实到金额</th><th>当前分配</th><th>状态</th><th>操作</th></tr></thead><tbody>{receipts.map(r=>{const currentMerchant=r.currentMerchantId?ReceiptPolicy.merchants(data).find(a=>a.merchantId===r.currentMerchantId)?.merchant:r.merchant;const allocation=r.activeAllocations||r.allocations||[];return <tr key={r.id}><td><span className="merchant-name">{r.id}</span><span className="table-sub mono">{r.bankRef}</span></td><td>{r.payer}</td><td>{currentMerchant}<span className="table-sub">{r.currentMerchantId||r.merchantId}</span></td><td className="amount strong">{money(r.amount)}</td><td>{allocation.map(a=>`${a.label} ${money(a.amount)}`).join("；")||`现金 ${money(r.currentCashRetained??r.cashRetained??0)}`}</td><td><Badge tone={r.pendingReversalId?"warn":r.status==="已冲正"?"neutral":"good"}>{r.pendingReversalId?"已入账 · 冲正处理中":ReceiptPolicy.status(r)}</Badge></td><td><Button size="btn-sm" disabled={!can("reversal")||!ReceiptPolicy.done(r)||!!r.pendingReversalId} onClick={()=>onOpenModal({kind:"reversal-request",item:r})}>发起冲正</Button></td></tr>})}</tbody></table>{receipts.length===0&&<Empty title="没有可冲正的到账记录"/>}</div>
        <div className="table-caption section-gap">冲正审批与执行结果</div>
        <div className="table-wrap"><table><thead><tr><th>冲正编号 / 到账</th><th>冲正类型</th><th>原归属 → 更正归属</th><th>受影响金额</th><th>申请原因</th><th>状态</th><th>授权操作</th></tr></thead><tbody>{reversals.map(r=><tr key={r.id}><td><span className="merchant-name">{r.id}</span><span className="table-sub">{r.receiptId}</span></td><td>{r.type==="distribution_error"?"仅分配错误":"到账记录本身错误"}</td><td>{r.sourceMerchantId} → {r.targetMerchantId||"撤销入账"}</td><td className="amount strong">{money(r.amount)}</td><td>{r.reason}</td><td><Badge tone={r.status==="已完成"?"good":r.status==="异常处理中"?"bad":r.status==="未通过"?"neutral":"warn"}>{r.status}</Badge></td><td>{r.status==="待授权审批"?<div className="inline-actions"><Button size="btn-sm" kind="btn-primary" disabled={!can("reversal-approve")} onClick={()=>onOpenModal({kind:"approve-reversal",item:r})}>批准并执行</Button><Button size="btn-sm" kind="btn-danger" disabled={!can("reversal-approve")} onClick={()=>onOpenModal({kind:"reject-reversal",item:r})}>驳回</Button></div>:<span className="small muted">{r.completedAt||r.approvalNote||"—"}</span>}</td></tr>)}</tbody></table>{reversals.length===0&&<Empty title="暂无冲正申请" hint="冲正不会删除原流水；错误分配保留真实到账并重新分配。"/>}</div>
      </>}
    </Panel>
  </>;
}

Object.assign(window, { AdjustmentsPage, CorrectionRefunds, correctionRefundRows, refundAvailable, buildRefundPlan, buildReversalPlan, afterCalendarDaysAtEnd, decideRefundWorkflow, decideReversalWorkflow });
