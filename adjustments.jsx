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
      const handledByReversal=cash&&data.reversals.some(r=>r.statementId===s.id&&(ReversalPolicy.held(r.status)||r.status==='已完成'));
      const available=verified && !previousOrdinary && !handledByReversal && s.status!=='已替换'?Math.max(0,Math.min(limit-committed,cash?Infinity:Number(ledger.overpaymentBalance||0))):0;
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
  if (call.giftPaid > 0) return {error:'赠送金退款规则待核定，暂不能执行。'};
  const bill = data.receivables.find(r=>r.id === call.receivableId && r.merchantId === call.merchantId);
  if (leftCredit && !bill) return {error:'原信用账款或还款分配待核查。'};
  if (!difference && refundAmount < remainingPay - 0.005 && leftCash && leftCredit) return {error:'待核定：部分退款涉及现金和信用，尚无确定的明细分摊依据。'};
  const cashRefund = difference ? (difference.cash?refundAmount:0) : refundAmount >= remainingPay - 0.005 ? leftCash : refundRound(refundAmount * leftCash / Math.max(remainingPay, 0.01));
  if(cashRefund>leftCash)return {error:'超过原现金支付可退余额。'};
  const creditRefund = refundRound(refundAmount - cashRefund);
  let leftUnpaidCredit = Math.max(0, Number(call.creditUnpaid || 0) - Number(call.unpaidCreditRefunded || 0));
  let leftRepaidCredit = Math.max(0, Number(call.creditRepaid || 0) - Number(call.repaidCreditRefunded || 0));
  // A bill dedicated to one consumption can be reconciled directly against its payments.
  if (!difference && bill?.sourceCallId === call.callId) {
    leftUnpaidCredit = Math.min(leftCredit, receivableRemaining(bill));
    leftRepaidCredit = refundRound(leftCredit - leftUnpaidCredit);
  } else if (!difference && leftCredit && bill?.paid !== call.allocationPaidAtVerification) {
    return {error:'待核定：账款还款分配已变化或未核实，需重新核对原消费。'};
  }
  if (!difference && creditRefund < leftCredit - 0.005 && leftRepaidCredit && leftUnpaidCredit) return {error:'待核定：部分信用退款的已还与未还分摊依据不足。'};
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
  if (source && unpaidCreditRefund) {
    source.refundCreditUnpaid = refundRound(Number(source.refundCreditUnpaid || 0) + unpaidCreditRefund);
    source.status = receivableStatus(source);
  }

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
    cashReturned, autoOffsets: allocations, cashRetained: cashToAllocate, flowId:`RFLOW-${refund.id}`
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
  const refundHold=(data.rechargeRefunds||[]).filter(r=>r.merchantId===sourceMerchantId && window.rechargeHeld(r.status)).reduce((n,r)=>n+r.amount,0);
  if(activeCash>Number(sourceAccount.cash||0)-refundHold+0.005 || (data.rechargeRefunds||[]).some(r=>r.receiptId===receipt.id&&r.status!=='已驳回'))return {error:'到账或账户现金已关联退款，请核对退款后处理。'};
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

function refundSourceSnapshot(data, call, difference) {
  const reserved = data.refunds.filter(r=>r.callId===call.callId && ['待授权审批','异常处理中'].includes(r.status)).reduce((sum,r)=>sum+r.requestedAmount,0);
  return {model:call.model, completedAt:call.completedAt, amount:call.amount, cashPaid:call.cashPaid, creditPaid:call.creditPaid, refunded:call.refundedTotal||0, reserved, available:difference ? difference.available : refundAvailable(data,call)};
}

