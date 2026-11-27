import React from 'react';
export function CompassMark({
  size = 39
}) {
  return <svg width={size} height={size} viewBox="0 0 60 60" aria-hidden="true" className="compass-mark"><g fill="none" stroke="currentColor"><circle cx="30" cy="30" r="22" strokeWidth="1" /><circle cx="30" cy="30" r="18" strokeWidth=".45" /><path d="M30 1v7m0 44v7M1 30h7m44 0h7M13 13l4 4m26 26 4 4m0-34-4 4M17 43l-4 4" /></g><path d="m30 3 4.1 21.9L47 17l-7.4 10.2L56 30l-21.6 4.1L30 56l-4.2-21.9L5 30l20.8-4.5z" fill="currentColor" /><path d="M30 8v22H10l17 2.2L30 51V30h19l-16.6-2.1z" fill="#665839" /></svg>;
}
export function Brand() {
  return <span className="brand"><CompassMark /><span>LUMEN<span className="brand-sub">INTERACTIVE</span></span></span>;
}
