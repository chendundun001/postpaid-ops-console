// The screen, the print page and the workbook all use the same statement snapshot.
function MonthlyPaper({statement, mode, setMode, status, onExport}) {
  const {Button} = window;
  const s = statement;
  const lines = s.details || [];
  const customer = s.legalName || s.merchant;
  const id = s.rootId || s.id;
  const version = `V${s.version}`;
  const payment = s.prepaid && s.postpaid ? '现金＋信用' : s.postpaid ? '信用' : '现金';
  const metadata = [['客户单位', customer], ['对账单号', id], ['服务账期', s.period], ['支付构成', payment], ['账单版本', version], ['发布日期', s.publishedAt || '未发布']];
  const summary = [];
  const totals = [];
  let assignedAdjustment = 0;
  for (const [method, base, adjustment] of [['现金',s.prepaid,s.prepaidAdjustment], ['信用',s.postpaid,s.postpaidAdjustment]]) {
    const group = lines.filter(line => line.settlement === method);
    if (!base && !adjustment && !group.length) continue;
    const quantities = new Map();
    for (const line of group.filter(l => l.service !== '费用调整')) {
      const amounts = [line.input,line.cached,line.output].filter(v => v != null && v !== '' && v !== '—').map(v=>Number(String(v).replace(/,/g,'')));
      if (line.unit && amounts.length && amounts.every(Number.isFinite)) quantities.set(line.unit, (quantities.get(line.unit) || 0) + amounts.reduce((a,b)=>a+b,0));
    }
    const quantity = [...quantities].map(([unit,n])=>`${n.toLocaleString('zh-CN',{maximumFractionDigits:8})} ${unit}`).join('；') || '—';
    const adj = Number(adjustment ?? group.filter(l=>l.service === '费用调整').reduce((n,l)=>n+Number(l.amount),0));
    assignedAdjustment += adj;
    summary.push([`${method}消费`,s.period,quantity,Number(base || 0)], [`${method}费用调整`,s.period,adj ? s.correctionReason || '费用调整' : '无调整',adj]);
    const subtotal = [`${method}对账小计（含调整）`, Number(base || 0) + adj];
    totals.push(subtotal);
    summary.push([subtotal[0],'','',subtotal[1]]);
  }
  const unassigned = Math.round((Number(s.adjustment || 0) - assignedAdjustment)*100)/100;
  if (unassigned) { summary.push(['其他费用调整',s.period,s.correctionReason || '未分配支付方式',unassigned]); totals.push(['其他费用调整',unassigned]); }
  const totalLabel = '本期对账合计（非待付款金额）';
  summary.push([totalLabel,'','',s.amount]);
  const detail = lines.map(l=>[l.model,l.service,l.version,l.settlement,l.input,l.cached,l.output,l.unit,l.price,Number(l.amount)]);
  if (!detail.length) detail.push(['此版本未留存逐项明细']);
  for (const [label,amount] of [...totals,[totalLabel,s.amount]]) detail.push([label,'','','','','','','','',amount]);
  const views = {汇总:{headers:['名称','计费期间','用量 / 调整说明','金额（元）'],rows:summary},明细:{headers:['模型名称','服务名称','计费期间','支付方式','非缓存输入','缓存输入','输出 / 数量','计费单位','实际结算价','小计（元）'],rows:detail}};
  const {headers,rows} = views[mode];
  const download = () => {
    const XLSX = window.XLSX;
    const workbook = XLSX.utils.book_new();
    for (const name of [mode,mode === '汇总' ? '明细' : '汇总']) {
      const view = views[name];
      const heading = [[`月度对账${name} · 演示样张`],...metadata,['账单状态',status],[],view.headers];
      const sheet = XLSX.utils.aoa_to_sheet([...heading,...view.rows]);
      sheet['!cols'] = view.headers.map((_,i)=>({wch: i===0 ? 34 : i===1 ? 36 : 20}));
      view.rows.forEach((row,i)=>{
        const cell = sheet[XLSX.utils.encode_cell({r:heading.length+i,c:view.headers.length-1})];
        if (cell?.t === 'n') cell.z = '#,##0.00;[Red](#,##0.00);0.00';
      });
      XLSX.utils.book_append_sheet(workbook,sheet,name);
    }
    const filename = `${id}-${version}-月度对账单.xlsx`;
    XLSX.writeFile(workbook,filename,{compression:true});
    onExport(filename);
  };
  const paper = <article className={`monthly-paper ${mode==='明细'?'itemized':''}`} aria-label={`月度对账${mode}样张`}>
    <div className="paper-caption">演示样张 · 非正式账单 · {status} · {version}</div>
    <h2>月度对账{mode === '汇总' ? '单' : '明细'}</h2>
    <dl className="paper-meta">{metadata.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=>{
      const subtotal = row[0] === totalLabel || totals.some(([label])=>label===row[0]);
      const amount = row[headers.length-1];
      return <tr key={i} className={subtotal?'paper-total':''}>{subtotal || row.length===1 ? <td colSpan={row.length===1?headers.length:headers.length-1}>{row[0]}</td> : row.slice(0,-1).map((v,j)=><td key={j}>{v}</td>)}{amount!=null && <td className="paper-amount">{Number(amount).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})}</td>}</tr>;
    })}</tbody></table>
    <p className="paper-note">金额单位：人民币元。对账合计包含现金消费、信用消费及费用调整；实际待还金额请查看信用账款。</p>
    <footer>{['客户','出账方'].map(name=><div key={name}><b>{name}签章：</b><i></i><span>日期：________________</span></div>)}</footer>
  </article>;
  return <section className="monthly-preview">
    <div className="paper-controls"><div className="paper-switch">{Object.keys(views).map(name=><button type="button" aria-pressed={mode===name} key={name} onClick={()=>setMode(name)}>{name}</button>)}</div><div className="paper-actions"><Button icon="download" onClick={download}>下载 Excel</Button><Button onClick={()=>window.print()}>打印 / 保存 PDF</Button></div></div>
    <div className="paper-stage">{paper}</div>
    {ReactDOM.createPortal(<div className="monthly-print-root">{paper}</div>,document.body)}
  </section>;
}
window.MonthlyPaper = MonthlyPaper;