function decideRefundWorkflow(ctx) {
  const { id, approved, note, data, can, commit, toast, simTime, money } = ctx;
  const refund = data.refunds.find(r => r.id === id);
  if (!refund || refund.status !== "待授权审批" || !can("refund-approve")) { toast("仅独立授权审批角色可处理待批退款。", "warn"); return; }
  if (refund.requester === ctx.actor || !note?.trim()) {toast('需要独立审批人及审批意见。','warn'); return;}
  if (!approved) {
    commit(`退款 ${id}`, `授权审批未通过｜${note}`, p => p.refunds.find(r=>r.id===id)?.status!=='待授权审批'?null:({ ...p, refunds: p.refunds.map(r => r.id === id ? { ...r, status: "未通过", approvedBy: ctx.actor, approvedAt: simTime, approvalNote: note } : r) }));
    toast("退款申请已驳回；原调用及资金余额未改变。", "good"); return;
  }
  const plan = buildRefundPlan(data, refund, simTime);
  if (plan.error) {
    commit(`退款 ${id}`, `执行异常｜${plan.error}`, p => p.refunds.find(r=>r.id===id)?.status!=='待授权审批'?null:({ ...p, refunds: p.refunds.map(r => r.id === id ? { ...r, status: "异常处理中", approvedBy: ctx.actor, approvedAt: simTime, approvalNote: note, error: plan.error } : r), exceptions: [{ id: ctx.makeId("EX-2026"), type: "消费退款异常", merchant: refund.merchant, merchantId: refund.merchantId, businessId: id, ownerRole: "finance", owner: "沈清禾", status: "待处理", severity: "高", openedAt: simTime, dueAt: afterCalendarDaysAtEnd(simTime, 1), summary: plan.error, resolution: "" }, ...p.exceptions] }));
    toast("退款未执行，已进入异常处理；账户余额保持不变。", "warn"); return;
  }
  if(ctx.reviewSignature !== JSON.stringify(plan.plan)){toast('执行试算已变化，请重新确认最新结果。','warn');return;}
  commit(`退款 ${id}`, `批准并执行｜减欠 ${money(plan.plan.unpaidCreditRefund)}；返现 ${money(plan.plan.cashReturned)}。${note}`, p => {
    const current=p.refunds.find(r=>r.id===id);
    if(current?.status!=='待授权审批')return null;
    const next=buildRefundPlan(p,current,simTime);
    if(!next.plan || JSON.stringify(next.plan)!==ctx.reviewSignature)return null;
    return {...p,calls:next.calls,accounts:next.accounts,receivables:next.receivables,refunds:next.refunds.map(r=>r.id===id?{...r,approvedBy:ctx.actor,approvedAt:simTime,approvalNote:note}:r)};
  });
  toast("退款已执行；现金退款部分已自动抵欠并更新信用占用。", "good");
}

function decideReversalWorkflow(ctx) {
  const { id, approved, note, data, can, commit, toast, simTime, money } = ctx;
  const reversal = data.reversals.find(r => r.id === id);
  if (!reversal || !ReversalPolicy.pending(reversal.status) || !can('reversal-approve') || !ctx.actor || reversal.requester===ctx.actor || !note?.trim()) { toast('须由另一位财务审核人员填写审核意见。','warn'); return; }
  if (!approved) {
    commit(`冲正 ${id}`, `财务审核未通过｜${note}`, p => ({ ...p, reversals: p.reversals.map(r => r.id === id ? { ...r, status: "已驳回", approvedBy: ctx.actor, approvedAt: simTime, approvalNote: note } : r), receipts: p.receipts.map(r => r.id === reversal.receiptId ? { ...r, pendingReversalId: "", lockedForReversal: false } : r) }));
    toast("冲正申请已驳回；原入账与抵欠维持不变，相关锁定已解除。", "good"); return;
  }
  const plan = buildReversalPlan(data, reversal, simTime);
  if(plan.replayed){toast('该冲正已执行，请查看原处理结果。','good');return;}
  if (plan.error) {
    commit(`冲正 ${id}`, `执行异常｜${plan.error}`, p => ({ ...p, reversals: p.reversals.map(r => r.id === id ? { ...r, status: "异常处理中", approvedBy: ctx.actor, approvedAt: simTime, approvalNote: note, error: plan.error } : r), exceptions: [{ id: ctx.makeId("EX-2026"), type: "资金冲正异常", merchant: ctx.requestMerchantName(reversal.sourceMerchantId), merchantId: reversal.sourceMerchantId, businessId: id, ownerRole: "finance", owner: "沈清禾", status: "待处理", severity: "高", openedAt: simTime, dueAt: afterCalendarDaysAtEnd(simTime, 1), summary: plan.error, resolution: "" }, ...p.exceptions] }));
    toast("冲正执行被安全阻断，原流水未改动并转异常处理。", "warn"); return;
  }
  commit(`冲正 ${id}`, `财务审核通过并完成｜到账 ${reversal.receiptId}。${note}`, p => ({ ...p, accounts: plan.accounts, prospects:plan.prospects, allocations:plan.allocations, receivables: plan.receivables, receipts: p.receipts.map(r => r.id === reversal.receiptId ? plan.receipt : r), reversals: p.reversals.map(r => r.id === id ? { ...r, status: "已完成", approvedBy: ctx.actor, approvedAt: simTime, completedAt: simTime, approvalNote: note, sourceMerchantId: plan.sourceMerchantId, targetMerchantId: plan.targetMerchantId, correctedAllocations: plan.targetAllocations, cashRetained: plan.targetCash } : r) }));
  toast(reversal.type === "distribution_error" ? "冲正完成：保留真实到账并按正确商户自动重新分配。" : "冲正完成：原入账及抵欠影响已按反向流水撤销。", "good");
}

