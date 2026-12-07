export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (form) opts.body = form;
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`/api${path}`, opts);
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : res;
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/public')) {
      window.dispatchEvent(new Event('kp:signed-out'));
    }
    throw new ApiError(data?.error || `Error ${res.status}`, res.status);
  }
  return data;
}

/** Fire-and-forget logging that survives the page switching to WhatsApp. */
export function logSend(deliveryId, channel) {
  return fetch(`/api/deliveries/${deliveryId}/send`, {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel }),
  }).catch(() => {});
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const digits = (p) => String(p || '').replace(/\D/g, '');

export function whatsappUrl(phone, text) {
  const d = digits(phone);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
export function smsUrl(phone, text) {
  const p = String(phone || '').replace(/[^\d+]/g, '');
  return `sms:${p}${isIOS() ? '&' : '?'}body=${encodeURIComponent(text)}`;
}
export function mailtoUrl(email, subject, text) {
  return `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}

const DEV = '०१२३४५६७८९';
export const mr = (s) => String(s).replace(/[0-9]/g, (d) => DEV[d]);

export function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
export function fmtTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}
export function fmtSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const CHANNEL = {
  whatsapp: { label: 'WhatsApp', icon: '🟢' },
  sms: { label: 'SMS', icon: '💬' },
  email: { label: 'ईमेल', icon: '✉️' },
  share: { label: 'शेअर', icon: '📤' },
  copy: { label: 'लिंक कॉपी', icon: '🔗' },
};

/** Parse pasted CSV or "name, phone" lines into contacts. */
export function parseContactsText(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const split = (l) => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if ((ch === ',' || ch === '\t') && !q) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  let rows = lines.map(split);
  let map = { name: 0, phone: 1, email: 2, designation: 3, groups: 4 };
  const head = rows[0].map((h) => h.toLowerCase());
  if (head.some((h) => /name|नाव|phone|mobile|मोबाईल|email/.test(h))) {
    const find = (re) => head.findIndex((h) => re.test(h));
    map = {
      name: find(/name|नाव/), phone: find(/phone|mobile|मोबाईल|मो\./), email: find(/mail|ईमेल/),
      designation: find(/designation|पद|title/), groups: find(/group|गट/),
      birthday: find(/birth|dob|वाढदिवस|जन्म/),
    };
    rows = rows.slice(1);
  }
  return rows
    .map((r) => ({
      name: map.name >= 0 ? r[map.name] : '', phone: map.phone >= 0 ? r[map.phone] : '',
      email: map.email >= 0 ? r[map.email] || '' : '', designation: map.designation >= 0 ? r[map.designation] || '' : '',
      groups: map.groups >= 0 ? r[map.groups] || '' : '',
      birthday: map.birthday >= 0 ? r[map.birthday] || '' : '',
    }))
    .filter((c) => c.name);
}

export const MONTHS = ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'];
export const fmtBirthday = (b) => (b ? `${b.day} ${MONTHS[b.month - 1]}${b.year ? ' ' + b.year : ''}` : '');
