/** The Medici mark — the real MediciLogo4 asset (white dome +
 *  pillars M on the red disc), not a redrawn approximation. */
import mark from "../assets/medici-logo.png";

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <img
      src={mark}
      width={size}
      height={size}
      alt="Medici"
      draggable={false}
      style={{ display: "block" }}
    />
  );
}
