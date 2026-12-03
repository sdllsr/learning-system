/* 初中学习管理系统 · 原型交互逻辑 */
'use strict';

/* ---------- 元数据 ---------- */
const SM = {
  math:{name:'数学',icon:'📐',color:'#4F6BFF'},
  chinese:{name:'语文',icon:'📖',color:'#E11D48'},
  english:{name:'英语',icon:'🔤',color:'#0EA5E9'},
  science:{name:'科学',icon:'🔬',color:'#0891B2'},
  physics:{name:'物理',icon:'⚡',color:'#8B5CF6'},
  chemistry:{name:'化学',icon:'🧪',color:'#14B8A6'},
  biology:{name:'生物',icon:'🌱',color:'#22C55E'},
  history:{name:'历史',icon:'🏛️',color:'#B45309'},
  geography:{name:'地理',icon:'🌍',color:'#059669'},
  morality:{name:'道德与法治',icon:'⚖️',color:'#F59E0B'},
};
// 科目按阶段划分：小学 5 科，初中 9 科
const SUBJ_ORDER_PRIMARY = ['chinese','math','english','science','morality'];
const SUBJ_ORDER_MIDDLE = ['math','chinese','english','physics','chemistry','biology','history','geography','morality'];
// 年级统一编号 1-9：1~6=小学一至六年级，7~9=初一至初三
const GRADE_LABELS = ['一年级','二年级','三年级','四年级','五年级','六年级','初一','初二','初三'];
function gradeLabel(g){ return GRADE_LABELS[g-1] || ''; }
function stageOf(g){ return g<=6 ? 'primary' : 'middle'; }
function stageName(g){ return g<=6 ? '小学' : '初中'; }
function stageGrades(){ const g=S.child.grade; return g<=6 ? [1,2,3,4,5,6] : [7,8,9]; }
function subjOrderFor(g){ const st = (g<=0) ? stageOf(S.child.grade) : stageOf(g); return st==='primary' ? SUBJ_ORDER_PRIMARY : SUBJ_ORDER_MIDDLE; }
function subjOrder(){ return subjOrderFor(0); }
const STATUS = {
  mastered:{label:'已掌握', color:'#22C55E', cls:'st-mastered', icon:'✅'},
  weak:{label:'掌握不好', color:'#F59E0B', cls:'st-weak', icon:'⚠️'},
  no:{label:'未掌握', color:'#EF4444', cls:'st-no', icon:'❌'},
  '':{label:'未标记', color:'#9CA3AF', cls:'st-none', icon:'◻️'},
};
const TYPE_LABEL = {solve:'解答题', fill:'填空题', choice:'判断/问答题'};
const LS_KEY = 'lms_status_v2';
const LS_CHILDREN = 'lms_children_v2';

/* ---------- 展平知识点数据 ---------- */
// 稳定 ID：由「科目 + 年级 + 名称」生成，以后增删或调整数据顺序也不会让掌握记录错位
function stableId(s, g, name){
  const str = s+'|'+g+'|'+name;
  let h = 2166136261;
  for(let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'kp' + (h>>>0).toString(36);
}
let KPS = [];
(function build(){
  const used = new Set();
  for (const s of Object.keys(SM)){
    const grades = (window.KPS_RAW && window.KPS_RAW[s]) || {};
    for (const g of Object.keys(grades)){
      const list = grades[g] || [];
      for (const it of list){
        let id = stableId(s, +g, it.name);
        while(used.has(id)) id += '_';
        used.add(id);
        KPS.push(Object.assign({id, s, grade:+g, status:''}, it));
      }
    }
  }
})();
// 演示数据按需加载，默认所有知识点均为「未标记」
function loadDemoStatus(){
  KPS.forEach((k,i)=>{
    if(i%10===0) k.status='no';
    else if(i%5===0) k.status='weak';
    else if(i%3===0) k.status='mastered';
  });
}

/* ---------- 状态 ---------- */
// 知识点库默认状态：默认年级 = 当前孩子就读年级，且始终只显示本学段（小学/初中）
function kpDefault(){
  return {subj:'all', grade:S.child.grade, status:'all', search:'', stageOnly:true};
}
let S = {
  screen:'home',
  kp:{subj:'all', grade:0, status:'all', search:'', stageOnly:true},
  detailId:null,
  quiz:{scope:'subj', subj:'math', grade:0, kps:[], count:8, mode:'bank',
        sources:{example:true, more:true}, hasAnswer:true, showName:true},
  result:[],
  quizReturn:'kp',
  homeScope:'current',
  children:[{id:'c1', name:'小明', school:'', grade:7, off:[]}],
  childId:'c1',
  child:{name:'小明', school:'', grade:7},
  off:[], // 停用科目（跟随当前孩子）
};

/* ---------- 小工具 ---------- */
const $ = id => document.getElementById(id);
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function today(){
  const d = new Date(), w = ['日','一','二','三','四','五','六'][d.getDay()];
  return d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日 星期'+w+' · 济南';
}
function activePts(){ return KPS.filter(k => !S.off.includes(k.s)); }
// 提前学：同一学段内，知识点年级高于孩子当前在读年级
function isAhead(k){ return k.grade > S.child.grade && stageOf(k.grade)===stageOf(S.child.grade); }
function tally(arr){
  const c = {mastered:0, weak:0, no:0, none:0};
  arr.forEach(k => {
    if(k.status==='mastered') c.mastered++;
    else if(k.status==='weak') c.weak++;
    else if(k.status==='no') c.no++;
    else c.none++;
  });
  c.total = arr.length;
  c.done = c.mastered + c.weak + c.no;
  return c;
}
// 掌握度只按「已标记」的知识点计算，未标记的不拉低分数；无标记时显示 —
function masteryRate(c){
  const marked = c.mastered + c.weak + c.no;
  return marked ? Math.round((c.mastered + c.weak*0.5)/marked*100) : null;
}
function rateText(c){ const r = masteryRate(c); return r===null ? '—' : r+'%'; }
function counts(subj, grade){
  let arr = activePts();
  if(subj !== 'all') arr = arr.filter(k => k.s === subj);
  if(grade) arr = arr.filter(k => k.grade === grade);
  return tally(arr);
}
// 统计范围：current=本年级  stage=全部本阶段
function scopedArr(scope){
  const arr = activePts();
  if(scope==='current') return arr.filter(k => k.grade === S.child.grade);
  if(scope==='stage') return arr.filter(k => stageOf(k.grade) === stageOf(S.child.grade));
  return arr;
}
function scopedCounts(scope, subj){
  let arr = scopedArr(scope);
  if(subj && subj !== 'all') arr = arr.filter(k => k.s === subj);
  return tally(arr);
}
function aheadCounts(){ return tally(activePts().filter(k => isAhead(k) && stageOf(k.grade)===stageOf(S.child.grade))); }
function statusKey(id){ return LS_KEY + '_' + id; }
function saveChildren(){
  try{
    const cur = S.children.find(c=>c.id===S.childId);
    if(cur) cur.off = S.off.slice();
    localStorage.setItem(LS_CHILDREN, JSON.stringify(S.children));
    scheduleCloudBackup();
  }catch(e){}
}
function persist(){ try{ const o={}; KPS.forEach(k=>o[k.id]=k.status); localStorage.setItem(statusKey(S.childId), JSON.stringify(o)); saveChildren(); scheduleCloudBackup(); }catch(e){} }
function loadPersist(){
  try{
    const o = JSON.parse(localStorage.getItem(statusKey(S.childId)));
    KPS.forEach(k=>k.status=''); // 先清空，避免上一个孩子的状态残留
    if(o) KPS.forEach(k=>{ if(o[k.id]) k.status=o[k.id]; });
  }catch(e){}
}
function loadChildren(){
  let arr = null;
  try{ arr = JSON.parse(localStorage.getItem(LS_CHILDREN)); }catch(e){}
  if(!Array.isArray(arr) || !arr.length){
    arr = [{id:'c1', name:'小明', school:'', grade:7, off:[]}];
    saveChildren();
  }
  S.children = arr;
  S.childId = arr[0].id;
  S.child = arr[0];
  S.off = (arr[0].off||[]).slice();
}
// 切换孩子：先存当前孩子的进度，再加载目标孩子的进度（完全隔离）
function switchChild(id){
  if(id===S.childId) return;
  persist();
  S.childId = id;
  S.child = S.children.find(c=>c.id===id);
  S.off = (S.child.off||[]).slice();
  loadPersist();
  S.screen='home';
  S.kp = kpDefault();
  render(); window.scrollTo(0,0);
  toast('已切换孩子：'+S.child.name);
}
function addChild(name, grade){
  const c = {id:'c'+Date.now(), name:name, school:'', grade:+grade||7, off:[]};
  S.children.push(c);
  saveChildren();
  switchChild(c.id);
  toast('已添加「'+name+'」，当前正在为其记录');
}
function renameChild(id, name){
  const c = S.children.find(x=>x.id===id); if(!c) return;
  c.name = name; saveChildren();
  if(id===S.childId){ S.child.name = name; }
  render();
}
function setChildSchool(v){
  S.child.school = String(v||'').trim();
  saveChildren();
}
function removeChild(id){
  const c = S.children.find(x=>x.id===id); if(!c) return;
  openModal('<h3>删除孩子？</h3><div class="mdesc">将永久删除「'+esc(c.name)+'」及其全部掌握记录，此操作不可恢复。</div>'
    +'<div class="row"><button class="btn ghost" style="flex:1" onclick="closeModal()">取消</button>'
    +'<button class="btn danger" style="flex:1" onclick="doRemoveChild(\''+id+'\')">确认删除</button></div>');
}
function doRemoveChild(id){
  closeModal();
  if(S.children.length<=1){ toast('至少保留一个孩子'); return; }
  try{ localStorage.removeItem(statusKey(id)); }catch(e){}
  S.children = S.children.filter(c=>c.id!==id);
  const wasActive = (S.childId===id);
  if(wasActive){
    S.childId = S.children[0].id;
    S.child = S.children[0];
    S.off = (S.child.off||[]).slice();
    loadPersist();
    S.screen='home';
    S.kp = kpDefault();
  }
  saveChildren();
  render();
  if(wasActive) toast('已删除，当前切换为：'+S.child.name);
}

let toastTimer;
function toast(msg){
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>t.classList.remove('show'), 1900);
}
function openModal(html){ $('modalBox').innerHTML = html; $('modalMask').hidden = false; }
function closeModal(){ $('modalMask').hidden = true; }
function showAI(txt){ $('aiText').textContent = txt; $('aiLoading').hidden = false; }
function hideAI(){ $('aiLoading').hidden = true; }

