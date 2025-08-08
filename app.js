
// i18n (English/Arabic)
const I18N = {
  en: { macro_overview:'Macro Overview', sentiment:'News Sentiment', fetch_live:'Fetch Live', export:'Export', reset:'Reset', sharia_settings:'Sharia settings', disclaimer:'Disclaimer: Educational screener. Not investment advice.', settings:'Settings', cancel:'Cancel', save:'Save', keys_hint:'Keys are saved on your device only.' },
  ar: { macro_overview:'نظرة عامة للاقتصاد الكلي', sentiment:'مزاج الأخبار', fetch_live:'جلب مباشر', export:'تصدير', reset:'إعادة ضبط', sharia_settings:'إعدادات الشريعة', disclaimer:'تنبيه: أداة تعليمية وليست نصيحة استثمارية.', settings:'الإعدادات', cancel:'إلغاء', save:'حفظ', keys_hint:'المفاتيح تُحفظ على جهازك فقط.' }
};
let LANG = localStorage.getItem('lang') || 'en';
function applyI18n(){
  document.documentElement.dir = (LANG==='ar')?'rtl':'ltr';
  Object.entries(I18N[LANG]).forEach(([k,v])=> document.querySelectorAll(`[data-i18n="${k}"]`).forEach(el=> el.textContent=v ));
  document.getElementById('langBtn').textContent = (LANG==='ar'?'English':'العربية');
}
document.getElementById('langBtn').addEventListener('click', ()=>{ LANG=(LANG==='en')?'ar':'en'; localStorage.setItem('lang',LANG); applyI18n(); });
applyI18n();

// PWA install & SW
let deferredPrompt=null;
window.addEventListener('beforeinstallprompt', e=>{ e.preventDefault(); deferredPrompt=e; });
document.getElementById('installBtn').addEventListener('click', ()=>{
  if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt=null; }
  else alert('On iPhone, use Share → Add to Home Screen');
});
if ('serviceWorker' in navigator) window.addEventListener('load', ()=> navigator.serviceWorker.register('./service-worker.js'));

// Settings & keys
const D = id => document.getElementById(id);
const settingsDlg = D('settings');
D('settingsBtn').addEventListener('click', ()=> settingsDlg.showModal());
D('saveKeys').addEventListener('click', ()=>{
  ['k_finnhub','k_news','k_rapid','k_alpha'].forEach(k=> localStorage.setItem(k, D(k).value.trim()) );
});
window.addEventListener('load', ()=> ['k_finnhub','k_news','k_rapid','k_alpha'].forEach(k=> { const v=localStorage.getItem(k); if(v) D(k).value=v; }));

// Sharia presets
const PRESETS = { AAOIFI:{debt:30,cash:30,recv:30,imp:5}, DJIM:{debt:33.33,cash:33.33,recv:49,imp:5}, MSCI:{debt:33.33,cash:33.33,recv:33.33,imp:5} };
function compliant(row, preset){
  const N = x=> { const n = parseFloat(String(x??'').replace(/[^\d\.\-]/g,'')); return Number.isFinite(n)?n:NaN; };
  const debt=N(row.debt_pct), cash=N(row.cash_pct), recv=N(row.recv_pct), imp=N(row.imp_pct);
  if (Number.isFinite(debt) && debt>preset.debt) return false;
  if (Number.isFinite(cash) && cash>preset.cash) return false;
  if (Number.isFinite(recv) && recv>preset.recv) return false;
  if (Number.isFinite(imp) && imp>preset.imp) return false;
  return true;
}

// Tiny sentiment
const POS = ['beat','surge','record','strong','upgrade','profit','growth','bull','buy','outperform','positive'];
const NEG = ['miss','drop','plunge','weak','downgrade','loss','decline','bear','sell','negative','fraud','lawsuit'];
const sentScore = t=>{ t=(t||'').toLowerCase(); let s=0; POS.forEach(w=>{if(t.includes(w))s+=1}); NEG.forEach(w=>{if(t.includes(w))s-=1}); return s; };

