// Low-poly superellipsoid. A smaller exponent gives a straighter upholstered edge.
// Scale the unit shape in the node transform to keep the renderer's normal matrix correct.
export function cushion(exponent: number): Geometry {
  const g = Geometry.sphere({ radius: 1, widthSegments: 32, heightSegments: 16 })
  for (let i = 0; i < g.vertices.length; i += 3) {
    let length = 0
    for (let axis = 0; axis < 3; axis++) {
      const n = g.vertices[i + axis]
      const sign = Math.sign(n)
      g.vertices[i + axis] = .5 * sign * Math.abs(n) ** exponent
      const normal = sign * Math.abs(n) ** (2 - exponent)
      g.normals[i + axis] = normal
      length += normal * normal
    }
    for (let axis = 0; axis < 3; axis++) g.normals[i + axis] /= Math.sqrt(length)
  }
  return g
}

// The texel tile spans eight courses of staggered oak boards. Repeat it in
// world units on larger floors, so increasing room size never enlarges a board.
export function oakFloor(): Material {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / 32)
    for (let x = 0; x < size; x++) {
      const offset = (x + row * 49) % size
      const board = Math.floor(offset / 128)
      const grain = Math.sin(y * 2.1 + .8 * Math.sin(x * Math.PI / 128 + row))
      const tint = (row * 11 + board * 3) % 9 + grain * 3
      const edge = y % 32 === 0 || offset % 128 === 0 ? -25 : 0
      const i = (y * size + x) * 4
      pixels[i] = 201 + tint + edge
      pixels[i + 1] = 170 + tint + edge
      pixels[i + 2] = 133 + tint + edge
      pixels[i + 3] = 255
    }
  }
  try {
    const map = Texture.fromPixels(size, size, pixels)
    return Material.lit({ map, roughness: .68 })
  } catch {
    // Older viewers can draw the same floor with a flat oak finish.
    return Material.lit({ color: '#CCB18C', roughness: .68 })
  }
}
