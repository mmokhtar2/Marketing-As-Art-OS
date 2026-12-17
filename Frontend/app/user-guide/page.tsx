import { PRODUCT_NAME } from "@/lib/brand";
import React from 'react';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: `${PRODUCT_NAME} Guide`,
  description: `Comprehensive user guide and operational manual for ${PRODUCT_NAME}.`,
};

export default function UserGuidePage() {
  return (
    <main style={{ width: '100vw', height: '100vh', margin: 0, padding: 0, overflow: 'hidden', background: '#060a13' }}>
      <iframe
        src="/user-guide.html"
        title={`${PRODUCT_NAME} Guide`}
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