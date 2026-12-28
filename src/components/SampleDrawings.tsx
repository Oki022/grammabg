/** The logo and the signature of the sample documents. */
export const HouseLogo = ({ className }: { className: string }) => (
  <svg viewBox="0 0 48 40" className={className} aria-hidden="true">
    <path d="M4 20 24 4l20 16" fill="none" stroke="#1d4f91" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M11 22v14h26V22" fill="none" stroke="#1d4f91" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M21 36V25h7v11" fill="#e0a526" />
  </svg>
);

export const Signature = ({ className }: { className: string }) => (
  <svg viewBox="0 0 150 48" className={className} aria-hidden="true">
    <path
      d="M6 34C16 8 27 4 26 18S12 44 22 38 38 14 44 20s-7 18 1 15 9-15 14-12-4 14 3 12 10-13 15-11 0 12 7 9 13-14 18-9-3 13 5 10 14-9 27-12"
      fill="none" stroke="#1b3f8f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
    />
  </svg>
);
