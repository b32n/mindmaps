/**
 * The Mindmaps mark. Decorative: the visible "mindmaps" beside it is the
 * accessible name, so the image is hidden from assistive technology rather than
 * announced twice.
 *
 * Green on light surfaces (the app, sign-in); mint on dark ones (the public
 * pages, which are always dark). Sized in em by default so it tracks the text.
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
