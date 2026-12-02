/**
 * SatyaVote AI brand emblem derived directly from the side inked-finger artwork.
 */
export function VotedHandIcon({ className = "w-5 h-5", alt = "SatyaVote AI" }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/illustrations/voted-hand-logo.png"
      alt={alt}
      className={`object-contain select-none ${className}`}
    />
  );
}