/* ---------- 通用组件 ---------- */
function header(title, sub){
  return '<div class="header"><h1>'+title+(sub?'<div class="sub">'+sub+'</div>':'')+'</h1></div>';
}
function kpItemHTML(k){
  const st = STATUS[k.status || ''] || STATUS[''];
  const sc = SM[k.s];
  return '<div class="kp-item" onclick="goDetail(\''+k.id+'\')">'
    +'<div class="ic" style="background:'+sc.color+'">'+sc.icon+'</div>'
    +'<div class="info"><div class="nm">'+esc(k.name)+'</div>'
    +'<div class="meta">'+sc.name+' · '+gradeLabel(k.grade)+(isAhead(k)?' <span class="ahead-tag">🚀 提前</span>':'')+'</div></div>'
    +'<div class="actions">'
    +'<span class="pill '+st.cls+'">'+st.icon+' '+st.label+'</span>'
    +'<button class="mini-out" onclick="event.stopPropagation();quizFromPoint(\''+k.id+'\')">出题</button>'
    +'</div></div>';
}
function exampleHTML(e, n, more){
  return '<div class="example" id="ex'+n+'">'
    +'<div class="qh"><span class="qno">'+(more?'练':'例')+'</span><span>'+(more?'巩固练习 '+n : '典型例题 '+n)+'</span></div>'
    +'<div class="q">'+esc(e.q)+'</div>'
    +'<button class="btn sm toggle" onclick="toggleEx('+n+')">👁 查看答案与讲解</button>'
    +'<div class="ans"><div class="al">参考答案</div><div class="at">'+esc(e.a)+'</div>'
    +(e.note ? '<div class="an">💡 '+esc(e.note)+'</div>' : '')+'</div></div>';
}
function toggleEx(n){ const el=$('ex'+n); if(el) el.classList.toggle('open'); }
function statusSeg(k){
  const order = ['mastered','weak','no',''];
  return '<div class="status-seg">'+order.map(x=>{
    const on = (k.status===x);
    return '<div class="seg '+(on?'on':'')+'" data-st="'+x+'" onclick="setStatus(\''+k.id+'\',\''+x+'\')">'+STATUS[x].icon+' '+STATUS[x].label+'</div>';
  }).join('')+'</div>';
}
function donutHTML(c){
  if(!c.total) return '<div class="donut" style="background:#E7EAF0"><div class="donut-hole"><b>—</b><span>掌握度</span></div></div>';
  const p = v => Math.round(v / c.total * 1000) / 10;
  const segs = [];
  let acc = 0;
  if(c.mastered){ segs.push(STATUS.mastered.color+' 0 '+p(c.mastered)+'%'); acc = c.mastered; }
  if(c.weak){ segs.push(STATUS.weak.color+' '+p(acc)+'% '+(p(acc)+p(c.weak))+'%'); acc += c.weak; }
  if(c.no){ segs.push(STATUS.no.color+' '+p(acc)+'% '+(p(acc)+p(c.no))+'%'); acc += c.no; }
  segs.push('#E7EAF0 '+p(acc)+'% 100%');
  const grad = 'conic-gradient('+segs.join(', ')+')';
  return '<div class="donut" style="background:'+grad+'"><div class="donut-hole"><b>'+rateText(c)+'</b><span>掌握度</span></div></div>';
}

/* ---------- 首页 ---------- */
function viewHome(){
  // 统计范围：current=本年级  stage=全部本阶段（小学六年 / 初中三年）
  const scope = (S.homeScope==='stage') ? 'stage' : 'current';
  const c = scopedCounts(scope, 'all');
  const curC = scopedCounts('current', 'all');
  const aheadC = aheadCounts();
  const allName = (stageOf(S.child.grade)==='primary') ? '全部小学' : '全部三年';
  const scopeLabel = scope==='current'
    ? '本年级 · '+gradeLabel(S.child.grade)+' · 共 '+c.total+' 个知识点'
    : allName+' · 共 '+c.total+' 个知识点（本年级 '+curC.total+' · 提前学 '+aheadC.total+'）';
  const scopeChips =
    '<span class="chip '+(scope==='current'?'on':'')+'" onclick="setHomeScope(\'current\')">📘 本年级</span>'
    +'<span class="chip '+(scope==='stage'?'on':'')+'" onclick="setHomeScope(\'stage\')">📚 '+allName+'</span>';
  const subjRows = subjOrder().map(s=>{
    const sc = scopedCounts(scope, s);
    if(!sc.total) return '';
    const pct = rateText(sc);
    const bar = '<div class="bar">'
      +(sc.mastered?'<i style="width:'+(sc.mastered/sc.total*100)+'%;background:#22C55E"></i>':'')
      +(sc.weak?'<i style="width:'+(sc.weak/sc.total*100)+'%;background:#F59E0B"></i>':'')
      +(sc.no?'<i style="width:'+(sc.no/sc.total*100)+'%;background:#EF4444"></i>':'')
      +'</div>';
    return '<div class="subj-bar-row" onclick="goKPBySubj(\''+s+'\')"><div class="ic" style="background:'+SM[s].color+'">'+SM[s].icon+'</div>'
      +'<div class="info"><div class="row between"><div class="nm">'+SM[s].name+'</div><div class="st">'+pct+'</div></div>'+bar+'</div>'
      +'<span class="chev">›</span></div>';
  }).join('');
  const weakList = scopedArr(scope).filter(k=>k.status==='weak'||k.status==='no').slice(0,4);
  const weakHTML = weakList.length ? weakList.map(kpItemHTML).join('')
    : '<div class="empty-state"><span class="emoji">🎉</span><div class="title">暂无待巩固知识点</div><div class="desc">当前范围内所有知识点都已标记为已掌握</div></div>';
  return '<div class="home-head"><div><div class="hello">你好，家长 👋</div>'
    +'<div class="date">'+today()+'</div></div>'
    +'<div class="child-badge">🎒 '+gradeLabel(S.child.grade)+' · '+esc(S.child.name)+'</div></div>'
    +'<div class="page" style="padding-top:6px">'
    +(S.children.length>1
      ? '<div class="child-switch">'+S.children.map(c=>'<span class="chip '+(c.id===S.childId?'on':'')+'" onclick="switchChild(\''+c.id+'\')">🎒 '+esc(c.name)+'</span>').join('')+'</div>'
      : '')
    +'<div class="card mastery-hero">'
    +'<div class="chip-line" style="margin-bottom:2px">'+scopeChips+'</div>'
    +'<div style="font-size:11px;opacity:.9;margin:2px 0 8px">'+scopeLabel+'</div>'
    +'<div class="row" style="gap:16px;align-items:center">'+donutHTML(c)
    +'<div class="legend">'
    +'<div class="li"><span class="dot" style="background:#22C55E"></span>已掌握<b>'+c.mastered+'</b></div>'
    +'<div class="li"><span class="dot" style="background:#F59E0B"></span>掌握不好<b>'+c.weak+'</b></div>'
    +'<div class="li"><span class="dot" style="background:#EF4444"></span>未掌握<b>'+c.no+'</b></div>'
    +'<div class="li"><span class="dot" style="background:#9CA3AF"></span>未标记<b>'+c.none+'</b></div>'
    +'<div class="li"><span class="dot" style="background:#3B7CFF"></span>知识点总数<b>'+c.total+'</b></div>'
    +'</div></div>'
    +'<div class="rate-note">掌握度只按已标记的知识点计算，未标记的不拉低分数</div></div>'
    +'<div class="sec-title">科目掌握进度</div>'
    +'<div class="card" style="padding:8px 14px">'+(subjRows || '<div style="text-align:center;color:#6B7280;font-size:13px;padding:8px">该范围内暂无知识点</div>')+'</div>'
    +'<div class="sec-title">需要巩固的知识点</div>'
    +weakHTML
    +'</div>';
}

