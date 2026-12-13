interface SpringState {
  position: number;
  velocity: number;
}

/** 小步长积分使 30/60/120Hz 下的弹簧手感接近，保留速度以产生自然过冲。 */
export function advanceSpring(state: SpringState, target: number, elapsed: number, damping = 22): SpringState {
  const steps = Math.max(1, Math.ceil(elapsed / (1 / 120)));
  const dt = elapsed / steps;
  let { position, velocity } = state;
  for (let index = 0; index < steps; index += 1) {
    velocity += ((target - position) * 380 - velocity * damping) * dt;
    position += velocity * dt;
  }
  return { position, velocity };
}
