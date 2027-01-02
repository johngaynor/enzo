/** An amount as John reads it, such as "$1.24". One that is too small to show isn't called nothing. */
export function dollarsText(dollars: number): string {
  const rounded = dollars.toFixed(2);
  return dollars > 0 && rounded === "0.00" ? "Less than $0.01" : `$${rounded}`;
}