/* ---------- 知识点库 ---------- */
function viewKP(){
  const f = S.kp;
  // 始终按当前孩子学段隔离：初中孩子只看初一至初三，小学孩子只看一至六年级
  const st = stageOf(S.child.grade);
  // 科目 chips 按当前筛选范围里实际存在的科目动态生成
  const present = activePts().filter(k=>stageOf(k.grade)===st && (f.grade===0||k.grade===f.grade));
  const presentSubjs = Object.keys(SM).filter(s=>present.some(k=>k.s===s));
  const subjChips = '<span class="chip '+(f.subj==='all'?'on':'')+'" onclick="setKpSubj(\'all\')">📚 全科</span>'
    +presentSubjs.map(s=>'<span class="chip '+(f.subj===s?'on':'')+'" onclick="setKpSubj(\''+s+'\')">'+SM[s].icon+' '+SM[s].name+'</span>').join('');
  const gradeChips = '<span class="chip '+(f.grade===0?'on':'')+'" onclick="setKpGrade(0)">本学段全部年级</span>'
    +stageGrades().map(g=>'<span class="chip '+(f.grade===g?'on':'')+'" onclick="setKpGrade('+g+')">'+gradeLabel(g)+'</span>').join('');
  const statusChips = ['all','mastered','weak','no',''].map(x=>'<span class="chip '+(f.status===x?'on':'')+'" onclick="setKpStatus(\''+x+'\')">'+STATUS[x==='all'?'':x].icon+' '+(x==='all'?'全部状态':STATUS[x==='all'?'':x].label)+'</span>').join('');
  const subTxt = stageName(S.child.grade)+' · '+(st==='primary'?'一至六年级':'初一至初三')+' 知识点';
  return header('知识点库', subTxt)+
    '<div class="page">'
    +'<div class="filters">'
    +'<div class="search">🔍 <input placeholder="搜索知识点，如：勾股定理、一元一次方程…" value="'+esc(f.search)+'" oninput="setKpSearch(this.value)"></div>'
    +'<div class="chip-line">'+subjChips+'</div>'
    +'<div class="chip-line">'+gradeChips+'</div>'
    +'<div class="chip-line">'+statusChips+'</div>'
    +'</div>'
    +'<div id="kpList">'+kpListHTML()+'</div>'
    +'</div>';
}
// 只重绘列表，保持搜索框焦点和手机键盘不丢失
function kpListHTML(){
  const f = S.kp;
  let list = activePts().filter(k=>
    (f.subj==='all'||k.s===f.subj) &&
    stageOf(k.grade)===stageOf(S.child.grade) &&
    (f.grade===0||k.grade===f.grade) &&
    (f.status==='all'||k.status===f.status));
  if(f.search){ const t=f.search.toLowerCase(); list=list.filter(k=>k.name.toLowerCase().includes(t)||(k.desc||'').toLowerCase().includes(t)); }
  const sortOrder = subjOrderFor(f.grade);
  list.sort((a,b)=>(sortOrder.indexOf(a.s)-sortOrder.indexOf(b.s))||(a.grade-b.grade));
  return '<div class="count-line">共 '+list.length+' 个知识点</div>'
    + (list.length ? list.map(kpItemHTML).join('')
       : '<div class="empty-state"><span class="emoji">🔍</span><div class="title">没有找到相关知识点</div><div class="desc">试试更换搜索关键词或调整筛选条件</div></div>');
}
function setKpSubj(v){ S.kp.subj=v; render(); }
function setKpGrade(v){ S.kp.grade=+v; render(); }
function setKpStatus(v){ S.kp.status=v; render(); }
function setKpSearch(v){ S.kp.search=v; const el=$('kpList'); if(el) el.innerHTML=kpListHTML(); }
function setHomeScope(v){ S.homeScope=v; render(); window.scrollTo(0,0); }
// 首页科目进度条点击 → 跳到知识点库并筛选该科目（本年级=孩子当前年级；全部本阶段=本学段全部年级）
function goKPBySubj(s){
  S.kp.subj=s;
  S.kp.grade = (S.homeScope==='stage') ? 0 : S.child.grade;
  S.kp.status='all'; S.kp.search=''; S.screen='kp';
  render(); window.scrollTo(0,0);
}

/* ---------- 知识点详情 ---------- */
function viewDetail(){
  const k = KPS.find(x => x.id === S.detailId);
  if(!k) return viewKP();
  const sc = SM[k.s], st = STATUS[k.status || ''] || STATUS[''];
  const exHTML = (k.examples||[]).map((e,i)=>exampleHTML(e, i+1)).join('');
  const moreHTML = (k.more||[]).map((m,i)=>exampleHTML({q:m.q, a:m.a, note:m.note||''}, (k.examples||[]).length + i + 1, true)).join('');
  return '<div class="header"><button class="back" onclick="go(\'kp\')">‹</button><h1>知识点详情</h1></div>'
    +'<div class="page">'
    +'<div class="detail-hero" style="background:linear-gradient(135deg,'+sc.color+','+sc.color+'DD)">'
    +'<span class="dh-tag">'+sc.icon+' '+sc.name+' · '+gradeLabel(k.grade)+(isAhead(k)?' · 🚀 提前学':'')+'</span>'
    +'<h2>'+esc(k.name)+'</h2>'
    +(k.desc?'<div class="dh-desc">'+esc(k.desc)+'</div>':'')
    +'</div>'
    +'<div class="card">'
    +'<div class="row wrap" style="margin-bottom:10px"><span class="pill '+st.cls+'">'+st.icon+' '+st.label+'</span></div>'
    +'<div style="font-size:12px;color:#6B7280;margin-bottom:8px">标记掌握情况：</div>'
    +statusSeg(k)
    +'</div>'
    +'<div class="sec-title">典型例题（含讲解）</div>'+exHTML
    +(moreHTML?'<div class="sec-title">巩固变式练习</div>'+moreHTML:'')
    +'<button class="btn primary block" onclick="quizFromPoint(\''+k.id+'\')">✍️ 基于本知识点出题打印</button>'
    +'<div style="height:8px"></div>'
    +'</div>';
}
function quizFromPoint(id){
  const k = KPS.find(x=>x.id===id);
  S.quizReturn = 'detail';
  S.quiz.scope='kps'; S.quiz.kps=[id]; S.quiz.subj=k.s; S.quiz.grade=k.grade;
  go('quiz');
}
function openQuizBatch(){
  S.quizReturn = 'kp';
  S.quiz.scope='kps'; S.quiz.kps=[];
  go('quiz');
}
function backFromQuiz(){ go(S.quizReturn || 'kp'); }

/* ---------- 出题（由知识点进入） ---------- */
function viewQuiz(){
  const q = S.quiz;
  const selCount = q.kps.length;
  const aheadSel = q.kps.some(id=>{ const k=KPS.find(x=>x.id===id); return k && isAhead(k); });
  const hint = (selCount
    ? '已勾选 '+selCount+' 个知识点，将围绕它们出题'
    : '未勾选时，默认使用「'+SM[q.subj].name+(q.grade?' · '+gradeLabel(q.grade):'')+'」的全部知识点')
    + (aheadSel ? ' · 含 🚀 提前学' : '');
  const subjRow = '<div class="chip-line">'
    +subjOrderFor(q.grade).map(s=>'<span class="chip '+(q.subj===s?'on':'')+'" onclick="setSubj(\''+s+'\')">'+SM[s].icon+' '+SM[s].name+'</span>').join('')+'</div>';
  const gradeRow = '<div class="chip-line">'
    +'<span class="chip '+(q.grade===0?'on':'')+'" onclick="setGrade(0)">本学段全部年级</span>'
    +stageGrades().map(g=>'<span class="chip '+(q.grade===g?'on':'')+'" onclick="setGrade('+g+')">'+gradeLabel(g)+'</span>').join('')+'</div>';
  const srcBox = '<div class="type-box">'
    +srcTag(q,'example','📖','典型例题')
    +srcTag(q,'more','✏️','变式练习')
    +'</div>';
  const mode = '<div class="row" style="gap:8px">'
    +'<div class="mode-tab '+(q.mode==='bank'?'on':'')+'" onclick="setMode(\'bank\')"><div class="mt">📚 题库智能组卷</div><div class="md">从已录入例题与变式中抽取</div></div>'
    +'<div class="mode-tab '+(q.mode==='ai'?'on':'')+'" onclick="setMode(\'ai\')"><div class="mt">🤖 AI 联网出题</div><div class="md">调用真实大模型生成新题</div></div>'
    +'</div>';
  return '<div class="header"><button class="back" onclick="backFromQuiz()">‹</button><h1>知识点出题</h1></div>'
    +'<div class="page">'
    +'<div class="card"><div class="sec-title" style="margin-top:0">选择知识点</div>'
    +'<div style="font-size:11px;color:#6B7280;margin-bottom:4px">科目</div>'+subjRow
    +'<div style="font-size:11px;color:#6B7280;margin:8px 0 4px">年级</div>'+gradeRow
    +'<div style="font-size:11px;color:#6B7280;margin:8px 0 2px">知识点（可多选）</div>'
    +'<div style="font-size:11px;color:'+(selCount?'#3B7CFF':'#6B7280')+';margin:6px 0 2px">'+hint+'</div>'
    +kpPickHTML(q)
    +'</div>'
    +'<div class="card"><div class="sec-title" style="margin-top:0">题目设置</div>'
    +'<div class="opt-row"><div><div class="lab">题目数量</div><div class="des">每份练习卷的题量</div></div>'
    +'<div class="stepper"><button onclick="decCount()">−</button><b>'+q.count+'</b><button onclick="incCount()">+</button></div></div>'
    +'<div class="opt-row" style="border-top:1px solid var(--line)"><div><div class="lab">题目来源</div><div class="des">按需勾选</div></div></div>'
    +srcBox
    +'</div>'
    +'<div class="card"><div class="sec-title" style="margin-top:0">出题方式</div>'+mode+'</div>'
    +'<div class="card"><div class="sec-title" style="margin-top:0">打印设置</div>'
    +'<div class="opt-row"><div><div class="lab">附带参考答案</div><div class="des">卷末附答案与讲解，便于批改</div></div><div class="switch '+(q.hasAnswer?'on':'')+'" onclick="togglePrint(\'hasAnswer\')"></div></div>'
    +'<div class="opt-row"><div><div class="lab">打印姓名栏</div><div class="des">卷首显示姓名 / 日期 / 用时</div></div><div class="switch '+(q.showName?'on':'')+'" onclick="togglePrint(\'showName\')"></div></div>'
    +'</div>'
    +'<button class="btn primary block" style="height:48px;font-size:16px" onclick="startQuiz()">🚀 生成练习卷'+(q.mode==='ai'?'（AI 联网）':'')+'</button>'
    +'</div>';
}
function srcTag(q,t,ic,label){
  return '<div class="type-tag '+(q.sources[t]?'on':'')+'" onclick="setSource(\''+t+'\')">'+ic+'<br>'+label+'</div>';
}
function kpPickHTML(q){
  let pts = activePts().filter(k=>k.s===q.subj && (q.grade===0||k.grade===q.grade));
  if(!pts.length) return '<div style="font-size:12px;color:#6B7280">该科目暂无知识点，请调整范围</div>';
  return '<div class="kp-pick">'+pts.map(k=>{
    const on = q.kps.includes(k.id);
    return '<span class="chip '+(on?'on':'')+'" onclick="toggleKpPick(\''+k.id+'\')">'+gradeLabel(k.grade)+'·'+esc(k.name)+'</span>';
  }).join('')+'</div>';
}
function toggleKpPick(id){
  const q=S.quiz;
  q.kps = q.kps.includes(id) ? q.kps.filter(x=>x!==id) : q.kps.concat(id);
  render();
}
function setSubj(v){ S.quiz.subj=v; S.quiz.kps=[]; render(); }
function setGrade(v){ S.quiz.grade=+v; S.quiz.kps=[]; render(); }
function setSource(t){ S.quiz.sources[t]=!S.quiz.sources[t]; render(); }
function setMode(m){ S.quiz.mode=m; render(); }
function togglePrint(k){ S.quiz[k]=!S.quiz[k]; render(); }
function incCount(){ S.quiz.count=Math.min(15,S.quiz.count+1); render(); }
function decCount(){ S.quiz.count=Math.max(3,S.quiz.count-1); render(); }

