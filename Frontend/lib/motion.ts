export const Motion = {
  duration: {
    fast: 0.25,
    normal: 0.5,
    slow: 0.8,
    ambient: 8,
  },
  ease: [0.22, 1, 0.36, 1],
  // 3. System Boot Entrance
  boot: {
    initial: { opacity: 0, y: 40, scale: 0.95 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { duration: 0.6 }
  },
  // 14. Floating Cards
  float: {
    animate: { y: [0, -8, 0] },
    transition: { duration: 6, repeat: Infinity, ease: "easeInOut" }
  }
};