/** How far a date moved, signed, such as "+14 days", in the normal text colour whatever is around it. */
export function Slip({ children }: { children: string }) {
  return <span className="font-medium whitespace-nowrap text-foreground">{children}</span>;
}
