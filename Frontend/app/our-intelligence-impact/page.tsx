// Frontend/app/our-intelligence-impact/page.tsx
import fs from 'fs';
import path from 'path';

export default async function OurIntelligenceImpactPage() {
  const filePath = path.join(process.cwd(), 'app', 'our-intelligence-impact', 'our-intelligence-impact.html');
  const htmlContent = fs.readFileSync(filePath, 'utf-8');

  return (
    <div 
      style={{ width: '100vw', height: '100vh', margin: 0, padding: 0, overflow: 'hidden' }}
      dangerouslySetInnerHTML={{ __html: htmlContent }} 
    />
  );
}