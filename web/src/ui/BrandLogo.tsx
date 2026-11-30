/**
 * The Mindmaps mark. Decorative: the visible "mindmaps" beside it is the
 * accessible name, so the image is hidden from assistive technology rather than
 * announced twice.
 *
 * Green on light surfaces (the app, the public pages, sign-in); mint is for a
 * dark surface, of which the UI has none today (the mint art is also what the
 * OG image and the README's dark mode use). Sized in em by default so it tracks
 * the text.
 */
export function BrandLogo({
  variant = "green",
  size = "1.25em",
  className,
}: {
  variant?: "green" | "mint";
  /** a number is px; a string is any CSS length */
  size?: number | string;
  className?: string;
}) {
  return (
    <img
      className={className ? `brand-logo ${className}` : "brand-logo"}
      src={`/brand/square-${variant}.svg`}
      data-variant={variant}
      style={{ width: size, height: size }}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
