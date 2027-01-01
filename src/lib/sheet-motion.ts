import { prefersReducedMotion } from "./haptics";

export function rubberBand(delta: number, limit = 140) {
  const sign = delta < 0 ? -1 : 1;
  const distance = Math.abs(delta);
  return sign * limit * (1 - Math.exp(-distance / limit));
}

export function springTo(
  from: number,
  to: number,
  velocity: number,
  onUpdate: (value: number) => void,
  onDone?: () => void,
) {
  if (prefersReducedMotion()) {
    onUpdate(to);
    onDone?.();
    return () => {};
  }

  let position = from;
  let speed = velocity;
  let frame = 0;
  let last = performance.now();
  const stiffness = 340;
  const damping = 34;

  const tick = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    const force = -stiffness * (position - to) - damping * speed;
    speed += force * dt;
    position += speed * dt;
    if (Math.abs(position - to) < 0.45 && Math.abs(speed) < 12) {
      onUpdate(to);
      onDone?.();
      return;
    }
    onUpdate(position);
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