function CorrectionRefunds({data,statementId,can,onOpenModal}) {
  const {Button,money}=window;
  const rows=correctionRefundRows(data).filter(r=>!statementId || r.statement.id===statementId);
  if(!rows.length)return null;
  return <><div className="table-caption">已发布更正版 · 差异退款</div><div className="table-wrap"><table><thead><tr>{['更正版 / 原消费','费用调减','更正已减欠','尚可申请返现','退款记录','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.key}><td>{r.statement.id}<span className="table-sub">{r.statement.merchant} · {r.call?.callId||'原消费待核对'}</span></td><td>{money(r.reduction)}</td><td>{r.verified?money(r.reducedDebt):'待核对'}</td><td>{r.verified?money(r.available):'待核对'}</td><td>{r.records.map(x=><div key={x.id}>{x.id} · {x.status} · {money(x.requestedAmount)}</div>)}</td><td>{r.available>0?<Button size="btn-sm" disabled={!can('refund')} onClick={()=>onOpenModal({kind:'refund-request',differenceId:r.key,item:r.call,remaining:r.available})}>申请差异退款</Button>:r.verified?'无需发起':'需核实原消费与分配'}</td></tr>)}</tbody></table></div></>;
}
function FinanceAdjustmentEntry({tab, data, money, onOpenModal}) {
  const {Button} = window;
  const [choosing, setChoosing] = React.useState(false);
  const [sourceId, setSourceId] = React.useState('');
  const [search, setSearch] = React.useState('');
  const isRefund = tab === 'refund';
  const title = isRefund ? '新建退款申请' : '新建冲正申请';
  if (!choosing) return <Button icon="plus" kind="btn-primary" onClick={()=>{setSourceId(''); setSearch(''); setChoosing(true);}}>{title}</Button>;

  const sources = [];
  if (isRefund) {
    for (const call of data.calls) {
      const remaining = refundAvailable(data, call);
      if (remaining > 0) sources.push({id:`call:${call.callId}`, label:`原消费 · ${call.merchant} · ${call.merchantId} · ${call.callId} · 可退 ${money(remaining)}`, modal:{kind:'refund-request', item:call, remaining}});
    }
    for (const row of correctionRefundRows(data)) {
      if (row.available > 0) sources.push({id:`difference:${row.key}`, label:`更正差异 · ${row.statement.merchant} · ${row.statement.id} · ${row.call.callId} · 可退 ${money(row.available)}`, modal:{kind:'refund-request', item:row.call, differenceId:row.key, remaining:row.available}});
    }
  } else {
    for (const receipt of data.receipts) {
      if (ReceiptPolicy.done(receipt) && !receipt.pendingReversalId && receipt.status !== '已冲正') sources.push({id:receipt.id, label:`${receipt.currentMerchantId || receipt.merchantId} · ${receipt.id} · ${receipt.bankRef} · ${money(receipt.amount)}`, modal:{kind:'reversal-request', item:receipt}});
    }
  }
  const options = sources.filter(option=>option.label.toLowerCase().includes(search.trim().toLowerCase()));
  const selected = options.find(source=>source.id === sourceId);
  const fieldLabel = isRefund ? '已结算原消费 / 更正差异' : '原到账记录';
  return <div className="modal-backdrop" onClick={event=>{if(event.target === event.currentTarget)setChoosing(false);}}>
    <form className="modal" role="dialog" aria-label={title} onSubmit={event=>{event.preventDefault(); if(selected){setChoosing(false); onOpenModal(selected.modal);}}}>
      <div className="modal-head"><div className="modal-title">{title}</div></div>
      <div className="modal-body">{isRefund&&<label className="form-field">搜索原单<input className="input" placeholder="调用编号 / 商户 / 更正版" value={search} onChange={e=>{setSearch(e.target.value);setSourceId('');}}/></label>}<label className="form-field full"><span className="form-label">{fieldLabel}</span><select className="select" required value={sourceId} onChange={event=>setSourceId(event.target.value)}><option value="">{options.length ? `请选择${fieldLabel}` : `暂无可选的${fieldLabel}`}</option>{options.map(source=><option key={source.id} value={source.id}>{source.label}</option>)}</select></label></div>
      <div className="modal-foot"><Button onClick={()=>setChoosing(false)}>取消</Button><Button type="submit" kind="btn-primary" disabled={!selected}>下一步</Button></div>
    </form>
  </div>;
}

function RefundSheet({modal,data,actor,can,simTime,onClose,onSubmit,onRelated}) {
  const {Button,money} = window;
  const creating = modal.kind === 'refund-request';
  const record = creating ? {} : data.refunds.find(r=>r.id===modal.item.id) || modal.item;
  const call = data.calls.find(c=>c.callId===(creating ? modal.item.callId : record.callId));
  const differenceId = creating ? modal.differenceId : record.differenceId;
  const difference = differenceId && correctionRefundRows(data).find(row=>row.key===differenceId);
  const snapshot = record.sourceSnapshot || (call && refundSourceSnapshot(data,call,difference)) || {};
  const [fields,setFields] = React.useState({amount:'',reason:'',description:'',evidence:'',source:'客户工单',sourceRef:'',approvalNote:''});
  const [confirmed,setConfirmed] = React.useState('');
  const mayReview = !creating && record.status==='待授权审批' && can('refund-approve') && actor!==record.requester;
  const trial = creating || mayReview ? buildRefundPlan(data,creating?{callId:call?.callId,requestedAmount:Number(fields.amount),differenceId}:record,simTime) : {};
  const signature = JSON.stringify(trial.plan);
  const changed = mayReview && trial.plan && signature !== JSON.stringify(record.applicationPlan);
  const value = (name,text) => <div><span className="detail-label">{name}</span><div>{text ?? '—'}</div></div>;
  const currency = n=>n==null?'—':money(n);
  const input = (name,label,options) => {
    const props={required:true,'aria-label':label,value:fields[name],onChange:e=>setFields({...fields,[name]:e.target.value})};
    return <label className="form-field"><span>{label}</span>{options?<select className="select" {...props}>{!fields[name]&&<option value="">请选择</option>}{options.map(x=><option key={x}>{x}</option>)}</select>:name==='amount'?<input className="input" type="number" min="0.01" step="0.01" max={snapshot.available} {...props}/>:<input className="input" {...props}/>}</label>;
  };
  const amounts = plan => `减欠 ${currency(plan.unpaidCreditRefund)}，退现金 ${currency(plan.cashReturned)}，后续抵欠 ${currency(refundRound(plan.cashReturned-plan.cashRetained))}，留存 ${currency(plan.cashRetained)}`;
  function submit(e){
    e.preventDefault();
    const decision=e.nativeEvent.submitter?.value;
    if(creating){if(trial.plan)onSubmit(modal,fields);return;}
    if(!mayReview || !['approve-refund','reject-refund'].includes(decision))return;
    if(decision==='approve-refund' && changed && confirmed!==signature)return;
    onSubmit({kind:decision,item:record},{approvalNote:fields.approvalNote,reviewSignature:signature});
  }
  const billId=record.receivableId || call?.receivableId;
  const statementId=record.statementId || difference?.statement.id;
  const viewing=modal.kind==='refund-detail';
  return <div className={viewing?'drawer-backdrop':'modal-backdrop'}><form className={viewing?'drawer':'modal refund-sheet'} role="dialog" aria-label="消费退款单" onSubmit={submit}>
    <div className={viewing?'drawer-head':'modal-head'}><div className={viewing?'drawer-title':'modal-title'}>{creating?'申请消费退款':'退款单详情'}</div><Button onClick={onClose}>关闭</Button></div>
    <div className={viewing?'drawer-body':'modal-body'}>
      <h3>申请信息</h3><div className="form-grid">{value('退款单号',record.id||'提交后生成')}{value('商户 ID / 名称',`${record.merchantId||call?.merchantId} · ${record.merchant||call?.merchant}`)}{value('发起人',record.requester||actor)}
      {creating && !differenceId ? <>{input('source','核查来源',['客户工单','计费核查','厂商回调核查','服务退费审批'])}{input('sourceRef','来源工单 / 核查记录编号')}</>:<>{value('核查来源',differenceId?'对账差异':record.source)}{value('来源工单 / 差异记录',differenceId || record.sourceRef)}</>}</div>
      <h3>原消费</h3><div className="form-grid">{value('调用编号',call?.callId||record.callId)}{value('模型 / 消费时间',`${snapshot.model||'—'} · ${snapshot.completedAt||'—'}`)}{value('原消费金额',currency(snapshot.amount??record.originalAmount))}{value('累计已退',currency(snapshot.refunded))}{value('在途预留',currency(snapshot.reserved))}{value('剩余可退',currency(snapshot.available))}</div>
      {!creating&&<small>{record.sourceSnapshot?'以上为提交时快照':'历史单未保存申请快照，以上为当前可查数据'}</small>}
      <h3>退款申请</h3><div className="form-grid">{creating?<>{input('amount','本次退款金额（元）')}{input('reason','退款原因',['重复扣费','计量错误','价格错误','经批准的服务退费','其他已核实差错'])}{input('description','核查说明')}{input('evidence','凭证引用')}</>:<>{value('本次退款金额',currency(record.requestedAmount))}{value('原因',record.reason)}{value('说明',record.description)}{value('凭证',record.evidence)}</>}</div>
      <h3>系统试算 · 只读</h3><p>原现金 {currency(snapshot.cashPaid)} · 原信用 {currency(snapshot.creditPaid)} · 赠送金 {call?.giftPaid?'待核定':'不涉及'}</p>
      {differenceId&&<p>更正已减欠 {currency(record.reducedDebt??difference?.reducedDebt)} · 可申请返现 {currency(snapshot.available)}</p>}
      {record.applicationPlan&&<p>提交时：{amounts(record.applicationPlan)}</p>}{trial.plan?<p>当前试算：{amounts(trial.plan)}</p>:trial.error&&(!creating||fields.amount)&&<p className="warning-box">{trial.error}</p>}
      {changed&&<label><input type="checkbox" checked={confirmed===signature} onChange={e=>setConfirmed(e.target.checked?signature:'')}/> {record.applicationPlan?'试算已变化':'原单无试算快照'}，已重新核对当前结果</label>}
      <h3>审批执行</h3><div className="form-grid">{value('审批人',record.approvedBy)}{value('审批状态',record.status==='未通过'?'已驳回':record.approvedBy?'已通过':creating?'尚未提交':'待审批')}{value('执行状态',record.status==='已完成'?'已完成':record.error?'执行异常':'未执行')}{value('失败原因',record.error)}{mayReview?input('approvalNote','审批意见'):value('审批意见',record.approvalNote)}</div>
      {record.status==='已完成'&&<p>实际执行：{amounts(record)}</p>}
      <h3>关联记录</h3><div className="form-grid">{value('原消费',record.callId||call?.callId)}{value('信用账款',billId&&data.receivables.some(b=>b.id===billId)?<Button kind="btn-link" onClick={()=>onRelated('receivable',billId)}>{billId}</Button>:billId)}{value('更正版本',statementId&&<Button kind="btn-link" onClick={()=>onRelated('statement',statementId)}>{statementId}</Button>)}{value('退款流水',record.flowId || (record.status==='已完成'?'历史单未留存编号':'尚未执行'))}</div>
      {record.autoOffsets?.map((offset,i)=><p key={i}>后续抵欠：{offset.receivableId || offset.label} · {currency(offset.amount)}</p>)}
    </div><div className="modal-foot"><Button onClick={onClose}>返回</Button>{creating&&<Button type="submit" kind="btn-primary" disabled={!trial.plan}>提交退款申请</Button>}{mayReview&&<><button className="btn" type="submit" value="reject-refund">驳回申请</button><button className="btn btn-primary" type="submit" value="approve-refund" disabled={changed&&confirmed!==signature}>批准并执行</button></>}</div>
  </form></div>;
}

function AdjustmentsPage({ data, can, onOpenModal, exportCsv, money, shortMoney,initialTab,initialReceipt,consumeReceipt,role,actor,now,commit,toast,openReceipt,openStatement,receiptOpen }) {
  const { Icon, Button, Badge, Metric, Panel, Empty } = window;
  const [tab, setTab] = React.useState(initialTab||'refund');
  const [query, setQuery] = React.useState("");
  const [selected,setSelected]=React.useState(null);
  const [refundStatus,setRefundStatus]=React.useState('');
  const recharge=data.rechargeRefunds||[];
  const rows=recharge.filter(r=>(!refundStatus || r.status===refundStatus) && [r.id,r.receiptId,r.merchant,r.status].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const pendingReversals = data.reversals.filter(r => ReversalPolicy.pending(r.status)).length;
  const refunds = data.refunds.filter(r => !query || `${r.id} ${r.callId} ${r.merchant} ${r.status}`.toLowerCase().includes(query.toLowerCase()));
  return <>
    <div className="page-head"><div><div className="page-eyebrow">CASH / REFUND & REVERSAL</div><h1 className="page-title">退款与冲正</h1></div>{tab==='refund'&&<Button onClick={()=>exportCsv('refund-ledger.csv',[["退款编号","原到账编号","企业","申请金额","状态","申请人","申请时间"],...rows.map(r=>[r.id,r.receiptId,r.merchant,r.amount,r.status,r.requester,r.requestedAt])])} icon="download">导出记录</Button>}</div>
    <div className="grid grid-4" style={{marginBottom:14}}>{['待财务审核','待打款','已退款'].map(status=><Metric key={status} label={status} value={String(recharge.filter(r=>r.status===status).length)} foot="充值退款" icon="receipt"/>)}<Metric label="冲正待财务审核" value={String(pendingReversals)} foot="资金冲正" icon="approval"/></div>
    <Panel title="退款与冲正处理台" subtitle="退款、原到账、抵欠及后续抵欠流水均关联；驳回不会改动原账本。" icon="receipt" flush>
      <div className="tabs"><button className={`tab ${tab==="refund"?"active":""}`} onClick={()=>{setTab('refund');setQuery('');}}>退款 <span className="tab-count">{recharge.length}</span></button><button className={`tab ${tab==="reversal"?"active":""}`} onClick={()=>{setTab('reversal');setQuery('');}}>资金冲正 <span className="tab-count">{data.reversals.length}</span></button></div>
      {tab==='refund'&&<div className="toolbar"><div className="toolbar-left">
        <div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder={tab==="refund"?"查询退款单号 / 企业 / 到账编号":"查询银行流水 / 到账编号 / 企业"} onChange={e=>setQuery(e.target.value)}/></div>
        {tab==='refund'&&<select className="select" aria-label="退款状态" value={refundStatus} onChange={e=>setRefundStatus(e.target.value)}>
          <option value="">全部状态</option>
          {['待财务审核','待打款','已退款','已驳回'].map(status=><option key={status} value={status}>{status}</option>)}
        </select>}
      </div><div className="toolbar-right">{role==='business'&&<Button kind="btn-primary" icon="plus" onClick={()=>setSelected('new')}>新建退款</Button>}</div></div>}
       {tab==="refund" ? <>
        <window.RechargeLedger rows={rows} receipts={data.receipts} role={role} onOpen={setSelected} openReceipt={openReceipt}/>
        {selected&&<div hidden={receiptOpen}><window.RechargeDialog key={selected} {...{data,selected,role,actor,now,commit,toast,openReceipt}} onClose={()=>setSelected(null)}/></div>}
        {refunds.length>0&&<details><summary className="table-caption section-gap">消费退款记录（原流程）</summary>
        <div className="table-wrap"><table><thead><tr>{['退款编号 / 原调用','企业','申请金额','执行结果','审批 / 执行状态','申请人 / 时间','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{refunds.map(r=><tr key={r.id}>
          <td>{r.id}<span className="table-sub mono">{r.callId}<br/>{r.statementId}</span></td><td>{r.merchant}</td><td>{money(r.requestedAmount)}</td>
          <td>{r.status==='已完成'?<>本次减欠 {money(r.unpaidCreditRefund)} · 退现金 {money(r.cashReturned)}<span className="table-sub">后续抵欠 {money(r.cashReturned-r.cashRetained)} · 留存 {money(r.cashRetained)}</span></>:r.error||r.reason}</td>
          <td>{r.approvedBy && r.status!=='未通过'?'审批已通过':r.status}<span className="table-sub">{r.status==='已完成'?'执行完成':r.status==='异常处理中'?'执行异常':'未执行'}</span></td><td>{r.requester}<span className="table-sub">{r.requestedAt}</span></td>
          <td><Button size="btn-sm" onClick={()=>onOpenModal({kind:'refund-detail',item:r})}>查看详情</Button></td>
        </tr>)}</tbody></table></div></details>}
      </> : <window.ReversalWorkspace {...{data,can,actor,now,commit,toast,openReceipt,openStatement,exportCsv,initialReceipt,consumeReceipt}} sourceOpen={receiptOpen}/>}
    </Panel>
  </>;
}

Object.assign(window, { RefundSheet, refundSourceSnapshot, AdjustmentsPage, CorrectionRefunds, correctionRefundRows, refundAvailable, buildRefundPlan, buildReversalPlan, afterCalendarDaysAtEnd, decideRefundWorkflow, decideReversalWorkflow });
