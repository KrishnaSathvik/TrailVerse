/** The mountain mark. It takes the text color around it, so it follows the theme with no second image. */
export default function LogoMark({ className = '' }) {
  return <span className={`logo-mark ${className}`.trim()} aria-hidden="true" />;
}
