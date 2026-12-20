let counter = 0;

// Mirrors the ids React's useId() produces, so labels and inputs stay linked
// without anyone hand-picking ids.
export function useId() {
  const id = `:r${counter.toString(32)}:`;
  counter += 1;
  return id;
}

export function fieldId() {
  return `field-${Math.floor(10000 + Math.random() * 90000)}`;
}
