// The page's h1: the Swell wordmark, whose i dot falls off and jumps back.
// The SVG comes from scripts/build-logo.py and is inlined so it takes the
// text colour. Screen readers get the name once, as plain text.
import logo from "../assets/logo.svg?raw";

export const Logo = () => (
  <h1 className="lo">
    <span className="sr">justbreath.ing</span>
    <span
      className="lo__m"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: logo }}
    />
  </h1>
);
