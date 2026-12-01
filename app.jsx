const { useState, useEffect, useMemo } = React;
const TweakKit = window;
const useTweaks = TweakKit.useTweaks;
const TweaksPanel = TweakKit.TweaksPanel;
const TweakSection = TweakKit.TweakSection;
const TweakRadio = TweakKit.TweakRadio;
const TweakColor = TweakKit.TweakColor;
const TweakSlider = TweakKit.TweakSlider;
const FormModal = window.FormModal;
const ROLES = {
  statementReviewer: { label:'陆遥 · 账单复核',short:'财',title:'账单复核',permissions:['statement'] },
  finance2: { label: '许宁 · 财务审核', short: '财', title: '财务审核', permissions: ['receipt','reversal','reversal-approve'] },
  business: { label: "陈予安 · 商务运营", short: "商", title: "商务运营", permissions: ["request", "refund"] },
  finance: { label: "沈清禾 · 财务审核", short: "财", title: "财务审核", permissions: ["finance", "receipt", "statement", "dispute", "refund", "refund-approve", "reversal", "reversal-approve", "exception-finance"] },
  approver: { label: "林知远 · 授权审批", short: "批", title: "授权审批", permissions: ["approve", "refund-approve"] },
  observer: { label: "周明 · 经营观察员", short: "观", title: "经营观察员", permissions: [] },
  tech: { label: "方舟 · 技术处理", short: "技", title: "技术处理", permissions: ["exception-tech"] },
  enterprise: { label: "企业管理员 · 门户预览", short: "企", title: "企业管理员", permissions: ["portal"] },
  developer: { label: "企业开发者 · 权限验证", short: "开", title: "企业开发者", permissions: [] }
};
const NAV = [
  { group: "工作台", items: [{ id: "overview", label: "运营总览", icon: "home" }] },
  { group: "客户管理", items: [{ id: "customer-pool", label: "企业客户名录", icon: "building" }] },
  { group: "信用管理", items: [
    { id: "credit", label: "授信台账", icon: "credit" },
    { id: "approvals", label: "审批中心", icon: "approval" },
    { id: "receipts", label: "到账与抵欠", icon: "receipt" },
    { id: "receivables", label: "信用账款", icon: "ledger" },
    { id: "risk", label: "临时额度与延停", icon: "alert" }
  ] },
  { group: "月度对账管理", items: [
    { id: "statements", label: "月度对账单", icon: "statement" },
    { id: "disputes", label: "异议处理", icon: "dispute" }
  ] },
  { group: "运营保障", items: [
    { id: "adjustments", label: "退款与冲正", icon: "receipt" },
    { id: "exceptions", label: "异常处理", icon: "exception" },
    { id: "audit", label: "操作审计", icon: "audit" }
  ] }
];
const TITLES = {
  expenses:['企业账务','费用明细','充值退款记账记录'],
  overview: ["OPERATIONS / CONTROL ROOM", "运营总览", "集中查看授信、资金、账款与月度对账的待办；对象状态分开管理。"],
  "customer-pool": ["CUSTOMERS / BUSINESS DIRECTORY", "企业客户名录", "企业基础名录与授信台账分开；未提交授信申请的企业不会自动生成授信账户。"],
  credit: ["POSTPAID / CREDIT REGISTER", "授信台账", "以商户 ID 管理基础及临时授信；授信配置变更保留版本并走审批。"],
  approvals: ["APPROVALS / SEGREGATION OF DUTIES", "审批中心", "商务提交授信申请后直接进入授权审批；系统校验提交人与审批人分离。"],
  receipts: ["CASH / RECEIPT ALLOCATION", "到账与抵欠", "仅核实实际到账及商户归属后入账；抵欠由系统按既定优先级自动分配。"],
  receivables: ["POSTPAID / ACCOUNTS RECEIVABLE", "信用账款", "自然月对账单发布后，此处展示信用应付、已还、剩余待还及付款截止。"],
  risk: ["RISK / TEMPORARY CREDIT & EXTENSION", "临时额度与延停", "逾期限制与资金不足分别判断；延停只豁免约定范围内的逾期调用限制。"],
  statements: ["RECONCILIATION / MONTHLY STATEMENTS", "月度对账单", "财务核对并发布版本；企业管理员查看、下载、确认或提出异议。"],
  disputes: ["RECONCILIATION / DISPUTE DESK", "异议处理", "异议核查、财务回复和更正版本独立留痕；异议不自动延期付款或解除调用限制。"],
  exceptions: ["OPERATIONS / EXCEPTION QUEUE", "异常处理", "到账、计费、抵欠、对账与导出异常均需责任人、状态、时限及处理结果。"],
  audit: ["GOVERNANCE / AUDIT TRAIL", "操作审计", "关键资金、授信、账单、审批、导出和通知操作均追加记录，不删除历史。"],
  adjustments: ["CASH / REFUND & REVERSAL", "退款与冲正", "退款关联原调用和支付构成；错账冲正追加反向记录并锁定受影响资金。"],
  usage: ["DEVELOPER / USAGE ONLY", "开发者用量", "开发者只查看原有授权范围内的调用与用量，不展示企业财务信息。"]
};

const money = (v, digits = 2) => `¥ ${Number(v || 0).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const shortMoney = (v) => {
  const n = Number(v || 0);
  if (n >= 1000000) return `¥ ${(n / 1000000).toFixed(2)}m`;
  if (n >= 10000) return `¥ ${(n / 10000).toFixed(n % 10000 ? 1 : 0)}万`;
  return money(n, 0);
};
const stampFromInput = (v) => v ? v.replace("T", " ") + (v.length === 16 ? ":00" : "") : "";
const nowInput = (s) => (s || "2026-11-17 10:00").replace(" ", "T").slice(0, 16);
const dateOnly = (s) => String(s || "").slice(0, 10);
const statementBillingAt = (period) => {
  const match = String(period || "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return "";
  const date = new Date(Date.UTC(year, month, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01 00:00`;
};
const publishedStatementStatuses = new Set(["待确认", "异议处理中", "已确认", "已替换"]);
const statementIsPublished = (statement) => Boolean(statement?.publishedAt) || publishedStatementStatuses.has(statement?.status);
const statementPeriodKey = s => JSON.stringify([s.merchantId || s.legalName || s.merchant, s.period]);
const latestStatementVersion = (statements, rootId, publishedOnly = false) => statements
  .filter(statement => (statement.rootId || statement.id) === rootId && statement.status!=='已撤销' && (!publishedOnly || statementIsPublished(statement)))
  .reduce((latest, statement) => Math.max(latest, Number(statement.version || 0)), 0);
const statementIsPrebilling = (statement, simTime) => !statement?.replacesId && statementBillingAt(statement.period) > String(simTime || "").replace("T", " ").slice(0, 16);
const statementAtSimTime = (statement, simTime) => {
  const billingAt = statementBillingAt(statement.period);
  const { preBillingStatus, ...current } = statement;
  let status = statement.status;
  if(status==='已退回待复核') status='已退回待修改';
  if (!statement.replacesId && status==='已退回待修改') status='待财务核对';
  if (["审核通过待发布", "核对通过待发布"].includes(status)) status = "待发布";
  if (["月度账单", "退回补充", "草稿"].includes(status)) status = "待财务核对";
  if (statementIsPublished(statement) || !billingAt) {
    return status === statement.status && preBillingStatus === undefined ? statement : { ...current, status };
  }
  if (statement.replacesId && status !== statement.status) return { ...current, status };
  const beforeBilling = billingAt > String(simTime || "").replace("T", " ").slice(0, 16);
  const generatedAt = beforeBilling ? "" : billingAt;
  if (status === statement.status && statement.generatedAt === generatedAt && preBillingStatus === undefined) return statement;
  return { ...current, status, generatedAt };
};
const outstandingAmount = (r) => Math.max(0, Number(r?.amount || 0) - Number(r?.paid || 0) + Number(r?.overpaymentReturned || 0) - Number(r?.refundCreditUnpaid || 0));
function receivablePaymentStatus(receivable, simTime) {
  if (outstandingAmount(receivable) === 0) return "已结清";
  const overdue = receivable.dueAt && receivable.dueAt < simTime;
  if (Number(receivable.paid) > 0) return overdue ? "部分付款且已逾期" : "部分付款";
  return overdue ? "已逾期" : "待付款";
}
function unpublishedCreditStatus(statement, simTime) {
  if (statementIsPrebilling(statement, simTime)) return "未出账";
  if (statement.status==='已退回待修改') return statement.status;
  return statement.status === "待发布" ? "待发布" : "待财务核对";
}
function extensionBills(rows,merchantId,now) {
  return rows.filter(r=>r.merchantId===merchantId && receivablePaymentStatus(r,now).includes('逾期'));
}
function extensionBillIssue(req,rows,now) {
  if (!req.selectedBillId) return '';
  return extensionBills(rows,req.merchantId,now).some(r=>r.id===req.selectedBillId)?'':'关联账单已不属于该企业的逾期未清账单。';
}
function findCreditStatement(statements, record) {
  const period = statements.filter(s => s.merchantId === record.merchantId && s.period === record.period);
  const reference = record.statementId || record.relatedStatement;
  const exact = reference && period.find(s => s.id === reference);
  if (exact) return exact;
  const root = record.billingRootId || reference;
  const published = period.filter(s => statementIsPublished(s) && (!root || s.rootId === root));
  return published.sort((a,b) => b.version - a.version)[0];
}
const amountInCents = value => value != null && value !== "" && Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) : null;
const centsToAmount = value => Number(value || 0) / 100;
const monthlyCreditId = statement => `CB-${statement.period}-${statement.merchantId}`;
function feeAmount(s, method) {
  const stored = method === '现金' ? s.prepaidAdjustment : s.postpaidAdjustment;
  return stored ?? centsToAmount((s.details || []).filter(d=>d.service==='费用调整' && d.settlement===method).reduce((sum,d)=>sum+amountInCents(d.amount),0));
}
function methodTotal(s, method) {
  return centsToAmount(amountInCents(method==='现金' ? s.prepaid : s.postpaid) + amountInCents(feeAmount(s,method)));
}
function correctionImpact(original, state, creditDelta = 0, cashDelta = 0) {
  const root = original.rootId || original.id;
  const ledger = state.receivables.find(r => !r.originalBillId && r.merchantId === original.merchantId && r.period === original.period && (!r.billingRootId || r.billingRootId === root));
  const offset = Number(original.prebillOffsetAmount || 0);
  const gross = methodTotal(original,'信用');
  const cash = methodTotal(original,'现金');
  const paid = Number(ledger?.paid || 0) - Number(ledger?.overpaymentReturned || 0);
  const refund = Number(ledger?.refundCreditUnpaid || 0);
  const net = Number(ledger?.amount ?? original.creditPayableAmount ?? 0);
  const round = n => Math.round(n * 100) / 100;
  const newGross = round(gross + creditDelta);
  const newNet = Math.max(0, round(net + creditDelta));
  const version = ledger ? Number(ledger.accountVersion || 1) : 0;
  let issue = '';
  if (creditDelta && !ledger && original.creditPayableAmount == null && gross > 0) issue = '缺少原应收台账，无法核对信用差额。';
  if (creditDelta && (newGross < offset || net + creditDelta < -0.001)) issue = '更正金额低于已抵欠金额，请先核对抵欠流水。';
  const dueAt = ledger?.dueAt || original.creditDueAt || original.dueAt || '';
  if (creditDelta && newNet > 0 && !dueAt) issue = '缺少正式付款截止时间，无法发布信用差额。';
  return { ledger, version, nextVersion: creditDelta ? version + 1 : version, issue, dueAt,
    gross, newGross, cash, newCash:round(cash+cashDelta), total:original.amount, newTotal:round(original.amount+cashDelta+creditDelta), offset, net, newNet, paid, refund,
    remaining: Math.max(0, round(net - paid - refund)), newRemaining: Math.max(0, round(newNet - paid - refund)),
    excess: Math.max(0, round(paid + refund - newNet)) };
}
function correctionPreview(statement, data) {
  const original = data.statements.find(s => s.id === statement.replacesId);
  if (!original) return null;
  const delta = method => centsToAmount(amountInCents(methodTotal(statement,method))-amountInCents(methodTotal(original,method)));
  const impact = correctionImpact(original, data, delta('信用'), delta('现金'));
  return { impact, amount: impact.newNet, dueAt: impact.dueAt, ready: !impact.issue, statementVersion: statement.version };
}
function prepareFeeCorrection(original, data, amounts = {}) {
  const entries = [];
  const totals = {'现金':0,'信用':0};
  let issue = '';
  for (const [key,value] of Object.entries(amounts)) {
    if (value === '' || Number(value) === 0) continue;
    const index = Number(key), line = original.details[index];
    const cents = amountInCents(value);
    if (!line || !Object.hasOwn(totals,line.settlement) || !Number.isSafeInteger(cents) || Number(value)!==centsToAmount(cents)) { issue='差额须为有效明细上的人民币金额，最多两位小数。'; break; }
    const previous = original.details.filter(d=>d.sourceIndex===index).reduce((sum,d)=>sum+amountInCents(d.amount),0);
    if (line.service!=='费用调整' && amountInCents(line.amount)+previous+cents<0) { issue=`${line.model} 更正后的明细金额不能为负数。`; break; }
    totals[line.settlement] += cents;
    entries.push({sourceIndex:index,model:line.model,settlement:line.settlement,amount:centsToAmount(cents)});
  }
  const creditDelta=centsToAmount(totals['信用']), cashDelta=centsToAmount(totals['现金']);
  const impact=correctionImpact(original,data,creditDelta,cashDelta);
  if (impact.newCash<0 || impact.newGross<0) issue='更正后的现金、信用小计不能为负数。';
  if (issue) impact.issue=issue;
  return {entries,creditDelta,cashDelta,impact,issue};
}
window.prepareFeeCorrection = prepareFeeCorrection;

function submissionSnapshot(s) {
  return {amount:s.amount,prepaid:s.prepaid,postpaid:s.postpaid,adjustment:s.adjustment||0,prepaidAdjustment:feeAmount(s,'现金'),postpaidAdjustment:feeAmount(s,'信用'),details:s.details};
}
function SubmissionHistory({events}) {
  return <Panel title="送审与退回记录" icon="audit">{events.slice().reverse().map((e,i)=><details key={i} className="submission-event">
    <summary>{e.at} · {e.action} · {e.actor}</summary><p>{e.problem} {e.note} {ROLES[e.handler]?.label}</p>
    {e.after ? <div className="table-wrap"><table><thead><tr><th>本轮变化</th><th>上次送审</th><th>本次送审</th></tr></thead><tbody>{['现金','信用','对账合计'].map(method=><tr key={method}><th scope="row">{method}</th>{[e.before,e.after].map((s,j)=><td key={j}>{money(method==='对账合计'?s.amount:methodTotal(s,method))}</td>)}</tr>)}</tbody></table></div> : <p>送审金额：{money(e.before.amount)}</p>}
  </details>)}</Panel>;
}
function draftRevision(s,data,amounts,reason,now) {
  const base=s.replacesId ? data.statements.find(x=>x.id===s.replacesId) : {...s,...s.firstSubmission};
  const prepared=prepareFeeCorrection(base,data,amounts);
  const add=(a,b)=>centsToAmount(amountInCents(a)+amountInCents(b));
  const next={...s, amount:prepared.impact.newTotal,adjustment:add(base.adjustment||0,add(prepared.cashDelta,prepared.creditDelta)),prepaidAdjustment:add(feeAmount(base,'现金'),prepared.cashDelta),postpaidAdjustment:add(feeAmount(base,'信用'),prepared.creditDelta),details:[...base.details,...prepared.entries.map(e=>({...e,service:'费用调整',version:`V${s.version}`,unit:'项',input:'—',cached:'—',output:'—',price:reason}))]};
  let impact=prepared.impact;
  if (!s.replacesId) {
    const before=monthlyCreditPreview(s,data,now),after=monthlyCreditPreview(next,data,now);
    impact={...impact,firstIssue:true,cash:methodTotal(s,'现金'),gross:before.creditGross,total:s.amount,offset:before.prebillOffset,net:before.amount,newNet:after.amount,remaining:before.amount,newRemaining:after.amount,paid:0,excess:0,dueAt:after.dueAt,issue:after.ready?'':after.checks.filter(c=>!c.passed).map(c=>c.label).join('、')};
    if(prepared.issue) impact.issue=prepared.issue;
  }
  return {...prepared,base,next,impact};
}
window.draftRevision=draftRevision;
const monthlyCreditPreview = (statement, state, simTime) => {
  if (!statement) return null;
  if (statement.replacesId) return correctionPreview(statement, state);
  const rootId = statement.rootId || statement.id;
  const account = state.accounts.find(item => item.merchantId === statement.merchantId);
  const prospect = state.prospects?.find(item => item.merchantId === statement.merchantId);
  const now = String(simTime || "").replace("T", " ").slice(0, 16);
  const billingAt = statementBillingAt(statement.period);
  const details = Array.isArray(statement.details) ? statement.details : [];
  const statementAmount = amountInCents(statement.amount);
  const prepaid = amountInCents(statement.prepaid);
  const postpaid = amountInCents(statement.postpaid);
  const adjustment = amountInCents(statement.adjustment || 0);
  const prepaidAdjustment = amountInCents(statement.prepaidAdjustment || 0);
  const postpaidAdjustment = amountInCents(statement.postpaidAdjustment || 0);
  const adjustmentBreakdownValid = prepaidAdjustment !== null && postpaidAdjustment !== null && adjustment !== null && prepaidAdjustment + postpaidAdjustment === adjustment;
  const detailTotals = details.reduce((totals, row) => {
    const amount = amountInCents(row.amount);
    if (amount === null) {
      totals.invalid = true;
    } else if (row.settlement === "现金") {
      totals.prepaid += amount;
    } else if (row.settlement === "信用") {
      totals.postpaid += amount;
    } else {
      totals.invalid = true;
    }
    if (amount !== null) totals.total += amount;
    return totals;
  }, { prepaid: 0, postpaid: 0, total: 0, invalid: false });
  let offsetCents = 0;
  const offsets = [];
  let offsetsValid = true;
  const seenAllocationIds = new Set();
  (state.allocations || []).forEach((allocation, index) => {
    if (allocation.merchantId !== statement.merchantId || allocation.status === "已冲正") return;
    const allocationKey = allocation.id || `${allocation.receiptId || "allocation"}-${index}`;
    const matching = (allocation.allocations || []).some(line=>line.period === statement.period && line.billingRootId === rootId && line.label === "已计费未出账欠款");
    if (!matching) return;
    if (seenAllocationIds.has(allocationKey)) offsetsValid = false;
    seenAllocationIds.add(allocationKey);
    (allocation.allocations || []).forEach(line => {
      if (line.label === "已计费未出账欠款" && line.period === statement.period && line.billingRootId === rootId) {
        const cents = amountInCents(line.amount);
        if (cents == null || cents <= 0) offsetsValid = false;
        else {
          offsetCents += cents;
          offsets.push({ receiptId: allocation.receiptId, allocationId: allocation.id, at: allocation.time, amount: centsToAmount(cents) });
        }
      }
    });
  });
  const creditGrossCents = detailTotals.postpaid;
  const payableCents = Math.max(0, creditGrossCents - offsetCents);
  const baseDueAt = statement.dueAt || "";
  const delayed = now > `${billingAt.slice(0,7)}-03 18:00`;
  const minimumDueAt = now && delayed ? window.afterCalendarDaysAtEnd(now, 12) : "";
  const dueAt = baseDueAt && minimumDueAt && baseDueAt < minimumDueAt ? minimumDueAt : baseDueAt;
  const naturalBills = state.creditBills.filter(bill => bill.type === "自然月账款" && bill.status !== "已并入月度对账流程" && bill.merchantId === statement.merchantId && bill.period === statement.period);
  const naturalReceivables = state.receivables.filter(receivable => receivable.merchantId === statement.merchantId && receivable.period === statement.period && (!receivable.sourceBillId || naturalBills.some(bill => bill.id === receivable.sourceBillId)));
  const duplicate = naturalBills[0] || naturalReceivables[0];
  const legalName = account?.legalName || (creditGrossCents === 0 ? prospect?.name : '');
  const checks = [
    { label: "账期、商户与当前版本", passed: Boolean(rootId && /^\d{4}-\d{2}$/.test(statement.period) && billingAt && billingAt <= now && latestStatementVersion(state.statements, rootId) === Number(statement.version || 0)), detail: `${statement.merchantId || "缺少商户 ID"} · ${statement.period || "缺少账期"} · ${rootId || "缺少结算根 ID"}；${billingAt && billingAt <= now ? "已到出账时间" : "尚未到出账时间"}` },
    { label: "商户主体", passed: Boolean(legalName && legalName === statement.legalName), detail: `对账主体 ${statement.legalName || '缺失'} · 登记主体 ${legalName || '缺失'}` },
    { label: "消费明细与汇总金额", passed: Boolean(statement.checksComplete && !detailTotals.invalid && details.every(row => row.price && row.version && row.unit) && statementAmount !== null && prepaid !== null && postpaid !== null && adjustmentBreakdownValid && statementAmount === prepaid + postpaid + adjustment && detailTotals.total === statementAmount && detailTotals.prepaid === prepaid + prepaidAdjustment && detailTotals.postpaid === postpaid + postpaidAdjustment), detail: `总额：${money(centsToAmount(detailTotals.total))}；汇总：${money(centsToAmount(statementAmount))}；明细现金 ${money(centsToAmount(detailTotals.prepaid))} / 信用 ${money(centsToAmount(detailTotals.postpaid))}` },
    { label: "出账前抵欠与信用应付", passed: Boolean(offsetsValid && postpaid !== null && offsetCents >= 0 && offsetCents <= creditGrossCents && creditGrossCents >= 0), detail: `信用明细 ${money(centsToAmount(creditGrossCents))} − 有效出账前抵欠 ${money(centsToAmount(offsetCents))} = ${money(centsToAmount(payableCents))}` },
    { label: "自然月应收唯一", passed: !duplicate, detail: duplicate ? `同商户同账期已有记录 ${duplicate.id}` : "同商户同账期尚无正式自然月账款" },
    { label: "付款规则与截止时间", passed: payableCents === 0 || Boolean(baseDueAt.startsWith(billingAt.slice(0,7)) && /^\d{4}-\d{2}-\d{2} 23:59:59$/.test(baseDueAt) && new Date(baseDueAt.replace(" ","T")+"Z").toJSON()?.slice(0,10) === baseDueAt.slice(0,10) && dueAt >= now), detail: payableCents === 0 ? "无新增付款义务" : `按已配置账期规则；延迟发布时取原截止日与发布后第 12 个自然日的较晚者：${dueAt || "未配置"}` }
  ];
  return {
    rootId,
    statementId: statement.id,
    creditBillId: monthlyCreditId(statement),
    period: statement.period,
    merchantId: statement.merchantId,
    creditGross: centsToAmount(creditGrossCents),
    prebillOffset: centsToAmount(offsetCents),
    offsets,
    amount: centsToAmount(payableCents),
    dueAt,
    checks,
    ready: checks.every(check => check.passed)
  };
};
const makeId = (prefix) => `${prefix}-${Date.now().toString().slice(-7)}`;
const reviewableStatus = status => status==='待财务核对';
const settlementSignature = (statement, preview) => JSON.stringify([statement.amount, statement.prepaid, statement.postpaid, statement.adjustment, statement.details, preview?.offsets, preview?.amount, preview?.amount > 0 ? preview.dueAt : null, ...(preview?.impact ? [preview.impact.version, preview.impact.net, preview.impact.offset, preview.impact.paid, preview.impact.refund] : [])]);
function monthlyCreditRow(statement, data, simTime) {
  const published = statementIsPublished(statement);
  if (statement.status==='已替换' && statement.closedCreditRow) return {...statement.closedCreditRow, statement};
  const rootId = statement.rootId || statement.id;
  const priorStatement = statement.replacesId ? data.statements.find(s => s.id === statement.replacesId) : null;
  const draftReceivable = !published && statement.replacesId ? data.receivables.find(r => !r.originalBillId && r.merchantId === statement.merchantId && r.period === statement.period && (r.billingRootId === rootId || r.statementId === priorStatement?.id)) : null;
  const candidates = published ? data.receivables.filter(r => !r.originalBillId && r.merchantId === statement.merchantId && r.period === statement.period) : [];
  const receivable = candidates.find(r => r.statementId === statement.id || r.id === statement.creditReceivableId) ||
    candidates.find(r => !r.statementId && (!r.billingRootId || r.billingRootId === rootId)) ||
    (statement.replacesId && candidates.find(r => r.billingRootId === rootId || r.statementId === statement.replacesId));
  const preview = published ? null : monthlyCreditPreview(statement, data, simTime);
  const prebillPaid = Number(statement.prebillOffsetAmount ?? preview?.prebillOffset ?? 0);
  // Some historical statements have no payment ledger. Missing records do not prove settlement.
  if (published && !receivable && !(statement.creditPayableAmount === 0 && prebillPaid > 0)) return null;
  const creditAmount = methodTotal(statement,'信用');
  if (!creditAmount && !receivable && !preview?.creditGross) return null;
  return {key:`statement:${statement.id}`, id:receivable?.id || statement.creditBillId || monthlyCreditId(statement),
    accountVersion:Number(receivable?.accountVersion || draftReceivable?.accountVersion || 1),
    period:statement.period, merchant:statement.legalName || statement.merchant, creditAmount,
    paid:prebillPaid + Number(receivable?.paid || preview?.impact?.paid || 0), remaining:receivable ? outstandingAmount(receivable) : preview?.impact?.newRemaining ?? Number(preview?.amount ?? 0),
    dueAt:published ? receivable?.dueAt || '' : preview?.dueAt || statement.dueAt, published, statement, receivable,
    status:published ? (receivable ? receivablePaymentStatus(receivable, simTime) : '已结清') : unpublishedCreditStatus(statement, simTime)};
}
function creditRepaymentRows(receivable, statement, data) {
  if (!receivable) return [];
  const rootId = statement?.rootId || statement?.id || receivable.billingRootId;
  const receipts = new Map(data.receipts.map(receipt => [receipt.id, receipt]));
  const tasks = [...(data.allocations || []).filter(task => task.receiptId && task.status !== "已冲正")];
  for (const receipt of data.receipts) {
    if (tasks.some(task => task.receiptId === receipt.id) || !(receipt.activeAllocations || receipt.allocations || []).length) continue;
    tasks.push({receiptId:receipt.id,time:receipt.processedAt || receipt.receivedAt,allocations:receipt.activeAllocations || receipt.allocations});
  }
  const rows = new Map();
  for (const task of tasks) {
    const receipt = receipts.get(task.receiptId);
    if (!receipt || ReversalPolicy.owner(receipt) !== receivable.merchantId || receipt.status === "已冲正") continue;
    for (const allocation of task.allocations || []) {
      const isReceivablePayment = allocation.receivableId === receivable.id;
      const isPrebillOffset = !receivable.originalBillId && allocation.label === "已计费未出账欠款" && allocation.period === receivable.period && allocation.billingRootId === rootId;
      if (!isReceivablePayment && !isPrebillOffset) continue;
      const type = isPrebillOffset ? "出账前抵欠" : "还款抵欠";
      const key = `${receipt.id}:${type}`;
      const row = rows.get(key) || {id: receipt.id, type, time: allocation.time || task.time || receipt.processedAt || receipt.receivedAt, amount: 0, status: receipt.status === "已完成" ? "已到账 · 抵欠完成" : `${window.ReceiptPolicy.status(receipt)} · ${window.ReceiptPolicy.task(receipt)}`};
      row.amount = Math.round((row.amount + Number(allocation.amount || 0)) * 100) / 100;
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a,b)=>String(a.time).localeCompare(String(b.time)) || a.id.localeCompare(b.id));
}

