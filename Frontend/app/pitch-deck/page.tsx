// Frontend/app/pitch-deck/page.tsx
export default function PitchDeckPage() {
  return (
    <iframe
      src="/pitch-deck.html"
      style={{
        width: '100vw',
        height: '100vh',
        border: 'none',
        margin: 0,
        padding: 0,
        display: 'block',
      }}
      title="Pitch Deck"
    />
  );
}