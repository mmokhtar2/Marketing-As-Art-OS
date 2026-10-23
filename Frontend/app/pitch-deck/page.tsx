// Frontend/app/pitch-deck/page.tsx
import fs from 'fs';
import path from 'path';

export default async function PitchDeckPage() {
  const filePath = path.join(process.cwd(), 'app', 'pitch-deck', 'pitch-deck.html');
  const htmlContent = fs.readFileSync(filePath, 'utf-8');

  return (
    <div 
      style={{ width: '100vw', height: '100vh', margin: 0, padding: 0, overflow: 'hidden' }}
      dangerouslySetInnerHTML={{ __html: htmlContent }} 
    />
  );
}