// 仅用于显示题目标签；数据本身没有结构化的题型字段，不再用它做筛选
function guessType(q){
  if(/填空|__|＿|（\s*）|\(\s*\)/.test(q)) return 'fill';
  if(/判断|选择/.test(q)) return 'choice';
  return 'solve';
}
function buildQuiz(){
  const q = S.quiz;
  let pts;
  if(q.scope==='kps' && q.kps.length){ pts = KPS.filter(k=>q.kps.includes(k.id)); }
  else { pts = activePts().filter(k=>k.s===q.subj && stageOf(k.grade)===stageOf(S.child.grade) && (q.grade===0||k.grade===q.grade)); }
  const pool = [];
  pts.forEach(k=>{
    (k.examples||[]).forEach(e=>pool.push({k, q:e.q, a:e.a, note:e.note, src:'典型例题'}));
    (k.more||[]).forEach(m=>pool.push({k, q:m.q, a:m.a, note:'', src:'变式练习'}));
  });
  if(!pool.length) return null;
  for(let i=pool.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); const t=pool[i]; pool[i]=pool[j]; pool[j]=t; }
  const srcOn = Object.keys(q.sources).some(t=>q.sources[t]);
  let filtered = srcOn ? pool.filter(p=>q.sources[p.src==='典型例题'?'example':'more']) : pool;
  if(!filtered.length) filtered = pool;
  const n = Math.min(q.count, filtered.length);
  return filtered.slice(0, n).map(p=>({
    kpId:p.k.id, kpName:p.k.name, subj:p.k.s, grade:p.k.grade,
    type:guessType(p.q), q:p.q, a:p.a, note:p.note, src:p.src, ai:(q.mode==='ai')
  }));
}
function startQuiz(){
  const items = buildQuiz();
  if(!items){ toast('没有符合条件的题目，请调整范围'); return; }
  if(S.quiz.mode==='ai'){
    const cfg = getAIConfig();
    if(!cfg.baseUrl || !cfg.apiKey || !cfg.model){ toast('请先在「我的」页配置 AI 出题'); return; }
    startAIQuiz(cfg);
    return;
  }
  S.result = items;
  S.screen='preview'; render(); window.scrollTo(0,0);
}
async function startAIQuiz(cfg){
  showAI('正在调用 '+cfg.model+' 生成新题…');
  try{
    const items = await generateAIQuestions(cfg, S.quiz);
    if(!items.length) throw new Error('模型未返回有效题目');
    S.result = items;
    hideAI();
    S.screen='preview'; render(); window.scrollTo(0,0);
    toast('AI 出题完成：已生成 '+items.length+' 道新题');
  }catch(e){
    hideAI();
    toast('AI 出题失败：'+(e.message||'请检查配置与网络'));
  }
}
async function callAI(cfg, messages){
  const ctrl = new AbortController();
  const timer = setTimeout(()=>ctrl.abort(), 90000); // 90 秒超时
  let res;
  try{
    res = await fetch(cfg.baseUrl.replace(/\/$/,'')+'/chat/completions', {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer '+cfg.apiKey },
      body: JSON.stringify({ model:cfg.model, messages, temperature:0.8, max_tokens:4000 }),
      signal: ctrl.signal
    });
  }catch(e){
    clearTimeout(timer);
    if(e && e.name==='AbortError') throw new Error('出题接口 90 秒无响应（网络不通或被拦截）');
    throw new Error('无法连接出题接口（'+cfg.baseUrl+'），请检查网络');
  }
  clearTimeout(timer);
  if(!res.ok) throw new Error('出题接口返回 HTTP '+res.status);
  const data = await res.json();
  const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if(!content) throw new Error('模型返回内容为空（可能思考耗尽额度，请重试或减少题量）');
  return content;
}
function extractJSON(content){
  let t = String(content||'').trim();
  t = t.replace(/```json\s*/gi,'').replace(/```/g,'').trim();
  const s = t.indexOf('['), e = t.lastIndexOf(']');
  if(s>=0 && e>s) t = t.slice(s, e+1);
  return JSON.parse(t);
}
async function generateAIQuestions(cfg, q){
  let pts;
  if(q.scope==='kps' && q.kps.length){ pts = KPS.filter(k=>q.kps.includes(k.id)); }
  else { pts = activePts().filter(k=>k.s===q.subj && stageOf(k.grade)===stageOf(S.child.grade) && (q.grade===0||k.grade===q.grade)); }
  if(!pts.length) throw new Error('没有选中知识点');
  const kpInfo = pts.map(k=>'- 【'+k.name+'】('+SM[k.s].name+' · '+gradeLabel(k.grade)+')：'+(k.desc||'')).join('\n');
  const messages = [
    { role:'system', content:'你是一位经验丰富的中小学教师。请根据给定的知识点列表，为学生生成全新的练习题（不能照抄知识点内置的例题）。要求：1) 题目贴合知识点、难度适中；2) 每题给出标准答案和简短讲解；3) 严格只返回 JSON 数组，不要任何多余文字。' },
    { role:'user', content:'知识点列表：\n'+kpInfo+'\n请生成 '+q.count+' 道题，尽量覆盖这些知识点。返回 JSON 数组，格式：[{"q":"题目","a":"答案","note":"讲解","kp":"知识点名称"}]' }
  ];
  const content = await callAI(cfg, messages);
  const arr = extractJSON(content);
  if(!Array.isArray(arr)) throw new Error('返回格式不正确');
  const byName = {}; pts.forEach(k=>byName[k.name]=k);
  const items = [];
  arr.forEach(it=>{
    const k = byName[it.kp] || pts[0];
    if(!it || !it.q || !it.a) return;
    items.push({ kpId:k.id, kpName:k.name, subj:k.s, grade:k.grade, type:guessType(String(it.q)), q:String(it.q), a:String(it.a), note:String(it.note||''), src:'AI 出题', ai:true });
  });
  return items;
}

