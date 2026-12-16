import { useEffect, useRef, useState } from 'react';
import { compressImage } from '../constants.js';

export function PhotoPicker({ onFiles, disabled, multiple = true, compact }) {
  const cam = useRef(null);
  const gal = useRef(null);
  const handle = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) onFiles(await Promise.all(files.map((f) => compressImage(f))));
  };
  return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={handle} />
      <input ref={gal} type="file" accept="image/*" multiple={multiple} hidden onChange={handle} />
      <button type="button" className="btn sm" disabled={disabled} onClick={() => cam.current.click()}>📷 {compact ? '' : 'ถ่ายรูป'}</button>
      <button type="button" className="btn sm" disabled={disabled} onClick={() => gal.current.click()}>🖼️ {compact ? '' : 'เลือกรูป'}</button>
    </span>
  );
}

// Object-URL previews for files that are not uploaded yet
export function usePreviews(files) {
  const [urls, setUrls] = useState([]);
  useEffect(() => {
    const u = files.map((f) => URL.createObjectURL(f));
    setUrls(u);
    return () => u.forEach((x) => URL.revokeObjectURL(x));
  }, [files]);
  return urls;
}

export function PendingPhotos({ files, onRemove }) {
  const urls = usePreviews(files);
  if (!files.length) return null;
  return (
    <div className="photos" style={{ marginTop: 8 }}>
      {urls.map((u, i) => (
        <div key={u} className="photo pending">
          <img src={u} alt="" />
          <button type="button" className="del" onClick={() => onRemove(i)} aria-label="ลบ">×</button>
        </div>
      ))}
    </div>
  );
}

export function PhotoPanel({ phase, photos, editable, busy, onFiles, onDelete, onView }) {
  const title = phase === 'before' ? 'ก่อนแก้ไข (Before)' : 'หลังแก้ไข (After)';
  return (
    <div className={`panel ${phase}`}>
      <div className="panel-head">
        <span>{phase === 'before' ? '🔴' : '🟢'} {title} <small>({photos.length})</small></span>
        {editable && <PhotoPicker onFiles={onFiles} disabled={busy} />}
      </div>
      <div className="panel-body">
        {busy && <div className="hint" style={{ marginBottom: 8 }}>กำลังอัปโหลด…</div>}
        {photos.length ? (
          <div className="photos">
            {photos.map((p) => (
              <div key={p.id} className="photo" onClick={() => onView(p.url)} title={p.uploadedBy}>
                <img src={p.url} alt={p.fileName || title} loading="lazy" />
                {editable && (
                  <button className="del" onClick={(e) => { e.stopPropagation(); onDelete(p); }} aria-label="ลบรูป">×</button>
                )}
              </div>
            ))}
          </div>
        ) : <div className="no-photo">ยังไม่มีรูปภาพ</div>}
      </div>
    </div>
  );
}

export function Lightbox({ url, onClose }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  if (!url) return null;
  return (
    <div className="lightbox" onClick={onClose}>
      <button className="x" onClick={onClose}>×</button>
      <img src={url} alt="" onClick={(e) => e.stopPropagation()} />
    </div>
  );
}