function withMonthlyReviewSample(data) {
  data=window.ReversalPolicy.examples(data);
  data=window.withRechargeExamples(data);
  data=withRefundSample(data);
  data=withMixedRefundSample(data);
  const merchantId = "MCH-10218";
  if (data.accounts.some(account => account.merchantId === merchantId)) return data;

  const merchant = "青岚视觉科技有限公司";
  const period = "2026-10";
  const rootId = "ST-2026-10-10218";
  const receiptId = "RC-2026-10218-01";
  const processedAt = "2026-10-31 17:10";
  const account = {
    merchantId, merchant, legalName: merchant, id: "CR-2026-10218", status: "生效中",
    baseLimit: 100000, tempLimit: 0, reserved: 0, cash: 0, used: 18000, unbilled: 18000, overdue: 0,
    unbilledPeriods: [{ period, billingRootId: rootId, amount: 18000 }],
    effectiveAt: "2026-10-01 00:00", expiresAt: "2027-09-30 23:59", dueRule: "次月 15 日 23:59:59", contact: "财务联系人已核验"
  };
  const receipt = {
    id: receiptId, merchantId, merchant, payer: merchant, amount: 3000, currency: "CNY",
    bankRef: "DEMO-20261031-10218", collectionAccount: "平台对公收款账户（演示）", receivedAt: "2026-10-31 17:00",
    status: "已入账", taskId: `AL-${receiptId}`, taskStatus: "处理中"
  };
  const sample = ReceiptPolicy.allocate({ accounts: [account], receipts: [receipt], receivables: [], allocations: [] }, receiptId, processedAt);
  const statement = {
    id: `${rootId}-V1`, rootId, merchantId, merchant, legalName: merchant, period, version: 1,
    status: "待财务核对", generatedAt: "2026-11-01 00:00", publishedAt: "", dueAt: "2026-11-15 23:59:59",
    amount: 24000, prepaid: 6000, postpaid: 18000, adjustment: 0, checksComplete: true,
    details: [
      { service: "图像生成", model: "Pixel-Art-4K", version: "2026-10-01 至 10-10", settlement: "现金", unit: "张", input: "—", cached: "—", output: "200", price: "¥ 30.00 / 张", amount: 6000 },
      { service: "图像生成", model: "Pixel-Art-4K", version: "2026-10-11 至 10-30", settlement: "信用", unit: "张", input: "—", cached: "—", output: "600", price: "¥ 30.00 / 张", amount: 18000 }
    ]
  };
  return { ...data, accounts: [...data.accounts, ...sample.accounts], statements: [statement, ...data.statements],
    receipts: [...data.receipts, ...sample.receipts], allocations: [...(data.allocations || []), ...sample.allocations] };
}

function withMixedRefundSample(data) {
  const merchantId='MCH-RF10', merchant='知禾科技（混合支付演示）';
  if(data.calls.some(c=>c.callId==='CALL-RF10')) return data;
  const call={callId:'CALL-RF10',merchantId,merchant,model:'文本生成',completedAt:'2026-10-24 12:00',amount:10,cashPaid:5,creditPaid:5,creditRepaid:2,creditUnpaid:3,status:'已结算',receivableId:'CB-RF10'};
  const account={...data.accounts[0],id:'CR-RF10',merchantId,merchant,legalName:merchant,cash:0,used:3,unbilled:0,unbilledPeriods:[],reserved:0,overdue:0,extension:null,tempLimit:0};
  const bill={id:call.receivableId,sourceCallId:call.callId,merchantId,merchant,period:'2026-10',amount:5,paid:2,status:'部分付款',publishedAt:'2026-11-02 10:00',dueAt:'2026-11-25 23:59:59'};
  const receipt={id:'RC-RF10',merchantId,merchant,payer:merchant,amount:2,bankRef:'DEMO-RF10',status:'已入账',taskStatus:'完成',receivedAt:'2026-11-10 10:00',processedAt:'2026-11-10 10:02',cashRetained:0,allocations:[{receivableId:bill.id,label:'2026-10 已出账欠款',amount:2}]};
  return {...data,calls:[...data.calls,call],accounts:[...data.accounts,account],receivables:[...data.receivables,bill],receipts:[...data.receipts,receipt]};
}