/* ---------- 练习卷预览 ---------- */
function viewPreview(){
  const items = S.result, q = S.quiz;
  if(!items.length) return viewQuiz();
  const seen = {}; const kps = [];
  items.forEach(it=>{ if(!seen[it.kpId]){ seen[it.kpId]=1; const k=KPS.find(x=>x.id===it.kpId); if(k) kps.push(k); }});
  const marks = kps.map(k=>{
    const st = STATUS[k.status||''] || STATUS[''];
    return '<span class="pm" onclick="markFromPreview(\''+k.id+'\')">'+SM[k.s].icon+' '+esc(k.name)+' <b style="color:'+st.color+'">'+st.label+'</b></span>';
  }).join('');
  const list = items.map((it,i)=>qCard(it,i+1)).join('');
  const srcSum = items.reduce((a,it)=>{ a[it.src]=(a[it.src]||0)+1; return a; }, {});
  const parts = [];
  if(srcSum['典型例题']) parts.push('典型例题 '+srcSum['典型例题']);
  if(srcSum['变式练习']) parts.push('变式练习 '+srcSum['变式练习']);
  if(srcSum['AI 出题']) parts.push('AI 出题 '+srcSum['AI 出题']);
  return '<div class="header"><button class="back" onclick="go(\'quiz\')">‹</button><h1>练习卷预览</h1></div>'
    +'<div class="page" style="padding-bottom:96px">'
    +'<div class="card" style="display:flex;justify-content:space-between;align-items:center">'
    +'<div><b style="font-size:14px">'+rangeName(q)+'</b><div style="font-size:11px;color:#6B7280;margin-top:3px">共 '+items.length+' 题 · '+parts.join(' · ')+' · '+(q.hasAnswer?'含答案':'不含答案')+'</div></div>'
    +'<span class="pill" style="background:'+(q.mode==='ai'?'#EFF5FF':'#EEF2FA')+';color:'+(q.mode==='ai'?'#3B7CFF':'#6B7280')+'">'+(q.mode==='ai'?'🤖 AI 出题':'📚 题库出题')+'</span></div>'
    +'<div class="card"><div style="font-weight:600;font-size:13px">📌 本次涉及知识点（点击标记掌握情况）</div><div class="point-mark">'+marks+'</div></div>'
    +list
    +'</div>'
    +'<div class="footer-bar"><button class="btn" onclick="go(\'quiz\')">↻ 重新出题</button><button class="btn primary" onclick="openPrint()">🖨️ 打印练习</button></div>';
}
function qCard(it, n){
  const aiTag = it.ai ? '<span class="qsrc">🤖 AI 出题</span>' : (it.src==='变式练习' ? '<span class="qsrc">✏️ 变式练习</span>' : '<span class="qsrc">📖 典型例题</span>');
  return '<div class="q-card">'
    +'<div class="qhead"><span class="qno">'+n+'</span><span class="qtype">'+TYPE_LABEL[it.type]+'</span>'+aiTag+(it.grade>S.child.grade?'<span class="qtype" style="background:#FFF1E6;color:#B45309">🚀 提前</span>':'')+'</div>'
    +'<div class="qtext">'+esc(it.q)+'</div>'
    +'<button class="btn sm toggle" onclick="this.closest(\'.q-card\').classList.toggle(\'open\')">👁 查看答案与讲解</button>'
    +'<div class="ans"><div class="al">参考答案</div><div class="at">'+esc(it.a)+'</div>'
    +(it.note?'<div class="an">💡 '+esc(it.note)+'</div>':'')
    +'</div>'
    +'<div class="qkp" onclick="goDetail(\''+it.kpId+'\')">📎 '+esc(it.kpName)+'（'+gradeLabel(it.grade)+'）›</div>'
    +'</div>';
}
function rangeName(q){
  if(q.scope==='kps') return q.kps.length ? '知识点练习（'+q.kps.length+' 个）' : '所选知识点';
  let s = SM[q.subj].name;
  if(q.grade) s += ' · '+gradeLabel(q.grade);
  return s;
}
function markFromPreview(id){
  const k = KPS.find(x=>x.id===id);
  openModal('<h3>标记掌握情况</h3><div class="mdesc">'+SM[k.s].icon+' '+SM[k.s].name+' · '+gradeLabel(k.grade)+' ·「'+esc(k.name)+'」</div>'
    +['mastered','weak','no',''].map(x=>'<div class="seg '+(k.status===x?'on':'')+'" style="width:100%;text-align:left;padding:12px;margin-bottom:8px;background:'+(k.status===x?STATUS[x].color+'22':'#F1F4F9')+';color:'+(k.status===x?STATUS[x].color:'#6B7280')+';border-radius:10px;cursor:pointer;font-weight:600;font-size:13.5px" onclick="setStatus(\''+k.id+'\',\''+x+'\')">'+STATUS[x].icon+' '+STATUS[x].label+'</div>').join('')
    +'<button class="btn ghost block" onclick="closeModal()">取消</button>');
}

/* ---------- 打印 ---------- */
function openPrint(){
  const items = S.result, q = S.quiz;
  const head = '<div class="ps-head"><div class="ps-title">'+stageName(S.child.grade)+' · 知识点巩固练习</div>'
    +'<div class="ps-meta">'+rangeName(q)+' ｜ 共 '+items.length+' 题 ｜ '+today()+'</div>'
    +(q.showName ? '<div class="ps-line"><span>姓名：____________</span><span>日期：____________</span><span>用时：____________</span></div>' : '')
    +'</div>';
  const qs = '<ol class="ps-qlist">'+items.map(it=>'<li><span class="qtyp">['+TYPE_LABEL[it.type]+']</span>　'+esc(it.q)+'<div class="ps-ans-space"></div></li>').join('')+'</ol>';
  let ans = '';
  if(q.hasAnswer){
    ans = '<div class="ps-ans-title">参考答案与讲解</div><ol class="ps-alist">'+items.map((it,i)=>
      '<li><b>'+(i+1)+'.</b> '+esc(it.a)+(it.note?'　<span class="ps-note">（讲解：'+esc(it.note)+'）</span>':'')+'</li>').join('')+'</ol>';
  }
  $('printSheet').innerHTML = head + qs + ans;
  const sheet = $('printSheet');
  // 手机浏览器不支持 window.print()，改为直接生成 PDF 下载
  if(window.html2pdf){
    sheet.classList.add('pdf-mode');
    toast('正在生成 PDF…');
    const d = new Date(), pad = n=>String(n).padStart(2,'0');
    const name = '练习卷-'+d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'.pdf';
    const opts = {
      margin:[0,0,0,0],
      html2canvas:{scale:2, useCORS:true, backgroundColor:'#ffffff'},
      jsPDF:{unit:'mm', format:'a4', orientation:'portrait'}
    };
    const finish = function(pdf){
      const blob = pdf.output('blob');
      const file = new File([blob], name, {type:'application/pdf'});
      window.__pdfFile = file;
      sheet.classList.remove('pdf-mode');
      const canShare = !!(navigator.share);
      openModal('<h3>PDF 已生成</h3><div class="mdesc">'+name+'（A4，共 '+items.length+' 题）</div>'
        +(canShare
          ? '<div class="row" style="margin-top:12px"><button class="btn ghost" style="flex:1" onclick="downloadPdfBlob()">⬇ 下载到本机</button>'
            +'<button class="btn primary" style="flex:1" onclick="sharePdfFile()">📤 分享到微信 / QQ</button></div>'
          : '<div class="mdesc" style="margin-top:10px">当前浏览器不支持直接调起分享面板，请点下方按钮下载，再从手机「文件管理」里选择该 PDF 发送给微信好友。</div>'
            +'<div class="row" style="margin-top:12px"><button class="btn primary block" onclick="downloadPdfBlob()">⬇ 下载到本机</button></div>')
      );
    };
    html2pdf().set(opts).from(sheet).toPdf().get('pdf').then(function(pdf){
      // 空白兜底：生成的 PDF 过小（<10KB）说明没渲染出内容，克隆节点放屏内重渲染一次
      if(pdf.output('blob').size < 10240){
        const clone = sheet.cloneNode(true);
        clone.classList.add('pdf-mode');
        clone.style.left='0px'; clone.style.top='0px';
        document.body.appendChild(clone);
        toast('重新排版中…');
        html2pdf().set(opts).from(clone).toPdf().get('pdf').then(function(pdf2){
          clone.remove(); finish(pdf2);
        }).catch(function(e){
          clone.remove(); sheet.classList.remove('pdf-mode');
          toast('PDF 生成失败：'+((e&&e.message)||'请重试'));
        });
      }else{
        finish(pdf);
      }
    }).catch(function(e){
      sheet.classList.remove('pdf-mode');
      toast('PDF 生成失败：'+((e&&e.message)||'请重试'));
    });
  }else{
    setTimeout(()=>window.print(), 120); // 桌面浏览器回退系统打印
  }
}
function downloadPdfBlob(){
  const f = window.__pdfFile; if(!f) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  toast('已开始下载：'+f.name);
}
async function sharePdfFile(){
  const f = window.__pdfFile; if(!f) return;
  try{
    if(navigator.share){
      await navigator.share({ files:[f], title:f.name, text:'孩子的练习卷' });
      closeModal();
      toast('已调起分享面板，选择微信发送即可');
    }else{
      toast('当前浏览器不支持直接分享，请点「下载到本机」后从文件管理里发送');
    }
  }catch(e){
    if(e && e.name!=='AbortError') toast('分享失败：'+((e&&e.message)||'请重试'));
  }
}

