window.CreditPolicy = (() => {
  const minute = v => String(v || '').replace('T',' ').slice(0,16);
  const pending = r => ['待授权审批','已通过待生效'].includes(r.status);
  const timed = t => ['授信开通','临时额度','延停'].includes(t);
  const monetary = t => timed(t) || t === '额度调整';
  const activeTemp = (a,now) => a?.tempLimit > 0 && minute(a.tempUntil) > minute(now);
  const activeExtension = (a,now) => a?.extension?.status === '生效中' && minute(a.extension.until) > minute(now);
  const label = t => t === '额度调整' ? '基础额度调整' : t;
  function recordState(r,requests,a,now) {
    if(r.status==='待授权审批') return '待审核';
    if(r.status==='已通过待生效') return '待生效';
    if(r.status!=='已通过并生效') return '';
    const at=minute(now), end=minute(r.expiresAt), extension=r.type==='延停';
    if(end && end<=at)return '已到期';
    const latest=requests.filter(x=>x.merchantId===r.merchantId && x.type===r.type && x.status==='已通过并生效').sort((x,y)=>minute(y.activatedAt||y.effectiveAt).localeCompare(minute(x.activatedAt||x.effectiveAt)))[0];
    if(latest && latest.id!==r.id)return '已被替代';
    if(extension && ['已撤销','已结束'].includes(a?.extension?.status))return a.extension.status;
    if(extension?activeExtension(a,now):activeTemp(a,now))return '生效中';
    return '已结束';
  }
  function allowed(a,t,now,overdue) {
    if(t==='授信开通') return true;
    if(!a || minute(a.expiresAt)<minute(now)) return false;
    if(t==='恢复授信') return a.status==='已暂停';
    if(t==='关闭授信') return ['生效中','已暂停'].includes(a.status);
     return a.status==='生效中' && (['额度调整','暂停授信','临时额度'].includes(t) || (t==='延停' && overdue>0));
  }
  function validate(a,r,requests,now,overdue) {
    const start=minute(r.effectiveAt),end=minute(r.expiresAt), at=minute(now);
    if(!allowed(a,r.type,at,overdue)) return '当前账户状态或逾期余额不符合本事项申请条件。';
    if(!start || (timed(r.type) && (!end || end<=start || end<=at))) return '请检查生效期限：结束须晚于开始，且不能已失效。';
    const awaitingTerms=r.type==='延停' && r.selectedBillId && r.status==='待授权审批' && r.amount===0;
    if(!awaitingTerms && monetary(r.type) && !(Number.isFinite(+r.amount) && +r.amount>0)) return '请输入大于零的金额。';
    if(r.type==='授信开通') {
      if(a?.status==='已关闭') return '';
      const periods=[...(a?.periodHistory||[]),...requests.filter(x=>x.id!==r.id && x.merchantId===r.merchantId && x.type===r.type && (pending(x)||x.status==='已通过并生效'))];
      if(a && !['未开通','待生效'].includes(a.status)) periods.push(a);
      const clash=periods.find(x=>start<=minute(x.expiresAt) && minute(x.effectiveAt)<=end);
      if(clash) return `与已有授信期 ${clash.effectiveAt} 至 ${clash.expiresAt} 重叠，请重新选择。`;
    } else {
      if(start>minute(a.expiresAt) || (timed(r.type) && end>minute(a.expiresAt))) return '申请期限不能超出当前基础授信有效期。';
      if(r.type==='额度调整' && +r.amount===+a.baseLimit) return '调整后基础额度须与当前额度不同。';
      if(r.operation && ['临时额度','延停'].includes(r.type)) {
        if(r.adjustsRequestId){
          const source=requests.find(x=>x.id===r.adjustsRequestId && x.type===r.type && x.merchantId===r.merchantId);
          if(!source || r.operation!=='调整' || recordState(source,requests,a,at)!=='生效中') return '原配置已结束或已被替代，请重新发起申请。';
        }
        const active=r.type==='临时额度'?activeTemp:activeExtension;
        if((r.operation==='调整')!==active(a,start>at?start:at)) return '原配置的有效状态已变化，请重新选择新增或调整。';
      }
      if(!awaitingTerms && r.type==='延停' && r.operation==='调整' && +r.amount < +(a.extension?.used||0)) return '风险上限不得低于已使用风险额。';
    }
    return '';
  }
  function apply(a,r) {
    switch(r.type){
      case '授信开通':
        if(!['待生效','未开通'].includes(a.status)) {
          const {status,baseLimit,effectiveAt,expiresAt,tempLimit,tempEffectiveAt,tempUntil,dueRule,contact,extension}=a;
          a.periodHistory=[...(a.periodHistory||[]),{status,baseLimit,effectiveAt,expiresAt,tempLimit,tempEffectiveAt,tempUntil,dueRule,contact,extension:extension?{...extension}:null,replacedBy:r.id}];
        }
        Object.assign(a,{status:'生效中',baseLimit:+r.amount,effectiveAt:r.effectiveAt,expiresAt:r.expiresAt,dueRule:r.paymentRule||a.dueRule,contact:r.financeContact||a.contact,tempLimit:0,tempUntil:'',extension:null}); break;
      case '额度调整': a.baseLimit=+r.amount;break;
      case '暂停授信': a.status='已暂停';break;
      case '恢复授信': a.status='生效中';break;
      case '关闭授信': a.status='已关闭';break;
      case '临时额度': Object.assign(a,{tempLimit:+r.amount,tempEffectiveAt:r.effectiveAt,tempUntil:r.expiresAt});break;
      case '延停': a.extension={status:'生效中',effectiveAt:r.effectiveAt,until:r.expiresAt,riskCap:+r.amount,creditCap:r.creditCap,used:r.operation==='调整'?a.extension?.used||0:0,scope:r.scope,billIds:r.billIds};break;
    }
  }
  return {minute,pending,timed,monetary,activeTemp,activeExtension,label,allowed,validate,apply,recordState};
})();
