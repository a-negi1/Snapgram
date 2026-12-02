export default function Brand({ className = "" }) {
  return <span className={`brand ${className}`} aria-label="Snapgram">
    <span className="brand-wordmark" aria-hidden="true">Snapgram</span>
    <span className="brand-short" aria-hidden="true">S</span>
  </span>;
}
