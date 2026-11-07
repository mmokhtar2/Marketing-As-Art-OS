import React from 'react';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'BIAA AI OS Guide',
  description: 'Comprehensive user guide and operational manual for BIAA AI OS.',
};

export default function UserGuidePage() {
  return (
    <main style={{ width: '100vw', height: '100vh', margin: 0, padding: 0, overflow: 'hidden', background: '#060a13' }}>
      <iframe
        src="/user-guide.html"
        title="BIAA AI OS Guide"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          display: 'block',
        }}
      />
    </main>
  );
}