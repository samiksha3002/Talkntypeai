import React, { useEffect, useRef, useState } from 'react';
import { getOriginalCourtPdf } from './services/api.js';

export default function OriginalCourtPdf({ doc, style }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  async function download() {
    if (busy || doc.courtcopy === false) return;
    setBusy(true);
    setError('');
    try {
      const blob = await getOriginalCourtPdf(doc.id);
      if (!active.current) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `court-original-${doc.id}.pdf`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      if (active.current) setError(err.message);
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return <span>
    <button style={style} onClick={download} disabled={busy || doc.courtcopy === false}>
      {busy ? 'Fetching court PDF…' : 'Original Court PDF'}
    </button>
    {doc.courtcopy === false && <span role="status"> Court original unavailable.</span>}
    {error && <span role="alert"> {error}</span>}
  </span>;
}
