// app/page.tsx — TEMP (Google OAuth homepage verification):
// Root now renders the Login page, which explains the app's purpose.
// To REVERT after verification: restore app/page.coming-soon.bak.tsx over this file.
'use client';

import React, { Suspense } from 'react';
import LoginPage from './login/page';

export default function Home() {
  return (
    <Suspense fallback={null}>
      <LoginPage />
    </Suspense>
  );
}
