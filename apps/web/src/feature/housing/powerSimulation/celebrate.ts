/** Couleurs de la DA (abstracts/_colors.scss) */
const COLORS = ["#0098d2", "#f39200", "#0fa678", "#ffb020", "#ff7043"];

export async function celebrate() {
  const { default: confetti } = await import("canvas-confetti");

  const shoot = (options: confetti.Options) =>
    confetti({
      colors: COLORS,
      // Au-dessus de la modale (z-index 1000)
      zIndex: 1100,
      disableForReducedMotion: true,
      ...options,
    });

  // Gerbe centrale
  shoot({
    particleCount: 90,
    spread: 80,
    startVelocity: 42,
    origin: { x: 0.5, y: 0.55 },
    scalar: 1.05,
  });

  // Canons latéraux, légèrement décalés
  setTimeout(() => {
    shoot({
      particleCount: 55,
      angle: 60,
      spread: 60,
      origin: { x: 0, y: 0.7 },
    });
    shoot({
      particleCount: 55,
      angle: 120,
      spread: 60,
      origin: { x: 1, y: 0.7 },
    });
  }, 180);

  // Petite pluie d'étoiles pour finir
  setTimeout(() => {
    shoot({
      particleCount: 30,
      spread: 120,
      startVelocity: 25,
      shapes: ["star"],
      scalar: 1.2,
      origin: { x: 0.5, y: 0.45 },
    });
  }, 380);
}
