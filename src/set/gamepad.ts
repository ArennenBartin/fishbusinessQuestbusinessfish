// W3C standard layout. Stick travel controls pace and the D-pad provides digital movement.
export function readPad(pad: Pick<Gamepad, 'buttons' | 'axes'>) {
  const down = (i: number) => !!pad.buttons[i]?.pressed
  let x = Number(down(15)) - Number(down(14))
  let z = Number(down(13)) - Number(down(12))
  if (!x && !z) {
    const sx = pad.axes[0] ?? 0, sz = pad.axes[1] ?? 0
    const length = Math.hypot(sx, sz)
    if (length > 0.18) {
      const scale = (Math.min(length, 1) - 0.18) / (0.82 * length)
      x = sx * scale
      z = sz * scale
    }
  }
  const buttons = pad.buttons.reduce((mask, b, i) => b.pressed ? mask | (1 << i) : mask, 0)
  const direction = Math.max(Math.abs(x), Math.abs(z)) < 0.5 ? null
    : Math.abs(x) > Math.abs(z) ? (x > 0 ? 'right' : 'left') : (z > 0 ? 'down' : 'up')
  return { x, z, buttons, direction } as const
}
