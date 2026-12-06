const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

export function newShapeId(): string {
  let id = 's_'
  for (let i = 0; i < 12; i++) {
    id += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return id
}

export function newLabelId(): string {
  let id = 'l_'
  for (let i = 0; i < 12; i++) {
    id += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return id
}

export function newGridId(): string {
  let id = 'g_'
  for (let i = 0; i < 12; i++) {
    id += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return id
}

export function newZoneId(): string {
  let id = 'z_'
  for (let i = 0; i < 12; i++) {
    id += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return id
}