/* ---------- 统计 ---------- */
function viewStats(){
  const c = scopedCounts('stage', 'all');
  const ah = aheadCounts();
  const subjRows = subjOrder().map(s=>{
    const sc = scopedCounts('stage', s);
    if(!sc.total) return '';
    const pct = rateText(sc);
    const stacked = '<div class="stacked">'
      +(sc.mastered?'<i style="width:'+(sc.mastered/sc.total*100)+'%;background:#22C55E"></i>':'')
      +(sc.weak?'<i style="width:'+(sc.weak/sc.total*100)+'%;background:#F59E0B"></i>':'')
      +(sc.no?'<i style="width:'+(sc.no/sc.total*100)+'%;background:#EF4444"></i>':'')
      +'</div>';
    return '<div class="subj-bar-row"><div class="ic" style="background:'+SM[s].color+'">'+SM[s].icon+'</div>'
      +'<div class="info"><div class="row between"><div class="nm">'+SM[s].name+'</div><div class="st" style="font-size:10.5px">'+pct+' ｜ 已掌握 '+sc.mastered+' · 待巩固 '+sc.weak+' · 未掌握 '+sc.no+'</div></div>'
      +stacked+'</div></div>';
  }).join('');
  const gradeRows = stageGrades().map(g=>{
    const gc = counts('all', g);
    return '<tr><td>'+gradeLabel(g)+'</td><td>'+gc.total+'</td><td style="color:#059669">'+gc.mastered+'</td><td style="color:#B45309">'+gc.weak+'</td><td style="color:#B91C1C">'+gc.no+'</td><td>'+gc.none+'</td></tr>';
  }).join('');
  const stTxt = stageName(S.child.grade)+'（'+stageGrades().map(gradeLabel).join(' · ')+'）';
  const stageMax = stageOf(S.child.grade)==='primary' ? 6 : 9;
  const aheadTxt = (S.child.grade < stageMax ? ' · 本学段更高年级可提前学 '+ah.total+' 个' : '');
  return header('统计分析','掌握情况一目了然')
    +'<div class="page">'
    +'<div class="count-line" style="margin:0 2px 8px">统计范围：'+stTxt+' · 共 '+c.total+' 个知识点'+aheadTxt+'</div>'
    +'<div class="sum-grid">'
    +sumCard(c.mastered,'已掌握','s-mastered')
    +sumCard(c.weak,'掌握不好','s-weak')
    +sumCard(c.no,'未掌握','s-no')
    +sumCard(c.total,'知识点总数','s-total')
    +'</div>'
    +'<div class="card mastery-card">'
    +'<div style="text-align:center">'+donutHTML(c)+'</div>'
    +'<div class="legend">'
    +'<div class="li"><span class="dot" style="background:#22C55E"></span>已掌握<b>'+c.mastered+'</b></div>'
    +'<div class="li"><span class="dot" style="background:#F59E0B"></span>掌握不好<b>'+c.weak+'</b></div>'
    +'<div class="li"><span class="dot" style="background:#EF4444"></span>未掌握<b>'+c.no+'</b></div>'
    +'<div class="li"><span class="dot" style="background:#9CA3AF"></span>未标记<b>'+c.none+'</b></div>'
    +'</div></div>'
    +'<div class="rate-note">掌握度只按已标记的知识点计算，未标记的不拉低分数</div>'
    +'<div class="sec-title">各科掌握进度</div><div class="card" style="padding:8px 14px">'+subjRows+'</div>'
    +'<div class="sec-title">年级进度</div><div class="card"><table class="tbl"><tr><th>年级</th><th>总数</th><th>已掌握</th><th>掌握不好</th><th>未掌握</th><th>未标记</th></tr>'+gradeRows+'</table></div>'
    +'<div class="tip-note">📄 正式版将支持导出 PDF 学习报告</div>'
    +'</div>';
}
function sumCard(num, lab, cls){
  return '<div class="sum-card '+cls+'"><div class="num">'+num+'</div><div class="lab">'+lab+'</div></div>';
}

