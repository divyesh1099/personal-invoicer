// Phone photos are big (5–10 MB). Shrink them in the browser before upload or preview.
export async function shrinkImage(file, max = 1400, quality = 0.85) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bmp = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bmp.width, h = bmp.height;
  const s = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * s);
  canvas.height = Math.round(h * s);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
}

export const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });

/** Android Chrome can open the phone's own contact list. iPhone Safari cannot. */
export const canPickContacts = () => 'contacts' in navigator && 'select' in navigator.contacts;

export async function pickPhoneContacts({ multiple = false, withPhoto = false } = {}) {
  const props = ['name', 'tel', 'email'];
  try {
    const supported = await navigator.contacts.getProperties?.();
    if (withPhoto && supported?.includes('icon')) props.push('icon');
  } catch {
    /* older Chrome: ignore */
  }
  const list = await navigator.contacts.select(props, { multiple });
  return list.map((c) => ({
    name: (c.name?.[0] || c.tel?.[0] || '').trim(),
    phone: (c.tel?.[0] || '').trim(),
    email: (c.email?.[0] || '').trim(),
    icon: c.icon?.[0] || null,
  }));
}

/** Parse a .vcf (contacts exported from the phone) into contacts, with birthdays. */
export function parseVcf(text) {
  const decodeQP = (s) => {
    const bytes = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.substr(i + 1, 2))) {
        bytes.push(parseInt(s.substr(i + 1, 2), 16));
        i += 2;
      } else bytes.push(s.charCodeAt(i));
    }
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  };
  // Unfold continuation lines (space/tab) and quoted-printable soft breaks (=\n).
  const lines = String(text).replace(/=\r?\n/g, '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (/^BEGIN:VCARD/i.test(line)) cur = { tels: [] };
    else if (/^END:VCARD/i.test(line)) {
      if (cur) {
        const phone = (cur.tels.find((t) => t.cell) || cur.tels[0])?.v || '';
        const name = cur.fn || cur.n || phone;
        if (name) out.push({ name, phone, email: cur.email || '', birthday: cur.bday || '' });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const head = line.slice(0, i).toUpperCase();
      let val = line.slice(i + 1).trim();
      if (/ENCODING=QUOTED-PRINTABLE/.test(head)) val = decodeQP(val);
      const key = head.split(';')[0].replace(/^ITEM\d+\./, '');
      if (key === 'FN') cur.fn = val;
      else if (key === 'N' && !cur.n) cur.n = val.split(';').filter(Boolean).reverse().join(' ').trim();
      else if (key === 'TEL') cur.tels.push({ v: val, cell: /CELL|MOBILE/.test(head) });
      else if (key === 'EMAIL' && !cur.email) cur.email = val;
      else if (key === 'BDAY') {
        const m = val.match(/^(\d{4}|--)-?(\d{2})-?(\d{2})/);
        if (m) cur.bday = `${m[3]}/${m[2]}${m[1] !== '--' && m[1] !== '1604' ? '/' + m[1] : ''}`;
      }
    }
  }
  return out;
}
