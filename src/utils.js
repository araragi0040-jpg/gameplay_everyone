export function escapeHtml(v) {
  return String(v??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
export function randomCode() {
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, b=>alphabet[b%alphabet.length]).join('');
}
export function getParticipants(room) {
  return Object.entries(room?.players||{}).filter(([,p])=>p?.online).sort((a,b)=>(a[1].joinedAt||0)-(b[1].joinedAt||0));
}
export function joinLink(code) {
  const url = new URL(window.location.href);
  url.search='';
  url.searchParams.set('room',code);
  return url.toString();
}