// Live data adapters
async function rapidQuote(symbol){
  const key = localStorage.getItem('k_rapid'); if(!key) return null;
  const url = `https://apidojo-yahoo-finance-v1.p.rapidapi.com/stock/v2/get-summary?symbol=${encodeURIComponent(symbol)}&region=US`;
  const r = await fetch(url, { headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host':'apidojo-yahoo-finance-v1.p.rapidapi.com' }});
  if (!r.ok) return null; const j = await r.json();
  const p = j.price || {}; const q = p.regularMarketPrice || {};
  const ch = p.regularMarketChangePercent || {};
  return { price: q.raw ?? null, changePct: ch.raw ?? null };
}
async function newsAPI(query){
  const key = localStorage.getItem('k_news'); if(!key) return [];
  const from = new Date(Date.now()-5*86400000).toISOString();
  const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}&from=${from}&sortBy=publishedAt&language=en&pageSize=10`;
  const r = await fetch(url, { headers: { 'X-Api-Key': key }}); if(!r.ok) return []; const j = await r.json();
  return (j.articles||[]).map(a=>({title:a.title||'', url:a.url||'', desc:a.description||''}));
}
function finnhubSocket(symbols){
  const key = localStorage.getItem('k_finnhub'); if(!key) return null;
  const ws = new WebSocket(`wss://ws.finnhub.io?token=${key}`);
  ws.addEventListener('open', ()=> symbols.forEach(s=> ws.send(JSON.stringify({type:'subscribe', symbol:s}))));
  return ws;
}

// Simple TA helpers from price arrays
function sma(arr, n){ if(arr.length<n) return null; let s=0; for(let i=arr.length-n;i<arr.length;i++) s+=arr[i]; return s/n; }
function ema(arr, n){ if(arr.length<n) return null; let k=2/(n+1), e=arr[arr.length-n]; for(let i=arr.length-n+1;i<arr.length;i++) e = arr[i]*k + e*(1-k); return e; }
function rsi(closes, n=14){
  if(closes.length<n+1) return null;
  let gains=0, losses=0;
  for(let i=closes.length-n;i<closes.length;i++){
    const diff = closes[i]-closes[i-1];
    if (diff>=0) gains+=diff; else losses-=diff;
  }
  const rs = losses===0 ? 100 : (gains/(losses||1));
  return 100 - (100/(1+rs));
}

// App state
const watch = new Map(); // symbol -> {price, changePct, candles:[], news:[], meta:{}}
const watchlistEl = document.getElementById('watchlist');

// Render row
function renderRow(sym, data){
  let row = document.querySelector(`.rowItem[data-sym="${sym}"]`);
  if(!row){
    row = document.createElement('div');
    row.className = 'rowItem';
    row.dataset.sym = sym;
    row.innerHTML = `
      <div class="col grow"><strong>${sym}</strong></div>
      <div class="col price">—</div>
      <div class="col pct">—</div>
      <div class="col sharia"><span class="badge neutral">—</span></div>
      <div class="col signal"><span class="badge neutral">—</span></div>
      <div class="col chart"><div class="chartBox"><canvas></canvas></div></div>
      <div class="col news"><div class="newsCell">—</div></div>`;
    watchlistEl.appendChild(row);
  }
  // Price
  if (data.price!=null){
    row.querySelector('.price').textContent = data.price.toFixed(2);
  }
  if (data.changePct!=null){
    const pct = data.changePct*100;
    const el = row.querySelector('.pct');
    el.textContent = (pct>=0?'+':'') + pct.toFixed(2) + '%';
    el.className = 'col pct ' + (pct>=0?'up':'down');
  }
  // Sharia & signal (placeholder: always compliant until fundamentals loaded)
  const shariaEl = row.querySelector('.sharia .badge');
  shariaEl.textContent = (data.sharia===false?'No':(data.sharia===true?'Yes':'—'));
  shariaEl.className = 'badge ' + (data.sharia===false?'fail':(data.sharia===true?'ok':'neutral'));
  const sigEl = row.querySelector('.signal .badge');
  sigEl.textContent = data.signal || '—';
  sigEl.className = 'badge ' + (data.signal==='BUY'?'buy':data.signal==='HOLD'?'hold':data.signal==='SELL'?'sell':'neutral');
  // Chart
  const canvas = row.querySelector('canvas');
  if (data.candles && data.candles.length){
    drawCandleChart(canvas, data.candles.slice(-60));
  } else if (data.history){
    drawLineChart(canvas, data.history.slice(-60).map((y,i)=>({x:i,y})));
  }
  // News
  const newsCell = row.querySelector('.newsCell');
  if (data.news && data.news.length){
    const sAvg = data.news.reduce((a,b)=> a + (sentScore(b.title+' '+b.desc)), 0) / data.news.length;
    newsCell.textContent = `${data.news.length} ${(sAvg>0)?'👍':(sAvg<0?'👎':'—')}`;
  }
}

// Add tickers
document.getElementById('addTickers').addEventListener('click', ()=>{
  const syms = (document.getElementById('tickerInput').value||'').split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);
  syms.forEach(s=>{ if(!watch.has(s)) { watch.set(s, {}); renderRow(s, {}); } });
});

