'use client';

import { useEffect, useRef } from "react";

export default function BackgroundFX() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const mouse = useRef({ x: 0, y: 0 });
  const smoothMouse = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let particles: any[] = [];

    const PARTICLE_COUNT = 90;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      initParticles();
    };

    const initParticles = () => {
      particles = [];

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const depthLayer = Math.random();

        particles.push({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,

          size:
            depthLayer > 0.7
              ? Math.random() * 2.2 + 0.6 // near
              : depthLayer > 0.3
              ? Math.random() * 1.5 + 0.4 // mid
              : Math.random() * 1 + 0.2, // far

          depth: depthLayer * 1.2 + 0.3,

          opacity: Math.random(),
          twinkleSpeed: Math.random() * 0.015 + 0.003,

          color:
            Math.random() > 0.85
              ? "255, 200, 120" // gold
              : Math.random() > 0.9
              ? "120, 220, 255" // cool accent
              : "255,255,255",

          vx: (Math.random() - 0.5) * 0.2,
          vy: (Math.random() - 0.5) * 0.2,
        });
      }
    };

    window.addEventListener("resize", resize);
    resize();

    const drawGlow = (x: number, y: number, radius: number, color: string, opacity: number) => {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius * 4);
      gradient.addColorStop(0, `rgba(${color}, ${opacity})`);
      gradient.addColorStop(1, `rgba(${color}, 0)`);

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, radius * 4, 0, Math.PI * 2);
      ctx.fill();
    };

    const animate = () => {
      smoothMouse.current.x += (mouse.current.x - smoothMouse.current.x) * 0.04;
      smoothMouse.current.y += (mouse.current.y - smoothMouse.current.y) * 0.04;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particles.forEach((p, index) => {
        // 🧲 Mouse gravity (luxury smooth interaction)
        const dx = smoothMouse.current.x * p.depth;
        const dy = smoothMouse.current.y * p.depth;

        p.x += p.vx + dx * 0.015;
        p.y += p.vy + dy * 0.015;

        // Wrap screen
        if (p.x > canvas.width) p.x = 0;
        if (p.x < 0) p.x = canvas.width;
        if (p.y > canvas.height) p.y = 0;
        if (p.y < 0) p.y = canvas.height;

        // ✨ Twinkle (smoother)
        p.opacity += p.twinkleSpeed;
        if (p.opacity > 1 || p.opacity < 0.2) p.twinkleSpeed *= -1;

        // 🌟 Glow (only for bigger stars → performance safe)
        if (p.size > 1.2) {
          drawGlow(p.x, p.y, p.size, p.color, 0.15 * p.opacity);
        }

        // Star core
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color}, ${p.opacity})`;
        ctx.fill();

        // 🌌 Soft connections (reduced load)
        for (let j = index + 1; j < index + 4; j++) {
          const p2 = particles[j % particles.length];

          const dx = p.x - p2.x;
          const dy = p.y - p2.y;
          const dist = dx * dx + dy * dy;

          if (dist < 9000) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = `rgba(255,255,255, ${0.06})`;
            ctx.lineWidth = 0.4;
            ctx.stroke();
          }
        }
      });

      animationFrameId = requestAnimationFrame(animate);
    };

    const handleMouseMove = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth - 0.5) * 80;
      mouse.current.y = (e.clientY / window.innerHeight - 0.5) * 80;
    };

    window.addEventListener("mousemove", handleMouseMove);
    animate();

    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <>
      {/* 🌌 STARFIELD */}
      <canvas
        ref={canvasRef}
        className="fixed top-0 left-0 w-full h-full z-0 pointer-events-none"
      />

      {/* 💡 MOVING LIGHT BLOBS (luxury depth) */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <div className="absolute w-[600px] h-[600px] bg-yellow-400/10 blur-[160px] animate-float1 top-[10%] left-[15%]" />
        <div className="absolute w-[500px] h-[500px] bg-cyan-400/10 blur-[140px] animate-float2 bottom-[10%] right-[10%]" />
      </div>

      {/* 🌫️ SOFT ATMOSPHERIC GRADIENT */}
      <div
        className="fixed inset-0 z-0 pointer-events-none opacity-40"
        style={{
          background: `
            radial-gradient(circle at 30% 40%, rgba(255, 200, 120, 0.06), transparent 50%),
            radial-gradient(circle at 70% 60%, rgba(120, 220, 255, 0.05), transparent 50%)
          `,
        }}
      />

      {/* 🎞️ FILM GRAIN TEXTURE */}
      <div className="fixed inset-0 z-0 pointer-events-none opacity-[0.025] mix-blend-overlay bg-[url('https://grainy-gradients.vercel.app/noise.svg')]" />

      {/* 🎬 KEYFRAME ANIMATIONS */}
      <style jsx>{`
        @keyframes float1 {
          0% { transform: translate(0, 0); }
          50% { transform: translate(60px, -40px); }
          100% { transform: translate(0, 0); }
        }
        @keyframes float2 {
          0% { transform: translate(0, 0); }
          50% { transform: translate(-50px, 50px); }
          100% { transform: translate(0, 0); }
        }

        .animate-float1 {
          animation: float1 18s ease-in-out infinite;
        }

        .animate-float2 {
          animation: float2 22s ease-in-out infinite;
        }
      `}</style>
    </>
  );
}