function withRefundSample(data) {
  const merchantId='MCH-RF100', merchant='澄川科技（退款演示）', period='2026-10',rootId='ST-2026-10-RF100';
  if(data.accounts.some(a=>a.merchantId===merchantId))return data;
  const id='CB-2026-10-RF100',callId='CALL-RF100',dueAt='2026-11-20 23:59:59';
  const original={callId,service:'文本生成',model:'文本模型 A',settlement:'信用',amount:100,version:'2026-10',unit:'次',input:'1',output:'1',price:'100.00'};
  const v1={rootId,id:rootId+'-V1',version:1,merchantId,merchant,legalName:merchant,period,dueAt,amount:100,prepaid:0,postpaid:100,adjustment:0,status:'已替换',generatedAt:'2026-11-01 00:00',publishedAt:'2026-11-02 10:00',creditGrossAmount:100,creditPayableAmount:100,creditReceivableId:id,creditBillId:id,details:[original]};
  const v2={...v1,id:rootId+'-V2',version:2,replacesId:v1.id,status:'待确认',publishedAt:'2026-11-16 10:00',amount:80,creditGrossAmount:80,creditPayableAmount:80,adjustment:-20,postpaidAdjustment:-20,correctionReason:'价格核对：原消费多计 20 元',details:[original,{...original,service:'费用调整',sourceIndex:0,amount:-20,version:'V2'}]};
  const ledger={id,merchantId,merchant,period,dueAt,amount:80,paid:90,overpaymentBalance:10,billingRootId:rootId,statementId:v2.id,status:'已结清',publishedAt:v1.publishedAt,accountVersion:2,accountVersions:[{version:1,statementId:v1.id,payableAmount:100,remaining:10,paid:90,closedAt:v2.publishedAt},{version:2,statementId:v2.id,payableAmount:80,effectiveAt:v2.publishedAt}]};
  const account={...data.accounts[0],merchantId,merchant,legalName:merchant,id:'CR-RF100',cash:0,used:0,unbilled:0,overdue:0,reserved:0,tempLimit:0,unbilledPeriods:[],extension:null};
  const call={callId,merchantId,merchant,model:original.model,completedAt:'2026-10-24 15:32',status:'已结算',amount:100,cashPaid:0,creditPaid:100,creditRepaid:90,creditUnpaid:10,receivableId:id};
  const receipt={id:'RC-RF90',merchantId,merchant,payer:merchant,amount:90,currency:'CNY',bankRef:'DEMO-RF90',receivedAt:'2026-11-10 10:00',processedAt:'2026-11-10 10:03',status:'已入账',taskStatus:'完成',allocations:[{receivableId:id,label:'2026-10 已出账欠款',amount:90}],cashRetained:0};
  return {...data,accounts:[...data.accounts,account],calls:[...data.calls,call],receipts:[...data.receipts,receipt],receivables:[...data.receivables,ledger],statements:[...data.statements,v1,v2],creditBills:[...data.creditBills,{...ledger,type:'自然月账款',status:'已发布',relatedStatement:v2.id,receivableId:id}]};
}
function seedData() {
  return {
    accounts: [
      { id: "CR-2026-001", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", legalName: "澄星智能科技有限公司", status: "生效中", baseLimit: 200000, tempLimit: 50000, tempUntil: "2026-12-15 23:59", used: 66000, reserved: 5000, cash: 12680, overdue: 0, unbilled: 1000, unbilledPeriods: [{ period: "2026-10", billingRootId: "ST-2026-10-10028", amount: 1000 }], effectiveAt: "2026-08-01 00:00", expiresAt: "2027-07-31 23:59", dueRule: "次月 15 日 23:59:59", extension: null, contact: "财务联系人已核验" },
      { id: "CR-2026-002", merchantId: "MCH-10041", merchant: "北辰云图软件有限公司", legalName: "北辰云图软件有限公司", status: "生效中", baseLimit: 120000, tempLimit: 0, tempUntil: "", used: 118000, reserved: 4200, cash: 0, overdue: 118000, unbilled: 0, effectiveAt: "2026-06-01 00:00", expiresAt: "2027-05-31 23:59", dueRule: "次月 15 日 23:59:59", extension: null, contact: "财务联系人待复核" },
      { id: "CR-2026-003", merchantId: "MCH-10072", merchant: "云栈数据服务（上海）有限公司", legalName: "云栈数据服务（上海）有限公司", status: "生效中", baseLimit: 160000, tempLimit: 40000, tempUntil: "2026-12-31 23:59", used: 91000, reserved: 8000, cash: 32400, overdue: 16000, unbilled: 5000, unbilledPeriods: [{ period: "2026-10", billingRootId: "ST-2026-10-10072", amount: 5000 }], effectiveAt: "2026-04-15 00:00", expiresAt: "2027-04-14 23:59", dueRule: "次月 20 日 23:59:59（特批）", extension: { status: "生效中", until: "2026-11-28 23:59", riskCap: 50000, used: 16000 }, contact: "财务联系人已核验" },
      { id: "CR-2026-004", merchantId: "MCH-10106", merchant: "矩阵创研科技有限公司", legalName: "矩阵创研科技有限公司", status: "已暂停", baseLimit: 80000, tempLimit: 0, tempUntil: "", used: 28000, reserved: 0, cash: 9000, overdue: 0, unbilled: 0, effectiveAt: "2026-01-01 00:00", expiresAt: "2026-12-31 23:59", dueRule: "次月 15 日 23:59:59", extension: null, contact: "财务联系人已核验" },
      { id: "CR-2026-005", merchantId: "MCH-10121", merchant: "启明数字实验室有限公司", legalName: "启明数字实验室有限公司", status: "待生效", baseLimit: 0, tempLimit: 0, tempUntil: "", used: 0, reserved: 0, cash: 18000, overdue: 0, unbilled: 0, effectiveAt: "2026-12-01 00:00", expiresAt: "2027-11-30 23:59", dueRule: "次月 15 日 23:59:59", extension: null, contact: "财务联系人待核验" },
      { id: "CR-2026-006", merchantId: "MCH-10132", merchant: "砺行智能制造股份有限公司", legalName: "砺行智能制造股份有限公司", status: "生效中", baseLimit: 300000, tempLimit: 80000, tempUntil: "2026-12-10 23:59", used: 127000, reserved: 12000, cash: 47000, overdue: 0, unbilled: 15000, unbilledPeriods: [{ period: "2026-10", billingRootId: "ST-2026-10-10132", amount: 15000 }], effectiveAt: "2026-03-01 00:00", expiresAt: "2027-02-28 23:59", dueRule: "次月 25 日 23:59:59（特批）", extension: null, contact: "财务联系人已核验" },
      { id: "CR-2026-007", merchantId: "MCH-10145", merchant: "青禾数字传媒有限公司", legalName: "青禾数字传媒有限公司", status: "生效中", baseLimit: 90000, tempLimit: 0, tempUntil: "", used: 90000, reserved: 0, cash: 0, overdue: 0, unbilled: 0, effectiveAt: "2026-05-10 00:00", expiresAt: "2027-05-09 23:59", dueRule: "次月 30 日 23:59:59（特批）", extension: null, contact: "财务联系人已核验" },
      { id: "CR-2026-008", merchantId: "MCH-10158", merchant: "澄河新材科技有限公司", legalName: "澄河新材科技有限公司", status: "未开通", baseLimit: 0, tempLimit: 0, tempUntil: "", used: 0, reserved: 0, cash: 38000, overdue: 0, unbilled: 0, effectiveAt: "—", expiresAt: "—", dueRule: "未配置（尚未开通）", extension: null, contact: "商务待受理" },
      { id: "CR-2026-009", merchantId: "MCH-10162", merchant: "沐川智能物流有限公司", legalName: "沐川智能物流有限公司", status: "已到期", baseLimit: 100000, tempLimit: 0, tempUntil: "", used: 23000, reserved: 2000, cash: 18000, overdue: 0, unbilled: 0, effectiveAt: "2025-11-01 00:00", expiresAt: "2026-10-31 23:59", dueRule: "次月 15 日 23:59:59", extension: null, contact: "财务联系人已核验" },
      { id: "CR-2026-010", merchantId: "MCH-10173", merchant: "云初软件服务有限公司", legalName: "云初软件服务有限公司", status: "已关闭", baseLimit: 60000, tempLimit: 0, tempUntil: "", used: 12000, reserved: 1000, cash: 2500, overdue: 12000, unbilled: 0, effectiveAt: "2025-02-01 00:00", expiresAt: "2026-02-01 23:59", dueRule: "次月 15 日 23:59:59", extension: null, contact: "财务联系人已核验" }
    ],
    prospects: [
      { merchantId: "MCH-10182", name: "海图文化科技有限公司", customerStatus: "正常", settlementMode: "现金", creditApplicationStatus: "未申请授信", cashBalance: 21500, owner: "陈予安", note: "现有现金企业，尚未向商务提交授信申请。" },
      { merchantId: "MCH-10196", name: "拓源工业软件有限公司", customerStatus: "正常", settlementMode: "现金", creditApplicationStatus: "未申请授信", cashBalance: 73000, owner: "陈予安", note: "现有企业客户，当前无授信申请记录。" },
      { merchantId: "MCH-10203", name: "简枫科技有限公司", customerStatus: "正常", settlementMode: "现金", creditApplicationStatus: "未申请授信", cashBalance: 12500, owner: "王璐", note: "客户名录示例；未收到授信申请。" }
    ],
    requests: [
      { id: "AP-2026-032", merchantId: "MCH-10158", merchant: "澄河新材科技有限公司", type: "授信开通", amount: 80000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2026-11-17 09:08", stage: "approval", status: "待授权审批", effectiveAt: "2026-12-01 00:00", expiresAt: "2027-11-30 23:59", purpose: "商务已收到客户书面申请；协议和授权材料已附，直接提交授权审批。" },
      { id: "AP-2026-031", merchantId: "MCH-10041", merchant: "北辰云图软件有限公司", type: "临时额度", amount: 40000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2026-11-16 14:20", stage: "approval", status: "待授权审批", effectiveAt: "2026-11-18 00:00", expiresAt: "2026-12-02 23:59", purpose: "保障已签约项目的阶段性模型调用，回款安排已附。" },
      { id: "AP-2026-030", merchantId: "MCH-10072", merchant: "云栈数据服务（上海）有限公司", type: "延停", amount: 50000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2026-11-15 09:42", stage: "approval", status: "待授权审批", effectiveAt: "2026-11-17 10:00", expiresAt: "2026-11-28 23:59", purpose: "逾期账款核实中；限定新增信用消费及总风险上限。", financeNote: "已核验阶段回款计划，批准上限仅限本次申请。" },
       { id: "AP-2026-029", merchantId: "MCH-10121", merchant: "启明数字实验室有限公司", type: "授信开通", amount: 100000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2026-11-14 11:06", stage: "done", status: "已通过待生效", effectiveAt: "2026-12-01 00:00", expiresAt: "2027-11-30 23:59", purpose: "主体、授权经办人及信用协议已核验。", financeNote: "历史余额及异常欠款核查通过。", approvedBy: "林知远", approvedAt: "2026-11-16 11:00" },
       { id: "AP-2026-022", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", type: "授信开通", amount: 200000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2026-07-28 10:12", stage: "done", status: "已通过并生效", effectiveAt: "2026-08-01 00:00", expiresAt: "2027-07-31 23:59", purpose: "主体、经办授权及信用协议已完成核验。", approvedBy: "林知远", approvedAt: "2026-07-30 16:20" },
       { id: "AP-2026-023", merchantId: "MCH-10106", merchant: "矩阵创研科技有限公司", type: "授信开通", amount: 80000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2025-12-26 14:05", stage: "done", status: "已通过并生效", effectiveAt: "2026-01-01 00:00", expiresAt: "2026-12-31 23:59", purpose: "主体、经办授权及信用协议已完成核验。", approvedBy: "林知远", approvedAt: "2025-12-29 11:30" },
       { id: "AP-2026-024", merchantId: "MCH-10132", merchant: "砺行智能制造股份有限公司", type: "授信开通", amount: 300000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2026-02-24 09:18", stage: "done", status: "已通过并生效", effectiveAt: "2026-03-01 00:00", expiresAt: "2027-02-28 23:59", purpose: "主体、经办授权及信用协议已完成核验。", approvedBy: "林知远", approvedAt: "2026-02-26 15:45" },
       { id: "AP-2026-025", merchantId: "MCH-10145", merchant: "青禾数字传媒有限公司", type: "授信开通", amount: 90000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2026-05-04 13:42", stage: "done", status: "已通过并生效", effectiveAt: "2026-05-10 00:00", expiresAt: "2027-05-09 23:59", purpose: "主体、经办授权及信用协议已完成核验。", approvedBy: "林知远", approvedAt: "2026-05-07 10:10" },
       { id: "AP-2026-026", merchantId: "MCH-10162", merchant: "沐川智能物流有限公司", type: "授信开通", amount: 100000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2025-10-26 16:22", stage: "done", status: "已通过并生效", effectiveAt: "2025-11-01 00:00", expiresAt: "2026-10-31 23:59", purpose: "主体、经办授权及信用协议已完成核验。", approvedBy: "林知远", approvedAt: "2025-10-29 09:50" },
       { id: "AP-2026-027", merchantId: "MCH-10173", merchant: "云初软件服务有限公司", type: "授信开通", amount: 60000, applicant: "陈予安", applicantRole: "商务运营", submittedAt: "2025-01-27 11:36", stage: "done", status: "已通过并生效", effectiveAt: "2025-02-01 00:00", expiresAt: "2026-01-31 23:59", purpose: "主体、经办授权及信用协议已完成核验。", approvedBy: "林知远", approvedAt: "2025-01-30 14:25" }
    ],
    creditBills: [
      { id: "CB-2026-10-10028-S1", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", period: "2026-10", type: "补充账款", amount: 1000, status: "待财务核对", createdAt: "2026-11-16 12:20", sourceId: "CALL-8d91…b42f", originalBillId: "AR-2026-10-10028", relatedStatement: "ST-2026-10-10028", reason: "异步计量回调晚到，补充已完成调用的信用消费；保持原消费归属月份。", dueAt: "", reviewNote: "", reviewer: "", reviewedAt: "", publishedAt: "", receivableId: "", checks: { merchantVerified: true, periodPreserved: true, consumptionReconciled: true, pricingSnapshotValid: true, prebillOffsetsChecked: true, dueRuleValid: true } },
      { id: "CB-2026-10-10132-S1", merchantId: "MCH-10132", merchant: "砺行智能制造股份有限公司", period: "2026-10", type: "补充账款", amount: 15000, status: "审核通过待发布", createdAt: "2026-11-15 16:05", sourceId: "CALL-2026-10-71D3", originalBillId: "AR-2026-10-10132", relatedStatement: "ST-2026-10-10132", reason: "完成时间晚到的异步调用补充费用；保持原消费归属月份。", dueAt: "", reviewNote: "财务已复算调用用量与价格快照，账期/主体校验通过。", reviewer: "沈清禾", reviewedAt: "2026-11-16 10:30", publishedAt: "", receivableId: "", checks: { merchantVerified: true, periodPreserved: true, consumptionReconciled: true, pricingSnapshotValid: true, prebillOffsetsChecked: true, dueRuleValid: true } }
    ],
    calls: [
      { callId: "CALL-2026-10-88A1", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", model: "Doubao-Pro-32K", completedAt: "2026-10-24 15:32", amount: 2000, allocationPaidAtVerification:6000, cashPaid: 500, creditPaid: 1500, creditRepaid: 1000, creditUnpaid: 500, refundedTotal: 0, cashRefunded: 0, creditRefunded: 0, unpaidCreditRefunded: 0, repaidCreditRefunded: 0, receivableId: "AR-2026-10-10028", status: "已结算" }
    ],
    refunds: [],
    reversals: [],
    receipts: [
      { id: "RC-2026-1162", bankRef: "JSB-20261116-8842", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", amount: 30000, currency: "CNY", receivedAt: "2026-11-16 15:08", status: "待核验", payer: "澄星智能科技有限公司", memo: "10 月信用款" },
      { id: "RC-2026-1171", bankRef: "JSB-20261117-1428", merchantId: "MCH-10132", merchant: "砺行智能制造股份有限公司", amount: 45000, currency: "CNY", receivedAt: "2026-11-17 09:42", status: "待核验", payer: "砺行智能制造股份有限公司", memo: "10 月信用账款部分付款" },
      { id: "RC-2026-1172", bankRef: "JSB-20261117-1933", merchantId: "MCH-10145", merchant: "青禾数字传媒有限公司", amount: 20000, currency: "CNY", receivedAt: "2026-11-17 11:18", status: "待核验", payer: "青禾数字传媒有限公司", memo: "模型服务费对公汇款" },
      { id: "RC-2026-1157", bankRef: "JSB-20261113-6109", merchantId: "MCH-10072", merchant: "云栈数据服务（上海）有限公司", amount: 15000, currency: "CNY", receivedAt: "2026-11-13 13:16", status: "已完成", payer: "云栈数据服务（上海）有限公司", memo: "部分抵欠并留存现金", cashRetained: 0, allocations: [{ label: "2026-09 已出账欠款", amount: 15000, receivableId: "AR-2026-09-10072" }] }
    ],
    receivables: [
      { id: "AR-2026-10-10028", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", period: "2026-10", amount: 71000, paid: 6000, dueAt: "2026-11-25 23:59:59", status: "部分付款", publishedAt: "2026-11-03 17:22", rule: "特批：次月 25 日" },
      { id: "AR-2026-10-10041", merchantId: "MCH-10041", merchant: "北辰云图软件有限公司", period: "2026-10", amount: 118000, paid: 0, dueAt: "2026-11-15 23:59:59", status: "待付款", publishedAt: "2026-11-03 17:48", rule: "次月 15 日" },
      { id: "AR-2026-09-10072", merchantId: "MCH-10072", merchant: "云栈数据服务（上海）有限公司", period: "2026-09", amount: 31000, paid: 15000, dueAt: "2026-10-20 23:59:59", status: "部分付款", publishedAt: "2026-10-03 16:58", rule: "特批：次月 20 日" },
      { id: "AR-2026-10-10072", merchantId: "MCH-10072", merchant: "云栈数据服务（上海）有限公司", period: "2026-10", amount: 70000, paid: 0, dueAt: "2026-11-20 23:59:59", status: "待付款", publishedAt: "2026-11-03 16:58", rule: "特批：次月 20 日" },
      { id: "AR-2026-10-10132", merchantId: "MCH-10132", merchant: "砺行智能制造股份有限公司", period: "2026-10", amount: 112000, paid: 0, dueAt: "2026-11-25 23:59:59", status: "待付款", publishedAt: "2026-11-03 17:12", rule: "特批：次月 25 日" },
      { id: "AR-2026-10-10145", merchantId: "MCH-10145", merchant: "青禾数字传媒有限公司", period: "2026-10", amount: 90000, paid: 0, dueAt: "2026-11-30 23:59:59", status: "待付款", publishedAt: "2026-11-03 17:33", rule: "特批：次月 30 日" },
      { id: "AR-2026-10-10162", merchantId: "MCH-10162", merchant: "沐川智能物流有限公司", period: "2026-10", amount: 23000, paid: 0, dueAt: "2026-11-25 23:59:59", status: "待付款", publishedAt: "2026-11-03 17:44", rule: "次月 15 日（平台出账延迟顺延）" },
      { id: "AR-2026-09-10173", merchantId: "MCH-10173", merchant: "云初软件服务有限公司", period: "2026-09", amount: 12000, paid: 0, dueAt: "2026-10-15 23:59:59", status: "待付款", publishedAt: "2026-10-03 17:24", rule: "次月 15 日" },
      { id: "AR-2026-09-10106", merchantId: "MCH-10106", merchant: "矩阵创研科技有限公司", period: "2026-09", amount: 28000, paid: 0, dueAt: "2026-10-15 23:59:59", status: "待付款", publishedAt: "2026-10-03 17:40", rule: "次月 15 日" }
    ],
    statements: [
      { id: "ST-2026-10-10028-V1", rootId: "ST-2026-10-10028", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", legalName: "澄星智能科技有限公司", period: "2026-10", version: 1, status: "待确认", amount: 105800, prepaid: 34800, postpaid: 71000, adjustment: 0, publishedAt: "2026-11-03 17:22", dueAt: "2026-11-25 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [
        { service: "豆神云服务（Token 调用）", model: "Doubao-Seed-1.8", version: "2026-10-01 至 10-15", settlement: "信用", unit: "百万 Token", input: "1.24", cached: "0.18", output: "0.31", price: "¥ 2.00 / 6.00 / 8.00", amount: 4380 },
        { service: "豆神云服务（Token 调用）", model: "Doubao-Seed-1.8", version: "2026-10-16 至 10-31", settlement: "信用", unit: "百万 Token", input: "5.30", cached: "1.41", output: "1.22", price: "¥ 2.40 / 0.50 / 9.60", amount: 12820 },
        { service: "豆神云服务（Token 调用）", model: "Doubao-Pro-32K", version: "2026-10-01 至 10-31", settlement: "信用", unit: "百万 Token", input: "8.62", cached: "0.00", output: "4.28", price: "¥ 3.00 / — / 15.00", amount: 53800 },
        { service: "豆神云服务（Token 调用）", model: "Doubao-Seed-1.8", version: "2026-10-01 至 10-31", settlement: "现金", unit: "百万 Token", input: "12.44", cached: "2.82", output: "3.11", price: "按实际生效折扣", amount: 34800 }
      ] },
      { id: "ST-2026-10-10041-V1", rootId: "ST-2026-10-10041", merchantId: "MCH-10041", merchant: "北辰云图软件有限公司", legalName: "北辰云图软件有限公司", period: "2026-10", version: 1, status: "异议处理中", amount: 132400, prepaid: 14400, postpaid: 118000, adjustment: 0, publishedAt: "2026-11-03 17:48", dueAt: "2026-11-15 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "DS-2026-018", details: [
        { service: "豆神云服务（Token 调用）", model: "Doubao-Pro-32K", version: "2026-10-01 至 10-31", settlement: "信用", unit: "百万 Token", input: "11.20", cached: "1.02", output: "6.48", price: "¥ 3.00 / 0.60 / 15.00", amount: 118000 },
        { service: "豆神云服务（Token 调用）", model: "Doubao-Seed-1.8", version: "2026-10-01 至 10-31", settlement: "现金", unit: "百万 Token", input: "4.60", cached: "0.55", output: "1.12", price: "按实际生效折扣", amount: 14400 }
      ] },
       { id: "ST-2026-10-10072-V1", rootId: "ST-2026-10-10072", merchantId: "MCH-10072", merchant: "云栈数据服务（上海）有限公司", legalName: "云栈数据服务（上海）有限公司", period: "2026-10", version: 1, status: "待确认", amount: 118600, prepaid: 48600, postpaid: 70000, adjustment: 0, publishedAt: "2026-11-03 16:58", dueAt: "2026-11-20 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [
        { service: "豆神云服务（Token 调用）", model: "Doubao-Seed-1.8", version: "2026-10-01 至 10-31", settlement: "信用", unit: "百万 Token", input: "7.32", cached: "0.84", output: "2.20", price: "¥ 2.40 / 0.50 / 9.60", amount: 70000 },
        { service: "豆神云服务（图像生成）", model: "Pixel-Art-4K", version: "2026-10-01 至 10-31", settlement: "现金", unit: "张", input: "—", cached: "—", output: "680", price: "¥ 71.47 / 张", amount: 48600 }
      ] },
      { id: "ST-2026-10-10132-V1", rootId: "ST-2026-10-10132", merchantId: "MCH-10132", merchant: "砺行智能制造股份有限公司", legalName: "砺行智能制造股份有限公司", period: "2026-10", version: 1, status: "待确认", amount: 180500, prepaid: 68500, postpaid: 112000, adjustment: 0, publishedAt: "2026-11-03 17:12", dueAt: "2026-11-25 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [
        { service: "豆神云服务（工业质检推理）", model: "Doubao-Pro-32K", version: "2026-10-01 至 10-31", settlement: "信用", unit: "百万 Token", input: "18.60", cached: "3.80", output: "7.20", price: "¥ 3.00 / 0.60 / 15.00", amount: 112000 },
        { service: "豆神云服务（视觉质检）", model: "Vision-Inspect-2.0", version: "2026-10-01 至 10-31", settlement: "现金", unit: "张", input: "—", cached: "—", output: "920", price: "按实际生效客户折扣", amount: 68500 }
      ] },
      { id: "ST-2026-10-10145-V1", rootId: "ST-2026-10-10145", merchantId: "MCH-10145", merchant: "青禾数字传媒有限公司", legalName: "青禾数字传媒有限公司", period: "2026-10", version: 1, status: "待确认", amount: 90000, prepaid: 0, postpaid: 90000, adjustment: 0, publishedAt: "2026-11-03 17:33", dueAt: "2026-11-30 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [
        { service: "豆神云服务（短视频生成）", model: "Video-Create-1.2", version: "2026-10-01 至 10-31", settlement: "信用", unit: "分钟", input: "—", cached: "—", output: "1,260", price: "¥ 71.43 / 分钟", amount: 90000 }
      ] },
      { id: "ST-2026-11-10028-TEST", rootId: "ST-2026-11-10028-TEST", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", legalName: "澄星智能科技有限公司", period: "2026-11", version: 1, status: "待财务核对", amount: 68400, prepaid: 18400, postpaid: 50000, adjustment: 0, publishedAt: "", dueAt: "2026-12-25 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [
        { service: "豆神云服务（Token 调用）", model: "Doubao-Seed-1.8", version: "2026-11-01 至 11-30", settlement: "信用", unit: "百万 Token", input: "6.20", cached: "1.10", output: "1.48", price: "¥ 2.40 / 0.50 / 9.60", amount: 50000 },
        { service: "豆神云服务（Token 调用）", model: "Doubao-Seed-1.8", version: "2026-11-01 至 11-30", settlement: "现金", unit: "百万 Token", input: "4.60", cached: "0.80", output: "1.12", price: "按实际生效折扣", amount: 18400 }
      ] },
      { id: "ST-2026-11-10072-TEST", rootId: "ST-2026-11-10072-TEST", merchantId: "MCH-10072", merchant: "云栈数据服务（上海）有限公司", legalName: "云栈数据服务（上海）有限公司", period: "2026-11", version: 1, status: "待财务核对", amount: 92300, prepaid: 27300, postpaid: 65000, adjustment: 0, publishedAt: "", dueAt: "2026-12-20 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [
        { service: "豆神云服务（Token 调用）", model: "Doubao-Pro-32K", version: "2026-11-01 至 11-30", settlement: "信用", unit: "百万 Token", input: "9.40", cached: "0.92", output: "5.10", price: "¥ 3.00 / 0.60 / 15.00", amount: 65000 },
        { service: "豆神云服务（图像生成）", model: "Pixel-Art-4K", version: "2026-11-01 至 11-30", settlement: "现金", unit: "张", input: "—", cached: "—", output: "420", price: "¥ 65.00 / 张", amount: 27300 }
      ] },
      { id: "ST-2026-11-10132-TEST", rootId: "ST-2026-11-10132-TEST", merchantId: "MCH-10132", merchant: "砺行智能制造股份有限公司", legalName: "砺行智能制造股份有限公司", period: "2026-11", version: 1, status: "待财务核对", amount: 127600, prepaid: 37600, postpaid: 90000, adjustment: 0, publishedAt: "", dueAt: "2026-12-25 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [
        { service: "豆神云服务（工业质检推理）", model: "Doubao-Pro-32K", version: "2026-11-01 至 11-30", settlement: "信用", unit: "百万 Token", input: "15.80", cached: "2.40", output: "6.10", price: "¥ 3.00 / 0.60 / 15.00", amount: 90000 },
        { service: "豆神云服务（视觉质检）", model: "Vision-Inspect-2.0", version: "2026-11-01 至 11-30", settlement: "现金", unit: "张", input: "—", cached: "—", output: "560", price: "按实际生效客户折扣", amount: 37600 }
      ] },
      { id: "ST-2026-09-10028-V1", rootId: "ST-2026-09-10028", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", legalName: "澄星智能科技有限公司", period: "2026-09", version: 1, status: "已替换", amount: 88400, prepaid: 27400, postpaid: 61000, adjustment: 0, publishedAt: "2026-10-03 16:52", dueAt: "2026-10-15 23:59:59", checksComplete: true, confirmedBy: "", disputeId: "", details: [] },
      { id: "ST-2026-09-10028-V2", rootId: "ST-2026-09-10028", merchantId: "MCH-10028", merchant: "澄星智能科技有限公司", legalName: "澄星智能科技有限公司", period: "2026-09", version: 2, status: "已确认", amount: 89500, prepaid: 27400, postpaid: 61000, adjustment: 1100, publishedAt: "2026-10-08 14:18", dueAt: "2026-10-20 23:59:59", checksComplete: true, confirmedBy: "王女士 · 企业管理员", details: [{ service: "费用调整", model: "尾差调整", version: "更正 V2", settlement: "信用", unit: "项", input: "—", cached: "—", output: "—", price: "已审批调整", amount: 1100 }] }
    ],
    disputes: [
      { id: "DS-2026-018", statementId: "ST-2026-10-10041-V1", merchantId: "MCH-10041", merchant: "北辰云图软件有限公司", period: "2026-10", priorStatus:'待确认',title: "Doubao-Pro-32K 输出 Token 与企业侧统计存在差异", status: "待财务核查", submittedBy: "陈女士 · 企业管理员", submittedAt: "2026-11-12 09:36", description: "请核对 10 月 21 日至 23 日异步任务的输出 Token 和完成时间归属。企业侧导出与本期明细存在差异。", reply: "" }
    ],
    allocations: [],
    receivableAdjustments: [],
    exceptions: [
      { id: "EX-2026-0912", type: "抵欠执行异常", merchant: "云栈数据服务（上海）有限公司", merchantId: "MCH-10072", businessId: "RC-2026-1152", ownerRole: "finance", owner: "沈清禾", status: "处理中", severity: "高", openedAt: "2026-11-16 09:21", dueAt: "2026-11-17 18:00", summary: "抵欠事务重试后账款流水与额度占用校验不一致；受影响资金已锁定。", resolution: "" },
      { id: "EX-2026-0906", type: "计费待核对", merchant: "澄星智能科技有限公司", merchantId: "MCH-10028", businessId: "CALL-8d91…b42f", ownerRole: "tech", owner: "方舟", status: "待处理", severity: "中", openedAt: "2026-11-16 12:08", dueAt: "2026-11-17 20:00", summary: "流式调用断连，最终用量回调延迟；保留必要预占，等待计量确认。", resolution: "" },
      { id: "EX-2026-0880", type: "月度数据缺失", merchant: "启明数字实验室有限公司", merchantId: "MCH-10121", businessId: "ST-2026-10-10121", ownerRole: "finance", owner: "沈清禾", status: "待处理", severity: "中", openedAt: "2026-11-02 10:30", dueAt: "2026-11-18 18:00", summary: "服务主体法定信息仍待复核，草稿不可对企业发布。", resolution: "" }
    ],
    audit: [
      { id: "LG-00721", time: "2026-11-17 09:40", actor: "林知远", role: "授权审批", object: "授信申请 AP-2026-028", action: "审批通过", detail: "审批与申请人分离；调整方案 V2，自 2026-11-18 生效。" },
      { id: "LG-00720", time: "2026-11-16 16:42", actor: "系统", role: "系统任务", object: "到账 RC-2026-1157", action: "抵欠完成", detail: "自动抵扣 2026-10 已出账欠款 ¥15,000.00；余额留存现金。" },
      { id: "LG-00719", time: "2026-11-16 15:56", actor: "沈清禾", role: "财务审核", object: "对账单 ST-2026-09-10028 V2", action: "发布更正版", detail: "保留 V1 历史版本；调整原因：计费尾差核对。" },
      { id: "LG-00718", time: "2026-11-16 15:22", actor: "沈清禾", role: "财务审核", object: "入账 RC-2026-1157", action: "确认到账", detail: "银行流水 JSB-20261113-6109；CNY 15,000.00；商户归属已核验。" }
    ]
  };
}

const disputeStatuses = ['待财务核查','账单更正中','已更正待回复','已回复'];
const canReplyDispute = d => ['待财务核查','已更正待回复'].includes(d?.status);

function migrateDispute(d, statements) {
  if (disputeStatuses.includes(d.status)) return d;
  const original=statements.find(s=>s.id===d.statementId);
  const correction=statements.find(s=>s.replacesId===d.statementId && s.relatedDisputeId===d.id && s.status!=='已撤销');
  let status='待财务核查';
  if (correction) status=statementIsPublished(correction)?'已更正待回复':'账单更正中';
  else if (d.repliedAt || ['已回复待确认','已解决'].includes(d.status)) status='已回复';
  return {...d,status,correctionId:correction?.id,priorStatus:original?.confirmedBy?'已确认':'待确认',
    result:status==='已回复'?'账单无误':'',reply:correction?'':d.reply,investigation:correction?d.reply:''};
}

function normalizeSettlementTerms(data) {
  // Older demos persisted the display labels in statement lines and review snapshots.
  const rename = text => typeof text === "string" ? text.replaceAll("后付费", "信用").replaceAll("预付费", "现金") : text;
  return {
    ...data,
    disputes:(data.disputes||[]).map(d=>migrateDispute(d,data.statements)),
    statements: data.statements.map(s => {
      const creation=s.replacesId && !s.submitter && data.audit?.find(e=>e.object===`创建更正版 ${s.rootId} V${s.version}`);
      const submitter=s.submitter || (creation && Object.keys(ROLES).find(key=>ROLES[key].label.split(' · ')[0]===creation.actor));
      return { ...s,submitter,handler:s.status.startsWith('已退回') && submitter ? submitter : s.handler,
      reviewedSignature: rename(s.reviewedSignature),
      details: (s.details || []).map(line => ({ ...line, settlement: rename(line.settlement) }))
    };}),
    prospects: (data.prospects || []).map(p => ({ ...p, settlementMode: rename(p.settlementMode), note: rename(p.note) })),
    receipts: data.receipts.map(r => ({ ...r, memo: rename(r.memo) })),
    requests: data.requests.map(r => ({ ...r, purpose: rename(r.purpose) }))
  };
}

function correctionSample() {
  const data = withMonthlyReviewSample(seedData());
  const statement = data.statements.find(s=>s.rootId==='ST-2026-10-10218');
  const id = monthlyCreditId(statement), publishedAt = '2026-11-10 10:00', dueAt = '2026-11-22 23:59:59';
  Object.assign(statement,{status:'待确认',publishedAt,creditDueAt:dueAt,creditPayableAmount:15000,creditGrossAmount:18000,prebillOffsetAmount:3000,creditBillId:id,creditReceivableId:id});
  const accountVersions = [{version:1,statementId:statement.id,statementVersion:1,creditGrossAmount:18000,prebillOffsetAmount:3000,payableAmount:15000,dueAt,effectiveAt:publishedAt,reason:'自然月账款首次发布'}];
  const r = {id,merchantId:statement.merchantId,merchant:statement.merchant,period:statement.period,billingRootId:statement.rootId,statementId:statement.id,amount:15000,paid:0,dueAt,publishedAt,status:'待付款',accountVersion:1,accountVersions,sourceBillId:id};
  data.receivables.push(r);
  data.creditBills.push({...r,type:'自然月账款',relatedStatement:statement.id,status:'已发布',receivableId:id});
  const account = data.accounts.find(a=>a.merchantId===statement.merchantId);
  Object.assign(account,{unbilled:0,unbilledPeriods:[]});
  const receipt = {...data.receipts.find(x=>x.id==='RC-2026-10218-01'),id:'RC-2026-10218-02',bankRef:'DEMO-20261112-10218',amount:5000,receivedAt:'2026-11-12 10:00',taskStatus:'处理中',taskId:'AL-RC-2026-10218-02'};
  data.receipts.push(receipt);
  return ReceiptPolicy.allocate(data,receipt.id,receipt.receivedAt);
}
function readSavedData() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (correctionDemo) return saved ? JSON.parse(saved) : correctionSample();
    if (!saved) return seedData();
    const defaults = seedData();
    const parsed = JSON.parse(saved);
    const mergeBy = (base, previous, key = "id") => {
      const rows = Array.isArray(previous) ? previous : [];
      const seen = new Set(rows.map(x => x?.[key]));
      return [...rows, ...base.filter(x => !seen.has(x?.[key]))];
    };
    const requests = mergeBy(defaults.requests, parsed.requests, "id").map(r => r.stage === "finance" && r.status === "待财务核查" ? (({ financeAt, financeBy, financeNote, ...rest }) => ({ ...rest, stage: "approval", status: "待授权审批" }))(r) : r);
    const prospects = mergeBy(defaults.prospects, parsed.prospects, "merchantId").map(p => ({ ...(defaults.prospects.find(x=>x.merchantId===p.merchantId)||{}), ...p })).filter(p => !requests.some(r => r.merchantId === p.merchantId));
    const noApplicationIds = new Set(prospects.map(p => p.merchantId));
    const receipts = mergeBy(defaults.receipts, parsed.receipts, "id").map(r => ({
      ...r,
      allocations: (r.allocations || []).map(a => {
        if (a.receivableId) return a;
        const period = String(a.label || "").match(/20\d{2}-\d{2}/)?.[0];
        const linked = defaults.receivables.find(item => item.merchantId === r.merchantId && item.period === period);
        return linked ? { ...a, receivableId: linked.id } : a;
      })
    }));
    return {
      ...defaults,
      ...parsed,
      accounts: mergeBy(defaults.accounts, (Array.isArray(parsed.accounts) ? parsed.accounts : []).filter(a => !noApplicationIds.has(a.merchantId)), "merchantId").map(account => {
        const seed = defaults.accounts.find(item => item.merchantId === account.merchantId);
        if (!seed?.unbilledPeriods?.length || account.unbilledPeriods) return account;
        let remaining = Number(account.unbilled || 0);
        const unbilledPeriods = seed.unbilledPeriods.map(item => {
          const amount = Math.min(remaining, Number(item.amount || 0));
          remaining = Math.max(0, remaining - amount);
          return { ...item, amount };
        }).filter(item => item.amount > 0);
        return { ...account, unbilledPeriods };
      }),
      prospects,
      requests,
      receipts,
      receivables: mergeBy(defaults.receivables, parsed.receivables, "id"),
      statements: mergeBy(defaults.statements, parsed.statements, "id").map(statement => statementAtSimTime(statement, parsed.clock || "2026-11-17 10:00")),
      disputes: mergeBy(defaults.disputes, parsed.disputes, "id"),
      exceptions: mergeBy(defaults.exceptions, parsed.exceptions, "id"),
      audit: mergeBy(defaults.audit, parsed.audit, "id"),
      creditBills: mergeBy(defaults.creditBills, parsed.creditBills, "id"),
      calls: mergeBy(defaults.calls, parsed.calls, "callId"),
      refunds: Array.isArray(parsed.refunds) ? parsed.refunds : defaults.refunds,
      reversals: Array.isArray(parsed.reversals) ? parsed.reversals : defaults.reversals
    };
  } catch (e) { return seedData(); }
}

function Icon({ name, size = 17 }) {
  const paths = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    credit: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></>,
    approval: <><path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="9"/></>,
    receipt: <><path d="M4 4h16v16l-3-2-3 2-3-2-3 2-4-2z"/><path d="M8 9h8M8 13h6"/></>,
    ledger: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"/></>,
    alert: <><path d="M12 3 2.8 19h18.4L12 3z"/><path d="M12 9v4M12 16h.01"/></>,
    statement: <><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/></>,
    dispute: <><path d="M4 5h16v12H9l-5 4z"/><path d="M8 9h8M8 13h5"/></>,
    exception: <><path d="M12 8v5M12 16h.01"/><circle cx="12" cy="12" r="9"/></>,
    audit: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"/></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    down: <path d="m6 9 6 6 6-6"/>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v4h16v-4"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    building: <><path d="M4 21V4h12v17M16 10h4v11M8 8h3M8 12h3M8 16h3M18 14h.01M18 17h.01"/></>,
    wallet: <><path d="M4 6h15a2 2 0 0 1 2 2v11H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14"/><path d="M17 12h4M17 12a1 1 0 1 0 0 .01"/></>,
    pulse: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
    file: <><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/></>,
    eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/></>
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.info}</svg>;
}

function Badge({ children, tone = "neutral" }) { return <span className={`badge ${tone}`}>{children}</span>; }
function Button({ children, onClick, kind = "", size = "", disabled = false, title = "", icon = null, type = "button" }) {
  return <button type={type} className={`btn ${kind} ${size}`} onClick={onClick} disabled={disabled} title={title}>{icon && <Icon name={icon} size={14} />}{children}</button>;
}
function Panel({ title, subtitle, icon, right, children, flush = false, className = "" }) {
  return <section className={`panel ${className}`}><div className="panel-head"><div className="panel-title">{icon && <Icon name={icon} size={16} />}<div>{title}{subtitle && <div className="panel-subtitle">{subtitle}</div>}</div></div>{right}</div><div className={`panel-body ${flush ? "flush" : ""}`}>{children}</div></section>;
}
function Metric({ label, value, foot, icon, tone = "" }) {
  return <div className={`metric-card ${tone}`}><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon name={icon} size={15} /></span></div><div className="metric-value">{value}</div><div className="metric-foot">{foot}</div></div>;
}
function Empty({ title = "暂无记录", hint = "符合条件的记录会显示在这里。" }) {
  return <div className="empty-state"><div className="empty-mark"><Icon name="file" size={17} /></div><strong>{title}</strong><div style={{ marginTop: 5 }}>{hint}</div></div>;
}
Object.assign(window, { Icon, Button, Badge, Metric, Panel, Empty, money, nowInput,statementMethodTotal:methodTotal });

const correctionDemo = new URLSearchParams(location.search).get('example') === 'correction';
const storageKey = correctionDemo ? 'postpaid-correction-example' : 'postpaid-ops-console-demo-v1';
const sharedStore = !correctionDemo && ['http://localhost:8765','http://127.0.0.1:8765'].includes(location.origin);
const stateUrl = 'http://127.0.0.1:8766/state';
function App({initialData, initialRevision}) {
  const [data, setData] = useState(() => ({
    ...initialData,
    statements: (initialData.statements || []).map(statement => statementAtSimTime(statement, initialData.clock || "2026-11-17 10:00")),
    creditBills: (initialData.creditBills || []).map(bill => bill.status === "核对通过待发布" ? { ...bill, status: "审核通过待发布" } : bill.type === "自然月账款" && bill.status !== "已发布" ? { ...bill, status: "已并入月度对账流程" } : bill)
  }));
  const [saveStatus,setSaveStatus] = useState(sharedStore?'已连接本机数据库':'仅当前浏览器保存');
  const [retrySave,setRetrySave] = useState(0);
  const store = React.useRef({revision:initialRevision, saved:initialRevision ? initialData : null, queue:Promise.resolve()});
  const [role, setRole] = useState(correctionDemo ? 'finance' : 'approver');
  const [portalMerchantId, setPortalMerchantId] = useState("MCH-10028");
  const [adjustmentTab,setAdjustmentTab]=useState('refund');
  const [reversalReceipt,setReversalReceipt]=useState(null);
  const [page, setPage] = useState(() => {
    const initial = window.location.hash.replace(/^#/, "");
    return TITLES[initial] ? initial : "overview";
  });
  const [query, setQuery] = useState("");
   const [statusFilter, setStatusFilter] = useState("全部状态");
   const [creditApplicationFilter, setCreditApplicationFilter] = useState("全部申请状态");
  const [riskApproval, setRiskApproval] = useState('');
  const [riskTab,setRiskTab] = useState('临时额度');
  const [riskBusiness, setRiskBusiness] = useState('');
  const [modal, setModal] = useState(null);
  const [drawer, setDrawer] = useState(()=>correctionDemo && page==='statements' ? {type:'statement',id:initialData.statements.filter(s=>s.rootId==='ST-2026-10-10218'&&s.status!=='已撤销').sort((a,b)=>b.version-a.version)[0]?.id} : null);
  const [toasts, setToasts] = useState([]);
  const P=window.CreditPolicy;
  const [simTime, setSimTime] = useState(data.clock || "2026-11-17 10:00");
  const [statementDetailTab, setStatementDetailTab] = useState("账单信息");
  const [statementDetailMode, setStatementDetailMode] = useState("汇总");
  const [creditRepaymentPage, setCreditRepaymentPage] = useState(0);
  const [tweaks, setTweak] = useTweaks(window.__POSTPAID_TWEAK_DEFAULTS || { accent: "#147c72", density: "regular", tableFontSize: 13 });

  useEffect(() => {
    if(!sharedStore){try{localStorage.setItem(storageKey,JSON.stringify(data));}catch{setSaveStatus('本地保存失败');}return;}
    const s=store.current;
    if(s.saved===data)return;
    let current=true;
    setSaveStatus('保存中…');
    s.queue=s.queue.then(async()=>{
      if(!current)return;
      const response=await fetch(stateUrl,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:s.revision,data})});
      if(response.status===409||response.status===422){
        const message=response.status===422?(await response.json()).error:'其他页面已更新，请重新核对';
        const fresh=await fetch(stateUrl,{cache:'no-store'}).then(r=>r.json());
        if(current&&fresh.data){const restored=normalizeSettlementTerms(fresh.data);s.revision=fresh.revision;s.saved=restored;setData(restored);setSaveStatus(`本次未保存：${message}`);toast(message,'warn');}return;
      }
      if(!response.ok)throw Error(response.status);
      s.revision=(await response.json()).revision;
      s.saved=data;
      if(current)setSaveStatus('已保存到本机数据库');
    }).catch(()=>{if(current)setSaveStatus('服务保存失败');});
    return ()=>{current=false;};
  },[data,retrySave]);
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", tweaks.accent || "#147c72");
    document.documentElement.style.setProperty("--table-font-size", `${tweaks.tableFontSize || 13}px`);
    document.documentElement.dataset.density = tweaks.density || "regular";
  }, [tweaks]);

  const isPortal = role === "enterprise";
  const isDeveloper = role === "developer";
  const permissions = ROLES[role]?.permissions || [];
  const can = (permission) => role === "observer" ? false : permissions.includes(permission);
  const platformPages = NAV.flatMap(g => g.items.map(i => i.id));
  const allowedPages = isPortal ? ["statements", "receivables", "expenses"] : isDeveloper ? ["usage"] : role==='statementReviewer' ? ['statements'] : role === "tech" ? ["overview", "exceptions"] : platformPages;
  const pageInfo = TITLES[page] || TITLES.overview;
  const activeRole = ROLES[role] || ROLES.approver;
  const mayRevise = s => {
    if (s.status==='已退回待修改') {
      const owner=s.submitter || s.handler;
      return owner ? owner===role : can('statement');
    }
    return can('statement') && (reviewableStatus(s.status) || (s.status==='待发布' && !s.submitter));
  };
  const workflowModal = (kind,s) => {
    const initial={reason:s.correctionReason || '',amounts:s.submittedAmounts || {}};
    if(kind==='revise-statement' && s.replacesId && !s.submittedAmounts){
      const base=data.statements.find(x=>x.id===s.replacesId);
      initial.amounts=Object.fromEntries(s.details.slice(base.details.length).filter(x=>x.sourceIndex!=null).map(x=>[x.sourceIndex,x.amount]));
    }
    setModal({kind,item:s,simTime,initial:kind==='revise-statement'?initial:{},submitterLabel:ROLES[s.submitter]?.label});
  };
  const pendingTask=data.receipts.find(r=>['待处理','处理中'].includes(r.taskStatus));
  React.useEffect(()=>{if(!pendingTask)return;const {id,taskStatus}=pendingTask;const timer=setTimeout(()=>setData(p=>taskStatus==='处理中'?ReceiptPolicy.allocate(p,id,simTime):{...p,receipts:p.receipts.map(x=>x.id===id&&x.taskStatus==='待处理'?{...x,taskStatus:'处理中'}:x)}),180);return ()=>clearTimeout(timer);},[pendingTask?.id,pendingTask?.taskStatus,simTime]);
  const accountFor = (merchantId) => data.accounts.find(a => a.merchantId === merchantId);
  const requestMerchantName = (id) => accountFor(id)?.merchant || data.prospects.find(p=>p.merchantId===id)?.name || data.requests.find(r => r.merchantId === id)?.merchant || data.statements.find(s => s.merchantId === id)?.merchant || id || "—";
  const effectiveLimit = (a) => a?.status === "生效中" ? Number(a?.baseLimit || 0) + (a?.tempLimit && (!a.tempEffectiveAt || a.tempEffectiveAt <= simTime) && a.tempUntil && a.tempUntil > simTime ? Number(a.tempLimit) : 0) : 0;
  const creditRemaining = (a) => effectiveLimit(a) - Number(a?.used || 0) - Number(a?.reserved || 0);
  const overdueFor = (a) => {
    if (!a) return 0;
    return data.receivables.filter(r => r.merchantId === a.merchantId && r.dueAt < simTime).reduce((sum, r) => sum + outstandingAmount(r), 0);
  };
  const toast = (text, tone = "good") => {
    const id = Date.now() + Math.random();
    setToasts(prev => [{ id, text, tone }, ...prev].slice(0, 3));
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3500);
  };
  const commit = (action, detail, reducer) => {
    const actor = activeRole.label.split(" · ")[0];
    setData(prev => {
      const next = reducer(prev);
      if (!next) return prev;
      const entry = { id: makeId("LG"), time: simTime, actor, role: activeRole.title, object: action, action: detail.split("｜")[0], detail: detail.split("｜").slice(1).join("｜") || detail };
      return { ...next, audit: [entry, ...(next.audit || prev.audit || [])].slice(0, 250) };
    });
  };
  const navigate = (id) => {
    setReversalReceipt(null);
    setAdjustmentTab(id==='reversalQueue'?'reversal':'refund');
    if(id==='reversalQueue')id='adjustments';
    setPage(id); setQuery(""); setStatusFilter("全部状态"); setCreditApplicationFilter("全部申请状态"); setDrawer(null);
    try { window.history.replaceState(null, "", `#${id}`); } catch (e) {}
  };
  const changeRole = (next) => {
    setModal(null);
    setRole(next);
    if (next === 'enterprise'||next==='statementReviewer') navigate('statements');
    else if (next === "developer") navigate("usage");
    else if (next === "tech") navigate("exceptions");
    else navigate("overview");
  };
  const resetDemo = () => {
    if(sharedStore && !window.confirm('重置共享测试数据？所有浏览器将使用重置后的数据。'))return;
    if(!sharedStore)localStorage.removeItem(storageKey); setData(correctionDemo ? correctionSample() : withMonthlyReviewSample(seedData())); setRole(correctionDemo?'finance':'approver'); setPortalMerchantId("MCH-10028"); setSimTime("2026-11-17 10:00"); navigate(correctionDemo?'statements':'overview'); toast("演示数据已重置。", "good");
  };
  const exportCsv = (name, rows) => {
    const text = rows.map(row => row.map(v => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href);
    commit(`导出 ${name}`, "演示导出｜本地生成完整数据文件，不连接服务端。", p => p);
    toast("已生成演示 CSV 文件。", "good");
  };
  function reportableRecords() {
    const sources=can('exception-finance') ? [
      ['receipt','到账归属异常',data.receipts], ['receivable','信用账款核对异常',data.receivables],
      ['creditBill','信用账款核对异常',data.creditBills], ['statement','月度对账异常',data.statements],
      ['refund','消费退款异常',data.refunds], ['reversal','资金冲正异常',data.reversals]
    ] : can('exception-tech') ? [
      ['call','计费待核对',data.calls], ['allocation','抵欠执行异常',data.receipts.filter(r=>r.taskId||r.taskStatus)]
    ] : [];
    return sources.flatMap(([kind,type,rows])=>rows.map(r=>{
      const businessId=r.id||r.callId, merchantId=r.currentMerchantId||r.sourceMerchantId||r.merchantId;
      const merchant=requestMerchantName(merchantId);
      return {value:`${kind}:${businessId}`,label:`${type} · ${businessId} · ${merchant}`,businessId,type,merchantId,merchant};
    }));
  }
  function reportException(source='') {
    const records=reportableRecords();
    setModal({kind:'report-exception',records,initial:{source,severity:'中',dueAt:nowInput(window.afterCalendarDaysAtEnd(simTime,1))}});
  }
  function submitModal(m, values) {
    if(m.kind==='report-exception') {
      const source=reportableRecords().find(r=>r.value===values.source);
      const summary=values.summary?.trim(),dueAt=stampFromInput(values.dueAt);
      if(!source||!summary||!['高','中','低'].includes(values.severity)||!dueAt||dueAt<=simTime){toast('请选择有效的业务记录、填写问题说明，并设置未来的处理时限。','warn');return;}
      const sameOpenIssue=x=>x.businessId===source.businessId && x.type===source.type && x.summary===summary && x.status!=='已关闭';
      if(data.exceptions.some(sameOpenIssue)){toast('该业务记录的相同问题已有未关闭工单。','warn');return;}
      const owner=activeRole.label.split(' · ')[0];
      const item={id:makeId('EX-2026'),type:source.type,businessId:source.businessId,merchant:source.merchant,merchantId:source.merchantId,ownerRole:role,owner,openedAt:simTime,dueAt,severity:values.severity,status:'待处理',summary,resolution:'',reportedBy:owner};
      commit(`异常 ${item.id}`,`人工登记异常｜关联 ${source.businessId}；${summary}`,p=>p.exceptions.some(sameOpenIssue)?null:{...p,exceptions:[item,...p.exceptions]});
      setModal(null);navigate('exceptions');toast(`异常 ${item.id} 已进入待处理队列。`);return;
    }
    if(m.kind==='authorize-extension') {if(approveRequest(m.item.id,true,'',values))setModal(null);return;}
    if(m.kind==='reject-credit') {const note=values.approvalNote?.trim();if(!note){toast('请填写驳回原因。','warn');return;}approveRequest(m.item.id,false,note);setModal(null);return;}
    if (m.kind === "set-time") {
      const nextTime = stampFromInput(values.simTime);
      const matured = data.requests.filter(r=>r.status==="已通过待生效"&&P.minute(r.effectiveAt)<=P.minute(nextTime));
      setSimTime(nextTime);
      {
       setData(prev=>{
         const accounts=prev.accounts.map(a=>({...a}));
         const requests=prev.requests.map(r=>({...r}));
          matured.forEach(req=>{
            const a=accounts.find(x=>x.merchantId===req.merchantId);
            if(!a)return;
            const row=requests.find(x=>x.id===req.id);
            const debt=prev.receivables.filter(r=>r.merchantId===a.merchantId&&r.dueAt<nextTime).reduce((s,r)=>s+outstandingAmount(r),0);
            const reason=extensionBillIssue(req,prev.receivables,nextTime)||P.validate(a,req,requests,nextTime,debt);
            if(reason){row.status='未生效';row.failureReason=reason;if(a.status==='待生效'&&req.type==='授信开通')a.status='未开通';return;}
            P.apply(a,req);row.status='已通过并生效';row.activatedAt=nextTime;
          });
          let billedCount = 0;
          let prebillingCount = 0;
          const statements=prev.statements.map(statement=>{
            const updated=statementAtSimTime(statement,nextTime);
            const billingAt = statementBillingAt(statement.period);
            if (!statementIsPublished(statement) && billingAt) {
              if (billingAt <= nextTime && statement.generatedAt !== billingAt) billedCount++;
              if (billingAt > nextTime && statement.generatedAt) prebillingCount++;
            }
            return updated;
          });
          const log={id:makeId("LG"),time:nextTime,actor:"系统",role:"系统任务",object:"模拟时间与月度出账调度",action:"调整模拟时间",detail:`${matured.length} 笔已批准申请到达生效时间；${billedCount} 份账单到达出账时间，${prebillingCount} 份账单进入出账前只读期。`};
          for(const a of accounts){if(['生效中','已暂停'].includes(a.status)&&P.minute(a.expiresAt)<P.minute(nextTime))a.status='已到期';if(a.extension?.status==='生效中'&&!P.activeExtension(a,nextTime))a.extension={...a.extension,status:'已结束'};}
          return {...prev,clock:nextTime,accounts,requests,statements,audit:[log,...prev.audit].slice(0,250)};
        });
      }
      setModal(null); toast(`模拟时间已调整为 ${nextTime}${matured.length?`；${matured.length} 笔已批准申请到达生效时间。`:"。"}`, "good"); return;
    }
    if (m.kind === "credit-request") {
      if (!can("request")) { toast("当前身份无权提交授信申请。", "warn"); return; }
      const merchantId = values.merchantId;
      const existingAccount = data.accounts.find(a=>a.merchantId===merchantId);
      const prospect = data.prospects.find(p=>p.merchantId===merchantId);
      if (!existingAccount && !prospect) { toast("企业不在商务受理的客户名单中，不能创建授信申请。", "warn"); return; }
      if (data.requests.some(r=>r.merchantId===merchantId&&P.pending(r)&&(m.action!=='延停'||r.type==='延停'))) { toast("该企业已有在途申请，请勿重复创建。", "warn"); return; }
       if ((!existingAccount || existingAccount.status === "未开通") && values.type !== "授信开通") { toast("未开通企业的新申请事项必须为“授信开通”。", "warn"); return; }
       if (m.action==='延停') {
         const start=values.effectiveAt?.slice(0,10),end=values.expiresAt?.slice(0,10);
         if(!start||!end||end<start){toast('请检查延停有效期。','warn');return;}
         values={...values,effectiveAt:start===simTime.slice(0,10)?simTime:`${start} 00:00`,expiresAt:`${end} 23:59`};
       }
       if (values.effectiveAt && values.expiresAt && values.expiresAt <= values.effectiveAt) { toast("失效时间必须晚于生效时间。", "warn"); return; }
        const req = { id: makeId("AP-2026"), merchantId, merchant: requestMerchantName(merchantId), type: values.type, amount: Number(values.amount), applicant: "陈予安", applicantRole: "商务运营", submittedAt: simTime, stage: "approval", status: "待授权审批", effectiveAt: stampFromInput(values.effectiveAt), expiresAt: stampFromInput(values.expiresAt), purpose: values.purpose, summaryCycle: values.summaryCycle, billingRule: values.billingRule, paymentRule: values.paymentRule, verificationEvidence: values.verificationEvidence, contractAgreement: values.contractAgreement, businessContact: values.businessContact, financeContact: values.financeContact };
        if (req.type === "额度调整" && existingAccount) req.expiresAt = existingAccount.expiresAt;
        if (req.type === "额度调整" && existingAccount) req.previousBaseLimit = existingAccount.baseLimit;
       if(m.initialRequest){const original=data.requests.find(r=>r.id===m.initialRequest.id);if(!canRetry(original)||original.merchantId!==merchantId||original.type!==req.type){toast('该申请当前不能重新提交。','warn');return;}req.previousRequestId=original.id;}
       if(req.type!==m.action || (m.initial?.merchantId && m.initial.merchantId!==merchantId)) {toast('申请入口与事项不符。','warn');return;}
       if(P.minute(req.effectiveAt)<P.minute(simTime)){toast('生效时间不能早于当前时间。','warn');return;}
       if(['临时额度','延停'].includes(req.type)) req.operation=(req.type==='临时额度'?P.activeTemp:P.activeExtension)(existingAccount,simTime)?'调整':'新增';
       if(m.adjustmentSource) req.adjustsRequestId=m.adjustmentSource.id;
       else if(req.operation==='调整') req.adjustsRequestId=data.requests.find(r=>r.type===req.type && r.merchantId===merchantId && businessState(r)==='生效中')?.id;
       if(req.type==='延停') {
         const limit=Number(values.totalCreditLimit);
         if(!Number.isFinite(limit)||limit<=0||!Number.isSafeInteger(amountInCents(limit))||centsToAmount(amountInCents(limit))!==limit){toast('请填写大于零的总信用额度上限，最多两位小数。','warn');return;}
         Object.assign(req,{amount:0,totalCreditLimit:limit,repaymentPlan:values.repaymentPlan?.trim(),selectedBillId:values.billId,billIds:[values.billId]});
         if(!req.selectedBillId || !req.repaymentPlan || !req.purpose?.trim() || extensionBillIssue(req,data.receivables,simTime)){toast('请选择本企业逾期未清账单并填写回款计划、申请原因。','warn');return;}
       }
       const reason=P.validate(existingAccount,req,data.requests,simTime,overdueFor(existingAccount));if(reason){toast(reason,'warn');return;}
       if(!P.monetary(req.type)) req.amount=0;
       if(!sharedStore)try {localStorage.setItem('postpaid-credit-capacity-check',JSON.stringify({...data,requests:[req,...data.requests]}).slice(JSON.stringify(data).length-4096));localStorage.removeItem('postpaid-credit-capacity-check');} catch {toast('本地存储空间不足，请选择较小附件后重试。','warn');return;}
       const evidenceNames = (values.verificationEvidence || []).map(file => file.name).join("、") || "—";
       const contractNames = (values.contractAgreement || []).map(file => file.name).join("、") || "—";
       commit(`授信申请 ${req.id}`, `提交｜${req.type} ¥${req.amount.toLocaleString()}；核验依据：${evidenceNames}；合同/协议：${contractNames}；尚未生效。`, p => {
        const account = p.accounts.find(a=>a.merchantId===merchantId);
        const createdAccount = account ? null : { id: makeId("CR-DRAFT"), merchantId, merchant: prospect.name, legalName: prospect.name, status: "未开通", baseLimit: 0, tempLimit: 0, tempUntil: "", used: 0, reserved: 0, cash: Number(p.prospects.find(x=>x.merchantId===merchantId)?.cashBalance||0), overdue: 0, unbilled: 0, effectiveAt: req.effectiveAt, expiresAt: req.expiresAt, dueRule: "待审批配置", extension: null, contact: "申请资料待核验" };
        return { ...p, accounts: createdAccount ? [createdAccount, ...p.accounts] : p.accounts, prospects: p.prospects.filter(x=>x.merchantId!==merchantId), requests: [req, ...p.requests] };
      });
      setModal(null); toast("申请已提交至独立授权审批。", "good"); return;
    }
    if (m.kind.startsWith("receipt-")) return window.handleReceipt(m,values,{data,can,role,actor:activeRole.label.split(" · ")[0],simTime,makeId,commit,toast,close:()=>{setModal(null);setDrawer(null);}});
    if (m.kind === "refund-request") {
      if (!can("refund")) { toast("当前身份没有退款申请权限。", "warn"); return; }
      const call = m.item;
      const amount = Number(values.amount);
      const difference=m.differenceId && window.correctionRefundRows(data).find(r=>r.key===m.differenceId && r.call?.callId===call.callId);
      const available = m.differenceId ? difference?.available||0 : refundAvailable(data, call);
      if (amount <= 0 || amount > available) { toast("申请金额超过剩余可退金额，请刷新后重试。", "warn"); return; }
      if(!values.reason || !values.evidence?.trim() || !values.description?.trim() || (!difference && !values.sourceRef?.trim())){toast("请填写退款依据及来源记录。","warn");return;}
      const refund = { id: makeId("RF-2026"), callId: call.callId, merchantId: call.merchantId, merchant: call.merchant, originalAmount: call.amount, requestedAmount: amount, status: "待授权审批", requester: activeRole.label.split(' · ')[0], requestedAt: simTime, reason: values.reason, description:values.description.trim(), sourceRef:values.sourceRef.trim(), evidence:values.evidence.trim(), receivableId: call.receivableId,source:difference?'对账差异':values.source,differenceId:difference?.key,statementId:difference?.statement.id,reducedDebt:difference?.reducedDebt };
      const check=buildRefundPlan(data,refund,simTime);
      if(check.error){toast(check.error,'warn');return;}
      refund.applicationPlan=check.plan;
      refund.sourceSnapshot=window.refundSourceSnapshot(data,call,difference);
      commit(`退款申请 ${refund.id}`, `提交授权审批｜原调用 ${call.callId}；申请 ${money(amount)}；可退上限 ${money(available)}。${values.reason}`, p => JSON.stringify(buildRefundPlan(p,refund,simTime).plan)!==JSON.stringify(check.plan)?null:({ ...p, refunds: [refund, ...p.refunds] }));
      setModal(null); toast("退款申请已提交；待独立授权审批前不会改动账户资金。", "good"); return;
    }
    if (m.kind === "approve-refund" || m.kind === "reject-refund") {
      decideRefund(m.item.id, m.kind === "approve-refund", values.approvalNote,values.reviewSignature);
      setModal(null); setDrawer(null); return;
    }
    if (m.kind === "reversal-request") {
      if (!can("reversal")) { toast("仅财务审核角色可申请资金冲正。", "warn"); return; }
      const receipt = m.item;
      if ((data.rechargeRefunds||[]).some(r=>r.receiptId===receipt?.id && r.status!=='已驳回')) {toast('该到账有关联退款，不能直接冲正，请先核对退款记录。','warn');return;}
      if (!receipt || !ReceiptPolicy.done(receipt) || receipt.pendingReversalId) { toast("该到账已冲正、未完成或已有冲正申请，不可重复提交。", "warn"); return; }
      const sourceMerchantId = receipt.currentMerchantId || receipt.merchantId;
      if (values.reversalType === "distribution_error" && (!values.targetMerchantId || values.targetMerchantId === sourceMerchantId)) { toast("分配纠错必须选择不同于当前归属的正确商户。", "warn"); return; }
      const reversal = { id: makeId("RV-2026"), receiptId: receipt.id, type: values.reversalType, sourceMerchantId, targetMerchantId: values.reversalType === "distribution_error" ? values.targetMerchantId : "", amount: receipt.amount, status: "待财务审核", requester: activeRole.label.split(' · ')[0], requestedAt: simTime, reason: values.reason, evidence: values.evidence };
      commit(`冲正申请 ${reversal.id}`, `提交财务审核｜到账 ${receipt.id}；类型 ${values.reversalType === "distribution_error" ? "仅分配错误" : "到账记录本身错误"}；受影响金额 ${money(receipt.amount)}。${values.reason}`, p => ({ ...p, reversals: [reversal, ...p.reversals], receipts: p.receipts.map(r => r.id === receipt.id ? { ...r, pendingReversalId: reversal.id, lockedForReversal: true } : r) }));
      setModal(null); setDrawer(null); toast("冲正申请已提交，受影响到账已标记锁定；余额待审批通过后原子调整。", "good"); return;
    }
    if (m.kind === "approve-reversal" || m.kind === "reject-reversal") {
      decideReversal(m.item.id, m.kind === "approve-reversal", values.approvalNote);
      setModal(null); setDrawer(null); return;
    }
    if (["review-credit-bill","publish-credit-bill"].includes(m.kind) && m.item.type === "自然月账款") return;
    if (m.kind === "review-credit-bill") {
      if (!can("statement")) { toast("仅财务审核角色可审核信用账款。", "warn"); return; }
      const bill = m.item;
      const passed = values.reviewResult === "pass";
      commit(`信用账款 ${bill.id}`, `${passed ? "审核通过，待正式发布" : "审核退回补充"}｜${values.reviewNote}`, p => {
        const exceptions = passed ? p.exceptions : [{ id: makeId("EX-2026"), type: "信用账款核对异常", merchant: bill.merchant, merchantId: bill.merchantId, businessId: bill.id, ownerRole: "finance", owner: "沈清禾", status: "待处理", severity: "中", openedAt: simTime, dueAt: window.afterCalendarDaysAtEnd(simTime, 1), summary: values.reviewNote, resolution: "" }, ...p.exceptions];
         return { ...p, exceptions, creditBills: p.creditBills.map(x => x.id === bill.id ? { ...x, status: passed ? "审核通过待发布" : "退回补充", reviewNote: values.reviewNote, reviewer: "沈清禾", reviewedAt: simTime } : x) };
      });
       setModal(null); setDrawer(null); toast(passed ? "审核通过，账款进入审核通过待发布；尚未形成正式付款义务。" : "账款已退回并创建财务异常，未形成正式付款义务。", "good"); return;
    }
    if (m.kind === "publish-credit-bill") {
      if (!can("statement")) { toast("仅财务审核角色可发布正式信用账款。", "warn"); return; }
      const bill = m.item;
      if (bill.status !== "审核通过待发布") { toast("该账款尚未完成财务核对，不能发布。", "warn"); return; }
      const originalDue = data.receivables.find(r => r.id === bill.originalBillId)?.dueAt || "";
      const minDue = window.afterCalendarDaysAtEnd(simTime, 12);
      const dueAt = originalDue > minDue ? originalDue : minDue;
      commit(`信用账款 ${bill.id}`, `正式发布｜${money(bill.amount)}；付款截止 ${dueAt}；${values.publishNote}`, p => {
         const relatedStatement = p.statements.find(s => s.id === bill.relatedStatement) || p.statements.find(s => s.merchantId === bill.merchantId && s.period === bill.period && s.status !== "已替换");
         const receivable = { id: bill.id, merchantId: bill.merchantId, merchant: bill.merchant, period: bill.period, billingRootId: bill.billingRootId || relatedStatement?.rootId || "", statementId: bill.relatedStatement || relatedStatement?.id || "", amount: bill.amount, paid: 0, dueAt, status: "待付款", publishedAt: simTime, rule: bill.type === "补充账款" ? "补充账款：原截止与发布后第 12 个自然日取较晚" : "按授信规则", sourceBillId: bill.id, originalBillId: bill.originalBillId };
        return {
          ...p,
          receivables: [receivable, ...p.receivables],
          creditBills: p.creditBills.map(x => x.id === bill.id ? { ...x, billingRootId: receivable.billingRootId, relatedStatement: receivable.statementId, status: "已发布", publishedAt: simTime, dueAt, receivableId: receivable.id, publishNote: values.publishNote } : x),
          accounts: p.accounts.map(a => a.merchantId === bill.merchantId ? { ...a, unbilled: Math.max(0, Number(a.unbilled || 0) - bill.amount) } : a)
        };
      });
      setModal(null); setDrawer(null); toast("正式信用账款已发布；已创建付款记录，未改写月度对账单或原账款。", "good"); return;
    }
    if (['return-statement','revise-statement','cancel-correction'].includes(m.kind)) {
      const s=data.statements.find(item=>item.id===m.item.id);
      if (!s || s!==m.item || statementIsPublished(s) || statementIsPrebilling(s,simTime) || s.version!==latestStatementVersion(data.statements,s.rootId||s.id)) {toast('账单已变化，请重新打开。','warn');return;}
      const note=String(values.reason||'').trim();
      if (!note) {toast('请填写原因或核实依据。','warn');return;}
      const event={actor:activeRole.label,at:simTime,note,from:s.status,before:submissionSnapshot(s)};
      let patch, adjustment, cancel=false;
      if (m.kind==='return-statement') {
        if (!can('statement') || !s.replacesId || !ROLES[s.submitter] || !['待财务核对','待发布'].includes(s.status) || !values.problem?.trim()) return;
        Object.assign(event,{action:'退回修改',handler:s.submitter,problem:values.problem.trim()});
        patch={status:'已退回待修改',returnReason:note,returnedBy:event.actor,returnedAt:simTime,handler:event.handler,problem:event.problem};
      } else if (m.kind==='cancel-correction') {
        if (!s.replacesId || s.status!=='已退回待修改' || !(mayRevise(s)||can('statement'))) return;
        event.action='撤销本次更正';patch={status:'已撤销'};cancel=true;
      } else {
        if (!mayRevise(s)) return;
        const revision=draftRevision(s,data,values.amounts,note,simTime);
        if (revision.impact.issue){toast(revision.impact.issue,'warn');return;}
        const next=revision.next;
        const different=JSON.stringify(s.details.map(d=>[d.sourceIndex,d.amount]))!==JSON.stringify(next.details.map(d=>[d.sourceIndex,d.amount]));
        if(!different && note===s.correctionReason){toast('请修改明细或补充新的核实依据。','warn');return;}
        event.action='重新送审';event.after=submissionSnapshot(next);event.paid=revision.impact.paid;event.remaining=revision.impact.newRemaining;
        patch={...submissionSnapshot(next),status:'待财务核对',firstSubmission:s.firstSubmission||submissionSnapshot(s),correctionReason:note,submittedAmounts:values.amounts,handler:'',lastAmountEditor:different?role:s.lastAmountEditor};
        if(s.replacesId && revision.creditDelta){
          adjustment={id:s.relatedReceivableAdjustmentId||makeId('RA-2026'),merchantId:s.merchantId,merchant:s.merchant,period:s.period,billingRootId:s.rootId,statementId:s.id,receivableId:revision.impact.ledger?.id||'',amount:0,proposedAmount:revision.creditDelta,reason:note,status:'随更正版待审核',createdAt:simTime};
        }
        patch.relatedReceivableAdjustmentId=adjustment?.id||'';
        if(s.replacesId) patch.submitter=role;
      }
      const next={...s,...patch,reviewedSignature:'',reviewer:'',reviewedAt:'',reviewNote:'',workflow:[...(s.workflow||[]),event]};
      commit(s.id,`${event.action}｜${note}`,p=>{
        if(p.statements.find(x=>x.id===s.id)!==s)return null;
        let adjustments=p.receivableAdjustments||[];
        if(adjustment) adjustments=[adjustment,...adjustments.filter(a=>a.id!==adjustment.id)];
        else if(cancel || m.kind==='revise-statement') adjustments=adjustments.map(a=>a.id===s.relatedReceivableAdjustmentId?{...a,status:'已撤销'}:a);
        return {...p,statements:p.statements.map(x=>x===s?next:x),receivableAdjustments:adjustments,disputes:cancel?p.disputes.map(d=>d.correctionId===s.id && d.status==='账单更正中'?{...d,status:'待财务核查',correctionId:''}:d):p.disputes};
      });
      setModal(null);setDrawer(cancel?null:{type:'statement',id:s.id});toast(event.action+'已记录。','good');return;
    }
    if (m.kind === "review-statement") {
      if (!can("statement")) { toast("仅财务审核角色可审核月度对账单。", "warn"); return; }
      const statement = data.statements.find(item => item.id === m.item.id);
       const latestVersion = latestStatementVersion(data.statements, statement?.rootId || statement?.id);
       if (!statement || !reviewableStatus(statement.status) || statementIsPublished(statement) || statement.version !== latestVersion) { toast("该对账单已变更，请刷新后重新核对。", "warn"); return; }
      if (statementIsPrebilling(statement, simTime)) { toast("账期尚未到出账时间，月度账单目前为只读。", "warn"); return; }
        const reviewNote = String(values.reviewNote || "").trim();
        if (!reviewNote) { toast("请填写财务核对意见。", "warn"); return; }
      const preview = monthlyCreditPreview(statement, data, simTime);
      if(statement.lastAmountEditor===role){toast('请由另一名财务复核金额修改。','warn');return;}
      if (!statement.checksComplete || preview?.ready === false) { toast("请先处理预览中的校验异常。", "warn"); return; }
      commit(`对账单 ${statement.rootId || statement.id} V${statement.version}`, `财务审核通过｜${reviewNote}`, p => {
        const current = p.statements.find(item => item.id === statement.id);
        if (current !== statement || latestStatementVersion(p.statements, current.rootId || current.id) !== current.version || monthlyCreditPreview(current, p, simTime)?.ready === false) return null;
        const event={action:'审核通过',actor:activeRole.label,at:simTime,note:reviewNote,before:submissionSnapshot(current)};
        return { ...p, statements: p.statements.map(item => item === current ? { ...item, status: "待发布", reviewNote, reviewedSignature: settlementSignature(current, preview), reviewedPayable: preview?.amount, reviewer: activeRole.label, reviewedAt: simTime,workflow:[...(item.workflow||[]),event] } : item) };
      });
      setModal(null); setDrawer(null); toast("审核通过，对账单已进入待发布。", "good"); return;
    }
    if (m.kind === "publish-statement") {
      const requiredStatus = "待发布";
      if (!can("statement")) { toast("仅财务审核角色可发布正式对账单。", "warn"); return; }
      const statement = data.statements.find(item => item.id === m.item.id);
        const latestVersion = latestStatementVersion(data.statements, statement?.rootId || statement?.id);
       if (!statement || statement.status !== requiredStatus || statement.publishedAt || statement.version !== latestVersion || statementIsPrebilling(statement, simTime)) { toast("该对账单尚未通过财务审核或已被更新，不能发布。", "warn"); return; }
       if (!statement.checksComplete) { toast("主体或账务校验未通过，草稿不可发布。", "warn"); return; }
       const preview = monthlyCreditPreview(statement, data, simTime);
       if (!preview?.ready && statement.replacesId) { toast(preview?.impact?.issue || '缺少原版本，不能发布。','warn'); return; }
       const signature = settlementSignature(statement, preview);
       if (signature !== statement.reviewedSignature) { toast('结算依据已变化，请重新复核。','warn');return; }
       if (!statement.replacesId && !preview?.ready) { toast(`系统校验未通过，暂不能发布：${preview?.checks.filter(check => !check.passed).map(check => check.label).join("、") || "信用账款预览不可用"}。`, "warn"); return; }
       const publishNote = String(values.publishNote || values.reviewNote || "").trim();
       if (!publishNote) { toast("请填写正式发布记录。", "warn"); return; }
       commit(`对账单 ${statement.rootId || statement.id} V${statement.version}`, `发布正式版本｜对账金额 ${money(statement.amount)}；信用应付 ${money(preview?.amount || 0)}；${publishNote}`, p => {
          const current = p.statements.find(item => item.id === statement.id);
          const rootId = current?.rootId || current?.id;
          if (!current || current.status !== requiredStatus || current.publishedAt || latestStatementVersion(p.statements, rootId) !== Number(current.version || 0)) return null;
          const currentPreview = monthlyCreditPreview(current, p, simTime);
          if (!currentPreview?.ready) return null;
          if (settlementSignature(current, currentPreview) !== signature) return null;
           const prior = p.statements.find(item => item.id === current.replacesId) || p.statements.find(item => (item.rootId || item.id) === rootId && item.version < current.version);
           const creditBillId = currentPreview?.amount > 0 ? monthlyCreditId(current) : "";
           const dueAt = currentPreview?.dueAt || current.dueAt || "";
           const existingReceivable = currentPreview.impact?.ledger;
           const correctedGross = current.replacesId ? currentPreview.impact.newGross : Number(currentPreview?.creditGross || 0);
           const correctedOffset = current.replacesId ? Number(prior?.prebillOffsetAmount ?? current.prebillOffsetAmount ?? 0) : Number(currentPreview?.prebillOffset || 0);
           const correctedPayable = currentPreview.amount;
           const creditAmount = current.replacesId ? correctedPayable : Number(currentPreview?.amount || 0);
           const creditVersionChanged = Boolean(currentPreview.impact && currentPreview.impact.version !== currentPreview.impact.nextVersion);
           const accountVersion = existingReceivable ? Number(existingReceivable.accountVersion || 1) + (creditVersionChanged ? 1 : 0) : 1;
           const accountVersions = existingReceivable ? [...(existingReceivable.accountVersions || [{ version: Number(existingReceivable.accountVersion || 1), statementId: prior?.id || existingReceivable.statementId || "", statementVersion: Number(prior?.version || 1), creditGrossAmount: prior ? methodTotal(prior,'信用') : Number(existingReceivable.amount || 0), prebillOffsetAmount: Number(prior?.prebillOffsetAmount || 0), payableAmount: Number(existingReceivable.amount || 0), dueAt: existingReceivable.dueAt, effectiveAt: existingReceivable.publishedAt || simTime }]), ...(creditVersionChanged ? [{ version: accountVersion, statementId: current.id, statementVersion: Number(current.version || 1), creditGrossAmount: correctedGross, prebillOffsetAmount: correctedOffset, payableAmount: creditAmount, dueAt: existingReceivable.dueAt, adjustmentId: current.relatedReceivableAdjustmentId || "", reason: current.correctionReason || "月度对账单更正", effectiveAt: simTime }] : [])] : creditAmount > 0 ? [{ version: 1, statementId: current.id, statementVersion: Number(current.version || 1), creditGrossAmount: correctedGross, prebillOffsetAmount: correctedOffset, payableAmount: creditAmount, dueAt, adjustmentId: "", reason: "自然月账款正式发布", effectiveAt: simTime }] : [];
           if (existingReceivable && creditVersionChanged) {
             const i = accountVersions.length - 2;
             accountVersions[i] = { ...accountVersions[i], closedAt: simTime, paid: Number(existingReceivable.paid || 0), remaining: outstandingAmount(existingReceivable), paymentStatus: receivablePaymentStatus(existingReceivable, simTime), paymentRows: creditRepaymentRows(existingReceivable, prior, p), overpaymentBalance: existingReceivable.overpaymentBalance || 0 };
           }
           const stableCreditBillId = current.replacesId ? existingReceivable?.id || monthlyCreditId(current) : creditBillId;
           const creditBill = (creditAmount > 0 || existingReceivable) ? { ...(p.creditBills.find(b => b.id === stableCreditBillId) || {}), id: stableCreditBillId, merchantId: current.merchantId, merchant: current.merchant, period: current.period, billingRootId: rootId, type: "自然月账款", amount: creditAmount, accountVersion, accountVersions, status: "已发布", createdAt: existingReceivable?.publishedAt || current.generatedAt || simTime, sourceId: rootId, relatedStatement: current.id, originalBillId: "", dueAt: existingReceivable?.dueAt || dueAt, reviewNote: current.reviewNote || publishNote, reviewer: current.reviewer || "沈清禾", reviewedAt: current.reviewer ? current.reviewedAt : simTime, publishedAt: simTime, receivableId: stableCreditBillId, checks: { merchantVerified: true, periodPreserved: true, consumptionReconciled: true, pricingSnapshotValid: true, prebillOffsetsChecked: true, dueRuleValid: true } } : null;
           const receivable = creditBill ? { ...(existingReceivable || {}), id: stableCreditBillId, merchantId: current.merchantId, merchant: current.merchant, period: current.period, billingRootId: rootId, statementId: current.id, amount: creditAmount, paid: Number(existingReceivable?.paid || 0), accountVersion, accountVersions, overpaymentBalance: Math.max(0, Number(existingReceivable?.paid || 0) - creditAmount), dueAt: existingReceivable?.dueAt || dueAt, status: "待付款", publishedAt: existingReceivable?.publishedAt || simTime, rule: existingReceivable?.rule || (dueAt > current.dueAt ? "平台延迟出账：原截止与发布后第 12 个自然日取较晚" : "按授信规则"), sourceBillId: stableCreditBillId, originalBillId: "" } : null;
           const creditBillingStatus = current.replacesId ? (creditVersionChanged ? `信用账款 V${accountVersion} 已同步；原还款流水保留` : "更正版未改变信用应收") : creditBill ? "已同步生成待付款信用账款 V1" : currentPreview.creditGross > 0 ? "出账前抵欠已覆盖，无新增应收" : "无信用应收";
           const payableDelta = centsToAmount(amountInCents(creditAmount) - amountInCents(existingReceivable?.amount || 0));
           if (receivable) {
             receivable.overpaymentBalance = currentPreview.impact?.excess || 0;
             receivable.status = receivablePaymentStatus(receivable, simTime);
           }
          return {
            ...p,
             statements: p.statements.map(item => {
               if (item.id === current.id) return { ...item, status:'待确认', publishedAt:simTime, publisher:activeRole.label, reviewNote:current.reviewNote || publishNote, reviewer:current.reviewer || activeRole.label, reviewedAt:current.reviewedAt || simTime, publishNote, creditBillingStatus, creditBillId:stableCreditBillId, creditReceivableId:receivable?.id || '', creditGrossAmount:correctedGross, prebillOffsetAmount:correctedOffset, creditPayableAmount:creditAmount, creditDueAt:receivable?.dueAt || dueAt };
               if (item.id !== current.replacesId) return item;
               const row = monthlyCreditRow(item,p,simTime);
               return {...item,status:'已替换',closedCreditRow:row && {...row,statement:undefined,receivable:undefined}};
             }),
             creditBills: creditBill ? [creditBill, ...p.creditBills.filter(b => b.id !== creditBill.id)] : p.creditBills,
             receivables: receivable ? [receivable, ...p.receivables.filter(r => r.id !== receivable.id)] : p.receivables,
             receivableAdjustments: (p.receivableAdjustments || []).map(adjustment => adjustment.id === current.relatedReceivableAdjustmentId ? { ...adjustment, receivableId: receivable?.id || adjustment.receivableId, amount: payableDelta, status: "已生效", accountVersion, effectiveAt: simTime } : adjustment),
            accounts: p.accounts.map(account => {
              if (account.merchantId !== current.merchantId) return account;
              const periods = account.unbilledPeriods || [];
              const matches = row => row.period === current.period && row.billingRootId === rootId;
              const transferred = periods.filter(matches).reduce((sum,row)=>sum + Number(row.amount),0);
              if (current.replacesId) return { ...account, used: Math.max(0, Number(account.used || 0) + outstandingAmount(receivable) - outstandingAmount(existingReceivable)) };
              const revisionDelta=current.firstSubmission ? centsToAmount(amountInCents(methodTotal(current,'信用'))-amountInCents(methodTotal(current.firstSubmission,'信用'))) : 0;
              return { ...account, used:Math.max(0,Number(account.used||0)+revisionDelta), unbilledPeriods: periods.filter(row=>!matches(row)), unbilled: Math.max(0, account.unbilled - transferred) };
            }),
            disputes:p.disputes.map(d=>d.correctionId===current.id && d.status==='账单更正中'?{...d,status:'已更正待回复'}:d)
         };
       });
       setModal(null); setDrawer(null);
        toast(statement.replacesId ? "更正版已发布；信用账款按差额生成新版本，原账款编号及还款流水保留。" : preview.amount > 0 ? `对账单已发布，并同步生成信用账款 CB-${statement.period}-${statement.merchantId} V1，状态为待付款。` : "对账单已发布；无新增信用应收。", "good"); return;
    }
    if (m.kind === "confirm-statement") {
      const s = m.item;
       const current = latestStatementVersion(data.statements, s.rootId || s.id, true);
      if (isPortal && s.merchantId !== portalMerchantId) { toast("当前企业无权确认此对账单。", "warn"); return; }
      if (s.version !== current || s.status === "已替换" || !statementIsPublished(s)) { toast("此版本已被替换或尚未发布，请刷新后确认当前版本。", "warn"); return; }
      if (s.status !== "待确认") { toast("当前版本不处于待确认状态。", "warn"); return; }
      if (!isPortal) return;
      commit(`对账单 ${s.rootId} V${s.version}`, `企业确认｜${money(s.amount)}；仅确认本版费用，不代表付款。`, p => p.statements.find(x=>x.id===s.id)!==s?null:({ ...p, statements: p.statements.map(x => x===s ? { ...x, status: "已确认", confirmedBy: "王女士 · 企业管理员", confirmedAt: simTime } : x) }));
      setModal(null); setDrawer(null); toast("对账版本已确认；未改变付款或授信状态。", "good"); return;
    }
    if (m.kind === "submit-dispute") {
      const s = m.item;
       const current = latestStatementVersion(data.statements, s.rootId || s.id, true);
      if (isPortal && s.merchantId !== portalMerchantId) { toast("当前企业无权对该对账单提出异议。", "warn"); return; }
      if (s.version !== current || !statementIsPublished(s)) { toast("该版本已被替换或尚未发布，不能提交异议。", "warn"); return; }
      if (!isPortal || !['待确认','已确认'].includes(s.status) || !values.description?.trim()) return;
      if (data.disputes.some(d => d.statementId === s.id && d.status!=='已回复')) { toast("当前版本已有进行中的异议。", "warn"); return; }
      const dispute = { id: makeId("DS-2026"), statementId:s.id,statementRootId:s.rootId||s.id,merchantId:s.merchantId,merchant:s.merchant,period:s.period,priorStatus:s.status,title:values.description.trim().slice(0,42),status:'待财务核查',submittedBy:activeRole.label,submittedAt:simTime,description:values.description.trim(),reply:'' };
      commit(`异议 ${dispute.id}`, `企业提交异议｜${s.rootId} V${s.version}；${dispute.description}`, p => p.statements.find(x=>x.id===s.id)!==s?null:({ ...p, disputes: [dispute, ...p.disputes], statements: p.statements.map(x => x===s ? { ...x, status: "异议处理中", disputeId: dispute.id } : x) }));
      setModal(null); setDrawer(null); toast("异议已提交至财务核查；付款期限和调用限制不自动变更。", "good"); return;
    }
    if (m.kind === "reply-dispute") {
      if (!can("dispute")) { toast("仅财务审核角色可回复异议。", "warn"); return; }
      const dispute = m.item;
      const statement = data.statements.find(s => s.id === dispute.statementId);
      if (!canReplyDispute(dispute) || !statement || data.disputes.find(d=>d.id===dispute.id)!==dispute) return;
      if (values.nextStep==='correction' && dispute.status==='待财务核查') {
        const existing=data.statements.find(s=>s.replacesId===statement.id && s.status!=='已撤销');
        if (!existing) {setModal({kind:'create-correction',item:statement,dispute,initial:{reason:values.basis}});return;}
        commit(dispute.id,`关联更正版｜${existing.id}；${values.basis}`,p=>p.disputes.find(d=>d.id===dispute.id)!==dispute || p.statements.find(s=>s.id===existing.id)!==existing?null:{...p,disputes:p.disputes.map(d=>d===dispute?{...d,investigation:values.basis,correctionId:existing.id,status:statementIsPublished(existing)?'已更正待回复':'账单更正中'}:d)});
        setModal(null);toast('已关联更正版。','good');return;
      }
      if (!values.reply?.trim() || !values.basis?.trim()) return;
      const corrected=dispute.status==='已更正待回复';
      if (corrected && !statementIsPublished(data.statements.find(s=>s.id===dispute.correctionId))) return;
      commit(dispute.id,`财务发送回复｜${values.reply}`,p=>{
        if(p.disputes.find(d=>d.id===dispute.id)!==dispute)return null;
        const disputes=p.disputes.map(d=>d===dispute?{...d,status:'已回复',result:corrected?'账单已更正':'账单无误',basis:values.basis.trim(),reply:values.reply.trim(),proof:values.proof||[],repliedBy:activeRole.label,repliedAt:simTime}:d);
        const restore=!corrected && !disputes.some(d=>d.statementId===statement.id && d.status!=='已回复');
        return {...p,disputes,statements:p.statements.map(s=>restore && s.id===statement.id && s.status==='异议处理中'?{...s,status:dispute.priorStatus||(s.confirmedBy?'已确认':'待确认')}:s)};
      });
      setModal(null);toast('回复已发送。','good');return;
    }
    if (m.kind === "create-correction") {
      if (!can("statement")) { toast("仅财务审核角色可创建对账更正版。", "warn"); return; }
       const original = data.statements.find(item => item.id === m.item.id);
       const rootId = original?.rootId || original?.id;
        const latest = latestStatementVersion(data.statements, rootId);
        if (!original || !statementIsPublished(original) || Number(original.version || 0) !== latest) { toast("只能基于当前正式发布版本创建更正版，请刷新后重试。", "warn"); return; }
        const {entries,creditDelta,cashDelta,impact} = prepareFeeCorrection(original,data,values.amounts);
        if (impact.issue) { toast(impact.issue,'warn'); return; }
        if (!entries.length || !values.reason?.trim()) { toast('请填写更正原因和至少一笔非零差额。','warn'); return; }
        const nextVersion = 1+Math.max(latest,...data.statements.filter(x=>x.rootId===rootId).map(x=>Number(x.version)));
        const receivableAdjustment = creditDelta ? { id: makeId('RA-2026'), merchantId: original.merchantId, merchant: original.merchant, period: original.period, billingRootId: rootId, statementId: `${rootId}-V${nextVersion}`, receivableId: impact.ledger?.id || '', disputeId: m.dispute?.id || '', amount: 0, proposedAmount: creditDelta, reason: values.reason, status: '随更正版待审核', createdAt: simTime } : null;
        const add = (a,b) => centsToAmount(amountInCents(a) + amountInCents(b));
        const statement = { ...original, id: `${rootId}-V${nextVersion}`, rootId, version: nextVersion, status: '待财务核对', generatedAt: simTime,
          amount: impact.newTotal, adjustment:add(original.adjustment||0,add(cashDelta,creditDelta)),
          prepaidAdjustment:add(feeAmount(original,'现金'),cashDelta), postpaidAdjustment:add(feeAmount(original,'信用'),creditDelta),
          publishedAt: '', confirmedBy: '', confirmedAt: '', disputeId: '', relatedDisputeId: m.dispute?.id || '', relatedReceivableAdjustmentId: receivableAdjustment?.id || '', replacesId: original.id, correctionReason: values.reason.trim(), reviewNote: '', reviewer: '', reviewedAt: '', reviewedSignature: '',
          workflow:[],submitter:role,lastAmountEditor:'',handler:'',returnReason:'',firstSubmission:undefined,submittedAmounts:values.amounts,
          details: [...original.details,...entries.map(e=>({...e,service:'费用调整',version:`V${nextVersion}`,unit:'项',input:'—',cached:'—',output:'—',price:values.reason.trim()}))] };
        commit(`创建更正版 ${rootId} V${nextVersion}`, `创建草稿｜${values.reason}；信用应付差额 ${money(creditDelta)}`, p => latestStatementVersion(p.statements,rootId)!==latest || (m.dispute && p.disputes.find(d=>d.id===m.dispute.id)!==m.dispute) ? null : ({ ...p, statements: [statement, ...p.statements], receivableAdjustments: receivableAdjustment ? [receivableAdjustment, ...(p.receivableAdjustments || [])] : (p.receivableAdjustments || []), disputes: m.dispute ? p.disputes.map(d => d===m.dispute ? { ...d, status:'账单更正中',investigation:values.reason,correctionId:statement.id } : d) : p.disputes }));
      setModal(null); setDrawer(null); toast(`已创建 V${nextVersion} 更正草稿；发布后企业需重新确认。`, "good"); return;
    }
    if (m.kind === "resolve-exception") {
      const item = m.item;
      const canHandle = (item.ownerRole === "finance" && can("exception-finance")) || (item.ownerRole === "tech" && can("exception-tech"));
      if (!canHandle) { toast("当前身份不是该类异常的处理角色。", "warn"); return; }
      commit(`异常 ${item.id}`, `${values.result}｜${values.resolution}`, p => ({ ...p, exceptions: p.exceptions.map(x => x.id === item.id ? { ...x, status: values.result, resolution: values.resolution, resolvedAt: values.result === "已关闭" ? simTime : "" } : x) }));
      setModal(null); setDrawer(null); toast(`异常状态已更新为「${values.result}」。`, "good"); return;
    }
    setModal(null);
  }

  function approveRequest(id, approved, rejectionReason='',terms=null) {
    let req = data.requests.find(r => r.id === id);
    if (!req || !can("approve") || req.status!=='待授权审批') return;
    if(!approved&&!rejectionReason){setModal({kind:'reject-credit',item:req});return;}
    if (req.applicant === "林知远") { toast("提交人与审批人必须分离，不能审批本人提交的申请。", "warn"); return; }
    if(approved && req.selectedBillId){
      if(!terms){const config=accountFor(req.merchantId)?.extension;setModal({kind:'authorize-extension',item:req,initial:{amount:config?.riskCap||'',creditCap:config?.creditCap||'',scope:config?.scope||''}});return;}
      req={...req,amount:Number(terms.amount),creditCap:Number(terms.creditCap),scope:terms.scope?.trim()};
      if(!(req.amount>0 && req.creditCap>0 && req.creditCap<=req.amount && req.scope)){toast('请核定有效风险上限、信用新增上限和服务范围。','warn');return;}
    }
    const isEffective = P.minute(req.effectiveAt) <= P.minute(simTime);
    const reason=approved && (extensionBillIssue(req,data.receivables,simTime)||P.validate(accountFor(req.merchantId),req,data.requests,simTime,overdueFor(accountFor(req.merchantId))));if(reason){toast(reason,'warn');return;}
    commit(`申请 ${id}`, `${approved ? "授权审批通过" : "授权审批未通过"}｜${req.type}；${approved ? (isEffective ? "立即生效" : `待 ${req.effectiveAt} 生效`) : "不改变企业额度"}。`, p => {
      let accounts = p.accounts.map(a => ({ ...a }));
      if (approved) {
        const a = accounts.find(x => x.merchantId === req.merchantId);
        if (a) {
          if(isEffective) P.apply(a,req);
          else if(req.type==='授信开通' && a.status==='未开通') a.status='待生效';
        }
      }
      return { ...p, accounts, requests: p.requests.map(r => r.id === id ? { ...req, stage: "done", status: approved ? (isEffective ? "已通过并生效" : "已通过待生效") : "未通过", rejectionReason, approvedBy: "林知远", approvedAt: simTime } : r) };
    });
    toast(approved ? (isEffective ? "审批通过，变更已生效。" : "审批通过，等待到达生效时间。") : "审批未通过；企业现有授信保持不变。", "good");
    return true;
  }

  function decideRefund(id, approved, note,reviewSignature) {
    window.decideRefundWorkflow({ id, approved, note,reviewSignature,actor:activeRole.label.split(" · ")[0], data, can, commit, toast, simTime, money, makeId });
  }

  function decideReversal(id, approved, note) {
    window.decideReversalWorkflow({ id, approved, note, actor:activeRole.label.split(' · ')[0], data, can, commit, toast, simTime, money, makeId, requestMerchantName });
  }

  const latestOf=(id,type)=>data.requests.filter(r=>r.merchantId===id&&(!type||r.type===type)).sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt))[0];
  const canRetry=r=>r?.status==='未通过'&&can('request')&&latestOf(r.merchantId,r.type)?.id===r.id&&!data.requests.some(x=>x.merchantId===r.merchantId&&P.pending(x))&&P.allowed(accountFor(r.merchantId),r.type,simTime,overdueFor(accountFor(r.merchantId)));
  const retryButton=r=>canRetry(r)&&<Button size="btn-sm" onClick={e=>{e.stopPropagation();openNewRequest(r.merchantId,r.type,r);}}>修改后重新提交</Button>;
    const applicationSummary=r=>r&&<div className="table-sub"><Button size="btn-sm" onClick={e=>{e.stopPropagation();openRequest(r);}}>查看申请资料</Button></div>;
  const openNewRequest = (merchantId = "",action='授信开通',initialRequest=null,adjustmentSource=null) => {
    if (!can("request")) { toast("当前角色仅可查看，商务运营方可提交申请。", "warn"); return; }
     if (merchantId && data.requests.some(r=>r.merchantId===merchantId&&P.pending(r))) { toast("该企业已有在途授信申请，请先处理现有申请。", "warn"); return; }
     const eligibleIds=[...data.accounts,...data.prospects].filter(a=>!data.requests.some(r=>r.merchantId===a.merchantId&&P.pending(r)&&(action!=='延停'||r.type==='延停'))&&P.allowed(a,action,simTime,overdueFor(a))).map(a=>a.merchantId);
    if(merchantId&&!eligibleIds.includes(merchantId)){toast('当前账户不符合申请条件。','warn');return;}
    if(!eligibleIds.length){toast('暂无符合条件且无在途申请的企业。','warn');return;}
    setModal({ kind: 'credit-request',action,simTime,eligibleIds,initialRequest,adjustmentSource,initial:merchantId?{merchantId}:{},extensionBills,effectiveLimit });
  };
  const accountActions=a=>can('request')&&(a.status==='已关闭'?['授信开通']:['额度调整','恢复授信','暂停授信','关闭授信']).filter(t=>P.allowed(a,t,simTime,overdueFor(a))).map(t=><Button key={t} size="btn-sm" disabled={data.requests.some(r=>r.merchantId===a.merchantId&&P.pending(r))} title="存在在途申请时不可重复提交" onClick={e=>{e.stopPropagation();openNewRequest(a.merchantId,t);}}>{t==='授信开通'?'重新申请授信开通':P.label(t)}</Button>);
  const roleGate = (id) => {
    if (!allowedPages.includes(id)) return false;
    return true;
  };
  const pageSearch = (items, textFn) => items.filter(item => {
    const matchQ = !query || textFn(item).toLowerCase().includes(query.toLowerCase());
    const matchS = statusFilter === "全部状态" || item.status === statusFilter;
    return matchQ && matchS;
  });

  const openStatement = (s) => { setStatementDetailTab("账单信息"); setStatementDetailMode("汇总"); setDrawer({ type: "statement", id: s.id }); };
  const openSettlementReview = statement => { setStatementDetailTab("账单信息"); setStatementDetailMode("汇总"); setDrawer({ type: "statement", id: statement.id, reviewing: true }); };
  const openCreditDraft = statement => { setCreditRepaymentPage(0); setDrawer({ type: "creditDraft", id: statement.id }); };
  const openAccount = (a) => setDrawer({ type: "account", id: a.merchantId });
  function previewFile(f,id) {
    const ext=f.name.split('.').pop().toLowerCase();const mime={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'}[ext];
    if(!mime)return;
    try {const bytes=Uint8Array.from(atob(f.dataUrl.split(',')[1]),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:mime}));window.open(url,'_blank','noopener,noreferrer');setTimeout(()=>URL.revokeObjectURL(url),120000);commit(id,`查看附件｜${f.name}`,p=>p);} catch {toast('文件无法读取，请重新核对附件。','warn');}
  }
  const openReceipt = (r) => setDrawer({ type: "receipt", id: r.id });
  const openCreditBill = (b) => { setCreditRepaymentPage(0); setDrawer({ type: "creditBill", id: b.id }); };
  const openReceivable = (r) => { setCreditRepaymentPage(0); setDrawer({ type: "receivable", id: r.id }); };
  const openRequest = (r) => setDrawer({ type: "request", id: r.id });
  const openDispute = (d) => setDrawer({ type: "dispute", id: d.id });
  const openException = (x) => setDrawer({ type: "exception", id: x.id });

  const Header = () => <>
    <header className="topbar"><div className="crumbs"><span>运营工作台</span><span className="crumb-arrow">›</span><strong>{pageInfo[1]}</strong><span className="demo-pill">DEV · 评审模式</span></div><div className="top-actions">
      <Button onClick={() => setModal({ kind: "set-time", simTime })} icon="clock">模拟时间</Button>
      <select className="role-select" aria-label="切换演示身份" value={role} onChange={e => changeRole(e.target.value)}>{Object.entries(ROLES).map(([key, r]) => <option key={key} value={key}>{r.label}</option>)}</select>
      <span className="demo-pill">演示数据</span><span className="user-avatar">{activeRole.short}</span>
    </div></header>
    <div className="notice-bar"><Icon name="info" size={14} /><span role="status"><strong>演示沙箱</strong>　{saveStatus}</span>{saveStatus==='服务保存失败'&&<Button onClick={()=>setRetrySave(n=>n+1)}>重试保存</Button>}</div>
  </>;

  const renderSideNav = () => <aside className="sidebar">
    <div className="brand"><span className="brand-mark"><Icon name="pulse" size={20} /></span><div className="brand-copy"><div className="brand-title">智算</div><div className="brand-subtitle">企业运营中心</div></div></div>
    <div className="workspace-label">WORKSPACE　内部管理</div>
    <nav className="nav-list" aria-label="主导航">{NAV.map(group => {
      const items = group.items.filter(item => allowedPages.includes(item.id));
      if (!items.length) return null;
      return <React.Fragment key={group.group}><div className="nav-group-label">{group.group}</div>{items.map(item => <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => navigate(item.id)}><Icon name={item.icon} size={16} /><span>{item.label}</span></button>)}</React.Fragment>;
    })}
    {isDeveloper && <button className={`nav-item ${page === "usage" ? "active" : ""}`} onClick={() => navigate("usage")}><Icon name="pulse" size={16} /><span>调用与用量</span></button>}
    {isPortal&&<button className={`nav-item ${page==='expenses'?'active':''}`} onClick={()=>navigate('expenses')}><Icon name="ledger" size={16}/><span>费用明细</span></button>}
    </nav>
    <div className="sidebar-spacer"></div>
    <div className="sandbox-card"><div className="sandbox-line"><span className="sandbox-dot"></span>演示沙箱运行中</div><div className="sandbox-note">SAMPLE DATA · LOCAL ONLY<br />Asia/Shanghai · CNY</div></div>
    {!isPortal && !isDeveloper && <button className="reset-button" onClick={resetDemo}>重置演示数据</button>}
  </aside>;

  function PageHead({ actions }) {
    return <div className="page-head"><div><div className="page-eyebrow">{pageInfo[0]}</div><h1 className="page-title">{pageInfo[1]}</h1><p className="page-description">{pageInfo[2]}</p></div><div className="head-actions">{actions}</div></div>;
  }

  function CreditMeter({ account }) {
    return React.createElement(window.CreditMeterVisual, { account, effectiveLimit, creditRemaining, shortMoney });
  }

  function Dashboard() {
    return React.createElement(window.DashboardPage, { data, role, actor:activeRole.label.split(' · ')[0], can, simTime, statementBillingAt, openNewRequest, openCreditBill, navigate, effectiveLimit, creditRemaining, overdueFor, money, shortMoney });
  }

  function CustomerPoolPage() {
    const items = pageSearch(data.prospects || [], p => `${p.name} ${p.merchantId} ${p.owner} ${p.note}`);
    return <><PageHead actions={<Button onClick={()=>exportCsv("enterprise-customer-pool.csv", [["企业","商户 ID","客户状态","现有结算方式","授信申请状态","商务负责人","说明"], ...items.map(p=>[p.name,p.merchantId,p.customerStatus,p.settlementMode,p.creditApplicationStatus,p.owner,p.note])])} icon="download">导出客户名录</Button>} />
      <div className="grid grid-3" style={{marginBottom:14}}><Metric label="企业客户名录" value={`${items.length}`} foot="来源为既有企业客户基础信息" icon="building"/><Metric label="未申请授信" value={`${items.filter(p=>p.creditApplicationStatus==="未申请授信").length}`} foot="不生成授信账户或信用额度" icon="credit"/><Metric label="授信台账关联" value="0" foot="客户提出申请并由商务录入后才建档" icon="lock"/></div>
      <Panel title="企业客户名录 · 未申请授信" subtitle="本页为独立客户基础名录示例，不属于授信台账；不会因客户存在于平台而自动创建授信记录。" icon="building" flush>
        <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder="查询企业名称 / 商户 ID / 商务负责人" onChange={e=>setQuery(e.target.value)}/></div><Button onClick={()=>setQuery("")}>重置</Button></div><div className="toolbar-right"><Badge tone="neutral">不含资金 / 授信信息</Badge></div></div>
        <div className="table-wrap"><table><thead><tr><th>企业名称 / 商户 ID</th><th>客户状态</th><th>当前结算方式</th><th>授信申请状态</th><th>商务负责人</th><th>说明</th></tr></thead><tbody>{items.map(p=><tr key={p.merchantId}><td><span className="merchant-name">{p.name}</span><span className="table-sub mono">{p.merchantId}</span></td><td><Badge tone="good">{p.customerStatus}</Badge></td><td>{p.settlementMode}</td><td><Badge tone="neutral">{p.creditApplicationStatus}</Badge></td><td>{p.owner}</td><td style={{whiteSpace:"normal",minWidth:220}}>{p.note}</td></tr>)}</tbody></table>{items.length===0&&<Empty title="没有匹配的企业名录记录"/>}</div>
        <div className="panel-body"><div className="flow-strip"><span className="flow-node active">企业客户基础名录</span><span className="flow-arrow">→</span><span className="flow-node">客户向商务提出授信申请</span><span className="flow-arrow">→</span><span className="flow-node">商务录入并创建授信申请</span><span className="flow-arrow">→</span><span className="flow-node">进入授信台账</span></div><div className="form-help" style={{marginTop:9}}>当前列表中的企业不会自动出现在授信台账。只有商务受理到用户申请并录入申请后，才创建授信申请/台账记录。</div></div>
      </Panel>
    </>;
  }

  function CreditPage() {
    const applicationState = a => {
      const latest = data.requests.filter(r=>r.merchantId===a.merchantId).slice().sort((x,y)=>y.submittedAt.localeCompare(x.submittedAt))[0];
      return latest?.status || "";
    };
    const items = pageSearch(data.accounts, a => `${a.merchant} ${a.merchantId} ${a.id} ${a.status} ${applicationState(a)}`).filter(a=>creditApplicationFilter === "全部申请状态" || applicationState(a) === creditApplicationFilter);
    return <><PageHead actions={<>{can("request") ? <Button kind="btn-primary" icon="plus" onClick={() => openNewRequest()}>新建授信申请</Button> : <Button disabled title="申请由商务运营提交，审批由独立授权人员执行">新建授信申请</Button>}<Button onClick={() => exportCsv("credit-ledger.csv", [["商户ID","企业","授信状态","基础额度","有效临时额度","信用欠款","信用预占","可用信用","可用现金"], ...items.map(a => [a.merchantId,a.merchant,a.status,a.baseLimit,a.tempLimit,a.used,a.reserved,creditRemaining(a),a.cash])])} icon="download">导出</Button></>} />
       <div className="grid grid-4" style={{ marginBottom: 14 }}><Metric label="台账企业" value={`${data.accounts.length}`} foot="含未开通及所有授信账户状态" icon="building" /><Metric label="有效额度" value={shortMoney(data.accounts.filter(a => a.status === "生效中").reduce((s,a)=>s+effectiveLimit(a),0))} foot="仅合计当前生效的基础及临时额度" icon="credit" /><Metric label="信用占用" value={shortMoney(data.accounts.reduce((s,a)=>s+a.used+a.reserved,0))} foot="未结清信用欠款 + 信用预占" icon="lock" /><Metric label="申请处理中" value={`${data.requests.filter(r=>! ["已通过并生效","已通过待生效","未通过"].includes(r.status)).length}`} foot="不含未到生效时间的已批准申请" icon="approval" tone="attention" /></div>
      <Panel title="企业授信列表" subtitle="现金与授信并存，系统不提供“切换回现金”操作。" icon="ledger" flush>
         <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14} /><input className="search-input" value={query} placeholder="查询企业 / 商户 ID / 单据编号" onChange={e=>setQuery(e.target.value)} /></div><select className="select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>全部状态</option>{["未开通","待生效","生效中","已暂停","已到期","已关闭"].map(x=><option key={x}>{x}</option>)}</select><select className="select" value={creditApplicationFilter} onChange={e=>setCreditApplicationFilter(e.target.value)}><option>全部申请状态</option>{["待授权审批","已通过待生效","已通过并生效","未通过"].map(x=><option key={x}>{x}</option>)}</select><Button onClick={()=>{setQuery("");setStatusFilter("全部状态");setCreditApplicationFilter("全部申请状态");}}>重置</Button></div><div className="toolbar-right"><span className="small quiet">展示全部企业授信状态；可用额度按当前生效状态计算</span></div></div>
        <div className="table-wrap"><table><thead><tr><th>企业 / 商户 ID</th><th>授信状态</th><th>授信申请状态</th><th>基础额度</th><th>有效临时额度</th><th>信用占用 / 额度使用</th><th>可用信用</th><th>现金余额</th><th>付款条件</th><th>操作</th></tr></thead><tbody>{items.map(a=>{
           const ext = a.status === "生效中" && (!a.tempEffectiveAt || a.tempEffectiveAt <= simTime) && a.tempUntil && a.tempUntil > simTime ? a.tempLimit : 0;
           const rem = creditRemaining(a);
           const latestRequest = data.requests.filter(r=>r.merchantId===a.merchantId).slice().sort((x,y)=>y.submittedAt.localeCompare(x.submittedAt))[0];
            const requestState = latestRequest?.status || "—";
           const stateTone = a.status === "生效中" ? "good" : a.status === "待生效" || a.status === "已暂停" ? "warn" : "neutral";
           const applicationTone = requestState === "未通过" ? "bad" : requestState.includes("待") ? "warn" : requestState.includes("已通过") ? "good" : "neutral";
             return <tr key={a.merchantId} className="row-click" onClick={()=>openAccount(a)}><td><span className="merchant-name">{a.merchant}</span><span className="table-sub mono">{a.merchantId} · {a.id}</span></td><td><Badge tone={stateTone}>{a.status}</Badge>{a.extension?.status === "生效中" && <span className="table-sub">延停有效至 {dateOnly(a.extension.until)}</span>}</td><td><Badge tone={applicationTone}>{requestState}</Badge></td><td className="amount">{a.status==="未开通"?"尚未生效":money(a.baseLimit)}</td><td className="amount">{ext ? money(ext) : "—"}{ext > 0 && <span className="table-sub">至 {dateOnly(a.tempUntil)}</span>}</td><td><CreditMeter account={a} /></td><td className={`amount strong ${rem < 0 ? "bad" : ""}`}>{money(rem)}</td><td className="amount">{money(a.cash)}</td><td>{a.dueRule}{a.status!=='未开通'&&<span className="table-sub">有效至 {dateOnly(a.expiresAt)}</span>}</td><td><Button size="btn-sm" onClick={e=>{e.stopPropagation();openAccount(a);}}>查看</Button>{accountActions(a)}{retryButton(latestOf(a.merchantId,'授信开通'))}</td></tr>;
        })}</tbody></table>{items.length===0 && <Empty title="没有匹配的授信记录" />}</div>
        <div className="table-foot"><span>共 {items.length} 条 · 演示记录</span><span>授信额度按有效时间计算；出账、跨月及对账确认不清零欠款。</span></div>
      </Panel>
    </>;
  }

  function ApprovalsPage() {
    const items = pageSearch(data.requests, r => `${r.id} ${r.merchant} ${r.merchantId} ${r.type} ${r.status}`);
    return <><PageHead actions={<>{can("request") ? <Button kind="btn-primary" icon="plus" onClick={()=>openNewRequest()}>新建申请</Button> : <Button disabled title="当前角色不可提交申请">新建申请</Button>}<Button onClick={()=>exportCsv("approval-queue.csv", [["申请编号","企业","申请类型","金额","提交人","状态","生效时间"], ...items.map(r=>[r.id,r.merchant,r.type,r.amount,r.applicant,r.status,r.effectiveAt])])} icon="download">导出列表</Button></>} />
      <Panel title="审批任务" subtitle="商务提交 → 独立授权审批 → 按批准的生效时间启用。" icon="approval" flush>
        <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14} /><input className="search-input" value={query} placeholder="查询企业 / 申请编号" onChange={e=>setQuery(e.target.value)} /></div><select className="select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>全部状态</option>{["待授权审批","已通过并生效","已通过待生效","未通过"].map(x=><option key={x}>{x}</option>)}</select></div><div className="toolbar-right"><Badge tone="warn">提交人与审批人必须分离</Badge></div></div>
        <div className="table-wrap"><table><thead><tr><th>申请编号 / 企业</th><th>申请事项</th><th>申请金额</th><th>提交人</th><th>当前节点</th><th>申请时间 / 生效时间</th><th>状态</th><th>操作</th></tr></thead><tbody>{items.map(r=><tr key={r.id} onClick={()=>openRequest(r)} className="row-click"><td><span className="merchant-name">{r.id}</span><span className="table-sub">{r.merchant} · {r.merchantId}</span></td><td>{r.type}<span className="table-sub">{r.expiresAt ? `有效至 ${dateOnly(r.expiresAt)}` : ""}</span></td><td className="amount">{money(r.amount)}</td><td>{r.applicant}<span className="table-sub">{r.applicantRole}</span></td><td>{r.stage === "approval" ? <Badge tone="info">授权审批</Badge> : <Badge tone="neutral">已结束</Badge>}</td><td>{r.submittedAt}<span className="table-sub">拟生效 {r.effectiveAt}</span></td><td><Badge tone={r.status.includes("待") ? "warn" : r.status === "未通过" ? "bad" : "good"}>{r.status}</Badge></td><td onClick={e=>e.stopPropagation()}><div className="inline-actions">{r.stage === "approval" && <><Button size="btn-sm" kind="btn-primary" disabled={!can("approve")} title={!can("approve") ? "切换授权审批身份" : ""} onClick={()=>approveRequest(r.id,true)}>批准</Button><Button size="btn-sm" kind="btn-danger" disabled={!can("approve")} onClick={()=>approveRequest(r.id,false)}>驳回</Button></>}{r.stage === "done" && <Button size="btn-sm" onClick={()=>openRequest(r)}>查看记录</Button>}</div></td></tr>)}</tbody></table>{items.length===0 && <Empty title="没有匹配的审批事项" />}</div>
        <div className="table-foot"><span>共 {items.length} 条申请</span><span>审批通过不等于立即生效；待生效期间企业继续使用原现金消费能力。</span></div>
      </Panel>
      <div className="grid grid-3 section-gap"><Panel title="商务运营" icon="building"><p className="muted small">可受理客户申请、录入资料并提交授权审批；不能直接增加现金或信用额度，也不能自行批准。</p></Panel><Panel title="财务" icon="receipt"><p className="muted small">负责确认资金到账归属、自动抵欠、信用账款核对发布及对账异议；不参与授信申请审批。</p></Panel><Panel title="授权审批" icon="approval"><p className="muted small">直接审批商务提交的授信及额度事项；系统校验审批人与提交人分离。</p></Panel></div>
    </>;
  }

  function ReceivablesPage() {
    const eligibleStatements = data.statements.filter(s =>
      (!isPortal || (s.merchantId === portalMerchantId && statementIsPublished(s))) &&
      (!s.replacesId || statementIsPublished(s))
    );
    const monthlyRows = eligibleStatements.filter(s => Number(s.version || 0) === latestStatementVersion(eligibleStatements, s.rootId || s.id))
      .map(s => monthlyCreditRow(s, data, simTime)).filter(Boolean);
    const mappedReceivableIds = new Set(monthlyRows.map(row => row.receivable?.id).filter(Boolean));
    const otherReceivables = data.receivables.filter(r =>
      !mappedReceivableIds.has(r.id) && (!isPortal || r.merchantId === portalMerchantId)
    ).map(receivable => {
      const remaining = outstandingAmount(receivable);
      const statement = findCreditStatement(data.statements.filter(s => !isPortal || statementIsPublished(s)), receivable);
      return {key:`receivable:${receivable.id}`, id:receivable.id, period:receivable.period, merchant:receivable.merchant,
        creditAmount:receivable.amount, paid:receivable.paid, remaining, dueAt:receivable.dueAt, accountVersion:Number(receivable.accountVersion||1),
        status:receivablePaymentStatus(receivable, simTime), statement, receivable, published:true};
    });
    const linkedReceivableIds = new Set(data.receivables.map(r => r.sourceBillId || r.id));
    const supplementalDrafts = isPortal ? [] : data.creditBills.filter(b =>
      b.type === "补充账款" && b.status !== "已发布" && !linkedReceivableIds.has(b.id)
    ).map(bill => {
      const statement = findCreditStatement(data.statements, bill);
      return {key:`bill:${bill.id}`, id:bill.id, period:bill.period, merchant:bill.merchant, creditAmount:bill.amount, paid:0,
        remaining:bill.amount, dueAt:bill.dueAt, status:bill.status === "审核通过待发布" ? "待发布" : "待财务核对",
        statement, bill, published:false, overdue:false};
    });
    const allRows = [...monthlyRows, ...otherReceivables, ...supplementalDrafts].sort((a,b)=>b.period.localeCompare(a.period) || a.merchant.localeCompare(b.merchant));
    const statuses = ["未出账","待财务核对","已退回待修改","待发布","待付款","部分付款","已结清","已逾期","部分付款且已逾期"];
    const items = pageSearch(allRows, row=>`${row.id} ${row.merchant} ${row.period} ${row.status}`);
    const pageActions = <Button onClick={()=>exportCsv("credit-ledger.csv", [["消费账期","账款编号","账款版本","企业名称","月度对账单","信用消费金额","已偿还金额","剩余待还金额","付款截止时间","状态"], ...items.map(r=>[r.period,r.id,r.accountVersion || 1,r.merchant,r.statement?.id || "",r.creditAmount,r.paid,r.remaining,r.published?r.dueAt:'',r.status])])} icon="download">导出列表</Button>;
    const openRow = row => {
      setCreditRepaymentPage(0);
      if (row.receivable) openReceivable(row.receivable);
      else if (row.bill) openCreditBill(row.bill);
      else if (row.statement && !row.published) openCreditDraft(row.statement);
      else if (row.statement) { openStatement(row.statement); setStatementDetailTab("信用账款"); }
    };
    return <><PageHead actions={pageActions}/>
      <Panel title={isPortal ? "企业信用账款" : "信用账款"} subtitle={isPortal ? "仅展示正式发布的信用账款及其还款进度。" : "自然月信用账款与月度对账单状态同步；正式发布后按实际还款更新。"} icon="ledger" flush>
        <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder="查询账期 / 账款编号 / 企业" onChange={e=>setQuery(e.target.value)}/></div><select className="select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>全部状态</option>{statuses.map(status=><option key={status}>{status}</option>)}</select></div></div>
        <div className="table-wrap"><table><thead><tr><th>消费账期/账期编号</th><th>企业名称</th><th>月度对账单</th><th>信用消费金额</th><th>已偿还金额</th><th>剩余待还金额</th><th>付款截止时间</th><th>状态</th><th>操作</th></tr></thead><tbody>{items.map(row=><tr key={row.key}>
          <td>{row.period}<span className="table-sub mono">{row.id}</span>{row.published&&<span className="table-sub">账款 V{row.accountVersion||1}</span>}</td><td>{row.merchant}</td><td>{row.statement?<button type="button" className="btn-link mono" onClick={()=>{navigate("statements");openStatement(row.statement);}}>{row.statement.rootId || row.statement.id}<span className="table-sub">V{row.statement.version}</span></button>:"—"}</td><td className="amount">{money(row.creditAmount)}</td><td className="amount good">{money(row.paid)}</td><td className="amount strong">{money(row.remaining)}</td><td>{row.published && row.dueAt || '—'}</td>
          <td><Badge tone={row.status === "已结清" ? "good" : ["待财务核对","待发布","待付款"].includes(row.status) ? "info" : row.status.includes("逾期") ? "bad" : "warn"}>{row.status}</Badge>{!isPortal && row.statement && !row.receivable?.originalBillId && data.statements.filter(s=>s.replacesId===row.statement.id && !s.publishedAt && s.status!=='已撤销').map(s=><span key={s.id} className="table-sub">{s.status==='待发布'?'更正待发布':s.status==='已退回待修改'?'更正已退回':'更正待审核'}</span>)}</td>
          <td><Button size="btn-sm" onClick={()=>openRow(row)}>详情</Button></td>
        </tr>)}</tbody></table>{!items.length&&<Empty title="暂无信用账款记录" hint="未出账、审核中和正式账款会统一显示在此列表。"/>}</div>
        <div className="table-foot"><span>共 {items.length} 条</span><span>月度对账单确认不等于付款；未发布金额为预计值，正式发布后按实际到账更新还款状态。</span></div>
      </Panel>
    </>;
  }

  function StatementsPage() {
    const latestStatements = useMemo(() => {
      const eligible = data.statements.filter(statement => statement.status!=='已撤销' && (!isPortal || (statement.merchantId === portalMerchantId && statementIsPublished(statement))));
      return eligible.sort((a,b)=>b.period.localeCompare(a.period)||a.merchantId.localeCompare(b.merchantId)||Number(b.version)-Number(a.version));
    }, [data.statements, isPortal, portalMerchantId]);
    const isPrebillingStatement = statement => !statementIsPublished(statement) && statementIsPrebilling(statement, simTime);
    const reviewTasks = latestStatements.filter(s => reviewableStatus(s.status) && !isPrebillingStatement(s) && !statementIsPublished(s));
    const reviewCount = reviewTasks.length;
    const publishCount = latestStatements.filter(statement => statement.status === "待发布" && !isPrebillingStatement(statement)).length;
    const historicalCount = data.statements.filter(statement => statement.status === "已替换").length;
    const failsValidation = statement => !statementIsPublished(statement) && !isPrebillingStatement(statement) && (!statement.checksComplete || monthlyCreditPreview(statement,data,simTime)?.ready === false);
    const visibleStatuses = latestStatements.map(statement=>isPrebillingStatement(statement)?"未出账":statement.status);
    if (!isPortal) visibleStatuses.push('已退回待修改','已替换');
    const statusOptions = [...new Set(visibleStatuses)];
    const visibleItems = latestStatements.filter(statement => {
      const displayStatus = isPrebillingStatement(statement) ? "未出账" : statement.status;
      const text = `${statement.rootId || statement.id} ${statement.id} ${statement.merchant} ${statement.legalName || ""} ${statement.merchantId} ${statement.period} V${statement.version} ${displayStatus}`.toLowerCase();
      return text.includes(query.trim().toLowerCase()) && (statusFilter === "全部状态" || statusFilter === displayStatus || (statusFilter === "校验异常" && failsValidation(statement)));
    });
      const disputeCount = latestStatements.filter(s=>s.status==='异议处理中').length;
      const actions = !isPortal && <Button onClick={()=>exportCsv("monthly-statements.csv", [["账期","对账单号","企业名称","支付方式","本期对账金额","信用消费金额","付款截止时间","状态","版本/发布日期"], ...visibleItems.map(s=>[s.period,s.rootId || s.id,s.legalName || s.merchant,s.prepaid&&s.postpaid?"现金＋信用":s.postpaid?"信用":"现金",s.amount,methodTotal(s,'信用'),statementIsPublished(s)?s.dueAt:"",isPrebillingStatement(s)?"未出账":s.status,`V${s.version}${s.publishedAt?` / ${s.publishedAt}`:""}`])])} icon="download">导出列表</Button>;
    return <><PageHead actions={actions} />
      {isPortal && <div className="portal-header"><div><div className="portal-label">企业资产账单 · 月度对账单</div><div className="portal-help">门户预览仅用于切换虚构的测试商户；生产环境商户范围由服务端身份确定。</div></div><label className="portal-tenant-picker"><span>当前预览企业</span><select className="select" value={portalMerchantId} onChange={e=>setPortalMerchantId(e.target.value)}>{data.accounts.map(a=><option key={a.merchantId} value={a.merchantId}>{a.merchant} · {a.merchantId}</option>)}</select></label></div>}
       {!isPortal && <div className="grid grid-5" style={{marginBottom:14}}><Metric label="待财务核对" value={`${reviewCount}`} foot="当前版本等待财务核对" icon="file" tone={reviewCount?"attention":""}/><Metric label="待发布" value={`${publishCount}`} foot="发布后企业才可见" icon="approval" tone={publishCount?"attention":""}/><Metric label="待企业确认" value={`${latestStatements.filter(s=>s.status==="待确认").length}`} foot="仅当前正式发布版本可确认" icon="eye"/><Metric label="异议处理中" value={`${disputeCount}`} foot="异议不自动延长付款期限" icon="dispute" tone={disputeCount?"attention":""}/><Metric label="已替换历史版本" value={`${historicalCount}`} foot="可追溯，不可再次确认" icon="audit"/></div>}
      <Panel title={isPortal ? "企业月度对账单" : "月度对账单列表"} subtitle={isPortal ? "本期对账金额是当月费用；实时待还金额请查看信用账款。" : "汇总与明细使用同一单号、版本及计费数据；付款进度由信用账款提供。"} icon="statement" flush>
        <>
        <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder="查询对账单号 / 企业 / 账期" onChange={e=>setQuery(e.target.value)}/></div><select className="select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>全部状态</option>{statusOptions.map(status=><option key={status}>{status}</option>)}{!isPortal && <option>校验异常</option>}</select><select className="select"><option>全部结算方式</option><option>现金</option><option>信用</option><option>混合</option></select></div><div className="toolbar-right"><span className="small quiet">按账期、版本倒序</span></div></div>
        <div className="table-wrap"><table><thead><tr><th>账期/对账单号</th><th>企业名称</th><th>支付方式</th><th>本期对账金额</th><th>信用消费金额</th><th>付款截止时间</th><th>状态</th><th>版本/发布日期</th><th>操作</th></tr></thead><tbody>{visibleItems.map(s=>{
           const mode = s.prepaid && s.postpaid ? "现金＋信用" : s.postpaid ? "信用" : "现金";
           const prebilling = isPrebillingStatement(s);
            const statusTone = ({ "待财务核对": "warn", "待发布": "info", "待确认": "warn", "异议处理中": "warn", "已确认": "good", "已替换": "neutral" })[s.status] || "neutral";
             return <tr key={s.id} className="row-click" onClick={()=>openStatement(s)}><td><span className="merchant-name">{s.period}</span><span className="table-sub mono">{s.rootId || s.id}</span></td><td>{s.legalName}</td><td><Badge tone={s.prepaid && s.postpaid ? "accent" : s.postpaid ? "info" : "neutral"}>{mode}</Badge></td><td className="amount strong">{money(s.amount)}</td><td className="amount">{money(methodTotal(s,'信用'))}</td><td>{statementIsPublished(s) ? s.dueAt || "—" : ""}</td><td><Badge tone={prebilling ? "neutral" : statusTone}>{prebilling ? "未出账" : s.status}</Badge>{!isPortal && failsValidation(s) && <span className="table-sub">校验异常</span>}</td><td>V{s.version}{s.publishedAt && <span className="table-sub">{s.publishedAt}</span>}</td><td onClick={e=>e.stopPropagation()}><div className="inline-actions"><Button size="btn-sm" onClick={()=>openStatement(s)}>查看</Button>{!isPortal && !prebilling && reviewableStatus(s.status) && <Button size="btn-sm" disabled={!can("statement") || statementIsPrebilling(s, simTime)} title={statementIsPrebilling(s, simTime)?"账期尚未到出账时间，月度账单只读":!can("statement")?"仅财务审核角色可核对":""} onClick={()=>openSettlementReview(s)}>审核月结</Button>}{!isPortal && !prebilling && s.status === "待发布" && <Button size="btn-sm" kind="btn-primary" disabled={!can("statement") || !s.checksComplete || statementIsPrebilling(s, simTime)} onClick={()=>setModal({kind:"publish-statement",item:s})}>发布</Button>}{isPortal && s.status === "待确认" && <Button size="btn-sm" kind="btn-primary" onClick={()=>setModal({kind:"confirm-statement",item:s})}>确认</Button>}</div></td></tr>;
        })}</tbody></table>{visibleItems.length===0 && <Empty title={isPortal?"暂无已发布的月度对账单":"暂无匹配的对账单"} hint={isPortal?"仅正式发布记录会展示在企业端。":"可调整企业、账期或状态筛选条件。"}/>}</div>
          <div className="table-foot"><span>共 {visibleItems.length} 个账单版本</span><span>同一账期按版本倒序</span></div>
        </>
      </Panel>
      {isPortal && <div className="notice-card section-gap"><Icon name="info" size={14}/><span>确认只表示认可本版本费用，不会重复扣款，也不代表付款或授信额度恢复。对账异议不会自动延期信用付款截止时间。</span></div>}
    </>;
  }

  function statementLink(id) {
    const s=data.statements.find(x=>x.id===id);
    if (!s || (isPortal && (!statementIsPublished(s)||s.merchantId!==portalMerchantId))) return '—';
    return <button type="button" className="btn-link mono" onClick={e=>{e.stopPropagation();navigate('statements');openStatement(s);}}>{s.rootId||s.id} · V{s.version}</button>;
  }
  function replyProof(d) {
    return d.proof?.length?d.proof.map((f,i)=><a key={i} className="file-link" href={f.dataUrl} download={f.name} onClick={()=>commit(d.id,`下载回复凭证｜${f.name}`,p=>p)}>{f.name}　</a>):'—';
  }
  function disputeAction(d) {
    return can('dispute') && canReplyDispute(d) && <Button size="btn-sm" kind="btn-primary" onClick={()=>setModal({kind:'reply-dispute',item:d})}>{d.status==='已更正待回复'?'回复更正结果':'核查处理'}</Button>;
  }
  function DisputesPage() {
    const items = pageSearch(data.disputes, d=>`${d.id} ${d.statementId} ${d.merchant} ${d.period} ${d.description} ${d.status}`);
    return <><PageHead actions={<Button onClick={()=>navigate("statements")} icon="statement">查看月度对账单</Button>} />
      <div className="grid grid-4" style={{marginBottom:14}}>{disputeStatuses.map(label=><Metric key={label} label={label} value={data.disputes.filter(d=>d.status===label).length} icon="dispute"/>)}</div>
      <Panel title="对账异议队列" subtitle="同一版本最多一个进行中异议；历史异议与回复保留。" icon="dispute" flush>
        <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder="查询企业 / 异议编号 / 对账单" onChange={e=>setQuery(e.target.value)}/></div><select className="select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>全部状态</option>{disputeStatuses.map(x=><option key={x}>{x}</option>)}</select></div></div>
        <div className="table-wrap"><table><thead><tr><th>异议编号 / 原对账单</th><th>企业 / 账期</th><th>问题描述</th><th>提交人 / 时间</th><th>状态</th><th>操作</th></tr></thead><tbody>{items.map(d=><tr key={d.id} className="row-click" onClick={()=>openDispute(d)}><td><strong>{d.id}</strong><div>{statementLink(d.statementId)}</div></td><td>{d.merchant}<span className="table-sub">{d.period}</span></td><td style={{whiteSpace:'normal',maxWidth:380}}>{d.description}</td><td>{d.submittedBy}<span className="table-sub">{d.submittedAt}</span></td><td><Badge tone={d.status==='已回复'?'good':'warn'}>{d.status}</Badge></td><td onClick={e=>e.stopPropagation()}><div className="inline-actions"><Button size="btn-sm" onClick={()=>openDispute(d)}>详情</Button>{disputeAction(d)}</div></td></tr>)}</tbody></table>{items.length===0&&<Empty title="暂无异议记录"/>}</div>
      </Panel>
    </>;
  }

  function businessState(r) {
    const state=P.recordState(r,data.requests,accountFor(r.merchantId),simTime);
    return !state || ['待审核','待生效','生效中'].includes(state) ? state : '已结束';
  }
  function recordStateBadge(r) {
    const state=businessState(r);
    return state ? <Badge tone={state==='生效中'?'good':state==='待审核'?'warn':state==='待生效'?'info':'neutral'}>{state}</Badge> : '—';
  }
  function RiskPage() {
    const ext=riskTab==='延停';
    const columns=ext ? ['企业名称','申请事项','申请状态','业务状态','总信用额度上限','关联逾期账单','有效期','提交人','操作'] : ['企业','申请事项 / 编号','申请状态','业务状态','临时额度总额','有效期','提交人','操作'];
    const applications=data.requests.filter(r=>r.type===riskTab && (!riskApproval || r.status===riskApproval) && (!riskBusiness || businessState(r)===riskBusiness));
    return <><PageHead actions={<Button kind="btn-primary" icon="plus" disabled={!can('request')} onClick={()=>openNewRequest('',riskTab)}>{riskTab}申请</Button>} />
      <div className="tabs" role="tablist">{['临时额度','延停'].map(t=><button key={t} role="tab" aria-selected={riskTab===t} className={`tab ${riskTab===t?'active':''}`} onClick={()=>{setRiskTab(t);setRiskApproval('');setRiskBusiness('');}}>{t}</button>)}</div>
      <div className="toolbar"><div className="toolbar-left">
        <select className="select" aria-label="申请状态" value={riskApproval} onChange={e=>setRiskApproval(e.target.value)}><option value="">全部申请状态</option>{['待授权审批','已通过待生效','已通过并生效','未通过','未生效'].map(s=><option key={s}>{s}</option>)}</select>
        <select className="select" aria-label="业务状态" value={riskBusiness} onChange={e=>setRiskBusiness(e.target.value)}><option value="">全部业务状态</option>{['待审核','待生效','生效中','已结束'].map(s=><option key={s}>{s}</option>)}</select>
        <Button onClick={()=>{setRiskApproval('');setRiskBusiness('');}}>重置</Button>
      </div></div>
      <Panel title={`${riskTab}申请记录`} icon="approval" flush><div className="table-wrap"><table><thead><tr>{columns.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{applications.map(r=>{
        const a=accountFor(r.merchantId), blocked=data.requests.some(x=>x.merchantId===r.merchantId&&P.pending(x))||!P.allowed(a,r.type,simTime,overdueFor(a));
        const actions=<>{can('request')&&businessState(r)==='生效中'&&<Button size="btn-sm" disabled={blocked} onClick={()=>openNewRequest(r.merchantId,r.type,null,r)}>{ext?'调整延停':'调整额度'}</Button>}{retryButton(r)}</>;
        return <tr key={r.id}>
          <td>{r.merchant}</td>
          <td>{ext?`${r.type} · `:''}{r.operation||'申请'}<span className="table-sub mono">{r.id}</span></td>
          <td><Badge>{r.status}</Badge></td><td>{recordStateBadge(r)}</td>
          {ext?<><td>{r.totalCreditLimit==null?'—':money(r.totalCreditLimit)}</td><td>{r.billIds?.join('、')||'—'}</td></>:<td>{money(r.amount)}</td>}
          <td>{r.effectiveAt} 至 {r.expiresAt}</td><td>{r.applicant}</td>
          <td><Button size="btn-sm" onClick={()=>openRequest(r)}>查看</Button>{actions}</td>
        </tr>;
      })}</tbody></table>{!applications.length&&<Empty title="暂无匹配的申请记录"/>}</div></Panel>
    </>;
  }

  function ExceptionsPage() {
    const scopedExceptions = role === "tech" ? data.exceptions.filter(x=>x.ownerRole === "tech") : data.exceptions;
    const items = pageSearch(scopedExceptions, x=>`${x.id} ${x.businessId} ${x.merchant} ${x.merchantId} ${x.type} ${x.status} ${x.owner}`);
    return <><PageHead actions={<>{(can('exception-finance')||can('exception-tech'))&&<Button kind="btn-primary" icon="plus" onClick={()=>reportException()}>登记异常</Button>}<Button onClick={()=>setStatusFilter("全部状态")} icon="refresh">刷新队列</Button><Button onClick={()=>exportCsv("exception-queue.csv", [["异常编号","异常类型","企业","业务关联","责任人","状态","时限","说明"], ...items.map(x=>[x.id,x.type,x.merchant,x.businessId,x.owner,x.status,x.dueAt,x.summary])])} icon="download">导出异常</Button></>} />
      <div className="grid grid-4" style={{marginBottom:14}}><Metric label="未关闭异常" value={`${scopedExceptions.filter(x=>x.status!=="已关闭").length}`} foot="必须明确责任人、处理状态与时限" icon="exception" tone="attention"/><Metric label="高优先级" value={`${scopedExceptions.filter(x=>x.status!=="已关闭"&&x.severity==="高").length}`} foot={role === "tech" ? "优先处理预占与结算一致性" : "资金不一致时先锁定受影响资金"} icon="alert" tone="negative"/><Metric label={role === "tech" ? "待计费核对" : "财务负责"} value={`${scopedExceptions.filter(x=>(role === "tech" ? x.type.includes("计费") : x.ownerRole==="finance")&&x.status!=="已关闭").length}`} foot={role === "tech" ? "调用完成、用量与回调检查" : "到账、商户归属、账款及对账"} icon={role === "tech" ? "pulse" : "receipt"}/><Metric label={role === "tech" ? "技术负责" : "技术负责"} value={`${scopedExceptions.filter(x=>x.ownerRole==="tech"&&x.status!=="已关闭").length}`} foot="预占、计费、结算与抵欠执行" icon="pulse"/></div>
      <Panel title="异常处理队列" subtitle="异常不以置零或手工改余额消除；重试应具备幂等和审计依据。" icon="exception" flush>
        <div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder="查询异常编号 / 企业 / 业务关联" onChange={e=>setQuery(e.target.value)}/></div><select className="select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>全部状态</option>{["待处理","处理中","待复核","已关闭"].map(x=><option key={x}>{x}</option>)}</select></div><div className="toolbar-right"><select className="select"><option>全部异常类型</option><option>到账</option><option>计费</option><option>对账</option><option>抵欠</option></select></div></div>
        <div className="table-wrap"><table><thead><tr><th>异常编号 / 类型</th><th>企业 / 商户</th><th>业务关联</th><th>异常摘要</th><th>责任人</th><th>状态 / 优先级</th><th>处理时限</th><th>操作</th></tr></thead><tbody>{items.map(x=>{const allowed=(x.ownerRole==="finance"&&can("exception-finance"))||(x.ownerRole==="tech"&&can("exception-tech"));return <tr key={x.id} className="row-click" onClick={()=>openException(x)}><td><span className="merchant-name">{x.id}</span><span className="table-sub">{x.type}</span></td><td>{x.merchant}<span className="table-sub">{x.merchantId}</span></td><td className="mono">{x.businessId}</td><td style={{whiteSpace:"normal",minWidth:210,maxWidth:350}}>{x.summary}</td><td>{x.owner}<span className="table-sub">{x.ownerRole === "finance" ? "财务" : "技术"}责任</span></td><td><Badge tone={x.status==="已关闭"?"good":x.severity==="高"?"bad":"warn"}>{x.status} · {x.severity}</Badge></td><td>{x.dueAt}</td><td onClick={e=>e.stopPropagation()}><div className="inline-actions"><Button size="btn-sm" onClick={()=>openException(x)}>查看</Button>{x.status!=="已关闭"&&<Button size="btn-sm" kind="btn-primary" disabled={!allowed} title={!allowed?"当前角色不可处理此责任域异常":""} onClick={()=>setModal({kind:"resolve-exception",item:x})}>处理</Button>}</div></td></tr>})}</tbody></table>{items.length===0&&<Empty title="当前队列没有异常"/>}</div>
      </Panel>
    </>;
  }

  function AuditPage() {
    const items = pageSearch(data.audit, x=>`${x.id} ${x.actor} ${x.role} ${x.object} ${x.action} ${x.detail}`);
    return <><PageHead actions={<Button onClick={()=>exportCsv("postpaid-audit-log.csv", [["操作时间","操作人","角色","业务对象","操作","详情"], ...items.map(x=>[x.time,x.actor,x.role,x.object,x.action,x.detail])])} icon="download">导出审计记录</Button>} />
      <div className="notice-card" style={{marginBottom:14}}><Icon name="info" size={14}/><span>高风险操作记录操作人、时间、商户、业务对象、前后值、原因、审批依据及关联凭证；历史错误通过追加冲正 / 更正记录处理，不删除原始流水。</span></div>
      <Panel title="操作审计日志" subtitle="演示日志保留于当前浏览器；真实环境需服务端不可篡改存储及权限审计。" icon="audit" flush><div className="toolbar"><div className="toolbar-left"><div className="search-box"><Icon name="search" size={14}/><input className="search-input" value={query} placeholder="搜索人员 / 业务对象 / 操作" onChange={e=>setQuery(e.target.value)}/></div><select className="select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option>全部状态</option></select></div><div className="toolbar-right"><span className="small quiet">共 {items.length} 条</span></div></div>
        <div className="table-wrap"><table><thead><tr><th>操作时间（北京时间）</th><th>操作人 / 角色</th><th>业务对象</th><th>操作类型</th><th>操作详情 / 原因</th><th>结果</th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td className="mono">{x.time}</td><td>{x.actor}<span className="table-sub">{x.role}</span></td><td>{x.object}<span className="table-sub mono">{x.id}</span></td><td><Badge tone="info">{x.action}</Badge></td><td style={{whiteSpace:"normal",minWidth:300,maxWidth:550}}>{x.detail}</td><td><Badge tone="good">成功</Badge></td></tr>)}</tbody></table>{items.length===0&&<Empty/>}</div>
        <div className="table-foot"><span>操作记录仅追加，不提供覆盖或删除。</span><span>查询、导出操作亦须纳入审计。</span></div>
      </Panel>
    </>;
  }

  function UsagePage() {
    return <><PageHead /><div className="access-denied"><div className="empty-mark"><Icon name="lock" size={20}/></div><h2>企业财务信息不可见</h2><p>开发者仅能查看原有授权范围内的调用与用量；企业授信、现金余额、信用欠款、合同、月度对账及付款入口不向开发者开放。资金类 API 错误应使用独立业务错误码，不合并成普通限流。</p><Button kind="btn-primary" onClick={()=>toast("演示中没有接入真实调用明细。","good")}>查看本人调用用量（演示）</Button></div></>;
  }

  function Drawer() {
    if (!drawer) return null;
    let title = "业务详情", meta = "", body = null, actions = null;
    const account = drawer.type === "account" ? data.accounts.find(a=>a.merchantId===drawer.id) : null;
    const visibleStatement = s => !isPortal || (s.merchantId === portalMerchantId && statementIsPublished(s));
    const statement = drawer.type === "statement" ? data.statements.find(s=>s.id===drawer.id && visibleStatement(s)) : null;
    const versions = statement ? data.statements
      .filter(s => visibleStatement(s) && statementPeriodKey(s) === statementPeriodKey(statement))
      .sort((a, b) => Number(b.version || 0) - Number(a.version || 0)) : [];
    const receipt = drawer.type === "receipt" && !isPortal ? data.receipts.find(r=>r.id===drawer.id) : null;
    const scopedMerchant=isPortal?portalMerchantId:null;
    const trace=['funding','fundingSource'].includes(drawer.type)&&window.fundingRecords(data).find(e=>e.doc.id===drawer.id&&window.visibleFundingRecord(e,scopedMerchant));
    const openTrace=id=>setDrawer({type:'funding',id,parent:drawer});
    const closeTrace=()=>setDrawer(drawer.parent||null);
    const creditBill = drawer.type === "creditBill" ? data.creditBills.find(b=>b.id===drawer.id) : null;
    const receivable = drawer.type === "receivable" ? data.receivables.find(r=>r.id===drawer.id) : null;
    const creditDraftStatement = drawer.type === "creditDraft" ? data.statements.find(s=>s.id===drawer.id && !statementIsPublished(s)) : null;
    const archive = drawer.type === "archivedStatement" ? [...data.receivables,...(isPortal ? [] : data.creditBills)].find(r=>r.id===drawer.id && (!isPortal || r.merchantId===portalMerchantId)) : null;
    const request = drawer.type === "request" ? data.requests.find(r=>r.id===drawer.id) : null;
    const dispute = drawer.type === "dispute" ? data.disputes.find(d=>d.id===drawer.id) : null;
    const exception = drawer.type === "exception" ? data.exceptions.find(x=>x.id===drawer.id) : null;
    const summaryPanel = (rows, panelTitle = "业务信息") => <Panel title={panelTitle} icon="file"><div className="detail-list">{rows.map(([k,v])=><React.Fragment key={k}><span className="detail-label">{k}</span><span className="detail-value">{v}</span></React.Fragment>)}</div></Panel>;
    if (account) {
      title = account.merchant; meta = `${account.merchantId} · ${account.id}`;
       actions = <>{accountActions(account)}</>;
      body = <><div className="grid grid-3" style={{marginBottom:13}}><Metric label="当前现金" value={shortMoney(account.cash)} foot="可消费现金余额" icon="wallet"/><Metric label="信用已占用" value={shortMoney(account.used)} foot={`另有预占 ${shortMoney(account.reserved)}`} icon="lock"/><Metric label="可用信用" value={shortMoney(creditRemaining(account))} foot={`授信总额 ${shortMoney(effectiveLimit(account))}`} icon="credit" tone={creditRemaining(account)<0?"negative":""}/></div>{summaryPanel([["授信状态",<Badge tone={account.status==="生效中"?"good":"warn"}>{account.status}</Badge>],["基础额度",money(account.baseLimit)],["临时额度",account.tempLimit?`${money(account.tempLimit)} · 截止 ${account.tempUntil}`:"无"],["信用欠款",money(account.used)],["信用预占",money(account.reserved)],["当前逾期",money(overdueFor(account))],["有效期",`${account.effectiveAt} — ${account.expiresAt}`],["付款规则",account.dueRule],["账户归属",`${account.merchantId} · 商户下成员及 API Key 共用`],["财务联系人",account.contact]])}<Panel title="资金与信用占用" icon="credit"><CreditMeter account={account}/><div className="form-help" style={{marginTop:9}}>可用额度 = 有效授信 − 未结清信用欠款 − 信用预占；负数按真实值展示，新增可用信用取 0。个人资金不参与企业消费。</div></Panel><Panel title="关联账款" icon="ledger" flush><div className="table-wrap"><table><thead><tr><th>消费账期</th><th>信用应付</th><th>已偿还</th><th>退款冲减</th><th>剩余</th><th>截止</th></tr></thead><tbody>{data.receivables.filter(r=>r.merchantId===account.merchantId).map(r=><tr key={r.id}><td>{r.period}</td><td className="amount">{money(r.amount)}</td><td className="amount">{money(r.paid)}</td><td className="amount">{money(r.refundCreditUnpaid||0)}</td><td className="amount strong">{money(outstandingAmount(r))}</td><td>{r.dueAt}</td></tr>)}</tbody></table></div></Panel></>;
      const materials=data.requests.filter(r=>r.merchantId===account.merchantId && r.type==='授信开通');
      const recent=latestOf(account.merchantId);
      const previousRequests=data.requests.filter(r=>r.merchantId===account.merchantId && r.id!==recent?.id).sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt));
      if(previousRequests.length)body=<>{body}<Panel title="历史申请与审批记录" icon="approval">{previousRequests.map(r=><div key={r.id}><Button size="btn-sm" onClick={()=>openRequest(r)}>{r.id} · {r.type} · {r.status}</Button></div>)}</Panel></>;
      if(account.periodHistory?.length)body=<>{body}<Panel title="历史授信配置" icon="credit">{account.periodHistory.slice().reverse().map((v,i)=><div key={v.replacedBy||i}>{summaryPanel([['原授信期限',`${v.effectiveAt} 至 ${v.expiresAt}`],['原授信状态',v.status||'历史未记录'],['原基础额度',v.baseLimit==null?'历史未记录':money(v.baseLimit)],['原付款规则',v.dueRule||'历史未记录'],['后续开通申请',v.replacedBy||'历史未记录']])}</div>)}</Panel></>;
      if(recent)body=<><Panel title="最近提交的申请" icon="approval">{applicationSummary(recent)}</Panel>{body}</>;
      body=<>{body}<Panel title="授信申请附件" icon="file">{materials.length?materials.map(r=><div key={r.id}><strong>{r.id} · {r.status}</strong>{[['企业及经办核验依据',r.verificationEvidence],['合同 / 协议',r.contractAgreement]].map(([title,files])=><div className="detail-files" key={title}>{title}：{Array.isArray(files)&&files.length?files.map((f,i)=><span key={i}>{/\.(pdf|png|jpe?g)$/i.test(f.name)&&<button className="file-link" onClick={()=>previewFile(f,r.id)}>查看</button>}<a className="file-link" href={f.dataUrl} download={f.name} onClick={()=>commit(r.id,`下载附件｜${f.name}`,p=>p)}>{f.name} · 下载</a></span>):'无附件'}</div>)}</div>):'暂无开通申请附件'}</Panel></>;
    } else if (archive) {
      title = `${archive.merchant}（${archive.period}）`; meta = "月度对账单 · 历史账期";
      body = <><p className="notice-card">未留存此账期的完整月度对账单，以下信息来自关联信用账款。</p>{summaryPanel([["企业名称",archive.merchant],["消费账期",archive.period],["账款编号",archive.id],["信用应付金额",money(archive.amount)],["付款截止时间",archive.dueAt || "—"]])}</>;
    } else if (statement) {
        title = `${statement.legalName || statement.merchant}（${statement.period}）`; meta = `${statement.rootId || statement.id} · V${statement.version} · ${statement.publishedAt || (statementIsPrebilling(statement, simTime) ? "出账前只读" : statement.status)}`;
        const prebilling = statementIsPrebilling(statement, simTime);
       const current = versions.find(s=>s.status!=='已撤销')?.id === statement.id;
       const linkedDisputes = data.disputes.filter(d=>d.statementId===statement.id || d.correctionId===statement.id);
       const disputeRec = linkedDisputes.find(canReplyDispute);
       const linkedBills = data.creditBills.filter(b=>b.merchantId===statement.merchantId&&b.period===statement.period&&b.type!=="补充账款");
       const creditPreview = !isPortal && !statementIsPublished(statement) && !statementIsPrebilling(statement, simTime) ? monthlyCreditPreview(statement, data, simTime) : null;
        const prebillOffsets = (data.allocations||[]).flatMap(a=>a.merchantId===statement.merchantId&&a.status!=="已冲正"?(a.allocations||[]).filter(line=>line.label==="已计费未出账欠款"&&line.period===statement.period&&line.billingRootId===(statement.rootId||statement.id)).map(line=>({...line,receiptId:a.receiptId,allocationId:a.id})):[]);
       if (!statementIsPrebilling(statement, simTime)) {
         if (isPortal && current && statement.status === "待确认") actions = <><Button kind="btn-primary" onClick={()=>setModal({kind:"confirm-statement",item:statement})}>确认此版本</Button><Button onClick={()=>setModal({kind:"submit-dispute",item:statement})}>提出异议</Button></>;
         else if (isPortal && current && statement.status === "已确认") actions = <Button onClick={()=>setModal({kind:"submit-dispute",item:statement})}>对已确认版本提出异议</Button>;
         else if (!isPortal && current && reviewableStatus(statement.status)) actions = <Button kind="btn-primary" disabled={!can("statement")} title={!can("statement")?"仅财务审核角色可核对":""} onClick={()=>openSettlementReview(statement)}>财务审核</Button>;
          else if (!isPortal && current && statement.status === "待发布") actions = <Button kind="btn-primary" disabled={!can("statement") || !statement.checksComplete} title={!statement.checksComplete?"数据 / 主体校验未完成":!can("statement")?"仅财务审核角色可发布":""} onClick={()=>setModal({kind:"publish-statement",item:statement})}>{statement.replacesId?"发布更正版本":"发布并同步信用账款"}</Button>;
         else if (!isPortal && disputeRec) actions = disputeAction(disputeRec);
         else if (!isPortal && statement.status !== "已替换") actions = <Button onClick={()=>exportCsv(`${statement.rootId || statement.id}-V${statement.version}.csv`, [["服务名称","模型","价格版本","结算方式","单位","非缓存输入","缓存输入","输出","价格规则","金额"], ...statement.details.map(d=>[d.service,d.model,d.version,d.settlement,d.unit,d.input,d.cached,d.output,d.price,d.amount])])} icon="download">下载版本明细</Button>;
       }
      const monthlyRow = monthlyCreditRow(statement, data, simTime);
      if (current && statementIsPublished(statement) && can('statement')) actions = <><Button icon="plus" onClick={()=>setModal({kind:'create-correction',item:statement,dispute:linkedDisputes.find(d=>d.statementId===statement.id && d.status==='待财务核查')})}>发起更正</Button>{actions}</>;
      if(current && statement.status==='待发布' && can('statement')) actions=<>{actions}{statement.replacesId && statement.submitter ? <Button onClick={()=>workflowModal('return-statement',statement)}>退回修改</Button> : <Button onClick={()=>workflowModal('revise-statement',statement)}>修订账单</Button>}</>;
      if(current && statement.status==='已退回待修改') actions=<>{mayRevise(statement)&&<Button kind="btn-primary" onClick={()=>workflowModal('revise-statement',statement)}>修改并重新提交</Button>}{statement.replacesId && (mayRevise(statement)||can('statement'))&&<Button onClick={()=>workflowModal('cancel-correction',statement)}>撤销本次更正</Button>}</>;
      const creditRows = monthlyRow ? [monthlyRow] : [];
      const displayedRemaining = monthlyRow?.remaining ?? 0;
      const yuan = value => `￥${Number(value || 0).toLocaleString("zh-CN", {minimumFractionDigits:2, maximumFractionDigits:2})}`;
      const statusTone = statement.status === "已确认" ? "good" : ["异议处理中","待确认"].includes(statement.status) ? "warn" : "info";
      const detailsPanel = statementDetailTab === "月度明细";
      body = <>{isPortal && <div className="notice-card"><Icon name="info" size={14}/><span>确认对账不等于付款；信用账款按实际到账更新。</span></div>}
        {!isPortal && statementDetailTab==='账单信息' && <div className="notice-card">{statement.replacesId || statement.version>1 ? `人工更正 · 提交人：${ROLES[statement.submitter]?.label || '历史记录未留存'}` : '系统首发 · 无提交人'}</div>}
        <div className="statement-amount-cards">{[["本期对账金额",statement.amount],["现金消费金额",methodTotal(statement,'现金')],["信用消费金额",methodTotal(statement,'信用')],["剩余待还金额",displayedRemaining]].map(([label,value])=><div className="statement-amount-card" key={label}><span>{label}</span><strong>{yuan(value)}</strong></div>)}</div>
        <div className="tabs statement-detail-tabs">{["账单信息","月度明细","信用账款"].map(tab=><button key={tab} className={`tab ${statementDetailTab===tab?"active":""}`} onClick={()=>setStatementDetailTab(tab)}>{tab}</button>)}</div>
        {statementDetailTab === "账单信息" && <Panel title="账单信息" icon="file"><div className="detail-list"><span className="detail-label">企业名称</span><span className="detail-value">{statement.legalName}</span><span className="detail-label">账期</span><span className="detail-value">{statement.period}</span><span className="detail-label">账单状态</span><span className="detail-value"><Badge tone={prebilling?"neutral":statusTone}>{prebilling?"未出账":statement.status}</Badge></span><span className="detail-label">版本</span><span className="detail-value">V{statement.version}{current?"（当前）":"（历史）"}</span><span className="detail-label">发布日期</span><span className="detail-value">{statement.publishedAt || "未发布"}</span></div></Panel>}
        {detailsPanel && <window.MonthlyPaper statement={statement} mode={statementDetailMode} setMode={setStatementDetailMode} status={prebilling?"未出账":statement.status} onExport={(name)=>{commit(`导出 ${name}`,"月度明细 Excel｜本地生成文件。",p=>p);toast("已生成 Excel 文件。","good");}}/>}
        {statementDetailTab === "信用账款" && <Panel title="信用账款" subtitle="已偿还金额包含正式发布前分配到本账期的有效抵欠。" icon="ledger" flush><div className="table-wrap"><table><thead><tr><th>消费账期/账款编号</th><th>企业名称</th><th>信用消费金额</th><th>已偿还金额</th><th>剩余待还金额</th><th>付款截止时间</th><th>状态</th></tr></thead><tbody>{creditRows.map(r=><tr key={r.id}><td>{r.period}<span className="table-sub mono">{r.id}</span></td><td>{r.merchant}</td><td className="amount">{money(r.creditAmount)}</td><td className="amount">{money(r.paid)}</td><td className="amount strong">{money(r.remaining)}</td><td>{statementIsPublished(statement)?r.dueAt:"—"}</td><td><Badge tone={r.status==="已发布"||r.status==="待付款"?"warn":"neutral"}>{r.status==="已发布"?"待付款":r.status}</Badge></td></tr>)}</tbody></table>{creditRows.length===0&&<Empty title="本期无信用账款" hint="纯现金或已全额抵欠的账期无需生成信用应收。"/>}</div></Panel>}
        {statementDetailTab==='账单信息' && statement.confirmedBy && <p>确认记录：{statement.confirmedBy}　{statement.confirmedAt}</p>}
        {linkedDisputes.map(d=><Panel key={d.id} title={`关联异议 · ${d.id}`} icon="dispute"><p>{d.submittedAt}　{d.status}　{d.description}</p>{d.status==='已回复' && <><p>{d.result} · {d.reply}</p><p>核查依据：{d.basis||'历史记录未留存'}　{d.repliedBy}　{d.repliedAt}</p>{replyProof(d)}</>}{!isPortal && <Button onClick={()=>openDispute(d)}>查看异议详情</Button>}</Panel>)}
      </>;
        if(!isPortal && (statement.workflow?.length || statement.returnReason)) {
          const last=statement.workflow?.filter(e=>e.action==='重新送审').at(-1);
          body=<>{statement.status==='已退回待修改'&&<div className="warning-box"><b>已退回待修改 · {ROLES[statement.handler]?.label || '财务处理'}</b><p>{statement.problem}：{statement.returnReason}</p><small>{statement.returnedBy}　{statement.returnedAt}</small></div>}{body}
            <SubmissionHistory events={statement.workflow||[]}/>
            {last && !statementIsPublished(statement) && statement.status!=='已撤销' && <p>本轮送审时待还 {money(last.remaining)} · 当前预计待还 {money(creditPreview?.impact?.newRemaining ?? creditPreview?.amount)}{creditPreview?.impact && last.paid!==creditPreview.impact.paid?'（还款已更新）':''}</p>}</>;
        }
        if (drawer.reviewing && current && can("statement") && reviewableStatus(statement.status)) {
          actions = <Badge tone="info">月结审核</Badge>;
          body = <>{body}<FormModal modal={{kind:"review-statement", item:statement,selfReview:statement.lastAmountEditor===role}} data={data} preview={creditPreview} signatureFor={settlementSignature} onWorkflow={workflowModal} onClose={()=>setDrawer(null)} onSubmit={submitModal}/></>;
        }

    } else if (receipt) {
      title = receipt.id; meta = `${receipt.bankRef} · ${receipt.receivedAt}`;
      actions=<Button icon="download" onClick={()=>window.exportReceiptRows([receipt],exportCsv,data)}>导出单笔</Button>;
      body=<window.ReceiptDetail r={receipt} data={data} name={requestMerchantName} summaryPanel={summaryPanel}/>;
    } else if (creditBill || receivable || creditDraftStatement) {
      const record = receivable || creditBill || creditDraftStatement;
      if (creditBill?.status === "待财务核对" || creditBill?.status === "退回补充") actions = <Button kind="btn-primary" disabled={!can("statement")} onClick={()=>setModal({kind:"review-credit-bill",item:creditBill})}>提交审核结论</Button>;
      if (creditBill?.status === "审核通过待发布") actions = <Button kind="btn-primary" disabled={!can("statement")} onClick={()=>setModal({kind:"publish-credit-bill",item:creditBill})}>发布正式账款</Button>;
      if (creditDraftStatement && !statementIsPrebilling(creditDraftStatement, simTime) && reviewableStatus(creditDraftStatement.status)) actions = <Button kind="btn-primary" disabled={!can("statement")} onClick={()=>openSettlementReview(creditDraftStatement)}>财务审核</Button>;
      const currentVersion = Number(receivable?.accountVersion || 1);
      const selectedVersion = Number(drawer.accountVersion || currentVersion);
      const historical = selectedVersion !== currentVersion && receivable?.accountVersions?.find(v=>v.version===selectedVersion);
      const linkedStatement = historical ? data.statements.find(s=>s.id===historical.statementId && visibleStatement(s)) : creditDraftStatement || findCreditStatement(data.statements.filter(visibleStatement), record);
      const isDraftStatement = Boolean(creditDraftStatement);
      const monthlyRow = linkedStatement && monthlyCreditRow(linkedStatement, data, simTime);
      const published = Boolean(receivable || creditBill?.publishedAt || creditBill?.status === "已发布");
      const baseAmount = historical ? historical.creditGrossAmount : receivable ? (receivable.originalBillId || !linkedStatement ? Number(receivable.amount) : methodTotal(linkedStatement,'信用')) : creditBill ? Number(creditBill.amount) : Number(monthlyRow?.creditAmount || record.postpaid || 0);
      const prePaid = historical ? historical.prebillOffsetAmount : receivable?.originalBillId ? 0 : Number(linkedStatement?.prebillOffsetAmount ?? monthlyRow?.paid - Number(receivable?.paid || 0)) || 0;
      const postPaid = historical ? historical.paid : Number(receivable?.paid || 0);
      const paid = postPaid == null ? null : prePaid + postPaid;
      const remaining = historical ? historical.remaining : receivable ? outstandingAmount(receivable) : isDraftStatement ? Number(monthlyRow?.remaining || 0) : Number(creditBill.amount);
      const detailStatus = historical ? historical.paymentStatus || '未留存' : receivable ? receivablePaymentStatus(receivable, simTime) : isDraftStatement ? unpublishedCreditStatus(record, simTime) : creditBill.status === "已发布" ? "待付款" : creditBill.status === "审核通过待发布" ? "待发布" : "待财务核对";
      const paymentRows = historical ? historical.paymentRows || [] : receivable ? creditRepaymentRows(receivable, linkedStatement, data) : [];
      const repaymentPageSize = 10;
      const repaymentPageCount = Math.max(1, Math.ceil(paymentRows.length / repaymentPageSize));
      const currentRepaymentPage = Math.min(creditRepaymentPage, repaymentPageCount - 1);
      const visiblePaymentRows = paymentRows.slice(currentRepaymentPage * repaymentPageSize, (currentRepaymentPage + 1) * repaymentPageSize);
      title = `${record.merchant}（${record.period}）`;
      const companyName = record.merchant;
      const period = record.period;
      const dueAt = historical?.dueAt || receivable?.dueAt || creditBill?.dueAt || monthlyRow?.dueAt || linkedStatement?.dueAt;
      const publishedAt = historical?.effectiveAt || receivable?.accountVersions?.at(-1)?.effectiveAt || receivable?.publishedAt || creditBill?.publishedAt || "—";
      const overpayment = historical ? historical.overpaymentBalance : receivable?.overpaymentBalance;
      if (receivable) actions = <label className="statement-version-picker">账款版本<select className="select" aria-label="选择信用账款版本" value={selectedVersion} onChange={e=>{setCreditRepaymentPage(0);setDrawer({...drawer,accountVersion:Number(e.target.value)});}}>{[...(receivable.accountVersions?.length ? receivable.accountVersions : [{version:currentVersion}])].reverse().map(v=><option key={v.version} value={v.version}>V{v.version}（{v.version===currentVersion?'当前':'历史'}）</option>)}</select></label>;
      body = <>
        {historical && <p className="notice-card">历史账款 V{selectedVersion} · {historical.closedAt ? `截至该版被替换时（${historical.closedAt}）` : '未留存当时的还款快照'}</p>}
        <div className="statement-amount-cards credit-amount-cards">{[["信用消费金额",baseAmount],["已偿还金额",paid],["剩余待还金额",remaining]].map(([label,value])=><div className="statement-amount-card" key={label}><span>{label}</span><strong>{value==null?'—':money(value)}</strong>{label==='已偿还金额'&&<small>出账前抵欠 {money(prePaid)} · 出账后已还 {postPaid==null?'—':money(postPaid)}</small>}</div>)}</div>
         <Panel title="账款信息" icon="ledger"><div className="detail-list">
           <span className="detail-label">企业名称</span><span className="detail-value">{companyName}</span>
           <span className="detail-label">消费账期</span><span className="detail-value">{period}</span>
           {receivable&&<><span className="detail-label">账款编号 / 版本</span><span className="detail-value mono">{receivable.id} · V{selectedVersion}</span></>}
           <span className="detail-label">状态</span><span className="detail-value"><Badge tone={detailStatus.includes('逾期')?'bad':detailStatus==='已结清'?'good':'info'}>{detailStatus}</Badge></span>
           <span className="detail-label">付款截止时间</span><span className="detail-value">{published ? dueAt || '—' : dueAt ? `${dueAt}（预计）` : '—'}</span>
           <span className="detail-label">发布日期</span><span className="detail-value">{publishedAt}</span>
           {overpayment>0&&<><span className="detail-label">待核对多付款</span><span className="detail-value">{money(overpayment)}（待财务处理）</span></>}
         </div>{linkedStatement && <div className="credit-statement-link"><Button kind="btn-link" onClick={()=>openStatement(linkedStatement)}>查看月度对账单 · {linkedStatement.rootId || linkedStatement.id} V{linkedStatement.version}</Button></div>}</Panel>
         {receivable?.accountVersions?.length>0&&<Panel title="版本与调整记录" icon="ledger" flush><div className="table-wrap"><table><thead><tr>{['账款版本','来源对账单','净应付','应收差额','生效时间','调整原因'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{[...receivable.accountVersions].reverse().map(v=>{
           const prev=receivable.accountVersions.find(item=>item.version===v.version-1);
           const source=data.statements.find(s=>s.id===v.statementId && visibleStatement(s));
           const delta=prev ? v.payableAmount-prev.payableAmount : 0;
           return <tr key={v.version}><td>V{v.version}</td><td>{source?<Button kind="btn-link" onClick={()=>openStatement(source)}>{source.id}</Button>:'—'}</td><td>{money(v.payableAmount)}</td><td>{prev?`${delta>0?'+':''}${money(delta)}`:'首次发布'}</td><td>{v.effectiveAt}</td><td>{v.reason||'首次正式发布'}{prev&&<details><summary>查看差异</summary><div>信用消费：{money(prev.creditGrossAmount)} → {money(v.creditGrossAmount)}</div><div>出账前抵欠：{money(prev.prebillOffsetAmount)} → {money(v.prebillOffsetAmount)}</div><div>净应付：{money(prev.payableAmount)} → {money(v.payableAmount)}</div>{v.adjustmentId&&<small>{v.adjustmentId}</small>}</details>}</td></tr>;
         })}</tbody></table></div></Panel>}
        <Panel title="还款明细" icon="receipt" flush><div className="table-wrap"><table><thead><tr><th>到账记录编号</th><th>流水类型</th><th>付款时间</th><th>偿还金额</th><th>状态</th></tr></thead><tbody>{visiblePaymentRows.map((row,index)=><tr key={`${row.id}-${row.type}-${currentRepaymentPage}-${index}`}><td className="mono">{row.id}</td><td>{row.type}</td><td>{row.time || "—"}</td><td className="amount">{money(row.amount)}</td><td><Badge tone={row.status.includes("完成")?"good":"info"}>{row.status}</Badge></td></tr>)}</tbody></table>{!paymentRows.length&&<Empty title="暂无还款流水" hint="经核验的到账抵欠记录会显示在这里。"/>}</div>{paymentRows.length>0&&<div className="credit-repayment-pagination"><span>共 {paymentRows.length} 条 · 第 {currentRepaymentPage+1}/{repaymentPageCount} 页</span><div className="inline-actions"><Button size="btn-sm" disabled={currentRepaymentPage===0} onClick={()=>setCreditRepaymentPage(currentRepaymentPage-1)}>上一页</Button><Button size="btn-sm" disabled={currentRepaymentPage>=repaymentPageCount-1} onClick={()=>setCreditRepaymentPage(currentRepaymentPage+1)}>下一页</Button></div></div>}</Panel>
        {!receivable && creditBill?.checks && <Panel title="发布前财务核对清单" icon="check"><div className="check-list">{[["商户主体及商户 ID 已核验",creditBill.checks.merchantVerified],["消费归属月份与完成时间一致",creditBill.checks.periodPreserved],["消费明细、计量与价格快照已核对",creditBill.checks.consumptionReconciled && creditBill.checks.pricingSnapshotValid],["出账前抵欠已核对且无重复应付",creditBill.checks.prebillOffsetsChecked],["付款截止符合规则",creditBill.checks.dueRuleValid]].map(([label,ok])=><div className="check-row" key={label}><span className={`check-mark ${ok?"":"pending"}`}>{ok?"✓":"!"}</span><span>{label}</span></div>)}</div></Panel>}
      </>;
    } else if (request) {
      actions=retryButton(request);
      title = request.id; meta = `${request.merchant} · ${request.type}`;
      const stageIndex = request.stage==="approval"?1:request.stage==="done"?2:0;
      const fileLinks = (files, empty = "—") => Array.isArray(files) && files.length ? <div className="detail-files">{files.map((file, index) => <a className="file-link" key={`${file.name}-${index}`} href={file.dataUrl} download={file.name} target="_blank" rel="noreferrer"><Icon name="download" size={12}/>{file.name}</a>)}</div> : empty;
        const requestAccount = data.accounts.find(a=>a.merchantId===request.merchantId);
        const requestExpiresAt = request.expiresAt || (request.type === "额度调整" ? requestAccount?.expiresAt : "");
        const isOpening = request.type === "授信开通";
        const requestDetails = [
          ["企业 / 商户 ID",`${request.merchant} · ${request.merchantId}`],
          ["申请类型",request.type],
          ...(request.type==='延停'?[['总信用额度上限',request.totalCreditLimit==null?'—':money(request.totalCreditLimit)]]:[]),
          ...(request.adjustsRequestId?[["调整来源申请",request.adjustsRequestId]]:[]),
          ...(['临时额度','延停'].includes(request.type)?[['业务状态',recordStateBadge(request)]]:[]),
          ...(['临时额度','延停'].includes(request.type) && businessState(request)==='已结束' ? [['结束原因',({'已到期':'有效期届满','已被替代':'新的调整申请已生效','已撤销':'配置已撤销'})[P.recordState(request,data.requests,requestAccount,simTime)]||'未记录具体原因']] : []),
          ...(request.type === "额度调整" ? [["调整前基础额度",money(request.previousBaseLimit ?? requestAccount?.baseLimit ?? 0)],["调整后基础额度",money(request.amount)]] : [["申请金额 / 风险上限",money(request.amount)]]),
          ...(isOpening ? [["消费汇总周期",request.summaryCycle||"—"],["出账规则",request.billingRule||"—"],["付款规则",request.paymentRule||"—"],["企业及经办核验依据",fileLinks(request.verificationEvidence)],["合同 / 协议",fileLinks(request.contractAgreement)],["跟进商务联系人",request.businessContact||"—"],["财务联系人",request.financeContact||"—"]] : []),
          ["提交人",`${request.applicant} · ${request.applicantRole}`],
          ["提交时间",request.submittedAt],
          ["拟生效时间",request.effectiveAt],
          ...(requestExpiresAt ? [["有效期截止",requestExpiresAt]] : []),
          ["当前状态",<Badge tone={request.status.includes("待")?"warn":request.status.includes("未")?"bad":"good"}>{request.status}</Badge>],
          ...(request.status === "未通过" ? [["驳回原因",request.rejectionReason||"历史记录未留存原因"]] : []),
          ["申请原因及说明",request.purpose||"—"],
          ["审批人",request.approvedBy||"待审批"],
          ["审批时间",request.approvedAt||"—"],
          ["审批结果",request.approvedAt?request.status:"待审批"]
        ];
        body = <><Panel title="流程进度" icon="approval"><div className="lifecycle" style={{paddingLeft:0,paddingRight:0}}>{[["商务提交",request.submittedAt||"已提交"],["授权审批",request.approvedAt?`${request.approvedBy||"审批人"} · ${request.status.includes("未通过")?"未通过":"已批准"}`:request.stage==="approval"?"待授权审批":"未处理"],["按生效时间启用",request.activatedAt||request.status]].map(([x,y],i)=><div className={`life-step ${i<stageIndex?"done":i===stageIndex?"current":""}`} key={x}><span className="life-node"><Icon name={i<stageIndex?"check":"clock"} size={11}/></span><div className="life-title">{x}</div><div className="life-meta">{y}</div></div>)}</div></Panel>{summaryPanel(requestDetails)}</>;
      if(request.type==='延停') body=<>{body}{summaryPanel([['关联逾期账款',request.billIds?.join('、')||'—'],['回款计划',request.repaymentPlan||'—'],['适用服务范围',request.scope||'—'],['信用新增上限',request.creditCap==null?'—':money(request.creditCap)]])}</>;
      if(request.status==='未通过') body=<><div className="warning-box">驳回原因：{request.rejectionReason||'历史记录未留存原因'}</div>{body}</>;
      const linked=data.requests.filter(r=>r.id===request.previousRequestId||r.previousRequestId===request.id);
      if(linked.length) body=<>{body}<Panel title="关联申请" icon="approval">{linked.map(r=><Button key={r.id} onClick={()=>openRequest(r)}>{r.id===request.previousRequestId?'原申请':'重新提交'} · {r.id} · {r.status}</Button>)}</Panel></>;
      if(request.failureReason) body=<>{body}<div className="warning-box">未生效原因：{request.failureReason}</div></>;
    } else if (dispute) {
      title=dispute.id;meta=`${dispute.merchant} · ${dispute.period}`;actions=disputeAction(dispute);
      body=summaryPanel([['企业',dispute.merchant],['原账单',statementLink(dispute.statementId)],['关联更正版',statementLink(dispute.correctionId)],['提交人',dispute.submittedBy],['提交时间',dispute.submittedAt],['问题描述',dispute.description],['处理状态',dispute.status],['核查依据',dispute.basis||dispute.investigation||'—'],['处理结果',dispute.result||'—'],['客户可见回复',dispute.reply||'尚未发送'],['回复凭证',replyProof(dispute)],['回复人及时间',[dispute.repliedBy,dispute.repliedAt].filter(Boolean).join(' · ')||'—']]);
    } else if (exception) {
      title = exception.id; meta = `${exception.type} · ${exception.merchant}`;
      const allowed=(exception.ownerRole==="finance"&&can("exception-finance"))||(exception.ownerRole==="tech"&&can("exception-tech"));
      actions = exception.status!=="已关闭"&&allowed&&<Button kind="btn-primary" onClick={()=>setModal({kind:"resolve-exception",item:exception})}>记录处理结果</Button>;
      body = <>{summaryPanel([["异常类型",exception.type],["关联企业",exception.merchant],["商户 ID",exception.merchantId],["业务关联",exception.businessId],["优先级",<Badge tone={exception.severity==="高"?"bad":"warn"}>{exception.severity}</Badge>],["责任人",`${exception.owner} · ${exception.ownerRole}`],["处理状态",exception.status],["发现时间",exception.openedAt],["处理时限",exception.dueAt],["问题摘要",exception.summary],["处理说明",exception.resolution||"尚未填写"]])}<Panel title="处理要求" icon="info"><div className="form-help">受影响资金需避免重复消费；禁止删除历史记录或以无法解释的余额覆盖异常。故障降级放行须另外明确对象、时长、风险金额及审批依据。</div></Panel></>;
    }
    if(trace){
      const sourceOnly=drawer.type==='fundingSource';
      title=sourceOnly?'原到账分配':`${trace.kind}详情`;meta=sourceOnly?trace.source:trace.doc.id;
      const showSource=()=>{
        if(drawer.parent?.id===trace.source){setDrawer(drawer.parent);return;}
        const monthly=trace.kind==='账单冲正'||trace.kind==='差异退款';
        const type=monthly?'statement':isPortal?'fundingSource':'receipt';
        setDrawer({type,id:type==='fundingSource'?trace.doc.id:trace.source,parent:drawer});
      };
      body=<window.FundingDetail entry={trace} data={data} merchantId={scopedMerchant} {...{sourceOnly,showSource,summaryPanel}}/>;
    }
    const fundingBill=receivable||creditBill;
    const currentBill=fundingBill&&(!drawer.accountVersion||drawer.accountVersion===fundingBill.accountVersion);
    if(receipt||(statement?.publishedAt&&statement.replacesId)||currentBill){
      body=<>{body}<window.FundingLinks data={data} receipt={receipt} statement={statement} bill={fundingBill} merchantId={scopedMerchant} open={openTrace}/></>;
    }
    const creditDetail = Boolean(creditBill || receivable || creditDraftStatement);
    if(statement?.replacesId && statement.publishedAt && !isPortal) body=<>{body}<window.CorrectionRefunds data={data} statementId={statement.id} can={can} onOpenModal={m=>{setDrawer(null);setModal(m);}}/></>;
    if(can('exception-finance') && (receipt||receivable||creditBill||statement||creditDraftStatement)) {
      const source=`${creditDraftStatement?'statement':drawer.type}:${drawer.id}`;
      actions=<>{actions}<Button icon="exception" onClick={()=>reportException(source)}>上报异常</Button></>;
    }
    const versionPicker = statement && (
      <label className="statement-version-picker">版本
        <select className="select" aria-label="选择账单版本" value={statement.id}
          onChange={e => setDrawer({ type: "statement", id: e.target.value })}>
          {versions.map(s => <option key={s.id} value={s.id}>V{s.version}（{s.status==='已撤销'?'已撤销':s===versions.find(v=>v.status!=='已撤销')?'当前':'历史'}）</option>)}
        </select>
      </label>
    );
    const fullPageDetail = statement || archive || creditDetail;
    return <div className="drawer-backdrop" onMouseDown={e=>e.target===e.currentTarget&&closeTrace()}><aside className={`drawer ${statement || archive ?"statement-drawer":""} ${creditDetail?"credit-account-drawer":""}`}><div className="drawer-head">{fullPageDetail?<div className="statement-header-main"><button className="statement-back" onClick={closeTrace}><Icon name="chevron" size={14}/>{drawer.parent?'返回处理单':'返回列表'}</button><div className="drawer-heading"><div className="drawer-title">{title}</div></div></div>:<div className="drawer-heading"><div className="drawer-title">{title}</div><div className="drawer-meta">{meta}</div></div>}<div className="inline-actions">{versionPicker}{actions}<button className="icon-button" onClick={closeTrace} aria-label="关闭详情"><Icon name="close" size={14}/></button></div></div><div className="drawer-body">{body || <Empty/>}</div></aside></div>;
  }

  function CurrentPage() {
    if (!roleGate(page)) return <div className="access-denied"><div className="empty-mark"><Icon name="lock" size={20}/></div><h2>当前角色无权查看此业务</h2><p>{isDeveloper ? "开发者仅查看原有用量，不能访问企业授信、债务、账款及对账单。" : "页面级隐藏不等于安全控制；真实系统还需在服务端按角色与商户归属再次校验。"}</p><Button kind="btn-primary" onClick={()=>navigate(isPortal?"statements":isDeveloper?"usage":"overview")}>返回可访问的工作区</Button></div>;
    switch(page) {
      case 'expenses': return <window.EnterpriseExpenses data={data} merchantId={portalMerchantId} onMerchant={setPortalMerchantId} openTrace={(id,source=false)=>{const doc=data.reversals.find(r=>r.id===id);setDrawer(source&&doc?.statementId?{type:'statement',id:doc.statementId}:{type:source?'fundingSource':'funding',id});}}/>;
      case "overview": return <Dashboard />;
      case "customer-pool": return <CustomerPoolPage />;
      case "credit": return <CreditPage />;
      case "approvals": return <ApprovalsPage />;
      case "receivables": return <ReceivablesPage />;
      case "risk": return <RiskPage />;
      case "statements": return <StatementsPage />;
      case "disputes": return <DisputesPage />;
      case "exceptions": return <ExceptionsPage />;
      case "audit": return <AuditPage />;
      case "usage": return <UsagePage />;
      default: return <Dashboard />;
    }
  }

  return <div className="app-shell" style={{ "--accent": tweaks.accent || "#147c72" }}>
    {renderSideNav()}
    <div className="main-column"><Header /><main className="content">{roleGate(page)&&page==='receipts'?<window.ReceiptWorkspace {...{data,can,role,actor:activeRole.label.split(" · ")[0],setModal,openReceipt,exportCsv,commit}} startReversal={r=>{navigate('reversalQueue');setReversalReceipt(r);}}/>:roleGate(page)&&page==='adjustments'?<window.AdjustmentsPage key={role} initialTab={adjustmentTab} initialReceipt={reversalReceipt} consumeReceipt={()=>setReversalReceipt(null)} receiptOpen={Boolean(drawer)} {...{data,can,role,openReceipt,openStatement,actor:activeRole.label.split(' · ')[0],now:simTime,commit,toast,onOpenModal:setModal,exportCsv,money,shortMoney}} />:<CurrentPage />}</main></div>
    <div className="toast-wrap" aria-live="polite">{toasts.map(t=><div className="toast" key={t.id}><Icon name={t.tone==="warn"?"info":"check"} size={15}/><span>{t.text}</span></div>)}</div>
    {modal && (['refund-request','refund-detail','approve-refund','reject-refund'].includes(modal.kind) ? <window.RefundSheet key={modal.kind+'-'+(modal.item.id||modal.item.callId)} {...{modal,data,simTime,can}} actor={activeRole.label.split(' · ')[0]} onClose={()=>setModal(null)} onSubmit={submitModal} onRelated={(type,id)=>{setModal(null);setDrawer({type,id});}}/> : <FormModal key={`${modal.kind}-${modal.item?.id || "new"}-${modal.id || ""}`} modal={modal} data={data} signatureFor={settlementSignature} preview={["review-statement","publish-statement"].includes(modal.kind) && monthlyCreditPreview(data.statements.find(s=>s.id===modal.item.id),data,simTime)} onWorkflow={workflowModal} onClose={()=>setModal(null)} onSubmit={submitModal} />)}
    <Drawer />
    <button className="style-trigger" onClick={()=>window.postMessage({type:"miaoda:tweaks:activate"},"*")} aria-label="打开风格面板"><Icon name="pulse" size={14}/><span>风格</span></button>
    <TweaksPanel title="界面风格"><TweakSection label="信息密度"/><TweakRadio label="表格排版" value={tweaks.density} options={[{value:"regular",label:"标准"},{value:"compact",label:"紧凑"}]} onChange={v=>setTweak("density",v)}/><TweakSlider label="表格字号" value={tweaks.tableFontSize} min={11} max={15} step={1} unit="px" onChange={v=>setTweak("tableFontSize",v)}/><TweakSection label="强调色"/><TweakColor label="交互强调" value={tweaks.accent} options={["#147c72","#3564b8","#a66a13"]} onChange={v=>setTweak("accent",v)}/></TweaksPanel>
  </div>;
}

const appRoot=ReactDOM.createRoot(document.getElementById('root'));
async function startConsole(){
  try {
    const snapshot=sharedStore?await fetch(stateUrl,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error(r.status);return r.json();}):{};
    const initial=withMonthlyReviewSample(normalizeSettlementTerms(snapshot.data??readSavedData()));
    initial.receipts=initial.receipts.filter(r=>!['异常','待认领'].includes(r.status)&&(r.status!=='待核验'||r.merchantId));
    appRoot.render(<App initialData={initial} initialRevision={snapshot.revision||0}/>);
  } catch {
    appRoot.render(<div className="notice-bar">无法读取本机测试数据库。<button onClick={startConsole}>重新连接</button></div>);
  }
}
startConsole();
