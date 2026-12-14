// Formatação de números estilo idle game (pt-BR)
const SUF = ['', ' mil', ' M', ' B', ' T', ' Qa', ' Qi', ' Sx', ' Sp', ' Oc', ' No'];

export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  if (n < 0) return '-' + fmt(-n);
  if (n < 1000) return String(Math.floor(n));
  const tier = Math.min(SUF.length - 1, Math.floor(Math.log10(n) / 3));
  const scaled = n / Math.pow(1000, tier);
  const dec = scaled < 10 ? 2 : scaled < 100 ? 1 : 0;
  return scaled.toFixed(dec).replace('.', ',') + SUF[tier];
}

export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${sec % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}min`;
}

export function fmtClock(sec: number): string {
  sec = Math.max(0, Math.ceil(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function fmtDuration(ms: number): string {
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec} segundos`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m} min ${sec % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}min`;
}