// Reset & export
document.getElementById('resetBtn').addEventListener('click', ()=>{ watch.clear(); watchlistEl.innerHTML=''; });
document.getElementById('exportBtn').addEventListener('click', ()=>{
  const rows = Array.from(watch.entries()).map(([sym, d])=> [sym, d.price??'', d.changePct??'', d.signal??''].join(','));
  const blob = new Blob([['ticker,price,changePct,signal'].concat(rows).join('\\n')], {type:'text/csv'});
  const a = document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='watchlist.csv'; a.click();
});

// Fetch live (poll + news). For demo, we poll RapidAPI and NewsAPI. WebSocket optional.
document.getElementById('fetchLive').addEventListener('click', async ()=>{
  const symbols = Array.from(watch.keys());
  if (!symbols.length) { alert('Add tickers'); return; }
  // Poll quotes
  for (const s of symbols){
    try {
      const q = await rapidQuote(s);
      if (q) { const d = watch.get(s) || {}; d.price=q.price; d.changePct=q.changePct; watch.set(s,d); renderRow(s, d); }
    } catch {}
    try {
      // Minimal fake candles based on price for demo (replace with your provider OHLC endpoint)
      const d = watch.get(s) || {};
      const base = d.price || (100+Math.random()*50);
      d.history = (d.history||[]).concat([base * (0.98 + Math.random()*0.04)]).slice(-200);
      d.candles = d.history.slice(-60).map((p,i)=>({o:p*(0.995+Math.random()*0.01), h:p*(1.005+Math.random()*0.01), l:p*(0.995-Math.random()*0.01), c:p}));
      watch.set(s,d); renderRow(s, d);
    } catch {}
    try {
      const arts = await newsAPI(s);
      const d = watch.get(s) || {}; d.news = arts; watch.set(s,d); renderRow(s,d);
    } catch {}
  }
  // Enable export
  document.getElementById('exportBtn').disabled = false;

  // Optional: WebSocket realtime
  const ws = finnhubSocket(symbols);
  if (ws){
    ws.addEventListener('message', evt=>{
      try{
        const msg = JSON.parse(evt.data);
        if (msg.type==='trade' && msg.data){
          msg.data.forEach(t=>{
            const s = t.s; const d = watch.get(s) || {};
            d.price = t.p;
            watch.set(s,d); renderRow(s,d);
          });
        }
      }catch{}
    });
  }
});

// Macro placeholders (replace with real endpoints if keys present)
document.getElementById('m_dxy').textContent='—';
document.getElementById('m_us10y').textContent='—';
document.getElementById('m_brent').textContent='—';
document.getElementById('m_gold').textContent='—';