/* ---------- 我的 ---------- */
const AI_MODELS = [
  {value:'deepseek-chat', label:'DeepSeek Chat（默认，便宜）'},
  {value:'xing4.1-preview', label:'Xing4.1-Preview（中国电信·星辰）'},
  {value:'gpt-4o-mini', label:'GPT-4o mini（OpenAI，便宜）'},
  {value:'gpt-4o', label:'GPT-4o（OpenAI）'},
  {value:'claude-3-5-sonnet', label:'Claude 3.5 Sonnet（Anthropic）'},
  {value:'qwen-plus', label:'通义千问 Plus（阿里云）'},
  {value:'glm-4-flash', label:'GLM-4 Flash（智谱）'},
  {value:'deepseek-chat', label:'DeepSeek Chat（深度求索）'},
];
const AI_DEFAULTS = {
  baseUrl:'https://api.deepseek.com',
  apiKey:'sk-04e35f1b60e745dab911c37d562da94c',
  model:'deepseek-chat'
};
function getAIConfig(){
  let c = {};
  try{ c = JSON.parse(localStorage.getItem('lms_ai_config_v1')||'{}') || {}; }catch(e){}
  return Object.assign({}, AI_DEFAULTS, c);
}
// 导出备份：全部孩子档案 + 各孩子掌握标记（不含 API Key）
function exportData(){
  try{
    const statuses = {};
    S.children.forEach(c=>{
      try{
        const o = JSON.parse(localStorage.getItem(statusKey(c.id))||'{}');
        if(o && typeof o==='object') statuses[c.id] = o;
      }catch(e){}
    });
    const payload = { app:'学习管理系统', version:1, exportedAt:new Date().toISOString(), children:S.children, statuses };
    const blob = new Blob([JSON.stringify(payload,null,2)], {type:'application/json'});
    const a = document.createElement('a');
    const d = new Date(), pad = n=>String(n).padStart(2,'0');
    a.href = URL.createObjectURL(blob);
    a.download = 'lms-backup-'+d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'.json';
    document.body.appendChild(a); a.click();
    setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('已导出备份文件');
  }catch(e){ toast('导出失败：'+e.message); }
}
// 导入恢复：覆盖本机的孩子档案与掌握标记
function importData(){
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = ()=>{ const f = inp.files[0]; if(f) handleImportFile(f); inp.remove(); };
  document.body.appendChild(inp); inp.click();
}
function handleImportFile(file){
  const reader = new FileReader();
  reader.onload = ()=>{
    try{
      const data = JSON.parse(reader.result);
      if(!data || data.app!=='学习管理系统' || !Array.isArray(data.children) || !data.statuses || typeof data.statuses!=='object'){
        throw new Error('不是有效的备份文件');
      }
      openModal('<h3>导入备份？</h3><div class="mdesc">将覆盖本机的孩子档案与全部掌握标记（'+data.children.length+' 个孩子）。导入前会自动留底当前数据以防误覆盖；仍建议先手动导出当前数据。</div>'
        +'<div class="row"><button class="btn ghost" style="flex:1" onclick="closeModal()">取消</button>'
        +'<button class="btn primary" style="flex:1" onclick="doImport()">确认导入</button></div>');
      window.__pendingImport = data;
    }catch(e){ toast('导入失败：'+e.message); }
  };
  reader.readAsText(file);
}
function doImport(){
  closeModal();
  const data = window.__pendingImport; window.__pendingImport = null;
  if(!data) return;
  try{
    // 导入前自动留底当前数据（防误覆盖丢数据）
    const backup = { app:'学习管理系统', version:1, auto:true, at:new Date().toISOString(),
      children:S.children, statuses:{} };
    S.children.forEach(c=>{
      try{ backup.statuses[c.id] = JSON.parse(localStorage.getItem(statusKey(c.id))||'{}'); }catch(e){}
    });
    try{ localStorage.setItem('lms_preimport_backup', JSON.stringify(backup)); }catch(e){}
    // 清掉旧的孩子标记，再写入新数据
    S.children.forEach(c=>{ try{ localStorage.removeItem(statusKey(c.id)); }catch(e){} });
    localStorage.setItem(LS_CHILDREN, JSON.stringify(data.children));
    Object.keys(data.statuses).forEach(cid=>{
      localStorage.setItem(LS_KEY+'_'+cid, JSON.stringify(data.statuses[cid]));
    });
    // 重新初始化
    S.children = data.children;
    if(!S.children.some(c=>c.id===S.childId)) S.childId = S.children[0].id;
    S.child = S.children.find(c=>c.id===S.childId) || S.children[0];
    S.off = (S.child.off||[]).slice();
    loadPersist();
    S.screen='home'; S.kp = kpDefault();
    render(); window.scrollTo(0,0);
    toast('导入完成：'+S.children.length+' 个孩子（导入前旧数据已自动留底）');
  }catch(e){ toast('导入失败：'+e.message); }
}
function saveAIConfig(){
  const baseUrl = (($('aiBaseUrl')||{}).value||'').trim();
  const apiKey = (($('aiApiKey')||{}).value||'').trim();
  const model = (($('aiModel')||{}).value||'');
  if(!baseUrl || !apiKey){ toast('请填写接口地址和 API Key'); return; }
  if(!model){ toast('请选择模型'); return; }
  try{
    localStorage.setItem('lms_ai_config_v1', JSON.stringify({baseUrl, apiKey, model}));
    toast('AI 配置已保存');
    render();
  }catch(e){ toast('保存失败：'+e.message); }
}
// 云备份：数据自动上传到私有 GitHub 仓库（Token 只存本机，不进公开代码）
function getCloudConfig(){
  try{ return JSON.parse(localStorage.getItem('lms_cloud_config_v1')||'{}') || {}; }catch(e){ return {}; }
}
function saveCloudConfig(){
  const username = (($('cloudUser')||{}).value||'').trim();
  const repo = (($('cloudRepo')||{}).value||'').trim();
  const token = (($('cloudToken')||{}).value||'').trim();
  if(!username || !repo || !token){ toast('请填写用户名、仓库名和 Token'); return; }
  try{
    localStorage.setItem('lms_cloud_config_v1', JSON.stringify({username, repo, token}));
    toast('云备份配置已保存');
    render();
  }catch(e){ toast('保存失败：'+e.message); }
}
function cloudApiUrl(){ const c = getCloudConfig(); return 'https://api.github.com/repos/'+c.username+'/'+c.repo+'/contents/backup.json'; }
async function cloudBackupNow(btn, silent){
  const c = getCloudConfig();
  if(!c.username || !c.repo || !c.token){ if(!silent) toast('请先在「我的」页配置云备份'); return false; }
  const oldText = btn ? btn.textContent : '';
  if(btn){ btn.disabled = true; btn.textContent = '备份中…'; }
  if(!silent) toast('正在备份到云端…');
  try{
    const payload = { app:'学习管理系统', version:1, at:new Date().toISOString(), children:S.children, statuses:{} };
    S.children.forEach(ch=>{
      try{ payload.statuses[ch.id] = JSON.parse(localStorage.getItem(statusKey(ch.id))||'{}'); }catch(e){}
    });
    const body = { message:'auto backup '+payload.at.slice(0,16), content: b64(JSON.stringify(payload,null,2)) };
    // 文件已存在时带 sha，避免冲突；失败（如 409 版本冲突/网络抖动）则重新读取 sha 再重试一次
    let ok = false;
    for(let attempt=0; attempt<2 && !ok; attempt++){
      try{
        try{
          const cur = await fetchJson(cloudApiUrl(), c.token);
          if(cur && cur.sha) body.sha = cur.sha; else delete body.sha;
        }catch(e){ delete body.sha; }
        await fetchJson(cloudApiUrl(), c.token, 'PUT', body);
        ok = true;
      }catch(e){
        if(attempt===0 && String(e.message||'').indexOf('409')>=0){
          await new Promise(r=>setTimeout(r,1500));
          continue;
        }
        throw e;
      }
    }
    localStorage.setItem('lms_last_cloud_backup', payload.at);
    if(!silent) toast('云备份成功：'+S.children.length+' 个孩子');
    return true;
  }catch(e){ if(!silent) toast('云备份失败：'+(e.message||'请检查 Token 与网络')); return false; }
  finally{ if(btn){ btn.disabled = false; btn.textContent = oldText || '备份'; } }
}
async function fetchJson(url, token, method, body){
  const ctrl = new AbortController();
  const timer = setTimeout(()=>ctrl.abort(), 30000); // 30 秒超时，避免请求挂起无反馈
  try{
    const res = await fetch(url, {
      method: method||'GET',
      headers: { 'Authorization':'token '+token, 'Content-Type':'application/json', 'Accept':'application/vnd.github+json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    if(!res.ok) throw new Error('HTTP '+res.status);
    return await res.json();
  }catch(e){
    if(e && e.name==='AbortError') throw new Error('网络超时（30 秒无响应），请检查网络');
    throw e;
  }finally{ clearTimeout(timer); }
}
function b64(s){ return btoa(unescape(encodeURIComponent(s))); }
let cloudTimer = null;
function scheduleCloudBackup(){
  const c = getCloudConfig();
  if(!c.username || !c.repo || !c.token) return; // 未配置则静默跳过
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(()=>{ cloudBackupNow(null, true); }, 30000); // 数据变化后 30 秒静默备份
}
function cloudRestore(btn){
  const c = getCloudConfig();
  if(!c.username || !c.repo || !c.token){ toast('请先在「我的」页配置云备份'); return; }
  const oldText = btn ? btn.textContent : '';
  if(btn){ btn.disabled = true; btn.textContent = '读取中…'; }
  toast('正在读取云端备份…');
  fetchJson(cloudApiUrl(), c.token).then(data=>{
    const b64d = (data.content||'').replace(/\s/g,'');
    const json = decodeURIComponent(escape(atob(b64d)));
    const payload = JSON.parse(json);
    if(!payload || payload.app!=='学习管理系统' || !Array.isArray(payload.children)) throw new Error('不是有效的云端备份');
    openModal('<h3>从云端恢复？</h3><div class="mdesc">将用云端备份（'+payload.at.slice(0,16)+'，'+payload.children.length+' 个孩子）覆盖本机数据。本机当前数据会先自动留底。</div>'
      +'<div class="row"><button class="btn ghost" style="flex:1" onclick="closeModal()">取消</button>'
      +'<button class="btn primary" style="flex:1" onclick="doCloudRestore()">确认恢复</button></div>');
    window.__pendingCloud = payload;
    if(btn){ btn.disabled = false; btn.textContent = oldText || '恢复'; }
  }).catch(e=>{
    toast('读取云端失败：'+e.message);
    if(btn){ btn.disabled = false; btn.textContent = oldText || '恢复'; }
  });
}
function doCloudRestore(){
  closeModal();
  const data = window.__pendingCloud; window.__pendingCloud = null;
  if(!data) return;
  try{
    const backup = { app:'学习管理系统', version:1, auto:true, at:new Date().toISOString(), children:S.children, statuses:{} };
    S.children.forEach(c=>{ try{ backup.statuses[c.id] = JSON.parse(localStorage.getItem(statusKey(c.id))||'{}'); }catch(e){} });
    try{ localStorage.setItem('lms_preimport_backup', JSON.stringify(backup)); }catch(e){}
    S.children.forEach(c=>{ try{ localStorage.removeItem(statusKey(c.id)); }catch(e){} });
    localStorage.setItem(LS_CHILDREN, JSON.stringify(data.children));
    Object.keys(data.statuses).forEach(cid=>{ localStorage.setItem(LS_KEY+'_'+cid, JSON.stringify(data.statuses[cid])); });
    S.children = data.children;
    if(!S.children.some(c=>c.id===S.childId)) S.childId = S.children[0].id;
    S.child = S.children.find(c=>c.id===S.childId) || S.children[0];
    S.off = (S.child.off||[]).slice();
    loadPersist();
    S.screen='home'; S.kp = kpDefault();
    render(); window.scrollTo(0,0);
    toast('云端恢复完成：'+S.children.length+' 个孩子（本机旧数据已留底）');
  }catch(e){ toast('恢复失败：'+e.message); }
}
function forceReload(){ location.reload(); }
function cloudPanel(){
  const c = getCloudConfig();
  openModal('<h3>云备份配置</h3><div class="mdesc">数据将自动上传到你私有的 GitHub 仓库，任何人看不到。Token 只保存在本机浏览器。</div>'
    +'<div class="ai-config-row"><div><div class="lab">GitHub 用户名</div><div class="des">如 sdllsr</div></div><input class="minput" id="cloudUser" placeholder="用户名" value="'+esc(c.username||'')+'"></div>'
    +'<div class="ai-config-row"><div><div class="lab">仓库名</div><div class="des">如 lms-backup（须为私有仓库）</div></div><input class="minput" id="cloudRepo" placeholder="仓库名" value="'+esc(c.repo||'')+'"></div>'
    +'<div class="ai-config-row"><div><div class="lab">GitHub Token</div><div class="des">只授权该仓库的细粒度 Token</div></div><input class="minput" id="cloudToken" type="password" placeholder="github_pat_..." value="'+esc(c.token||'')+'"></div>'
    +'<div class="row" style="margin-top:12px"><button class="btn ghost" style="flex:1" onclick="closeModal()">取消</button>'
    +'<button class="btn primary" style="flex:1" onclick="saveCloudConfig();closeModal();">保存</button></div>');
}
function viewProfile(){
  const ch = S.child;
  const cloudCfg = getCloudConfig();
  const aiCfg = getAIConfig();
  const subjToggles = subjOrder().map(s=>{
    const off = S.off.includes(s);
    return '<span class="chip '+(off?'':'on')+'" onclick="toggleSubject(\''+s+'\')">'+SM[s].icon+' '+SM[s].name+(off?'（停用）':'')+'</span>';
  }).join('');
  const childRows = S.children.map(c=>{
    const active = c.id===S.childId;
    return '<div class="child-row'+(active?' on':'')+'" onclick="switchChild(\''+c.id+'\')">'
      +'<div class="cav" style="background:'+(active?'#3B7CFF':'#9AA3B2')+'">'+esc((c.name||'?')[0])+'</div>'
      +'<div class="ci"><b>'+esc(c.name)+'</b><div style="font-size:11px;color:#6B7280">'+stageName(c.grade)+' · '+gradeLabel(c.grade)+(active?' · 当前使用':'')+'</div></div>'
      +'<button class="mini-edit" onclick="event.stopPropagation();editChildPrompt(\''+c.id+'\')">✎</button>'
      +(S.children.length>1?'<button class="mini-del" onclick="event.stopPropagation();removeChild(\''+c.id+'\')">✕</button>':'')
      +'</div>';
  }).join('');
  return header('我的','学习管理设置')
    +'<div class="page">'
    +'<div class="sec-title">孩子管理</div>'
    +'<div class="card">'+childRows
    +'<button class="btn sm primary block" style="margin-top:6px" onclick="addChildPrompt()">＋ 添加孩子</button></div>'
    +'<div class="sec-title">当前孩子</div>'
    +'<div class="card">'
    +'<div class="row"><div style="width:46px;height:46px;border-radius:50%;background:linear-gradient(135deg,#3B7CFF,#5B9BFF);color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700">'+esc(ch.name[0])+'</div>'
    +'<div><b>'+esc(ch.name)+'</b><div style="font-size:12px;color:#6B7280;margin-top:2px">'+(ch.school?esc(ch.school)+' · ':'')+stageName(ch.grade)+' · '+gradeLabel(ch.grade)+'</div></div></div>'
    +'<div class="opt-row" style="border-top:1px solid var(--line);margin-top:10px"><div><div class="lab">就读年级</div><div class="des">影响知识点库的范围</div></div><div class="chip-line" style="margin:0">'+GRADE_LABELS.map((g,i)=>'<span class="chip '+(ch.grade===i+1?'on':'')+'" onclick="setChildGrade('+(i+1)+')">'+g+'</span>').join('')+'</div></div>'
    +'<div class="opt-row" style="border-top:1px solid var(--line)"><div><div class="lab">学校（选填）</div><div class="des">仅用于本档案显示</div></div><input class="minput school-input" placeholder="如：济南某小学" value="'+esc(ch.school||'')+'" onchange="setChildSchool(this.value)"></div>'
    +'</div>'
    +'<div class="sec-title">科目管理</div>'
    +'<div class="card"><div class="chip-line wrap" style="overflow:visible">'+subjToggles+'</div><div style="font-size:11px;color:#6B7280;margin-top:8px">停用的科目不参与统计与知识点库</div></div>'
    +'<div class="sec-title">数据</div>'
    +'<div class="card">'
    +'<div class="opt-row"><div><div class="lab">导出备份</div><div class="des">换手机/换浏览器前导出 JSON，在新设备上「导入恢复」即可带走全部数据</div></div><button class="btn sm" onclick="exportData()">导出</button></div>'
    +'<div class="opt-row"><div><div class="lab">导入恢复</div><div class="des">选择备份文件覆盖本机数据；导入前会自动留底当前数据，可防误覆盖</div></div><button class="btn sm" onclick="importData()">导入</button></div>'
    +'<div class="opt-row" style="border-top:1px solid var(--line)"><div><div class="lab">☁️ 云备份（GitHub 私有仓库）</div><div class="des">配置后数据自动上传，换设备可一键恢复</div></div><span class="pill '+(cloudCfg.username&&cloudCfg.repo&&cloudCfg.token?'ai-status-ok':'ai-status-no')+'">'+(cloudCfg.username&&cloudCfg.repo&&cloudCfg.token?'已配置':'未配置')+'</span></div>'
    +'<div class="opt-row"><div><div class="lab">云备份配置</div><div class="des">填一次即可：GitHub 用户名 + 仓库名 + Token（仓库须为私有，数据不公开）</div></div><button class="btn sm" onclick="cloudPanel()">配置</button></div>'
    +'<div class="opt-row"><div><div class="lab">立即云备份</div><div class="des">手动上传一次当前数据到云端</div></div><button class="btn sm" onclick="cloudBackupNow(this)">备份</button></div>'
    +'<div class="opt-row"><div><div class="lab">从云端恢复</div><div class="des">用云端备份覆盖本机数据（本机旧数据自动留底）</div></div><button class="btn sm" onclick="cloudRestore(this)">恢复</button></div>'
    +'<div class="opt-row"><div><div class="lab">加载演示数据</div><div class="des">给当前孩子填入一组示例掌握标记</div></div><button class="btn sm" onclick="loadDemo()">加载</button></div>'
    +'<div class="opt-row"><div><div class="lab">清空掌握标记</div><div class="des">清空当前孩子的所有标记，不可撤销</div></div><button class="btn sm danger" onclick="resetData()">清空</button></div>'
    +'</div>'
    +'<div class="opt-row" style="border-top:1px solid var(--line)"><div><div class="lab">强制刷新</div><div class="des">更新网站代码后点此获取最新版本（数据不会丢）</div></div><button class="btn sm" onclick="forceReload()">刷新</button></div>'
    +'<div class="sec-title">AI 出题配置</div>'
    +'<div class="card">'
    +'<div class="opt-row" style="border-bottom:1px solid #F0F2F7"><div><div class="lab">连接状态</div><div class="des">配置后 AI 出题将调用真实服务</div></div><span class="pill '+(aiCfg.baseUrl&&aiCfg.apiKey?'ai-status-ok':'ai-status-no')+'">'+(aiCfg.baseUrl&&aiCfg.apiKey?'已配置':'未配置')+'</span></div>'
    +'<div class="ai-config-row"><div><div class="lab">接口地址</div><div class="des">如 https://api.openai.com/v1</div></div><input class="minput" id="aiBaseUrl" placeholder="https://api.openai.com/v1" value="'+esc(aiCfg.baseUrl)+'"></div>'
    +'<div class="ai-config-row"><div><div class="lab">API Key</div><div class="des">仅保存在本机浏览器</div></div><input class="minput" id="aiApiKey" type="password" placeholder="sk-..." value="'+esc(aiCfg.apiKey)+'"></div>'
    +'<div class="ai-config-row"><div class="lab">模型</div><div class="des">选择出题所用模型</div></div>'
    +'<select class="ai-model-sel" id="aiModel">'
    +'<option value="">— 请选择 —</option>'
    +AI_MODELS.map(m=>'<option value="'+m.value+'"'+(aiCfg.model===m.value?' selected':'')+'>'+m.label+'</option>').join('')
    +'</select>'
    +'<button class="btn primary block" style="margin-top:10px" onclick="saveAIConfig()">保存配置</button>'
    +'<div style="font-size:11px;color:#9CA3AF;margin-top:8px;line-height:1.6">提示：Key 仅保存在本机浏览器 localStorage，不上传任何服务器；正式版会改为服务端托管。</div>'
    +'</div>'
    +'<div class="sec-title">关于</div>'
    +'<div class="card" style="font-size:12.5px;color:#6B7280;line-height:1.9">'
    +'学习管理系统 v0.1 原型<br>覆盖小学 6 年 + 初中 3 年共 566 个知识点（小学 149 / 初中 417），按济南当前各科常用教材章节组织（见 ALIGN.md），每点含 2 个典型例题与讲解、2 道变式练习，支持组卷、打印练习与掌握情况统计。<br>AI 联网出题已接入真实大模型（配置入口在本页）；数据支持导出/导入备份，换设备可带走。云同步为正式版规划。'
    +'</div>'
    +'</div>';
}
function setChildGrade(g){ S.child.grade=+g; S.kp = kpDefault(); saveChildren(); render(); }
function toggleSubject(s){
  S.off = S.off.includes(s) ? S.off.filter(x=>x!==s) : S.off.concat(s);
  saveChildren();
  render();
}
function addChildPrompt(){
  const def = S.child.grade;
  openModal('<h3>添加孩子</h3><div class="mdesc">填写名字并选择就读年级，将按对应学段加载知识点。</div>'
    +'<input id="newChildName" class="minput" placeholder="孩子名字，如：小明" maxlength="10">'
    +'<div style="font-size:12px;color:#6B7280;margin-top:10px">就读年级</div>'
    +'<select id="newChildGrade" class="minput">'+GRADE_LABELS.map((g,i)=>'<option value="'+(i+1)+'"'+((i+1)===def?' selected':'')+'>'+g+'</option>').join('')+'</select>'
    +'<div class="row" style="margin-top:12px"><button class="btn ghost" style="flex:1" onclick="closeModal()">取消</button><button class="btn primary" style="flex:1" onclick="confirmAddChild()">添加</button></div>');
}
function confirmAddChild(){
  const name = (($('newChildName')||{}).value||'').trim();
  if(!name){ toast('请先输入孩子名字'); return; }
  const grade = +($('newChildGrade')||{}).value || 7;
  closeModal();
  addChild(name, grade);
}
function editChildPrompt(id){
  const c = S.children.find(x=>x.id===id); if(!c) return;
  openModal('<h3>修改孩子</h3><div class="mdesc">修改名字，保存后立即生效。</div>'
    +'<input id="editChildName" class="minput" value="'+esc(c.name)+'" maxlength="10">'
    +'<div class="row" style="margin-top:12px"><button class="btn ghost" style="flex:1" onclick="closeModal()">取消</button><button class="btn primary" style="flex:1" onclick="confirmEditChild(\''+id+'\')">保存</button></div>');
}
function confirmEditChild(id){
  const name = (($('editChildName')||{}).value||'').trim();
  if(!name){ toast('名字不能为空'); return; }
  closeModal();
  renameChild(id, name);
  toast('已修改名字');
}
function resetData(){
  openModal('<h3>清空掌握标记？</h3><div class="mdesc">当前孩子「'+esc(S.child.name)+'」的所有掌握标记将恢复为「未标记」，此操作不可撤销。</div>'
    +'<div class="row"><button class="btn ghost" style="flex:1" onclick="closeModal()">取消</button><button class="btn danger" style="flex:1" onclick="doReset()">确认清空</button></div>');
}
function doReset(){ closeModal(); KPS.forEach(k=>k.status=''); persist(); toast('已清空当前孩子的掌握标记'); render(); }
function loadDemo(){ loadDemoStatus(); persist(); toast('已为「'+esc(S.child.name)+'」加载演示标记'); render(); }

/* ---------- 标记状态 ---------- */
function setStatus(id, st){
  const k = KPS.find(x=>x.id===id); if(!k) return;
  k.status = st; persist();
  closeModal();
  toast('已标记「'+esc(k.name)+'」为：'+STATUS[st].icon+' '+STATUS[st].label);
  render();
}

/* ---------- 导航与渲染 ---------- */
function goDetail(id){ S.detailId = id; S.screen='detail'; render(); window.scrollTo(0,0); }
function go(screen){ S.screen = screen; render(); window.scrollTo(0,0); }

function render(){
  const views = {home:viewHome, kp:viewKP, detail:viewDetail, quiz:viewQuiz, preview:viewPreview, stats:viewStats, profile:viewProfile};
  $('content').innerHTML = views[S.screen]();
  const tabs = $('tabs');
  tabs.style.display = (S.screen==='detail' || S.screen==='preview' || S.screen==='quiz') ? 'none' : 'flex';
  document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active', b.dataset.screen===S.screen));
}

/* ---------- 初始化 ---------- */
document.addEventListener('DOMContentLoaded', ()=>{
  loadChildren();
  loadPersist();
  S.kp = kpDefault();
  $('tabs').addEventListener('click', e=>{
    const b = e.target.closest('.tab');
    if(b) go(b.dataset.screen);
  });
  render();
});
