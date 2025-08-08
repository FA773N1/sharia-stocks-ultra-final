
// Very small chart helper (line & candle) - not full Chart.js
function drawLineChart(canvas, data, {minY=null, maxY=null}={}){
  const ctx = canvas.getContext('2d');
  const W = canvas.width = canvas.clientWidth;
  const H = canvas.height = canvas.clientHeight;
  if (!data || !data.length) { ctx.clearRect(0,0,W,H); return; }
  const ys = data.map(d=>d.y);
  const min = (minY!=null)?minY:Math.min(...ys);
  const max = (maxY!=null)?maxY:Math.max(...ys);
  const pad = (max-min)*0.1 || 1;
  const y0 = min - pad, y1 = max + pad;
  ctx.clearRect(0,0,W,H);
  ctx.beginPath();
  data.forEach((d,i)=>{
    const x = i/(data.length-1) * (W-10) + 5;
    const y = H - ((d.y - y0) / (y1 - y0)) * (H-10) - 5;
    if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  });
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#0a84ff';
  ctx.stroke();
}

function drawCandleChart(canvas, candles){
  const ctx = canvas.getContext('2d');
  const W = canvas.width = canvas.clientWidth;
  const H = canvas.height = canvas.clientHeight;
  if (!candles || !candles.length) { ctx.clearRect(0,0,W,H); return; }
  const highs = candles.map(c=>c.h), lows = candles.map(c=>c.l);
  const min = Math.min(...lows), max = Math.max(...highs);
  const pad = (max-min)*0.1 || 1;
  const y0 = min - pad, y1 = max + pad;
  const n = candles.length;
  const w = Math.max(2, Math.floor((W-10)/n)-2);
  ctx.clearRect(0,0,W,H);
  candles.forEach((c,i)=>{
    const x = i/(n-1) * (W-10) + 5;
    const yOpen  = H - ((c.o - y0)/(y1-y0))*(H-10) - 5;
    const yClose = H - ((c.c - y0)/(y1-y0))*(H-10) - 5;
    const yHigh  = H - ((c.h - y0)/(y1-y0))*(H-10) - 5;
    const yLow   = H - ((c.l - y0)/(y1-y0))*(H-10) - 5;
    // wick
    ctx.strokeStyle = '#cbd5e1';
    ctx.beginPath(); ctx.moveTo(x, yHigh); ctx.lineTo(x, yLow); ctx.stroke();
    // body
    ctx.fillStyle = (c.c >= c.o) ? '#22c55e' : '#ef4444';
    const yTop = Math.min(yOpen, yClose), yBot = Math.max(yOpen, yClose);
    ctx.fillRect(x - w/2, yTop, w, Math.max(1, yBot - yTop));
  });
}
